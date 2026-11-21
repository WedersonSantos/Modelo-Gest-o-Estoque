import { describe, expect, it, vi } from "vitest";
import { AUTH_BODY_LIMIT, COMMAND_BODY_LIMIT, readJsonBody } from "@/shared/lib/request-body";
import { errorResponse } from "@/shared/lib/errors";

function streamed(chunks: Uint8Array[], length?: string, cancel = vi.fn()) {
  const pending = [...chunks];
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = pending.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel,
  }, { highWaterMark: 0 });
  return new Request("https://mesa.example/api", {
    method: "POST", body, ...(length === undefined ? {} : { headers: { "Content-Length": length } }),
    duplex: "half",
  } as RequestInit);
}
const bytes = (text: string) => new TextEncoder().encode(text);

describe("leitura HTTP com limite de bytes", () => {
  it("aceita JSON válido no limite exato e UTF-8 dividido entre chunks", async () => {
    const encoded = bytes('{"name":"Café 🍽"}');
    const chunks = Array.from(encoded, byte => new Uint8Array([byte]));
    await expect(readJsonBody(streamed(chunks), encoded.length)).resolves.toEqual({ name: "Café 🍽" });
  });

  it.each([undefined, "1", "0"])("impõe o limite real mesmo com Content-Length %s", async length => {
    const cancel = vi.fn();
    const request = streamed([bytes('{"a":"'), bytes("x".repeat(32)), bytes('"}')], length, cancel);
    await expect(readJsonBody(request, 16)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("rejeita tamanho declarado excessivo antes de ler bytes", async () => {
    const pull = vi.fn(), cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    const request = new Request("https://mesa.example", { method: "POST", headers: { "Content-Length": "9999999999999999999999" }, body, duplex: "half" } as RequestInit);
    await expect(readJsonBody(request, AUTH_BODY_LIMIT)).rejects.toMatchObject({ status: 413 });
    expect(pull).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("conta bytes, não caracteres, e não fica aguardando o cancelamento do emissor", async () => {
    const text = JSON.stringify({ value: "á".repeat(10) });
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    await expect(readJsonBody(streamed([bytes(text)], undefined, cancel), text.length)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([bytes('{"a":'), new Uint8Array([123, 34, 120, 34, 58, 34, 0xc3, 34, 125]), new Uint8Array([0xc3])])("devolve 400 para JSON ou UTF-8 inválido", async chunk => {
    const error = await readJsonBody(streamed([chunk]), 100).catch(error => error);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(errorResponse(error).status).toBe(400);
  });

  it("aceita comando de importação com XML próximo de 2 MB", async () => {
    const input = { command: "previewFiscal", payload: { xml: "x".repeat(1_999_900) } };
    const request = new Request("https://mesa.example", { method: "POST", body: JSON.stringify(input) });
    await expect(readJsonBody(request, COMMAND_BODY_LIMIT)).resolves.toEqual(input);
  });

  it("rejeita corpo vazio e cancela o fluxo se o transporte falha", async () => {
    await expect(readJsonBody(new Request("https://mesa.example", { method: "POST" }), 100)).rejects.toBeInstanceOf(SyntaxError);
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error("interrompido")); } });
    await expect(readJsonBody(new Request("https://mesa.example", { method: "POST", body: stream, duplex: "half" } as RequestInit), 100)).rejects.toThrow("interrompido");
  });
});
