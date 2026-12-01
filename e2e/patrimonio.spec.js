import { test, expect } from "@playwright/test";

// Datos inventados: un piso de 200.000 € con una hipoteca de 180.000 € a 300 cuotas de 800 €.
const HOY = new Date().toISOString().slice(0, 10);

async function preparar(page, { conPrestamo }) {
  await page.addInitScript(([hoy, conPrestamo]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    const movs = [];
    for (let i = 1; i <= 6; i++) {
      const d = new Date(); d.setMonth(d.getMonth() - i); d.setDate(2);
      movs.push({ id: i, date: d.toISOString(), concept: "CUOTA PRESTAMO PRUEBA", pattern: "CUOTA PRESTAMO PRUEBA", amount: -800, category: "Hipoteca y préstamos", confirmed: true });
    }
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs }));
    const piso = { id: "a1", name: "Piso de prueba", emoji: "🏠", categories: [], value: 200000, uso: "vivienda",
      ...(conPrestamo ? { prestamo: { capital: 180000, cuota: 800, plazo: 300, pagadas: 36, ref: hoy } } : {}) };
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [piso], groups: [], budgets: {}, reducible: [], aiOn: false }));
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: "", token: "", connections: [{ id: "bc0", aspsp: "Banco Prueba", balance: 12000, balanceRead: Date.now() }], pending: null, auto: false }));
  }, [HOY, conPrestamo]);
}

test("Resumen: patrimonio con hipoteca, entre la evolución del gasto y el gasto por activo", async ({ page }) => {
  await preparar(page, { conPrestamo: true });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tu patrimonio" })).toBeVisible();
  // Orden: Evolución del gasto → Tu patrimonio → Gasto por activo
  const ys = await Promise.all(["Evolución del gasto", "Tu patrimonio", "Gasto por activo"].map(async (t) => (await page.getByRole("heading", { name: t }).boundingBox()).y));
  expect(ys[0]).toBeLessThan(ys[1]);
  expect(ys[1]).toBeLessThan(ys[2]);
  await expect(page.getByRole("heading", { name: /Hipoteca · Piso de prueba/ })).toBeVisible();
  await expect(page.getByText("cuota 36 de 300")).toBeVisible();
  await expect(page.getByText(/Tipo implícito/)).toBeVisible();
  await expect(page.getByText(/son intereses/)).toBeVisible();
  await expect(page.getByText(/Último cargo en tu banco/)).toBeVisible();
  await page.getByText("¿Y si amortizas?").click();
  await expect(page.getByText("Reduciendo plazo")).toBeVisible();
  await expect(page.getByText(/terminas .* antes/)).toBeVisible();
  await expect(page.getByText("Deudas", { exact: true })).toBeVisible();
  if (process.env.CAPTURAS) await page.getByRole("heading", { name: "Tu patrimonio" }).scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${process.env.CAPTURAS}/patrimonio-${test.info().project.name}.png`, fullPage: false }));
});

test("Activos: añadir la hipoteca en la ficha con vista previa del tipo", async ({ page }) => {
  await preparar(page, { conPrestamo: false });
  await page.goto("/");
  await expect(page.getByText(/¿Tienes hipoteca o un préstamo\?/)).toBeVisible();
  await page.locator('nav[aria-label="Secciones"]:visible').getByRole("button", { name: /Activos/ }).click();
  await page.getByRole("button", { name: "Editar Piso de prueba" }).click();
  await page.getByText("Préstamo o hipoteca").click();
  await page.getByLabel("Lo que pediste").fill("180000");
  await page.getByLabel("Cuota mensual").fill("800");
  await page.getByLabel("Cuotas en total").fill("300");
  await page.getByLabel("Cuotas pagadas").fill("36");
  await expect(page.getByText(/Tipo de interés que sale/)).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1")).assets[0].prestamo || null)).toMatchObject({ capital: 180000, cuota: 800, plazo: 300, pagadas: 36 });
});

test("un enlace con datos de un activo: se revisa, se aplica y la ficha enseña sus gráficas", async ({ page }) => {
  await preparar(page, { conPrestamo: false });
  const datos = { nombre: "piso de prueba", valor: 260000, compra: { precio: 200000 }, prestamo: { capital: 180000, cuota: 800, plazo: 300, pagadas: 36, tin: 2.6, ref: HOY } };
  await page.goto("/#activo=" + Buffer.from(JSON.stringify(datos)).toString("base64url"));
  await expect(page.getByRole("heading", { name: "Datos para un activo" })).toBeVisible();
  await expect(page.getByLabel("¿En qué activo?")).toHaveValue("a1");
  await expect(page.getByText(/2,6 % fijo/)).toBeVisible();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1")).assets[0])).toMatchObject({ name: "Piso de prueba", value: 260000, compra: { precio: 200000 }, prestamo: { tin: 2.6, pagadas: 36 } });
  await expect(page.getByText("Revalorización")).toBeVisible();
  await expect(page.getByText("De tu bolsillo")).toBeVisible();
  await expect(page.getByRole("img", { name: /Valor del inmueble, deuda/ })).toBeVisible();
  await page.getByRole("tab", { name: "Tu cuota, año a año" }).click();
  await expect(page.getByRole("img", { name: /Intereses y capital pagados/ })).toBeVisible();
  if (process.env.CAPTURAS) await page.getByText("Revalorización").scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${process.env.CAPTURAS}/inmueble-${test.info().project.name}.png` }));
});
