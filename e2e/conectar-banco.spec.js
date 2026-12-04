import { test, expect } from "@playwright/test";

// Datos inventados. Con el servidor ya listo (por ejemplo, una persona invitada), conectar el
// banco es: elegirlo → ir → volver → elegir cuentas. Nada de URL, token ni país a mano.
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };

test("conectar el banco por el camino corto y elegir cuentas al volver", async ({ page, baseURL }) => {
  const pedidas = [];
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    pedidas.push(url.pathname);
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/bank/aspsps") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ aspsps: [{ name: "BBVA", country: "ES" }, { name: "Banco de Pruebas Rural", country: "ES" }, { name: "Santander", country: "ES" }] }) });
    if (url.pathname === "/bank/aspsp") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ name: "BBVA", psu_types: ["personal", "business"] }) });
    // El «banco»: vuelve a la app con la sesión y el código que pidió.
    if (url.pathname === "/bank/auth") return route.fulfill({ status: 302, headers: { location: `${baseURL}/?bank_session=sesion-1&n=${url.searchParams.get("nonce")}` } });
    if (url.pathname === "/bank/accounts") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ accounts: [{ uid: "u1", name: "Cuenta nómina", iban: "ES00 0000 0000 0000 1111" }, { uid: "u2", name: "Cuenta ahorro", iban: "ES00 0000 0000 0000 2222" }] }) });
    if (url.pathname === "/bank/transactions") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [{ bankId: "t1", date: "2026-11-28", amount: -23.4, concept: "PANADERIA DE PRUEBA", currency: "EUR" }] }) });
    if (url.pathname === "/bank/balance") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ balances: [{ amount: 1500, currency: "EUR" }] }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", connections: [], pending: null, auto: false }));
  }, WORKER);
  await page.goto("/");
  await page.getByRole("button", { name: /Conectar tu banco/ }).click();
  await expect(page.getByRole("dialog", { name: /Conectar tu banco/ })).toBeVisible();
  await page.getByLabel("Buscar banco").fill("bbv");
  await page.getByRole("button", { name: "BBVA" }).click();
  await expect(page.getByText("¿De quién son las cuentas?")).toBeVisible();
  await page.getByRole("button", { name: "Ir a BBVA" }).click();
  // De vuelta: elegir cuentas, sin pasar por Ajustes.
  await expect(page.getByRole("dialog", { name: /BBVA conectado/ })).toBeVisible();
  await expect(page.getByText("Tienes 2 cuentas. ¿Cuáles quieres seguir?")).toBeVisible();
  await page.getByText("Cuenta nómina").click();
  await page.getByRole("button", { name: "Seguir esta cuenta" }).click();
  await expect.poll(() => pedidas.includes("/bank/transactions")).toBe(true);
  // Antes de ir al banco, la app registró su código en el servidor.
  expect(pedidas.indexOf("/bank/inicio")).toBeGreaterThan(-1);
  expect(pedidas.indexOf("/bank/inicio")).toBeLessThan(pedidas.indexOf("/bank/auth"));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:bank:v1")).connections[0])).toMatchObject({ aspsp: "BBVA", sessionId: "sesion-1", accountUid: "u1" });
  await page.getByRole("button", { name: "Ver mis movimientos" }).click();
  await expect(page.getByRole("button", { name: /Banco sincronizado/ })).toBeVisible();
  await expect(page.getByText(/^1 movimiento ·/)).toBeVisible();
});

test("si el banco no comparte cuentas, se dice y se puede reintentar (no se queda en la portada sin más)", async ({ page, baseURL }) => {
  let cuentas = [];
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/bank/aspsps") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ aspsps: [{ name: "BBVA", country: "ES" }] }) });
    if (url.pathname === "/bank/aspsp") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ name: "BBVA", psu_types: ["personal"] }) });
    if (url.pathname === "/bank/auth") return route.fulfill({ status: 302, headers: { location: `${baseURL}/?bank_session=sesion-2&n=${url.searchParams.get("nonce")}` } });
    if (url.pathname === "/bank/accounts") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ accounts: cuentas }) });
    if (url.pathname === "/bank/transactions") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: cuentas.length ? [{ bankId: "t9", date: "2026-11-28", amount: -12, concept: "FRUTERIA DE PRUEBA", currency: "EUR" }] : [] }) });
    if (url.pathname === "/bank/balance") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ balances: [] }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", connections: [], pending: null, auto: false }));
  }, WORKER);
  await page.goto("/");
  await page.getByRole("button", { name: /Conectar tu banco/ }).click();
  await page.getByRole("button", { name: "BBVA" }).click();
  await page.getByRole("button", { name: "Ir a BBVA" }).click();
  const dlg = page.getByRole("dialog", { name: /BBVA conectado/ });
  await expect(dlg.getByText(/no ha compartido ninguna cuenta/)).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Ver mis movimientos" })).toHaveCount(0);
  await dlg.getByRole("button", { name: "Cerrar" }).last().click();
  // En la portada se ve qué pasa.
  await expect(page.getByText(/BBVA está conectado, pero aún no ha llegado ningún movimiento/)).toBeVisible();
  await page.getByRole("button", { name: "Ver qué pasa y reintentar" }).click();
  cuentas = [{ uid: "u9", name: "Cuenta", iban: "ES00 0000 0000 0000 9999" }];
  await dlg.getByRole("button", { name: "Reintentar" }).click();
  await dlg.getByRole("button", { name: "Ver mis movimientos" }).click();
  await expect(page.getByText(/^1 movimiento ·/)).toBeVisible();
});
