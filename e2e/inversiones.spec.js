import { test, expect } from "@playwright/test";

const WORKER = "https://backend-de-prueba.example";
const dias = (n) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(2026, 10, 24) - (n - 1 - i) * 86400000); return d.toISOString().slice(0, 10); });
const serie = (n, a, b) => dias(n).map((f, i) => [f, +(a + ((b - a) * i) / (n - 1)).toFixed(4)]);

async function preparar(page, { ia = false } = {}) {
  const peticiones = [];
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    peticiones.push(`${req.method()} ${url.pathname}`);
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/version") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ version: "2026-11-26", rasgos: ["inversiones", "inversiones-intradia"] }) });
    if (url.pathname === "/inversiones/resolver") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(url.searchParams.get("nombre") === "Fondo de bolsa" ? { simbolo: "0PBUENO.F", puntos: 21 } : { simbolo: "0PFONDO.F", puntos: 21 }) });
    if (url.pathname === "/inversiones/buscar") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ resultados: [{ simbolo: "0PFONDO.F", nombre: "Fondo de prueba", tipo: "MUTUALFUND" }] }) });
    if (url.pathname === "/inversiones/seguir") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ok: true }) });
    if (url.pathname === "/inversiones/precios") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({
      series: { "TEF.MC": serie(400, 3.0, 3.404), COHR: serie(400, 150, 196.24), "EURUSD=X": serie(400, 1.08, 1.0964), "0PFONDO.F": serie(400, 90, 100), "0PBUENO.F": serie(400, 40, 50), "LISTADO.MU": [["2026-11-24", 7]], "IWDA.AS": serie(400, 80, 100) },
      meta: { "TEF.MC": { divisa: "EUR" }, COHR: { divisa: "USD" }, "0PFONDO.F": { divisa: "EUR" }, "0PBUENO.F": { divisa: "EUR" }, "LISTADO.MU": { divisa: "EUR" }, "IWDA.AS": { divisa: "EUR" } } }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(({ w, ia }) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [
      { id: 1, date: "2026-11-03T12:00:00.000Z", concept: "MERCADONA", pattern: "MERCADONA", amount: -40, category: "Supermercado", confirmed: true },
      { id: 2, date: "2026-09-02T12:00:00.000Z", concept: "TRANSF A ROBO", pattern: "TRANSF A ROBO", amount: -300, category: "Ahorro e inversión", confirmed: true },
      { id: 3, date: "2026-10-02T12:00:00.000Z", concept: "TRANSF A ROBO", pattern: "TRANSF A ROBO", amount: -300, category: "Ahorro e inversión", confirmed: true },
    ] }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ v: 5, customRules: [], disabledRules: [], assets: [], groups: [], budgets: {}, reducible: [], aiOn: ia, ai: ia ? { provider: "openai", baseUrl: "https://ia-de-prueba.example/v1", model: "modelo", apiKey: "k" } : {}, aiProfiles: [], aiDetail: false, ruleStats: {}, materialidad: 10, assetMem: {},
      inversiones: { posiciones: [
        { id: "tef", nombre: "Telefónica", entidad: "Plan de empleados", tipo: "accion", simbolo: "TEF.MC", participaciones: 1000, coste: null, alta: "2026-11-24", compra: "2026-01-15" },
        { id: "cohr", nombre: "Coherent", entidad: "Bróker", tipo: "accion", simbolo: "COHR", participaciones: 5, coste: 1000, alta: "2026-11-24", compra: "2026-02-10" },
        { id: "fondo", nombre: "Fondo con ISIN", entidad: "Banco privado", tipo: "fondo", isin: "XX0000000009", valorAlta: 10000, coste: 9000, alta: "2026-11-24", compra: "2026-06-03" },
        { id: "robo", nombre: "Fondo de bolsa", entidad: "Roboadvisor", tipo: "fondo", simbolo: "LISTADO.MU", valorAlta: 2000, coste: 1800, alta: "2026-11-24", robo: true, pesoObjetivo: 100 },
      ], aportacion: null } }));
  }, { w: WORKER, ia });
  return peticiones;
}

