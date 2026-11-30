import { test, expect } from "@playwright/test";

// Datos inventados. Al abrir: sincronización automática con un banco lento y, a la vez, una
// versión nueva publicada. La app no debe recargarse a mitad (cortaba la petición y la conexión
// quedaba marcada con «Error al sincronizar con el banco»).
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };

async function preparar(page, { banco }) {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/bank/transactions") return banco(route);
    if (url.pathname === "/store/inbox") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [] }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", auto: true, pending: null,
      connections: [{ id: "c1", aspsp: "Banco Ejemplo", sessionId: "s1", accountUid: "a1", lastNewest: "2026-11-20" }] }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true }] }));
  }, WORKER);
}
const conexion = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("finz:bank:v1")));

test("con el banco sincronizando al abrir, la actualización espera a que termine", async ({ page }) => {
  let respondido = 0;
  await preparar(page, { banco: async (route) => { await new Promise((ok) => setTimeout(ok, 3000)); respondido = Date.now(); await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [{ bankId: "b1", date: "2026-11-25", amount: -12.5, concept: "FARMACIA", currency: "EUR" }] }) }).catch(() => {}); } });
  await page.route("**/version.txt", (r) => r.fulfill({ status: 200, contentType: "text/plain", body: "01/01/2099, 10:00" }));
  let recarga = 0;
  page.on("request", (q) => { if (q.isNavigationRequest() && /[?&]actualizar=/.test(q.url()) && !recarga) recarga = Date.now(); });
  await page.goto("/");
  await expect.poll(() => recarga, { timeout: 20000 }).toBeGreaterThan(0);
  expect(respondido).toBeGreaterThan(0);
  expect(recarga).toBeGreaterThanOrEqual(respondido); // no se recargó antes de que el banco contestara
  const b = await conexion(page);
  expect(b.connections[0].lastError ?? null).toBeNull();
});

test("si la red falla al sincronizar, no se marca el banco como fallido ni se bloquea el reintento", async ({ page }) => {
  await preparar(page, { banco: (route) => route.abort("failed") });
  await page.goto("/");
  await expect(page.getByText("Sin conexión con tu servidor.")).toBeVisible();
  const b = await conexion(page);
  expect(b.connections[0].lastError ?? null).toBeNull();
  expect(b.lastAuto ?? null).toBeNull();
  await expect(page.getByText("Error al sincronizar con el banco")).toHaveCount(0);
});

test("tras un fallo, al abrir se reintenta enseguida (sin esperar 12 h) y el saldo dice de cuándo es", async ({ page }) => {
  let pedidas = 0;
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/bank/transactions") { pedidas++; return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [{ bankId: "b9", date: "2026-11-29", amount: -10, concept: "PANADERIA", currency: "EUR" }] }) }); }
    if (url.pathname === "/bank/balance") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ balances: [{ amount: 1234.56, currency: "EUR" }] }) });
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [] }) });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    const hace = (h) => Date.now() - h * 3600000;
    // Último intento automático hace 1 h, que falló por un corte (lo que dejaban las versiones anteriores).
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", auto: true, pending: null, lastAuto: hace(1), lastTry: hace(1),
      connections: [{ id: "c1", aspsp: "Banco Ejemplo", sessionId: "s1", accountUid: "a1", lastNewest: "2026-11-20", lastSync: hace(30), lastError: "Load failed", lastErrorAt: hace(1), balance: 999, balanceRead: hace(30) }] }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true }] }));
  }, WORKER);
  await page.goto("/");
  await expect.poll(() => pedidas).toBe(1);
  await expect(page.getByText(/Banco sincronizado/)).toBeVisible();
  await expect(page.getByText(/1\.235\s?€/).first()).toBeVisible();
  await expect(page.getByText(/Del banco, hoy \d{2}:\d{2}/)).toBeVisible();
});

test("si el banco falla de verdad, la cabecera dice por qué", async ({ page }) => {
  await preparar(page, { banco: (route) => route.fulfill({ status: 502, headers: cors, body: JSON.stringify({ error: "Enable Banking: error interno" }) }) });
  await page.goto("/");
  await expect(page.getByText(/No se pudo sincronizar: fallo del banco o de tu servidor/)).toBeVisible();
});
