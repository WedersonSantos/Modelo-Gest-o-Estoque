import { test, expect } from "@playwright/test";

test("limites HTTP protegem autenticação e comandos sem impedir cadastro legítimo", async ({ request, page, baseURL }) => {
  const headers = { Origin: baseURL!, "Content-Type": "application/json" };
  for (const path of ["/api/auth/login", "/api/auth/register"]) {
    const response = await request.post(path, { headers, data: JSON.stringify({ padding: "x".repeat(9_000) }) });
    expect(response.status()).toBe(413);
  }
  const crossSite = await request.post("/api/auth/register", { headers: { ...headers, Origin: "https://outro.example" }, data: {} });
  expect(crossSite.status()).toBe(403);
  const anonymous = await request.post("/api/commands", { headers, data: { command: "createCategory", payload: { name: "Proibido" } } });
  expect(anonymous.status()).toBe(401);
  const malformed = await request.post("/api/auth/login", { headers, data: '{"email":' });
  expect(malformed.status()).toBe(400);

  // Chrome treats loopback as trustworthy for Secure cookies; the standalone
  // HTTP request fixture does not. Authenticate and exercise the session in-browser.
  await page.goto("/cadastro");
  await page.getByLabel("Nome do restaurante").fill("Teste de segurança");
  await page.getByLabel("Seu nome").fill("Responsável");
  await page.getByLabel("E-mail", { exact: true }).fill(`security-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Senha", { exact: true }).fill("TesteSeguro123");
  await page.getByRole("button", { name: "Criar restaurante", exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  const excessive = await page.evaluate(async () => (await fetch("/api/commands", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: "createCategory", payload: { name: "x".repeat(2_100_001) } }) })).status);
  expect(excessive).toBe(413);
  const valid = await page.evaluate(async () => (await fetch("/api/commands", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: "createCategory", payload: { name: "Categoria válida" } }) })).status);
  expect(valid).toBe(200);
});