test("la pestaña Inversiones valora, agrupa, resuelve ISIN y abre el detalle", async ({ page }) => {
  const peticiones = await preparar(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await expect(page.getByRole("heading", { name: "Qué explica tu resultado" })).toBeVisible();
  // ISIN → cotización, y se le pide al servidor que la siga.
  await expect.poll(() => peticiones.includes("GET /inversiones/resolver")).toBe(true);
  await expect.poll(() => peticiones.includes("POST /inversiones/seguir")).toBe(true);
  await expect(page.getByRole("button", { name: /^Plan de empleados/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Bróker/, expanded: false })).toBeVisible();
  // 3.404 + 894,93 + 10.000 + 2.000 ≈ 16.299 €
  await expect(page.getByText(/16\.29[89]\s?€/).first()).toBeVisible();
  // El listado de bolsa con un solo dato se cambia por la cotización con historial.
  await expect.poll(() => peticiones.filter((x) => x === "GET /inversiones/resolver").length).toBeGreaterThanOrEqual(2);
  await expect(page.getByText("El gráfico aparecerá cuando lleguen los precios.")).toHaveCount(0);
  // La ganancia de una plataforma es desde que compraste (valor − invertido), no lo que han subido
  // sus acciones en el año: el bróker de prueba pierde aunque Coherent suba en el periodo.
  const plataforma = page.getByRole("combobox", { name: "Plataforma" });
  await plataforma.selectOption("Bróker");
  await expect(page.getByLabel("Comparar con")).toBeVisible();
  // La gráfica dice qué es, y se puede cambiar a lo que vale cada día (sin la comparación).
  await expect(page.getByText(/^Ganancia en el periodo/)).toBeVisible();
  const vista = page.getByRole("group", { name: "Qué muestra la gráfica" });
  await vista.getByRole("button", { name: "Valor" }).click();
  await expect(page.getByText("Lo que vale cada día")).toBeVisible();
  await expect(page.getByLabel("Comparar con")).toHaveCount(0);
  await vista.getByRole("button", { name: "Ganancia" }).click();
  await expect(page.getByLabel("Comparar con")).toBeVisible();
  await expect(page.getByText(/-105\s?€/).first()).toBeVisible();
  await expect(page.getByText(/-10,5\d\s?%/).first()).toBeVisible();
  // «Total» = la plusvalía (valor − invertido); un periodo cuenta desde que entraste si fue después.
  await page.getByRole("button", { name: "Todo", exact: true }).click();
  await expect(page.getByText(/en total \(valor hoy − lo invertido\)/).first()).toBeVisible();
  await page.getByRole("button", { name: "12M", exact: true }).click();
  await expect(page.getByText(/desde que entraste \(10 feb\)/).first()).toBeVisible();
  // 1D: cada producto en su último día, con la fecha de su precio.
  await page.getByRole("button", { name: "1D", exact: true }).click();
  await expect(page.getByText("en el último día de cada uno").first()).toBeVisible();
  await expect(page.getByText(/^Precios de /).first()).toBeVisible();
  await expect(page.getByRole("list", { name: /último día/ })).toBeVisible();
  await page.getByRole("button", { name: "12M", exact: true }).click();
  await page.getByLabel("Producto").selectOption("cohr");
  // Frente al mercado, en la misma tarjeta: el mismo dinero en MSCI World.
  await expect(page.getByLabel("Comparar con")).toHaveValue("IWDA.AS");
  await expect(page.getByText(/vas .* por (delante|detrás)/).first()).toBeVisible();
  await plataforma.selectOption("");
  await expect(page.getByText("Lo destacable")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dónde está tu dinero" })).toBeVisible();
  // Drill down en la tarta: una plataforma muestra sus productos; volver; un producto abre su ficha.
  const reparto = page.getByRole("heading", { name: "Dónde está tu dinero" }).locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
  await reparto.getByRole("button", { name: /^Banco privado/ }).click();
  await expect(page.getByRole("heading", { name: "Banco privado" })).toBeVisible();
  await page.getByRole("button", { name: "Volver al reparto" }).click();
  await expect(page.getByRole("heading", { name: "Dónde está tu dinero" })).toBeVisible();
  // «Qué explica tu resultado»: bajar a una plataforma, volver; un producto abre su ficha.
  const explica = page.getByRole("heading", { name: /Qué explica tu resultado/ }).locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
  await explica.getByRole("button", { name: /^Bróker/ }).click();
  await expect(page.getByRole("combobox", { name: "Plataforma" })).toHaveValue("Bróker");
  await expect(page.getByRole("heading", { name: /Qué explica tu resultado · Bróker/ })).toBeVisible();
  await explica.getByRole("button", { name: /^Coherent/ }).click();
  await expect(page.getByText("Precio medio de compra")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Volver a todas las plataformas" }).click();
  await expect(page.getByRole("combobox", { name: "Plataforma" })).toHaveValue("");
  // Las plataformas salen plegadas; al abrir una se ven sus productos.
  await expect(page.getByText(/Tu aportación mensual a esta cartera/)).toHaveCount(0);
  await page.getByRole("button", { name: /^Roboadvisor/, expanded: false }).click();
  // Aportación periódica detectada y aplicada con un toque.
  await expect(page.getByText(/Tu aportación mensual a esta cartera/)).toBeVisible();
  await page.getByRole("button", { name: "Sí, usarla" }).click();
  await expect(page.getByText(/Aportación automática de/)).toBeVisible();
  await page.getByRole("button", { name: /^Bróker/, expanded: false }).click();
  await page.getByRole("button", { name: /^Coherent/ }).last().click();
  await expect(page.getByText("Precio medio de compra")).toBeVisible();
  // Coherent cotiza en dólares: precio de hoy en euros y en dólares, y lo que va por acción.
  await expect(page.getByText(/196,24\s?US\$/).first()).toBeVisible();
  await expect(page.getByText("Diferencia por acción")).toBeVisible();
  await expect(page.getByText("Tu precio medio", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  // Resumen ya no repite las inversiones (tienen su pestaña).
  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  await expect(page.getByText("G/P total")).toHaveCount(0);
});

test("«¿Por qué se ha movido?»: la IA recibe nombres y %, nunca importes", async ({ page }) => {
  await preparar(page, { ia: true });
  let enviado = null;
  await page.route("https://ia-de-prueba.example/**", async (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    enviado = route.request().postData();
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ choices: [{ message: { content: "Mercado al alza.\n- **Coherent** (+3 %): contrato nuevo." } }] }) });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await page.getByRole("button", { name: /Por qué se ha movido/ }).click();
  await expect(page.getByText("contrato nuevo.")).toBeVisible();
  expect(enviado).toContain("Coherent");
  expect(enviado).not.toMatch(/€|16\.29|3\.404|10\.000/);
});

test("captura visual (solo con CAPTURAS)", async ({ page }) => {
  test.skip(!process.env.CAPTURAS, "solo para revisar a ojo");
  await preparar(page);
  await page.goto("/");
  await page.screenshot({ path: `${process.env.CAPTURAS}/resumen-${test.info().project.name}.png` });
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await page.getByRole("heading", { name: "Qué explica tu resultado" }).waitFor();
  await page.waitForTimeout(800);
  const dir = process.env.CAPTURAS;
  await page.screenshot({ path: `${dir}/tab-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Todo", exact: true }).click();
  await page.waitForTimeout(300);
  await page.getByRole("combobox", { name: "Plataforma" }).selectOption("Bróker");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/filtro-broker-${test.info().project.name}.png` });
  await page.getByRole("combobox", { name: "Plataforma" }).selectOption("");
  await page.getByRole("button", { name: /^Bróker/, expanded: false }).click();
  await page.getByRole("button", { name: /^Coherent/ }).last().click();
  await page.getByText("Precio medio de compra").waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/detalle-${test.info().project.name}.png` });
});

test("cierre del día: aparece después del cierre en Inversiones y en Resumen, y no a mediodía", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T21:30:00Z")); // martes 22:30 en Madrid
  await preparar(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await expect(page.getByRole("heading", { name: /Cierre del / })).toBeVisible();
  // Plegado: una línea con el total; al tocarla se abre (y se recuerda).
  await expect(page.getByText(/Lo que más se movió/)).toHaveCount(0);
  await expect(page.getByText("Se actualiza el mié 25 nov a las 17:35").first()).toBeVisible();
  await page.getByRole("button", { name: /Cierre del /, expanded: false }).click();
  await expect(page.getByText(/Lo que más se movió/).first()).toBeVisible();
  // Con los precios ya guardados, la línea del Resumen lleva al cierre.
  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  await page.getByText(/Tus inversiones · cierre del /).click();
  await expect(page.getByRole("heading", { name: /Cierre del / })).toBeVisible();
  await expect(page.getByText(/Lo que más se movió/).first()).toBeVisible();
});

test("cierre del día: a mediodía se queda el último cierre, con su fecha y cuándo se actualiza", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-24T11:00:00Z")); // martes 12:00
  await preparar(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Invers/ }).first().click();
  await expect(page.getByRole("heading", { name: /Cierre del lun 23 nov/ })).toBeVisible();
  await expect(page.getByText("Se actualiza hoy a las 17:35").first()).toBeVisible();
  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  await expect(page.getByText(/Tus inversiones · cierre del lun 23 nov/)).toBeVisible();
});
