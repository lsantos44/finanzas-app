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
