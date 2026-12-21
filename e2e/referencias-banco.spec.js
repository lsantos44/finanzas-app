import { test, expect } from "@playwright/test";

// Datos inventados. El banco cambia la referencia de un Bizum que ya tenías: primero llega
// repetido por la bandeja del servidor y luego la app baja la cuenta. El repetido va a la
// papelera, el tuyo se queda (con su categoría) y lo nuevo de verdad entra.
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
const cta = { accountUid: "u1", cuenta: "c1", currency: "EUR" };

test("un Bizum que vuelve con otra referencia no se queda repetido", async ({ page }) => {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/store/inbox" && req.method() === "GET") {
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [{ bankId: "h:nuevo", date: "2026-12-05", amount: -15, concept: "ANA EJEMPLO", ...cta, _origen: "Banco Ejemplo" }] }) });
    }
    if (url.pathname === "/bank/transactions") {
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ movements: [
        { bankId: "r1", date: "2026-12-01", amount: -30, concept: "SUPER EJEMPLO", ...cta },
        { bankId: "h:nuevo", date: "2026-12-05", amount: -15, concept: "ANA EJEMPLO", ...cta },
        { bankId: "r2", date: "2026-12-10", amount: -12, concept: "FARMACIA EJEMPLO", ...cta },
        { bankId: "r3", date: "2026-12-11", amount: -15, concept: "BIZUM A LUIS EJEMPLO", ...cta },
      ] }) });
    }
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "t", auto: true, pending: null,
      connections: [{ id: "c1", aspsp: "Banco Ejemplo", sessionId: "s1", accountUid: "u1", lastNewest: "2026-12-10" }] }));
    const m = (id, dia, amount, concept, bankId, extra = {}) => ({ id, date: `${dia}T12:00:00.000Z`, concept, pattern: concept, amount, bankId, accountUid: "u1", cuenta: "c1", file: "Banco Ejemplo", at: 1000, category: "Otros", confirmed: true, ...extra });
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [
      m(1, "2026-12-01", -30, "SUPER EJEMPLO", "r1"),
      m(2, "2026-12-05", -15, "BIZUM ENVIADO", "h:viejo", { category: "Restauración" }),
      m(3, "2026-12-10", -12, "FARMACIA EJEMPLO", "r2"),
    ] }));
  }, WORKER);
  await page.goto("/");
  const movs = () => page.evaluate(() => JSON.parse(localStorage.getItem("finz:movs:v1")).movs);
  await expect.poll(async () => (await movs()).some((x) => x.bankId === "r3"), { timeout: 15000 }).toBe(true);
  await expect.poll(async () => (await movs()).filter((x) => x.amount === -15 && x.date.startsWith("2026-12-05") && !x.omit).length).toBe(1);
  const l = await movs();
  const tuyo = l.find((x) => x.id === 2);
  expect(tuyo).toMatchObject({ bankId: "h:nuevo", category: "Restauración" });
  expect(tuyo.omit).toBeFalsy();
  expect(l.filter((x) => x.omit)).toHaveLength(1);
  await expect(page.getByText(/He quitado 1 movimiento repetido/)).toBeVisible();
});
