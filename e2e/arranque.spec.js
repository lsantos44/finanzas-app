import { test, expect } from "@playwright/test";

test("si el programa no carga, se explica y se ofrece recargar en vez de dejar la pantalla en blanco", async ({ page }) => {
  await page.route(/\/assets\/index-.*\.js$/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  await expect(page.getByText("La app no ha podido arrancar")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: "Recargar la app" })).toBeVisible();
  await expect(page.getByText(/No se pudo cargar/)).toBeVisible();
});

test("si la app arranca, el vigía no aparece", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(13000);
  await expect(page.getByText("La app no ha podido arrancar")).toHaveCount(0);
});

test("al abrir, si hay una versión nueva, se actualiza sola (una vez)", async ({ page }) => {
  await page.route("**/version.txt", (r) => r.fulfill({ status: 200, contentType: "text/plain", body: "01/01/2099, 10:00" }));
  const recargas = [];
  page.on("request", (q) => { if (q.isNavigationRequest() && /[?&]actualizar=/.test(q.url())) recargas.push(q.url()); });
  await page.goto("/");
  await expect.poll(() => recargas.length).toBe(1);
  // Tras recargar, la dirección queda limpia; como la «nueva» sigue sin llegar, no insiste: avisa.
  await expect(page.getByText("Tus finanzas, claras")).toBeVisible();
  await expect.poll(() => page.url()).not.toContain("actualizar");
  await expect(page.getByText("Hay una versión nueva de la app.")).toBeVisible();
  expect(recargas).toHaveLength(1);
});

test("si estás a mitad de algo, no recarga: avisa", async ({ page }) => {
  let sello = null;
  await page.route("**/version.txt", async (r) => {
    if (!sello) return r.continue();
    await r.fulfill({ status: 200, contentType: "text/plain", body: sello });
  });
  const recargas = [];
  page.on("request", (q) => { if (q.isNavigationRequest() && /[?&]actualizar=/.test(q.url())) recargas.push(q.url()); });
  await page.goto("/");
  await expect(page.getByText("Tus finanzas, claras")).toBeVisible();
  await page.mouse.click(5, 5); // ya estás usando la app
  sello = "01/01/2099, 10:00";
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("Hay una versión nueva de la app.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actualizar" })).toBeVisible();
  expect(recargas).toHaveLength(0);
});

