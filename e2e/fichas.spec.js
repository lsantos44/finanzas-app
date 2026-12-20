import { test, expect } from "@playwright/test";

const aActivos = async (page) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await expect(page.getByText(/Estás viendo/)).toBeVisible();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Activos/ }).click();
  await expect(page.locator("button[data-activo]").first()).toBeVisible();
};
const abrir = async (page, nombre) => {
  await page.locator("button[data-activo]").filter({ hasText: nombre }).click();
  const ficha = page.getByRole("dialog", { name: `Ficha de ${nombre}` });
  await expect(ficha).toBeVisible();
  return ficha;
};

test("la ficha del coche: completar datos da el coste real por mes y por km", async ({ page }) => {
  await aActivos(page);
  const ficha = await abrir(page, "Coche");
  await expect(ficha.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  await expect(ficha.getByText("Próximos vencimientos")).toBeVisible();
  await expect(ficha.getByText("Seguro del coche")).toBeVisible(); // sale del recibo del año pasado
  await ficha.getByRole("button", { name: /Completa la ficha/ }).click();
  const dlg = page.getByRole("dialog", { name: "Completa la ficha" });
  await dlg.getByLabel(/Cuánto vale hoy/).fill("9000");
  await dlg.getByLabel("Precio de compra (€)").fill("18000");
  await dlg.getByLabel("Cuándo lo compraste").fill("2021-06");
  await dlg.getByLabel("Km al año").fill("12000");
  await dlg.getByRole("button", { name: "Guardar" }).click();
  await expect(dlg).toBeHidden();
  await expect(ficha.getByText("Te cuesta de verdad")).toBeVisible();
  await expect(ficha.getByText("Pérdida de valor", { exact: true })).toBeVisible();
  await expect(ficha.getByText("por kilómetro")).toBeVisible();
  await expect(ficha.getByText("Lo que vale")).toBeVisible();
  await ficha.getByRole("button", { name: "Comparar" }).click();
  await ficha.getByLabel("Precio del coche nuevo").fill("25000");
  await expect(ficha.getByText(/Cambiarlo te (costaría|ahorraría)/)).toBeVisible();
  // Escape cierra la ficha y se ve la lista con el valor puesto.
  await page.keyboard.press("Escape");
  await expect(ficha).toBeHidden();
  await expect(page.locator("button[data-activo]").filter({ hasText: "Coche" })).toContainText("9.000");
});

test("un piso en alquiler: lo que te deja, el contrato, la renta y el aviso en la tarjeta", async ({ page }) => {
  await aActivos(page);
  await page.getByRole("button", { name: "Nuevo" }).first().click();
  const nuevo = page.getByRole("dialog", { name: "Nuevo activo" });
  await nuevo.getByPlaceholder("Coche, Casa, Segunda residencia…").fill("Piso prueba");
  await nuevo.getByRole("radio", { name: /En alquiler/ }).or(nuevo.getByRole("button", { name: /En alquiler/ })).first().click();
  await nuevo.getByText("Alquileres cobrados", { exact: true }).click();
  await nuevo.getByRole("button", { name: "Guardar" }).click();
  const ficha = await abrir(page, "Piso prueba");
  await expect(ficha.getByText("Lo que te deja")).toBeVisible();
  await expect(ficha.getByText("Alquiler cobrado")).toBeVisible();
  await expect(ficha.getByText("Último cobro")).toBeVisible();
  await ficha.getByRole("button", { name: /Completa la ficha/ }).click();
  const dlg = page.getByRole("dialog", { name: "Completa la ficha" });
  await expect(dlg.getByText("Ya lo sé por tus movimientos")).toBeVisible();
  await dlg.getByLabel(/Cuánto vale hoy/).fill("30000");
  await dlg.getByLabel("Renta (€/mes)").fill("95");
  await dlg.getByLabel("Fianza (€)").fill("190");
  await dlg.getByRole("button", { name: "Guardar" }).click();
  await expect(ficha.getByText("Fianza")).toBeVisible();
  await expect(ficha.getByText("Rent. bruta")).toBeVisible();
  // Pestaña Renta: cálculo con lo del año.
  await ficha.getByRole("tab", { name: "Renta" }).click();
  await expect(ficha.getByText(/Cálculo para la renta \d{4}/)).toBeVisible();
  await expect(ficha.getByText("Ingresos íntegros")).toBeVisible();
  // Aviso si no llega el alquiler: activarlo lo guarda.
  await ficha.getByRole("tab", { name: "Resumen" }).click();
  await ficha.getByRole("checkbox", { name: /Avísame si el alquiler no ha llegado/ }).check();
  await expect(ficha.getByRole("checkbox", { name: /Avísame si el alquiler no ha llegado el día \d+/ })).toBeChecked();
});

test("documentos: se añaden, se listan y se borran solo en este dispositivo", async ({ page }) => {
  await aActivos(page);
  const ficha = await abrir(page, "Casa");
  await ficha.getByRole("tab", { name: "Documentos" }).click();
  await ficha.getByLabel("Elegir documentos").setInputFiles({ name: "contrato.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%prueba\n") });
  await expect(ficha.getByText("contrato.pdf")).toBeVisible();
  await expect(ficha.getByText(/cifrados solo en este dispositivo/)).toBeVisible();
  // Lo guardado en IndexedDB no es el PDF en claro.
  const enClaro = await page.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open("finz-docs");
    r.onsuccess = () => { const g = r.result.transaction("docs").objectStore("docs").getAll(); g.onsuccess = () => { const d = g.result[0]; ok(new TextDecoder().decode(d.datos).includes("%PDF")); }; };
  }));
  expect(enClaro).toBe(false);
  page.once("dialog", (d) => d.accept());
  await ficha.getByRole("button", { name: "Borrar contrato.pdf" }).click();
  await expect(ficha.getByText("contrato.pdf")).toBeHidden();
});

test("el buscador abre la ficha del activo", async ({ page }) => {
  await aActivos(page);
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Resumen/ }).click();
  await page.getByRole("button", { name: "Buscar en todo" }).click();
  const b = page.getByRole("dialog", { name: "Buscar" });
  await b.getByRole("combobox").fill("coche");
  await b.getByRole("option", { name: /^🚗 Coche/ }).first().click();
  await expect(page.getByRole("dialog", { name: "Ficha de Coche" })).toBeVisible();
  await page.getByRole("dialog", { name: "Ficha de Coche" }).getByRole("button", { name: "Volver" }).click();
  await expect(page.getByRole("dialog", { name: "Ficha de Coche" })).toBeHidden();
  await expect(page.locator("button[data-activo]").first()).toBeVisible();
});
