import { test, expect } from "@playwright/test";

// Importes visibles en pantalla (texto con «€» y cifras), sin contar lo oculto.
const importesVisibles = (page) => page.evaluate(() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const out = new Set();
  while (w.nextNode()) {
    const n = w.currentNode;
    if (!/\d[\d.]*(,\d+)?\s?€/.test(n.data)) continue;
    const e = n.parentElement; const r = e.getBoundingClientRect();
    // Recharts mide el texto en un span fuera de la página (top: -20000px): no se ve.
    if (r.width && r.height && getComputedStyle(e).visibility !== "hidden" && r.left < innerWidth && r.bottom + scrollY > 0) out.add(n.data);
  }
  return [...out];
});

test("el modo privacidad tapa los importes en todas las pestañas y se recuerda", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Ver una demo con datos de ejemplo/ }).click();
  await expect(page.getByText(/Estás viendo/)).toBeVisible();
  expect((await importesVisibles(page)).length).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Ocultar importes" }).click();
  await expect(page.getByRole("button", { name: "Mostrar importes" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("••••\u00a0€").first()).toBeVisible();
  const pestanas = page.getByRole("navigation", { name: "Secciones" }).getByRole("button");
  const n = await pestanas.count();
  for (let i = 0; i < n; i++) {
    await pestanas.nth(i).click();
    await page.waitForTimeout(400);
    expect(await importesVisibles(page), `pestaña ${i}`).toEqual([]);
  }

  // Se recuerda en este dispositivo.
  await page.reload();
  await expect(page.getByRole("button", { name: "Mostrar importes" })).toBeVisible();
  await expect(page.getByText("••••\u00a0€").first()).toBeVisible();
  expect(await importesVisibles(page)).toEqual([]);

  await page.getByRole("button", { name: "Mostrar importes" }).click();
  await expect.poll(async () => (await importesVisibles(page)).length).toBeGreaterThan(0);
  await expect(page.getByText("••••\u00a0€")).toHaveCount(0);
});

test("el modo privacidad difumina comercios, conceptos y activos", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Ver una demo con datos de ejemplo/ }).click();
  await page.getByRole("button", { name: "Ocultar importes" }).click();
  const difuminado = (loc) => loc.evaluate((e) => getComputedStyle(e).filter);
  // Desglose de una categoría: los comercios.
  const tarjeta = page.locator("div.rounded-2xl").filter({ has: page.getByRole("heading", { name: "Gasto por categoría" }) });
  await tarjeta.getByRole("button").filter({ hasText: "Supermercado" }).first().click();
  await expect(tarjeta.getByText(/Ver movimientos de Supermercado/)).toBeVisible();
  const comercio = tarjeta.locator(".privado-texto").first();
  expect(await difuminado(comercio)).toContain("blur");
  // La lista de movimientos: título y conceptos.
  await tarjeta.getByRole("button").filter({ hasText: "€" }).first().click();
  const lista = page.getByRole("dialog").last();
  await expect(lista.locator("h2.privado-texto")).toBeVisible();
  expect(await difuminado(lista.locator("h2"))).toContain("blur");
  await page.keyboard.press("Escape");
  // Activos: nombre y tipo (alquilado, vivienda…).
  await page.getByRole("navigation", { name: "Secciones" }).getByRole("button").filter({ hasText: "Activos" }).click();
  const ficha = page.locator("button[aria-expanded]").filter({ has: page.locator(".privado-texto") }).first();
  const nombres = ficha.locator(".privado-texto");
  await expect(nombres).toHaveCount(2);
  expect(await difuminado(nombres.first())).toContain("blur");
  // Al quitarlo, se leen otra vez.
  await page.getByRole("button", { name: "Mostrar importes" }).click();
  expect(await difuminado(nombres.first())).toBe("none");
});
