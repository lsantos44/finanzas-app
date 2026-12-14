import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

// Datos inventados.
const CSV = ["Fecha;Concepto;Importe", "02/11/2026;COMPRA TARJ. SUPER EJEMPLO;-40,10", "03/11/2026;NOMINA EMPRESA EJEMPLO;1.500,00", "05/11/2026;COMPRA TARJ. TIENDA EJEMPLO;-12,30"].join("\n");
const CLAVE = "una frase de prueba larga";

async function conDatos(page) {
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "extracto.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await page.getByRole("button", { name: "Importar", exact: true }).click();
  await expect(page.getByText("Tu puesta en marcha")).toBeVisible();
}
async function abrirAvanzado(page) {
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Avanzado/ }).click();
}

test("la copia sale cifrada, no se lee sin la clave y se restaura con ella", async ({ page, browser }) => {
  await conDatos(page);
  await abrirAvanzado(page);
  await page.getByRole("button", { name: "Exportar copia" }).click();
  const exportar = page.getByRole("button", { name: "Exportar cifrada" });
  // Clave corta o que no coincide: no deja exportar.
  await page.getByLabel(/Clave de la copia/).fill("corta");
  await expect(exportar).toBeDisabled();
  await page.getByLabel(/Clave de la copia/).fill(CLAVE);
  await page.getByLabel("Repítela").fill(CLAVE + "x");
  await expect(page.getByText("No coinciden.")).toBeVisible();
  await expect(exportar).toBeDisabled();
  await page.getByLabel("Repítela").fill(CLAVE);
  const descarga = page.waitForEvent("download");
  await exportar.click();
  const d = await descarga;
  expect(d.suggestedFilename()).toMatch(/^finanzas-copia-\d{4}-\d{2}-\d{2}-cifrada\.json$/);
  const texto = await readFile(await d.path(), "utf8");
  // Nada legible: ni conceptos ni importes.
  expect(texto).not.toContain("EJEMPLO");
  expect(texto).not.toContain("1500");
  const archivo = JSON.parse(texto);
  expect(archivo.cifrado.v).toBe(1);
  expect(archivo.movs).toBeUndefined();

  // En un navegador limpio, la copia pide la clave.
  const limpio = await browser.newContext({ baseURL: new URL(page.url()).origin });
  page = await limpio.newPage();
  await page.goto("/");
  await expect(page.getByText(/Tus finanzas, claras|Primero, instálala/).first()).toBeVisible();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "copia.json", mimeType: "application/json", buffer: Buffer.from(texto, "utf8") });
  await expect(page.getByRole("dialog", { name: "Copia cifrada" })).toBeVisible();
  await page.getByLabel("Clave de la copia").fill("no es la buena clave");
  await page.getByRole("button", { name: "Abrir copia" }).click();
  await expect(page.getByText("Esa no es la clave de esta copia.")).toBeVisible();
  await page.getByLabel("Clave de la copia").fill(CLAVE);
  await page.getByRole("button", { name: "Abrir copia" }).click();
  await expect(page.getByRole("dialog", { name: "Copia cifrada" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:movs:v1") || "{\"movs\":[]}").movs.length)).toBe(3);
  await limpio.close();
});

test("exportar sin cifrar es posible, pero avisa", async ({ page }) => {
  await conDatos(page);
  await abrirAvanzado(page);
  await page.getByRole("button", { name: "Exportar copia" }).click();
  await page.getByRole("button", { name: "Exportar sin cifrar…" }).click();
  await expect(page.getByText(/legibles para cualquiera/)).toBeVisible();
  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar sin cifrar" }).click();
  const d = await descarga;
  expect(d.suggestedFilename()).toMatch(/^finanzas-copia-\d{4}-\d{2}-\d{2}\.json$/);
  const archivo = JSON.parse(await readFile(await d.path(), "utf8"));
  expect(archivo.movs.movs.length).toBe(3);
});

test("cancelar la clave no restaura nada", async ({ page }) => {
  await conDatos(page);
  await abrirAvanzado(page);
  await page.getByRole("button", { name: "Exportar copia" }).click();
  await page.getByLabel(/Clave de la copia/).fill(CLAVE);
  await page.getByLabel("Repítela").fill(CLAVE);
  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar cifrada" }).click();
  const texto = await readFile(await (await descarga).path(), "utf8");
  await page.locator('input[accept=".json,application/json"]').setInputFiles({ name: "copia.json", mimeType: "application/json", buffer: Buffer.from(texto, "utf8") });
  await page.getByRole("dialog", { name: "Copia cifrada" }).getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("Importación cancelada.")).toBeVisible();
});
