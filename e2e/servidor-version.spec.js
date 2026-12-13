import { test, expect } from "@playwright/test";

// Datos inventados. «Tu servidor aún no sabe traer precios» solo si el servidor es de verdad viejo,
// no porque una vez no conteste o mientras llega la respuesta.
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
const AVISO = /Tu servidor aún no sabe traer precios/;

async function preparar(page, version) {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (new URL(req.url()).pathname === "/version") return version(route);
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true }] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: false, ai: {}, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {},
      inversiones: { posiciones: [{ id: "f", nombre: "Fondo de prueba", entidad: "Banco", tipo: "fondo", simbolo: "0PPRUEBA.F", participaciones: 10, coste: 900, alta: "2026-11-24" }], aportacion: null } }));
  }, WORKER);
}

test("si el servidor no contesta a /version, no se dice que sea viejo", async ({ page }) => {
  await preparar(page, (r) => r.fulfill({ status: 503, headers: cors, body: "{}" }));
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await expect(page.getByRole("button", { name: /Banco/ }).first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByText(AVISO)).toHaveCount(0);
});

test("si el servidor de verdad es viejo (sin /version), sí se avisa", async ({ page }) => {
  await preparar(page, (r) => r.fulfill({ status: 404, headers: cors, body: "Not found" }));
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await expect(page.getByText(AVISO)).toBeVisible();
});
