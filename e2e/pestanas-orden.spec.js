import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("p")) return; sessionStorage.setItem("p", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true }] }));
  });
});

test("mantener pulsada una pestaña y arrastrarla la cambia de sitio (como en el iPhone)", async ({ page }) => {
  await page.goto("/");
  const nav = page.locator('nav[aria-label="Secciones"]:visible');
  const botones = nav.getByRole("button");
  const primero = await botones.first().innerText();
  const activos = nav.getByRole("button", { name: /Activos/ });
  const a = await activos.boundingBox(), r = await botones.first().boundingBox();
  // Pulsación larga sobre «Activos» y arrastre hasta el primer hueco.
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await expect(page.getByRole("button", { name: "Listo" })).toBeVisible();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(botones.first()).toContainText("Activos");
  await expect(botones.nth(1)).toContainText(primero.trim());
  await page.getByRole("button", { name: "Listo" }).click();
  // Se guarda y, fuera del modo ordenar, tocar una pestaña la abre.
  const orden = await page.evaluate(() => JSON.parse(localStorage.getItem("finz:tabs-orden")));
  expect(orden[0]).toBe("activos");
  await page.reload();
  await expect(page.locator('nav[aria-label="Secciones"]:visible').getByRole("button").first()).toContainText("Activos");
});

test("una pulsación normal no entra a ordenar", async ({ page }) => {
  await page.goto("/");
  const nav = page.locator('nav[aria-label="Secciones"]:visible');
  await nav.getByRole("button", { name: /Clasif/ }).click();
  await expect(page.getByRole("button", { name: "Listo" })).toHaveCount(0);
  await expect(page.locator(".finz-tiembla")).toHaveCount(0);
});

test("en Ajustes se ordenan con flechas y se vuelve al orden de siempre", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Avanzado/ }).click();
  await page.getByRole("button", { name: "Bajar Resumen" }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:tabs-orden") || "[]")[1])).toBe("resumen");
  await page.getByRole("button", { name: "Volver al orden de siempre" }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:tabs-orden") || "[]")[0])).toBe("resumen");
});
