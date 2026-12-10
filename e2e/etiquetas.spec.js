import { test, expect } from "@playwright/test";

// Datos inventados. Etiquetar un movimiento suelto etiqueta solo ese; desde la cabecera del
// comercio, a todos los suyos.
test("etiquetar un movimiento no arrastra a los demás del mismo comercio", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    const m = (id) => ({ id, date: `2026-11-0${id}T12:00:00.000Z`, concept: "GASOLINERA DE PRUEBA", pattern: "GASOLINERA DE PRUEBA", amount: -30 - id, category: "Combustible", confirmed: true });
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m(1), m(2), m(3)] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], budgets: {}, reducible: [], aiOn: false, ai: {}, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {},
      groups: [{ id: "g1", name: "Viaje de prueba", emoji: "🧳", color: "#0ea5e9", keywords: [], movementIds: [], excludedIds: [] }] }));
  });
  const etiquetados = () => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1")).groups[0].movementIds.slice().sort());
  await page.goto("/");
  await page.getByRole("button", { name: /Clasif/ }).first().click();
  await page.getByRole("button", { name: /GASOLINERA DE PRUEBA/ }).first().click();
  const botones = page.getByRole("button", { name: /Etiquetar/ });
  await expect(botones).toHaveCount(4); // cabecera del comercio + sus 3 movimientos

  // Uno suelto: solo ese.
  await botones.nth(2).click();
  await expect(page.getByText("Solo este movimiento")).toBeVisible();
  await page.getByRole("checkbox", { name: /Viaje de prueba/ }).check();
  await expect.poll(etiquetados).toHaveLength(1);
  await page.locator(".fixed.inset-0").first().click({ position: { x: 5, y: 5 } });

  // Quitarlo de ese no toca a nada más.
  await page.getByRole("button", { name: /1 etiqueta/ }).first().click();
  await page.getByRole("checkbox", { name: /Viaje de prueba/ }).uncheck();
  await expect.poll(etiquetados).toHaveLength(0);
  await page.locator(".fixed.inset-0").first().click({ position: { x: 5, y: 5 } });

  // Desde la cabecera del comercio: a los tres.
  await botones.first().click();
  await expect(page.getByText("Se aplica a los 3 movimientos de este comercio")).toBeVisible();
  await page.getByRole("checkbox", { name: /Viaje de prueba/ }).check();
  await expect.poll(etiquetados).toEqual([1, 2, 3]);
});
