import { test, expect } from "@playwright/test";

const demo = async (page) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Ver una demo con datos de ejemplo/ }).click();
  await expect(page.getByText(/Estás viendo/)).toBeVisible();
};

test("la lupa busca en todo el historial y abre los movimientos del comercio", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demo(page);
  await page.getByRole("button", { name: "Buscar en todo" }).click();
  const dlg = page.getByRole("dialog", { name: "Buscar" });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("combobox").fill("mercadona");
  const lista = dlg.getByRole("listbox", { name: "Resultados" });
  await expect(lista.getByRole("option", { name: /MERCADONA/ }).first()).toBeVisible();
  await expect(lista.getByRole("option", { name: /Ver los \d+ movimientos/ })).toBeVisible();
  await lista.getByRole("option", { name: /MERCADONA/ }).first().click();
  await expect(dlg).toBeHidden();
  const panel = page.getByRole("dialog", { name: /Movimientos de/ });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/MERCADONA/).first()).toBeVisible();
});

test("en el ordenador se abre con Ctrl K, se navega con el teclado y lleva a pestañas", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await demo(page);
  await page.keyboard.press("Control+k");
  const dlg = page.getByRole("dialog", { name: "Buscar" });
  await expect(dlg).toBeVisible();
  await page.keyboard.type("renta");
  await expect(dlg.getByRole("option", { name: /Ideas/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();

  // «/» también la abre; un importe busca movimientos por su valor.
  await page.keyboard.press("/");
  await expect(dlg).toBeVisible();
  await page.keyboard.type("inversiones");
  const destino = dlg.getByRole("option", { name: /^Inversiones Pestaña/ });
  await expect(destino).toBeVisible();
  await destino.click();
  await expect(dlg).toBeHidden();
});

test("con el modo privacidad los importes del buscador quedan tapados", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await demo(page);
  await page.getByRole("button", { name: "Ocultar importes" }).click();
  await page.getByRole("button", { name: "Buscar en todo" }).click();
  const dlg = page.getByRole("dialog", { name: "Buscar" });
  await dlg.getByRole("combobox").fill("mercadona");
  await expect(dlg.getByRole("option").first()).toBeVisible();
  const texto = await dlg.innerText();
  expect(texto).toContain("••••");
  expect(texto).not.toMatch(/\d+,\d{2}\s?€/);
});
