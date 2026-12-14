import { test, expect } from "@playwright/test";

// Llave por dispositivo, aviso de accesos nuevos y retirada. Servidor simulado, datos inventados.
const WORKER = "https://backend-de-prueba.example";
const CONTRASENA = "contrasena-del-servidor-de-prueba-1234";
const LLAVE_DISP = "d1.llave-del-dispositivo-de-prueba-0000000000000";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "X-Finz-Acceso", "content-type": "application/json" };
const ahora = Date.now();
const ESTE = { id: "aaaa000000000001", tipo: "dispositivo", nombre: "Mac · Chrome", pais: "ES", ciudad: "Madrid", creado: ahora - 86400000, ultimo: ahora, revocado: false, actual: true };
const MOVIL = { id: "aaaa000000000002", tipo: "dispositivo", nombre: "iPhone · app instalada", pais: "ES", ciudad: "Madrid", creado: ahora - 2 * 86400000, ultimo: ahora - 3600000, revocado: false, actual: false };
const EXTRANO = { id: "cbbbbbbbbbbbbbbb", tipo: "contrasena", nombre: "Programa (curl)", pais: "RU", ciudad: "Moscow", creado: ahora - 600000, ultimo: ahora - 600000, revocado: false, actual: false };

async function servidor(page, estado) {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const auth = req.headers().authorization || "";
    estado.llamadas.push(`${req.method()} ${url.pathname} ${auth.slice(7, 12)}`);
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/version") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ version: "2026-12-14", rasgos: ["ia-compartida", "dispositivos"] }) });
    if (url.pathname === "/dispositivos/alta") {
      if (auth !== "Bearer " + CONTRASENA) return route.fulfill({ status: 401, headers: cors, body: "{}" });
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: ESTE.id, token: LLAVE_DISP, llave: estado.llave }) });
    }
    if (url.pathname === "/dispositivos/llave") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ llave: estado.llave }) });
    if (url.pathname === "/accesos" && req.method() === "DELETE") { estado.retirados.push(url.searchParams.get("id")); return route.fulfill({ status: 200, headers: cors, body: "{\"ok\":true}" }); }
    if (url.pathname === "/accesos") {
      if (estado.motivo) return route.fulfill({ status: 401, headers: { ...cors, "X-Finz-Acceso": estado.motivo }, body: "{\"error\":\"No autorizado\"}" });
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ accesos: estado.accesos }) });
    }
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
}
async function preparar(page, { token = CONTRASENA } = {}) {
  await page.addInitScript(({ w, t }) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: t, connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:sync:v1", JSON.stringify({ auto: false, version: 3 }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "FRUTERIA INVENTADA", pattern: "FRUTERIA INVENTADA", amount: -40, category: "Supermercado", confirmed: true }] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: true, ai: { provider: "openai_compat", baseUrl: w + "/v1", model: "modelo/prueba", apiKey: t }, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {} }));
  }, { w: WORKER, t: token });
}
const nuevoEstado = () => ({ llamadas: [], retirados: [], accesos: [ESTE, MOVIL], motivo: null, llave: "a".repeat(43) });
const todoElAlmacen = (page) => page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return JSON.stringify(o); });

test("el dispositivo cambia la contraseña por su propia llave y no la deja en claro en ningún sitio", async ({ page }) => {
  const estado = nuevoEstado();
  await servidor(page, estado);
  await preparar(page);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:bank:v1")).token)).toBe(LLAVE_DISP);
  // La IA que usaba la contraseña ahora usa la llave.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1")).ai.apiKey)).toBe(LLAVE_DISP);
  expect(await todoElAlmacen(page)).not.toContain(CONTRASENA);
  expect(await page.evaluate(() => !!JSON.parse(localStorage.getItem("finz:maestra:v1")).c)).toBe(true);

  // El enlace de acceso sigue saliendo: la contraseña se recupera con la llave que da el servidor.
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Tus datos y sincronización/ }).click();
  await page.getByText("Tu acceso en otros dispositivos").scrollIntoViewIfNeeded();
  await page.getByPlaceholder("Una frase que recuerdes").fill("una clave larga de prueba");
  await expect.poll(() => estado.llamadas.some((l) => l.startsWith("GET /dispositivos/llave d1.ll"))).toBe(true);
  await expect(page.getByRole("button", { name: /Copiar enlace/ }).first()).toBeEnabled();
});

