import { test, expect } from "@playwright/test";

test("Activos: filtrar por tipo cambia la lista y las cifras, y se recuerda", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  const secciones = page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true });
  await secciones.getByRole("button", { name: /Activos/ }).click();
  const filas = page.locator("button[data-activo]");
  await expect(filas.first()).toBeVisible(); // la pestaña se carga aparte: hay que esperarla
  const todos = await filas.count();
  expect(todos).toBeGreaterThan(1);
  await page.getByRole("group", { name: "Filtrar activos" }).getByRole("button", { name: /Vehículos/ }).click();
  await expect(filas).toHaveCount(1);
  await page.reload();
  await secciones.getByRole("button", { name: /Activos/ }).click();
  await expect(filas).toHaveCount(1);
  await page.getByRole("group", { name: "Filtrar activos" }).getByRole("button", { name: "Todos" }).click();
  await expect(filas).toHaveCount(todos);
});

test("Activos: el detalle de ingresos/gastos no desplaza la página de lado", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Activos/ }).click();
  await page.locator("button[data-activo]").first().click();
  await page.getByRole("button", { name: /^Gastos\s/ }).first().click();
  const panel = page.getByRole("dialog", { name: /Movimientos de/ });
  await expect(panel).toBeVisible();
  // La página de detrás queda bloqueada y nada sobresale de lado, ni durante la animación.
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  for (let i = 0; i < 3; i++) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(120);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  // Debajo sigue la ficha del activo; al cerrarla, la página vuelve a moverse.
  const ficha = page.getByRole("dialog", { name: /Ficha de/ });
  await expect(ficha).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ficha).toBeHidden();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
});

test("dividir un movimiento entre dos categorías", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Activos/ }).click();
  await page.locator("button[data-activo]").first().click();
  await page.getByRole("button", { name: /^Gastos\s/ }).first().click();
  const panel = page.getByRole("dialog", { name: /Movimientos de/ });
  await panel.getByRole("button", { name: "Dividir movimiento" }).first().click();
  await panel.getByRole("button", { name: "Guardar división" }).click();
  await expect(panel.getByText("dividido").first()).toBeVisible();
});

test("Activos: ponerle a uno el nombre de otro los junta", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Activos/ }).click();
  const filas = page.locator("button[data-activo]");
  await expect(filas.first()).toBeVisible();
  const antes = await filas.count();
  // Nombre de un activo que ya existe.
  await filas.first().click();
  await page.getByRole("button", { name: "Editar" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Editar activo" });
  const destino = await dlg.getByPlaceholder("Coche, Casa, Segunda residencia…").inputValue();
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("dialog", { name: /Ficha de/ }).getByRole("button", { name: "Volver" }).click();
  // Uno nuevo (el garaje alquilado) y luego se junta con él.
  await page.getByRole("button", { name: "Nuevo" }).first().click();
  const nuevo = page.getByRole("dialog", { name: "Nuevo activo" });
  await nuevo.getByPlaceholder("Coche, Casa, Segunda residencia…").fill("Garaje prueba");
  await nuevo.getByRole("button", { name: "Guardar" }).click();
  await expect(filas).toHaveCount(antes + 1);
  await filas.filter({ hasText: "Garaje prueba" }).click();
  await page.getByRole("button", { name: "Editar" }).first().click();
  await dlg.getByPlaceholder("Coche, Casa, Segunda residencia…").fill(destino.toUpperCase());
  page.once("dialog", (d) => d.accept());
  await dlg.getByRole("button", { name: "Guardar" }).click();
  await expect(filas).toHaveCount(antes);
  await expect(filas.filter({ hasText: "Garaje prueba" })).toHaveCount(0);
});

test("Activos: dos con el mismo nombre se juntan solos", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Activos/ }).click();
  const filas = page.locator("button[data-activo]");
  await expect(filas.first()).toBeVisible();
  const antes = await filas.count();
  await page.getByRole("button", { name: "Nuevo" }).first().click();
  const nuevo = page.getByRole("dialog", { name: "Nuevo activo" });
  await nuevo.getByPlaceholder("Coche, Casa, Segunda residencia…").fill("Plaza repetida");
  await nuevo.getByRole("button", { name: "Guardar" }).click();
  await page.getByRole("button", { name: "Nuevo" }).first().click();
  await nuevo.getByPlaceholder("Coche, Casa, Segunda residencia…").fill("plaza repetida");
  await nuevo.getByRole("button", { name: "Guardar" }).click();
  await expect(filas).toHaveCount(antes + 1);
  await expect(filas.filter({ hasText: /plaza repetida/i })).toHaveCount(1);
});

test("los movimientos se pueden ordenar por fecha además de por importe", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Activos/ }).click();
  await page.locator("button[data-activo]").first().click();
  await page.getByRole("button", { name: /^Gastos\s/ }).first().click();
  const panel = page.getByRole("dialog", { name: /Movimientos de/ });
  const fechas = async () => (await panel.locator("text=/^\\d{2}\\/\\d{2}\\/\\d{4}/").allTextContents()).map((t) => { const [d, m, y] = t.slice(0, 10).split("/"); return `${y}${m}${d}`; });
  const orden = panel.getByRole("group", { name: "Ordenar movimientos" });
  await expect(orden).toBeVisible();
  await orden.getByRole("button", { name: "Fecha" }).click();
  const f = await fechas();
  expect(f.length).toBeGreaterThan(1);
  expect(f).toEqual([...f].sort().reverse());
});
