import { test, expect } from "@playwright/test";

const aIdeas = async (page) => {
  await page.goto("/");
  await page.getByRole("button", { name: /demo con datos de ejemplo/i }).click();
  await expect(page.getByText(/Estás viendo/)).toBeVisible();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Ideas/ }).click();
  await page.getByRole("group", { name: "Recap, ideas o plan" }).getByRole("button", { name: /Ideas/ }).click();
};

test("la Renta: pide lo que falta, estima con la escala de Madrid y compara conjunta", async ({ page }) => {
  await aIdeas(page);
  const tarjeta = page.getByRole("button", { name: /Tu Renta \d{4}/ });
  await expect(tarjeta).toContainText("Ponle tu sueldo bruto");
  await tarjeta.click();
  const panel = page.getByRole("dialog", { name: /Tu Renta \d{4}/ });
  await expect(panel.getByRole("tab", { name: "Qué necesito" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByText("Ya lo tengo")).toBeVisible();
  await expect(panel.getByLabel("Dónde vives")).toHaveValue("madrid");
  await panel.getByLabel("Sueldo bruto anual").fill("30.000");
  await panel.getByLabel("Seguridad Social").fill("1905");
  await panel.getByLabel("Retenciones de IRPF").fill("4500");
  await panel.getByRole("button", { name: "Ver la estimación" }).click();
  await expect(panel.getByRole("tab", { name: "Estimación" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByTestId("renta-resultado")).toHaveText(/Te devuelven unos|Te sale a pagar unos/);
  await expect(panel.getByText(/escala y los mínimos de la Comunidad de Madrid/)).toBeVisible();
  await expect(panel.getByText("De dónde sale")).toBeVisible();

  // En pareja, «Calcula las dos» enseña las dos modalidades y cuál conviene.
  await panel.getByRole("tab", { name: "Qué necesito" }).click();
  await panel.getByLabel(/Vivo en pareja/).check();
  await panel.getByRole("group", { name: "Modalidad" }).getByRole("button", { name: "Calcula las dos" }).click();
  await panel.getByLabel("Bruto de tu pareja").fill("0");
  await panel.getByRole("tab", { name: "Estimación" }).click();
  await expect(panel.getByText("Conjunta · mejor")).toBeVisible();

  // Se guarda en el dispositivo: al volver, la tarjeta ya da el resultado.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(tarjeta).toContainText(/Te devuelven|Te sale a pagar/);
  await page.reload();
  await page.getByRole("navigation", { name: "Secciones" }).filter({ visible: true }).getByRole("button", { name: /Ideas/ }).click();
  await page.getByRole("group", { name: "Recap, ideas o plan" }).getByRole("button", { name: /Ideas/ }).click();
  await expect(page.getByRole("button", { name: /Tu Renta \d{4}/ })).toContainText(/Te devuelven|Te sale a pagar/);
});

test("el buscador abre la Renta", async ({ page }) => {
  await aIdeas(page);
  await page.getByRole("button", { name: "Buscar en todo" }).click();
  await page.getByRole("combobox").fill("irpf");
  await page.getByRole("option", { name: /Tu Renta/ }).click();
  await expect(page.getByRole("dialog", { name: /Tu Renta \d{4}/ })).toBeVisible();
});
