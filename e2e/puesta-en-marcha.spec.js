import { test, expect } from "@playwright/test";

const CSV = ["Fecha;Concepto;Importe", "02/11/2026;COMPRA TARJ. MERCADONA;-40,10", "03/11/2026;NOMINA EMPRESA EJEMPLO;1.500,00", "05/11/2026;COMPRA TARJ. TIENDA RARA XYZ;-12,30"].join("\n");

test("en el iPhone, la portada pide instalar primero y lo explica en pantallas", async ({ page }, info) => {
  test.skip(info.project.name !== "movil", "solo en el móvil");
  await page.goto("/");
  await expect(page.getByText("Primero, instálala en tu móvil")).toBeVisible();
  await page.getByRole("button", { name: "Cómo se hace" }).click();
  await expect(page.getByText("Toca Compartir")).toBeVisible();
  await page.getByRole("button", { name: /Siguiente/ }).click();
  await expect(page.getByText("«Añadir a pantalla de inicio»")).toBeVisible();
  await page.getByRole("button", { name: /Siguiente/ }).click();
  await page.getByRole("button", { name: "Entendido" }).click();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page.getByText("Primero, instálala en tu móvil")).toHaveCount(0);
});

test("la demo tiene salida: «Empezar con mis datos» vuelve a la portada", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Ver una demo con datos de ejemplo/ }).click();
  await expect(page.getByText(/Estás viendo/)).toBeVisible();
  await expect(page.getByText("Tu puesta en marcha")).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Empezar con mis datos" }).click();
  await expect(page.getByText("Tus finanzas, claras")).toBeVisible();
});

test("puesta en marcha: progreso que avanza solo y se celebra", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "extracto.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await page.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(page.getByText("Tu puesta en marcha")).toBeVisible();
  await expect(page.getByText(/Trae tus movimientos/)).toBeVisible();
  // Hacer una copia completa ese paso, y se celebra.
  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: "Hacer una copia" }).click();
  await page.getByLabel(/Clave de la copia/).fill("una frase de prueba larga");
  await page.getByLabel("Repítela").fill("una frase de prueba larga");
  await page.getByRole("button", { name: "Exportar cifrada" }).click();
  await descarga;
  await expect(page.getByText(/¡Hecho! Pon tus datos a salvo/)).toBeVisible();
  // «Activarla» lleva directo a la IA en Ajustes.
  await page.getByRole("button", { name: "Activarla" }).click();
  await expect(page.getByLabel("Activar asistente y sugerencias con IA")).toBeVisible();
});
