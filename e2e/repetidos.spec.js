import { test, expect } from "@playwright/test";

// Datos inventados: la misma cuenta bajada con dos conexiones del banco (uid distinto en cada
// una y sin referencia fija). Al abrir, los repetidos van solos a la papelera, con aviso.
const base = [["SUPER EJEMPLO", -23.4, 3], ["CAFETERIA EJEMPLO", -2.1, 4], ["NOMINA EJEMPLO", 1500, 5], ["GASOLINERA EJEMPLO", -50, 7]];
const deSesion = (uid, desde) => base.map(([c, a, d], i) => ({ id: desde + i, date: `2026-11-0${d}T12:00:00.000Z`, concept: c, pattern: c, amount: a, category: null, confirmed: false, bankId: `h:${uid}:${i}`, accountUid: uid, file: "Banco Ejemplo" }));

test("los movimientos repetidos al reconectar el banco van solos a la papelera", async ({ page }) => {
  await page.addInitScript((movs) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs }));
  }, [...deSesion("aaaa1111", 1), ...deSesion("bbbb2222", 100)]);
  await page.goto("/");
  await expect(page.getByText(/He quitado 4 movimientos repetidos/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:movs:v1")).movs.filter((m) => m.omit).length)).toBe(4);
  await page.getByRole("button", { name: "Vale" }).click();
  await expect(page.getByText(/He quitado 4 movimientos repetidos/)).toBeHidden();
});
