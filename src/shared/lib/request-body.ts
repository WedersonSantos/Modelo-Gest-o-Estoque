import { DomainError } from "./errors";

export const AUTH_BODY_LIMIT = 8_192;
export const COMMAND_BODY_LIMIT = 2_100_000;

/** Enforce the byte budget while reading, including requests without Content-Length. */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    if (request.body) void request.body.cancel().catch(() => {});
    throw new DomainError("Solicitação muito grande.", 413);
  }
  if (!request.body) throw new SyntaxError("Corpo JSON ausente.");

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new DomainError("Solicitação muito grande.", 413);
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return JSON.parse(parts.join(""));
  } catch (error) {
    // Do not await an untrusted sender's cancellation or mask the original error.
    void reader.cancel().catch(() => {});
    if (error instanceof TypeError) throw new SyntaxError("JSON deve utilizar UTF-8 válido.");
    throw error;
  } finally {
    reader.releaseLock();
  }
}
