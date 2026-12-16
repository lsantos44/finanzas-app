import { test, expect } from "@playwright/test";

// Datos inventados: una categoría con cientos de comercios distintos (como Restauración en dos
// años). Antes los huecos entre porciones se comían la vuelta entera y el anillo no se veía.
test("una categoría con cientos de comercios sigue dibujando su anillo", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
    const movs = Array.from({ length: 300 }, (_, i) => {
      const concept = `BAR EJEMPLO ${i + 1}`;
      return { id: i + 1, date: hoy.toISOString(), concept, pattern: concept, amount: -(10 + (i % 7)), category: "Restauración", confirmed: true };
    });
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs }));
  });
  await page.goto("/");
  const tarjeta = page.locator("div.rounded-2xl").filter({ has: page.getByRole("heading", { name: "Gasto por categoría" }) });
  await tarjeta.getByRole("button", { name: /Restauración/ }).first().click();
  await expect(tarjeta.getByText("Ver movimientos de Restauración")).toBeVisible();
  // 39 comercios + «Otros 261 comercios», todos con tamaño de verdad.
  const porciones = tarjeta.locator(".recharts-pie-sector path");
  await expect(porciones).toHaveCount(40);
  // El anillo entra animado desde cero: se espera a que acabe.
  await expect.poll(() => porciones.evaluateAll((ps) => ps.filter((p) => { const b = p.getBBox(); return b.width > 1 && b.height > 1; }).length)).toBe(40);
  // La lista sigue con todos; la porción agrupada abre exactamente sus movimientos.
  await expect(tarjeta.getByRole("button", { name: /BAR EJEMPLO \d+/ })).toHaveCount(300);
  await porciones.last().dispatchEvent("click"); // el centro de un arco cae en el hueco del anillo
  await expect(page.getByText("Otros 261 comercios")).toBeVisible();
});
