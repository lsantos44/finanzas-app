import { test, expect } from "@playwright/test";

// Datos inventados. Un plan de pensiones se sigue aparte: su valor con el valor liquidativo de
// cada día, sin entrar en la cartera ni en el cierre del día.
const WORKER = "https://backend-de-prueba.example";
const dias = (n) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(2026, 10, 24) - (n - 1 - i) * 86400000); return d.toISOString().slice(0, 10); });
const serie = (n, a, b) => dias(n).map((f, i) => [f, +(a + ((b - a) * i) / (n - 1)).toFixed(4)]);

async function preparar(page, posiciones) {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/version") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ version: "2026-11-26", rasgos: ["inversiones", "inversiones-intradia"] }) });
    if (url.pathname === "/inversiones/buscar") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ resultados: [{ simbolo: "0PPLAN.F", nombre: "Plan de prueba PP", tipo: "MUTUALFUND", puntos: 200 }] }) });
    if (url.pathname === "/inversiones/precios") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({
      series: { "0PPLAN.F": serie(300, 10, 12), "0PFONDO.F": serie(300, 90, 100) },
      meta: { "0PPLAN.F": { divisa: "EUR", extra: { dgs: "N0001", error: "Finect: Finect respondió 403" } }, "0PFONDO.F": { divisa: "EUR" } } }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(({ w, posiciones }) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true }] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: false, ai: {}, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {},
      inversiones: { posiciones, aportacion: null } }));
  }, { w: WORKER, posiciones });
}

test("el plan de pensiones se sigue aparte, con su ganancia desde que es tuyo", async ({ page }) => {
  const d0 = dias(300)[0];
  await preparar(page, [
    { id: "fondo", nombre: "Fondo normal", entidad: "Banco", tipo: "fondo", simbolo: "0PFONDO.F", participaciones: 10, coste: 900, alta: "2026-11-24" },
    { id: "plan", nombre: "Plan de prueba PP", entidad: "Banco", tipo: "fondo", simbolo: "0PPLAN.F", valorAlta: 10000, coste: 10000, alta: d0, compra: d0, jubilacion: true },
  ]);
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  // Plegado, como las plataformas: el total y lo ganado desde que es tuyo.
  // 1.000 participaciones × 12 € = 12.000 €, +2.000 € (+20 %).
  const cabecera = page.getByRole("button", { name: /Plan de pensiones/ });
  await expect(cabecera).toHaveAttribute("aria-expanded", "false");
  await expect(cabecera).toContainText(/12\.000\s?€/);
  await expect(cabecera).toContainText(/\+2\.000,00\s?€ \(\+20,00 %\)/);
  await expect(page.getByLabel("Evolución de Plan de prueba PP")).toHaveCount(0);
  await cabecera.click();
  await expect(page.getByLabel("Evolución de Plan de prueba PP")).toBeVisible();
  await expect(page.getByText("No suma en tu cartera ni en el cierre del día", { exact: false })).toBeVisible();
  // Si las fuentes extra del servidor fallan, se dice por qué.
  await expect(page.getByText("No he podido leer el último valor en quefondos o Finect: Finect: Finect respondió 403")).toBeVisible();
  // La cartera solo tiene el fondo: 10 × 100 = 1.000 €.
  await expect(page.getByRole("combobox", { name: "Producto" }).locator("option")).toHaveText(["Productos: todos", "Fondo normal"]);
});

test("se añade desde «Añadir» como plan de pensiones, con su valor del día que pasó a ser tuyo", async ({ page }) => {
  await preparar(page, [{ id: "fondo", nombre: "Fondo normal", entidad: "Banco", tipo: "fondo", simbolo: "0PFONDO.F", participaciones: 10, coste: 900, alta: "2026-11-24" }]);
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await page.getByRole("button", { name: "Añadir", exact: true }).click();
  await page.getByRole("button", { name: /Un plan de pensiones/ }).click();
  await page.getByLabel("Buscar producto").fill("Plan de prueba");
  await page.getByRole("dialog").getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByRole("button", { name: /Plan de prueba PP/ }).click();
  await page.getByLabel("Valor ese día en euros").fill("10.000");
  await page.getByLabel("Desde cuándo es tuyo").fill(dias(300)[0]);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("button", { name: /Plan de pensiones/ })).toBeVisible();
  const plan = () => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1")).inversiones?.posiciones?.find((p) => p.jubilacion) || null);
  await expect.poll(plan).not.toBeNull();
  expect(await plan()).toMatchObject({ simbolo: "0PPLAN.F", valorAlta: 10000, coste: 10000, jubilacion: true });
});

test("plan tuyo desde antes de los precios que hay: pide las participaciones y, con ellas, vale lo que dice el banco", async ({ page }) => {
  await preparar(page, [{ id: "fondo", nombre: "Fondo normal", entidad: "Banco", tipo: "fondo", simbolo: "0PFONDO.F", participaciones: 10, coste: 900, alta: "2026-11-24" }, { id: "pv", nombre: "Plan antiguo PP", entidad: "Banco", tipo: "fondo", simbolo: "0PPLAN.F", valorAlta: 5000, coste: 5000, alta: "2016-01-04", compra: "2016-01-04", jubilacion: true }]);
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await page.getByRole("button", { name: /Plan de pensiones/ }).click();
  await expect(page.getByText("Necesito tus participaciones", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Poner participaciones" }).click();
  await page.getByRole("button", { name: "Sé el número de participaciones" }).click();
  await page.getByPlaceholder("Nº de acciones o participaciones").fill("1000");
  await page.getByRole("button", { name: "Guardar" }).click();
  // 1.000 participaciones × 12 € (último valor) = 12.000 €; lo que valía al empezar sigue siendo 5.000 €.
  await expect(page.getByText("Necesito tus participaciones", { exact: false })).toHaveCount(0);
  await expect(page.getByText(/12\.000\s?€/).first()).toBeVisible();
  await expect(page.getByText(/5\.000\s?€/).first()).toBeVisible();
});
