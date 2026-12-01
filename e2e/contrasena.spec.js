import { test, expect } from "@playwright/test";

// Datos inventados. Una contraseña del servidor débil se avisa y se cambia por una aleatoria;
// el servidor (simulado) acepta la nueva y la app pasa a usarla.
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };

test("contraseña débil: se avisa, se genera una segura y la app pasa a usarla", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let valida = "corta";
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const tok = (req.headers().authorization || "").replace(/^Bearer /, "");
    if (url.pathname === "/version") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ version: "2026-12-03", rasgos: ["cambio-contrasena"] }) });
    if (tok !== valida) return route.fulfill({ status: 401, headers: cors, body: JSON.stringify({ error: "No autorizado" }) });
    if (url.pathname === "/store/status") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ rol: "dueno" }) });
    if (url.pathname === "/store") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ payload: { cfg: {}, movs: { v: 1, movs: [] } }, version: 3 }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "corta", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "COMPRA DE PRUEBA", pattern: "COMPRA DE PRUEBA", amount: -40, category: "Supermercado", confirmed: true }] }));
  }, WORKER);
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /^Banco/ }).click();
  await expect(page.getByText(/Contraseña del servidor débil \(5 caracteres\)/)).toBeVisible();
  await page.getByRole("button", { name: /Cambiarla/ }).click();
  const nueva = (await page.locator("p.font-mono").textContent()).trim();
  expect(nueva).toMatch(/^[A-Za-z0-9_-]{43}$/);
  // Aún no está en Cloudflare: lo dice.
  await page.getByRole("button", { name: /Ya está: comprobar/ }).click();
  await expect(page.getByText(/aún no acepta la nueva/)).toBeVisible();
  valida = nueva; // «Deploy» en Cloudflare
  await page.getByRole("button", { name: /Ya está: comprobar/ }).click();
  await expect(page.getByText(/este dispositivo ya usa la nueva/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:bank:v1")).token)).toBe(nueva);
});
