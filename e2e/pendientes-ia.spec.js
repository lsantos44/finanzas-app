import { test, expect } from "@playwright/test";

test("si los pendientes son transferencias, se explica por qué la IA no los sugiere (sin error)", async ({ page }) => {
  let llamadasIA = 0;
  await page.route("https://ia.example/**", (r) => { llamadasIA++; return r.abort("failed"); });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [
      { id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true },
      { id: 2, date: "2026-11-04T12:00:00.000Z", concept: "TRANSFERENCIA A ANA PEREZ", pattern: "TRANSFERENCIA A ANA PEREZ", amount: -50, category: "Otros", confirmed: false },
    ] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: true,
      ai: { provider: "openai_compat", baseUrl: "https://ia.example/v1", model: "m", apiKey: "k" }, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {} }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Movimientos por clasificar" }).click();
  await expect(page.getByText(/Queda 1 transferencia u operación sin comercio/)).toBeVisible();
  await expect(page.getByText(/no ha funcionado/)).toHaveCount(0);
  expect(llamadasIA).toBe(0);
});

// Datos inventados. Lo que la IA ya sugirió no se vuelve a pagar en la siguiente sesión.
test("las sugerencias de la IA se reutilizan: al volver a abrir la app no se vuelven a pedir", async ({ page }) => {
  let llamadasIA = 0;
  await page.route("https://ia.example/**", (r) => {
    llamadasIA++;
    return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
      body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ "TIENDA DE PRUEBA": "Compras" }) } }] }) });
  });
  await page.addInitScript(() => {
    if (localStorage.getItem("finz:movs:v1")) return;
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [
      { id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true },
      { id: 2, date: "2026-11-04T12:00:00.000Z", concept: "TIENDA DE PRUEBA", pattern: "TIENDA DE PRUEBA", amount: -25, category: "Otros", confirmed: false },
    ] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: true,
      ai: { provider: "openai_compat", baseUrl: "https://ia.example/v1", model: "m", apiKey: "k" }, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {} }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Movimientos por clasificar" }).click();
  await expect(page.getByText(/1 de 1 comercios reconocidos/)).toBeVisible();
  expect(llamadasIA).toBe(1);
  // Nueva sesión (como al cerrar y abrir la app, o tras sincronizar el banco): la misma sugerencia, sin pagar otra vez.
  await page.reload();
  await page.getByRole("button", { name: "Movimientos por clasificar" }).click();
  await expect(page.getByText(/1 de 1 comercios reconocidos/)).toBeVisible();
  expect(llamadasIA).toBe(1);
});
