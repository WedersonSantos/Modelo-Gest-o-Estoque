import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { AUTH_BODY_LIMIT } from "@/shared/lib/request-body";

const auth = vi.hoisted(() => ({ assertSameOrigin: vi.fn(), login: vi.fn(), register: vi.fn() }));
vi.mock("@/shared/lib/auth", () => auth);
beforeEach(() => vi.resetAllMocks());

describe.each([["login", loginRoute, auth.login, 200], ["cadastro", registerRoute, auth.register, 201]] as const)("limite na rota de %s", (_name, route, operation, successStatus) => {
  it("rejeita corpo excessivo antes de autenticar ou criar uma conta", async () => {
    const response = await route(new Request("https://mesa.example", { method: "POST", body: JSON.stringify({ padding: "x".repeat(AUTH_BODY_LIMIT) }) }));
    expect(response.status).toBe(413);
    expect(operation).not.toHaveBeenCalled();
  });
  it("mantém o payload e a resposta legítimos", async () => {
    const payload = { email: "teste@example.test", password: "SenhaTeste123" };
    const response = await route(new Request("https://mesa.example", { method: "POST", body: JSON.stringify(payload) }));
    expect(response.status).toBe(successStatus);
    expect(operation).toHaveBeenCalledWith(payload);
    expect(auth.assertSameOrigin).toHaveBeenCalledOnce();
  });
});
