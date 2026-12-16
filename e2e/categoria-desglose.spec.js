import { test, expect } from "@playwright/test";

// Datos inventados. Al entrar en una categoría, el desglose por comercio debe sumar lo mismo que
// la categoría en el anillo de fuera: las devoluciones restan en los dos sitios.
test("el desglose de una categoría cuadra con su total, devoluciones incluidas", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
    const d = hoy.toISOString();
    const mov = (id, concept, amount, category) => ({ id, date: d, concept, pattern: concept, amount, category, confirmed: true });
    const movs = [
      mov(1, "AEROLINEA EJEMPLO", -300, "Viajes"),
      mov(2, "AEROLINEA EJEMPLO", -200, "Viajes"),
      mov(3, "AEROLINEA EJEMPLO", 100, "Viajes"), // devolución del mismo comercio
      mov(4, "HOTEL EJEMPLO", -150, "Viajes"),
      mov(5, "DEVOLUCION AGENCIA EJEMPLO", 50, "Viajes"), // devolución sin compra en el periodo
      mov(6, "NOMINA EJEMPLO", 2000, "Nómina"),
    ];
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs }));
  });
  await page.goto("/");
  const tarjeta = page.locator("div.rounded-2xl").filter({ has: page.getByRole("heading", { name: "Gasto por categoría" }) });
  const viajes = tarjeta.getByRole("button", { name: /Viajes/ }).first();
  await expect(viajes).toContainText("500");
  await viajes.click();
  await expect(tarjeta.getByText("Ver movimientos de Viajes")).toBeVisible();
  // Centro del anillo: el mismo total que fuera.
  await expect(tarjeta.locator("span.text-lg")).toHaveText(/^500\s?€$/);
  await expect(tarjeta.getByRole("button", { name: /AEROLINEA EJEMPLO/ })).toContainText("400");
  await expect(tarjeta.getByRole("button", { name: /HOTEL EJEMPLO/ })).toContainText("150");
  await expect(tarjeta.getByRole("button", { name: /DEVOLUCION AGENCIA EJEMPLO/ })).toContainText(/[-−]50/);
});
