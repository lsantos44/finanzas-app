import { test, expect } from "@playwright/test";

// Datos inventados. OpenRouter no da el saldo con una clave normal (403 en /credits) pero sí el
// gasto de la clave (/key): se pone el saldo una vez y se descuenta con lo gastado.
test("saldo de OpenRouter: se pone una vez y se descuenta con el gasto real", async ({ page }) => {
  let usado = 0.04;
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
  await page.route("https://openrouter.ai/api/v1/**", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith("/credits")) return route.fulfill({ status: 403, headers: cors, body: JSON.stringify({ error: { message: "management key required" } }) });
    if (p.endsWith("/key")) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: { usage: usado, usage_daily: 0.012, usage_weekly: 0.03, usage_monthly: usado, limit: null, limit_remaining: null } }) });
    return route.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("p")) return; sessionStorage.setItem("p", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "X", pattern: "X", amount: -40, category: "Supermercado", confirmed: true }] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: true, ai: { provider: "openai_compat", baseUrl: " openrouter.ai/api/v1 ", model: "x", apiKey: "sk-or-prueba" }, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {} }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Inteligencia artificial/ }).click();
  await expect(page.getByText("Disponible en OpenRouter")).toBeVisible();
  await expect(page.getByText("0,012 $")).toBeVisible(); // gastado hoy
  await page.getByLabel("Saldo actual en dólares").fill("9,96");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("9,96 $", { exact: true })).toBeVisible();
  // Se gastan 3 céntimos más y se vuelve a leer: 9,93 $.
  usado = 0.07;
  await page.getByRole("button", { name: "Actualizar saldo" }).click();
  await expect(page.getByText("9,93 $", { exact: true })).toBeVisible();
  await expect(page.getByText(/estimado desde tu dato/)).toBeVisible();
  // Y en el título de la sección, para verlo sin abrirla.
  await expect(page.getByText(/activada · 9,93 \$ en OpenRouter/)).toBeVisible();
});

// Datos inventados. Las tareas automáticas van con un modelo económico, que se puede cambiar.
test("modelo para tareas automáticas: económico por defecto y se puede cambiar", async ({ page }) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
  await page.route("https://openrouter.ai/api/v1/**", (route) => route.fulfill({ status: route.request().method() === "OPTIONS" ? 204 : 404, headers: cors, body: "{}" }));
  await page.addInitScript(() => {
    if (sessionStorage.getItem("p")) return; sessionStorage.setItem("p", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "X", pattern: "X", amount: -40, category: "Supermercado", confirmed: true }] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: true, ai: { provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", model: "caro/asistente", apiKey: "sk-or-prueba" }, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {} }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Inteligencia artificial/ }).click();
  const sel = page.getByLabel("Modelo para tareas automáticas");
  await expect(sel).toHaveValue("anthropic/claude-haiku-5.5");
  await expect(sel.locator("option:checked")).toHaveText(/Claude Haiku 5\.5 \(recomendado\)/);
  await sel.selectOption("");
  const guardado = () => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1")).ai.modeloAuto);
  await expect.poll(guardado).toBe("");
  await sel.selectOption("openai/gpt-6-luna");
  await expect.poll(guardado).toBe("openai/gpt-6-luna");
});
