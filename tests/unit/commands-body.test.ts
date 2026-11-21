import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/commands/route";
import { COMMAND_BODY_LIMIT } from "@/shared/lib/request-body";

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(), assertSameOrigin: vi.fn(), createCategory: vi.fn(),
}));
vi.mock("@/shared/lib/auth", () => ({ getActor: mocks.getActor, assertSameOrigin: mocks.assertSameOrigin }));
vi.mock("@/shared/lib/prisma", () => ({ prisma: {}, transaction: vi.fn() }));
vi.mock("@/modules/settings", () => ({ createCategory: mocks.createCategory, createUser: vi.fn(), createFinancialCategory: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getActor.mockResolvedValue({ userId: "owner", organizationId: "org-a", role: "OWNER" });
});

describe("limite na rota de comandos", () => {
  it("interrompe stream excessivo sem confiar no tamanho declarado", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(COMMAND_BODY_LIMIT + 1)); }, cancel });
    const request = new Request("https://mesa.example", { method: "POST", body: stream, headers: { "Content-Length": "1" }, duplex: "half" } as RequestInit);
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(mocks.createCategory).not.toHaveBeenCalled();
  });
  it("mantém o Actor da sessão e o comando válido", async () => {
    mocks.createCategory.mockResolvedValue({ id: "category" });
    const payload = { name: "Categoria" };
    const response = await POST(new Request("https://mesa.example", { method: "POST", body: JSON.stringify({ command: "createCategory", payload }) }));
    expect(response.status).toBe(200);
    expect(mocks.createCategory).toHaveBeenCalledWith({ userId: "owner", organizationId: "org-a", role: "OWNER" }, payload);
    expect(mocks.assertSameOrigin).toHaveBeenCalledOnce();
  });
  it.each(['{"command":', '{"command":"__proto__","payload":{}}'])("preserva rejeição de JSON e comandos inválidos", async body => {
    const response = await POST(new Request("https://mesa.example", { method: "POST", body }));
    expect(response.status).toBe(400);
    expect(mocks.createCategory).not.toHaveBeenCalled();
  });
});
