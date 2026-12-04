import { test, expect } from "@playwright/test";

// Personas de casa con un servidor simulado (datos inventados): el dueño invita, la invitada
// empieza con su espacio cifrado y luego entra desde otro dispositivo con su credencial.
const WORKER = "https://backend-de-prueba.example";

function servidor() {
  const s = { tokens: { "token-del-dueno": "dueno" }, store: {}, miembros: [], subidas: [] };
  s.ruta = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": "*", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    const ok = (b, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(b) });
    if (url.pathname === "/version") return ok({ version: "2026-12-01", rasgos: ["miembros"] });
    const tok = (req.headers().authorization || "").replace(/^Bearer /, "");
    const quien = s.tokens[tok];
    if (!quien) return ok({ error: "No autorizado" }, 401);
    if (url.pathname === "/miembros/renovar") {
      if (quien === "dueno") return ok({ error: "no" }, 400);
      delete s.tokens[tok]; s.tokens["renovado-" + quien] = quien;
      return ok({ token: "renovado-" + quien });
    }
    if (url.pathname === "/miembros") {
      if (quien !== "dueno") return ok({ error: "Solo quien instaló" }, 403);
      if (req.method() === "POST") {
        const { nombre } = JSON.parse(req.postData());
        const id = "m" + (s.miembros.length + 1);
        s.miembros.push({ id, nombre, creado: Date.now(), usado: null });
        s.tokens["invitacion-" + id] = id;
        return ok({ id, nombre, token: "invitacion-" + id });
      }
      return ok({ miembros: s.miembros });
    }
    if (url.pathname === "/store/status") return ok({ db: true, rol: quien === "dueno" ? "dueno" : "miembro" });
    if (url.pathname === "/store" && req.method() === "PUT") {
      const b = JSON.parse(req.postData());
      s.subidas.push({ quien, payload: b.payload });
      const v = (s.store[quien]?.version || 0) + 1;
      s.store[quien] = { payload: b.payload, version: v };
      return ok({ ok: true, version: v, updatedAt: Date.now() });
    }
    if (url.pathname === "/store") return ok(s.store[quien] ? { ...s.store[quien], updatedAt: Date.now() } : { empty: true, version: 0 });
    return ok({});
  };
  return s;
}

test("el dueño invita desde Ajustes y ve a la persona en la lista", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const s = servidor();
  await page.route(WORKER + "/**", s.ruta);
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-del-dueno", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:sync:v1", JSON.stringify({ auto: false, version: 1 }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "COMPRA DE PRUEBA", pattern: "COMPRA DE PRUEBA", amount: -40, category: "Supermercado", confirmed: true }] }));
  }, WORKER);
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Tus datos y sincronización/ }).click();
  await page.getByLabel("Nombre de la persona a invitar").fill("Ana");
  await page.getByRole("button", { name: "Invitar" }).click();
  await expect(page.getByText("Invitación para Ana lista")).toBeVisible();
  await page.getByRole("button", { name: "Copiar invitación" }).click();
  const texto = await page.evaluate(() => navigator.clipboard.readText());
  expect(texto).toMatch(/#invitacion=/);
  await page.getByRole("button", { name: "Hecho" }).click();
  await expect(page.getByText(/Invitación sin abrir · caduca/)).toBeVisible();
});

test("la invitada empieza con su copia cifrada y entra después desde otro dispositivo", async ({ browser }) => {
  const s = servidor();
  s.tokens["invitacion-m1"] = "m1";
  const inv = Buffer.from(JSON.stringify({ v: 1, u: WORKER, t: "invitacion-m1", n: "Ana" })).toString("base64url");

  // Su móvil: ya había importado un movimiento antes de aceptar.
  const ctx1 = await browser.newContext();
  const p1 = await ctx1.newPage();
  await p1.route(WORKER + "/**", s.ruta);
  await p1.addInitScript(() => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "PANADERIA DE PRUEBA", pattern: "PANADERIA DE PRUEBA", amount: -4, category: "Supermercado", confirmed: true }] }));
  });
  await p1.goto("/#invitacion=" + inv);
  await expect(p1.getByText("Hola,")).toBeVisible();
  await p1.getByRole("button", { name: "Empezar" }).click();
  await expect(p1.getByRole("heading", { name: "Guarda tu llave" })).toBeVisible();
  await expect.poll(() => s.subidas.length).toBeGreaterThan(0);
  const subida = s.subidas.at(-1);
  expect(subida.quien).toBe("m1");
  expect(subida.payload.cifrado?.datos).toBeTruthy();
  expect(JSON.stringify(subida.payload)).not.toContain("PANADERIA");
  // La invitación ya no vale.
  expect(s.tokens["invitacion-m1"]).toBeUndefined();
  const { token, llave } = await p1.evaluate(() => ({ token: JSON.parse(localStorage.getItem("finz:bank:v1")).token, llave: localStorage.getItem("finz:llave:v1") }));
  expect(token).toBe("renovado-m1");
  expect(llave).toMatch(/^[A-Za-z0-9_-]{43}$/);
  await ctx1.close();

  // Otro dispositivo, vacío: entra con su dirección y su credencial (contraseña + llave).
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.route(WORKER + "/**", s.ruta);
  await p2.goto("/");
  await p2.getByRole("button", { name: /Entrar/ }).first().click();
  await p2.getByLabel(/Enlace de acceso o dirección/).fill(WORKER);
  await p2.getByLabel("Token").fill(`${token}.llave.${llave}`);
  await p2.getByRole("dialog").getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(p2.getByText(/1 movimiento traído/)).toBeVisible();
  expect(await p2.evaluate(() => localStorage.getItem("finz:llave:v1"))).toBe(llave);
  await ctx2.close();
});

