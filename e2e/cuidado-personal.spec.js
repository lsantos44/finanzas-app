import { test, expect } from "@playwright/test";

// Datos inventados. La categoría nueva se estrena: lo que estaba en «Otros» pasa solo; lo que
// tenías en otra categoría se propone y lo decides tú.
test("Cuidado personal: traslado automático de «Otros» y propuesta para lo demás", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    const m = (id, concept, category) => ({ id, date: `2026-11-0${id}T12:00:00.000Z`, concept, pattern: concept, amount: -20, category, confirmed: true });
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m(1, "BARBERIA DEL BARRIO", "Otros"), m(2, "PELUQUERIA DE PRUEBA", "Ocio"), m(3, "SUPER DE PRUEBA", "Supermercado")] }));
  });
  await page.goto("/");
  await expect(page.getByText("Nueva categoría: Cuidado personal")).toBeVisible();
  await expect(page.getByText(/Un movimiento que tienes en otra categoría parece de aquí: PELUQUERIA DE PRUEBA/)).toBeVisible();
  const cats = () => page.evaluate(() => Object.fromEntries(JSON.parse(localStorage.getItem("finz:movs:v1")).movs.map((x) => [x.concept, x.category])));
  await expect.poll(cats).toMatchObject({ "BARBERIA DEL BARRIO": "Cuidado personal", "PELUQUERIA DE PRUEBA": "Ocio", "SUPER DE PRUEBA": "Supermercado" });
  await page.getByRole("button", { name: "Moverlos a Cuidado personal" }).click();
  await expect.poll(cats).toMatchObject({ "PELUQUERIA DE PRUEBA": "Cuidado personal" });
  await expect(page.getByText("Nueva categoría: Cuidado personal")).toHaveCount(0);
  // Solo una vez: al volver a abrir, no se propone otra vez.
  await page.reload();
  await expect(page.getByRole("heading", { name: /Resumen/ }).first()).toBeVisible();
  await expect(page.getByText("Nueva categoría: Cuidado personal")).toHaveCount(0);
});