test("primera vez no avisa de lo de siempre; si entra algo nuevo, avisa y se puede retirar", async ({ page }) => {
  const estado = nuevoEstado();
  await servidor(page, estado);
  await preparar(page, { token: LLAVE_DISP });
  await page.goto("/");
  await expect.poll(() => estado.llamadas.filter((l) => l.startsWith("GET /accesos")).length, { timeout: 10000 }).toBeGreaterThan(0);
  await expect(page.getByText(/acceso nuevo|Nuevo acceso/)).toHaveCount(0);

  estado.accesos = [ESTE, MOVIL, EXTRANO];
  await page.reload();
  const aviso = page.getByRole("alert").filter({ hasText: "Nuevo acceso a tu servidor" });
  await expect(aviso).toBeVisible({ timeout: 10000 });
  await expect(aviso).toContainText("Programa (curl)");
  await expect(aviso).toContainText("Moscow");
  await aviso.getByRole("button", { name: "No lo reconozco" }).click();
  // Ajustes, con la lista de accesos.
  await expect(page.getByText("Accesos a tu servidor")).toBeVisible();
  await expect(page.getByText("este dispositivo", { exact: true })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Retirar iPhone · app instalada" }).click();
  await expect.poll(() => estado.retirados).toEqual([MOVIL.id]);
  await expect(page.getByText(/retirado\. Si crees que alguien tiene tu contraseña/)).toBeVisible();
});

test("«Soy yo» quita el aviso y no vuelve a salir", async ({ page }) => {
  const estado = nuevoEstado();
  await servidor(page, estado);
  await preparar(page, { token: LLAVE_DISP });
  await page.goto("/");
  await expect.poll(() => estado.llamadas.filter((l) => l.startsWith("GET /accesos")).length, { timeout: 10000 }).toBeGreaterThan(0);
  estado.accesos = [ESTE, MOVIL, { ...MOVIL, id: "aaaa000000000003", nombre: "iPad · Safari" }];
  await page.reload();
  const aviso = page.getByRole("alert").filter({ hasText: "Nuevo acceso a tu servidor" });
  await aviso.getByRole("button", { name: "Soy yo" }).click();
  await expect(aviso).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(4500);
  await expect(page.getByText("Nuevo acceso a tu servidor")).toHaveCount(0);
});

test("si a este dispositivo lo retiran desde otro, se borra lo que tiene de la app", async ({ page }) => {
  const estado = nuevoEstado();
  estado.motivo = "retirado";
  await servidor(page, estado);
  await preparar(page, { token: LLAVE_DISP });
  await page.goto("/");
  await expect(page.getByText(/Este dispositivo se retiró desde otro/)).toBeVisible({ timeout: 10000 });
  expect(await todoElAlmacen(page)).not.toContain("FRUTERIA");
  expect(await page.evaluate(() => localStorage.getItem("finz:bank:v1"))).toBe(null);
});

test("si la contraseña del servidor cambió, se pide entrar con la nueva sin borrar nada", async ({ page }) => {
  const estado = nuevoEstado();
  estado.motivo = "caducado";
  await servidor(page, estado);
  await preparar(page, { token: LLAVE_DISP });
  await page.goto("/");
  await expect(page.getByText("La contraseña de tu servidor ha cambiado.")).toBeVisible({ timeout: 10000 });
  expect(await page.evaluate(() => localStorage.getItem("finz:movs:v1"))).toContain("FRUTERIA");
});