test("una invitación ya usada lo dice claro", async ({ page }) => {
  const s = servidor();
  const inv = Buffer.from(JSON.stringify({ v: 1, u: WORKER, t: "invitacion-vieja", n: "Ana" })).toString("base64url");
  await page.route(WORKER + "/**", s.ruta);
  await page.goto("/#invitacion=" + inv);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByText(/ya se usó, ha caducado/)).toBeVisible();
});

test("una invitación nueva en el móvil de la misma invitada conserva sus datos y su llave", async ({ page }) => {
  const s = servidor();
  s.tokens["invitacion-m2"] = "m2";
  const inv = Buffer.from(JSON.stringify({ v: 1, u: WORKER, t: "invitacion-m2", n: "Ana" })).toString("base64url");
  await page.route(WORKER + "/**", s.ruta);
  await page.addInitScript((w) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-viejo-que-ya-no-vale-1234", connections: [], pending: null, auto: true }));
    localStorage.setItem("finz:llave:v1", "B".repeat(43));
    localStorage.setItem("finz:sync:v1", JSON.stringify({ auto: true, version: 7 }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "PANADERIA DE PRUEBA", pattern: "PANADERIA DE PRUEBA", amount: -4, category: "Supermercado", confirmed: true }] }));
  }, WORKER);
  await page.goto("/#invitacion=" + inv);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByRole("heading", { name: "Guarda tu llave" })).toBeVisible();
  await expect.poll(() => s.subidas.length).toBeGreaterThan(0);
  expect(s.subidas.at(-1).quien).toBe("m2");
  expect(await page.evaluate(() => localStorage.getItem("finz:llave:v1"))).toBe("B".repeat(43));
});

test("en la app instalada, pegar la invitación en «Entrar» la abre", async ({ page }) => {
  const s = servidor();
  s.tokens["invitacion-m3"] = "m3";
  const enlace = "https://misfinanzas.cc/#invitacion=" + Buffer.from(JSON.stringify({ v: 1, u: WORKER, t: "invitacion-m3", n: "Ana" })).toString("base64url");
  await page.route(WORKER + "/**", s.ruta);
  await page.goto("/");
  await page.getByRole("button", { name: /Entrar con mi cuenta/ }).click();
  await page.getByLabel(/Enlace de acceso o dirección/).fill(enlace);
  await expect(page.getByRole("dialog", { name: "Te han invitado a Mis Finanzas" })).toBeVisible();
});

test("sin servidor, «Conectar tu banco» pide la invitación antes que Cloudflare", async ({ page }) => {
  const s = servidor();
  s.tokens["invitacion-m4"] = "m4";
  const mensaje = "Te invito a Mis Finanzas…\n\nhttps://misfinanzas.cc/#invitacion=" + Buffer.from(JSON.stringify({ v: 1, u: WORKER, t: "invitacion-m4", n: "Ana" })).toString("base64url");
  await page.route(WORKER + "/**", s.ruta);
  await page.goto("/");
  await page.getByRole("button", { name: /Conectar tu banco/ }).click();
  const dlg = page.getByRole("dialog", { name: "Conectar tu banco" });
  await expect(dlg.getByText("¿Te ha invitado alguien de casa?")).toBeVisible();
  await dlg.getByLabel("Invitación").fill("algo que no es una invitación, bastante largo");
  await expect(dlg.getByText(/no parece una invitación/)).toBeVisible();
  await dlg.getByLabel("Invitación").fill(mensaje);
  await expect(page.getByRole("dialog", { name: "Te han invitado a Mis Finanzas" })).toBeVisible();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByRole("heading", { name: "Guarda tu llave" })).toBeVisible();
  await page.getByRole("button", { name: "Hecho: conectar mi banco" }).click();
  await expect(page.getByRole("dialog", { name: "Conectar tu banco" })).toBeVisible();
});

test("sin servidor, montar uno propio sigue a un toque", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Conectar tu banco/ }).click();
  await page.getByRole("button", { name: /montar mi propio servidor/ }).click();
  await expect(page.getByRole("dialog", { name: "Conectar tu banco" })).toHaveCount(0);
});
