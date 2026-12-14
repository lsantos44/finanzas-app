import { test, expect } from "@playwright/test";

// Bloqueo con Face ID / huella. El dispositivo se simula con el autenticador virtual de Chromium
// (passkey con PRF y verificación automática). Datos inventados.
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };

async function dispositivo(page, { prf = true } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: prf, automaticPresenceSimulation: true,
  } });
  return { cdp, authenticatorId };
}

async function preparar(page, { servidor = true } = {}) {
  await page.route(WORKER + "/**", (route) => route.fulfill({ status: route.request().method() === "OPTIONS" ? 204 : 200, headers: cors, body: "{}" }));
  await page.addInitScript(({ w, servidor }) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    if (servidor) {
      localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "contrasena-de-prueba", connections: [], pending: null, auto: false }));
      localStorage.setItem("finz:sync:v1", JSON.stringify({ auto: false, version: 3 }));
    }
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [{ id: 1, date: "2026-11-03T12:00:00.000Z", concept: "FRUTERIA INVENTADA", pattern: "FRUTERIA INVENTADA", amount: -40, category: "Supermercado", confirmed: true }] }));
  }, { w: WORKER, servidor });
}

// Lo que hay DE VERDAD en el navegador: se lee en la pantalla de bloqueo, antes de desbloquear,
// cuando la app aún no ha sustituido el almacenamiento.
const enClaro = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));

test("se propone al abrir; activado, el navegador solo guarda datos cifrados y se abren con la passkey", async ({ page }) => {
  await dispositivo(page);
  await preparar(page);
  await page.goto("/");
  const oferta = page.getByRole("dialog", { name: "Protege tus datos con Face ID o huella" });
  await expect(oferta).toBeVisible({ timeout: 10000 });
  await oferta.getByRole("button", { name: "Activar" }).click();
  await expect(page.getByText("Bloqueo activado.")).toBeVisible();
  await page.getByRole("button", { name: "Hecho" }).click();

  // La app sigue funcionando sin recargar, ya sobre el almacenamiento cifrado.
  expect(await page.evaluate(() => localStorage.getItem("finz:movs:v1"))).toContain("FRUTERIA INVENTADA");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Mis Finanzas está bloqueada" })).toBeVisible();
  const crudo = await enClaro(page);
  expect(Object.keys(crudo).sort()).toEqual(["finz:bloqueo:v1", "finz:boveda:v1"]);
  expect(JSON.stringify(crudo)).not.toContain("FRUTERIA");
  expect(JSON.stringify(crudo)).not.toContain("contrasena-de-prueba");

  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mis Finanzas está bloqueada" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("finz:bank:v1"))).toContain("contrasena-de-prueba");
  expect(await page.evaluate(() => localStorage.getItem("finz:movs:v1"))).toContain("FRUTERIA INVENTADA");
  // No se vuelve a proponer: ya está activado.
  await page.waitForTimeout(3000);
  await expect(page.getByRole("dialog", { name: /Protege tus datos/ })).toHaveCount(0);
});

test("lo que cambia con la app abierta se guarda cifrado y sigue ahí al volver", async ({ page }) => {
  await dispositivo(page);
  await preparar(page);
  await page.goto("/");
  await page.getByRole("dialog", { name: /Protege tus datos/ }).getByRole("button", { name: "Activar" }).click();
  await page.getByRole("button", { name: "Hecho" }).click();
  await page.evaluate(() => localStorage.setItem("finz:prueba-cambio", "valor-nuevo"));
  await page.waitForTimeout(600);
  await page.reload();
  expect(JSON.stringify(await enClaro(page))).not.toContain("valor-nuevo");
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("finz:prueba-cambio"))).toBe("valor-nuevo");
});

test("quitarlo en Ajustes devuelve los datos al navegador sin cifrar", async ({ page }) => {
  await dispositivo(page);
  await preparar(page);
  await page.goto("/");
  await page.getByRole("dialog", { name: /Protege tus datos/ }).getByRole("button", { name: "Activar" }).click();
  await page.getByRole("button", { name: "Hecho" }).click();
  await page.getByRole("button", { name: /Ajustes/ }).first().click();
  await page.getByText("Tus datos y sincronización").first().click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Quitar el bloqueo" }).click();
  await expect(page.getByRole("heading", { name: "Mis Finanzas está bloqueada" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).includes("finz:boveda:v1"))).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem("finz:movs:v1"))).toContain("FRUTERIA INVENTADA");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mis Finanzas está bloqueada" })).toHaveCount(0);
});

test("«Ahora no» se respeta y sin passkey no se puede abrir: se borra el dispositivo", async ({ page }) => {
  const { cdp, authenticatorId } = await dispositivo(page);
  await preparar(page);
  await page.goto("/");
  await page.getByRole("dialog", { name: /Protege tus datos/ }).getByRole("button", { name: "Ahora no" }).click();
  await page.reload();
  await page.waitForTimeout(3500);
  await expect(page.getByRole("dialog", { name: /Protege tus datos/ })).toHaveCount(0);

  // Desde Ajustes sí se puede activar.
  await page.getByRole("button", { name: /Ajustes/ }).first().click();
  await page.getByText("Tus datos y sincronización").first().click();
  await page.getByRole("button", { name: "Activar", exact: true }).click();
  await expect(page.getByText(/Activado: lo que la app guarda/)).toBeVisible();

  // La passkey desaparece (otro móvil, se borró): no abre; se borra y la app empieza de cero.
  await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  await dispositivo(page);
  await page.reload();
  await page.getByRole("button", { name: "Desbloquear", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "¿No puedes desbloquear?" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Borrar este dispositivo" }).click();
  await expect(page.getByRole("heading", { name: "Mis Finanzas está bloqueada" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("finz:boveda:v1"))).toBe(null);
});

test("sin copia en el servidor no se propone al abrir", async ({ page }) => {
  await dispositivo(page);
  await preparar(page, { servidor: false });
  await page.goto("/");
  await page.waitForTimeout(4000);
  await expect(page.getByRole("dialog", { name: /Protege tus datos/ })).toHaveCount(0);
});

test("si el navegador pide otro toque para sacar la llave (Safari), se confirma con un segundo botón", async ({ page }) => {
  await dispositivo(page);
  await preparar(page);
  // Como Safari: al crear la passkey no da el secreto, y pedirlo justo después sin otro toque falla.
  await page.addInitScript(() => {
    const crear = navigator.credentials.create.bind(navigator.credentials);
    const pedir = navigator.credentials.get.bind(navigator.credentials);
    let primera = true;
    navigator.credentials.create = async (o) => {
      const c = await crear(o);
      return new Proxy(c, { get: (t, p) => (p === "getClientExtensionResults" ? () => ({ prf: { enabled: true } }) : typeof t[p] === "function" ? t[p].bind(t) : t[p]) });
    };
    navigator.credentials.get = async (o) => {
      if (primera) { primera = false; throw new DOMException("Hace falta un gesto", "NotAllowedError"); }
      return pedir(o);
    };
  });
  await page.goto("/");
  const oferta = page.getByRole("dialog", { name: /Protege tus datos/ });
  await oferta.getByRole("button", { name: "Activar" }).click();
  await expect(oferta.getByText("Falta un paso")).toBeVisible();
  await oferta.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Bloqueo activado.")).toBeVisible();
});

test("otra pestaña sin bloqueo deja de escribir en claro cuando se activa en esta", async ({ page, context }) => {
  await dispositivo(page);
  await preparar(page);
  await page.goto("/");
  const otra = await context.newPage();
  await otra.goto("/");
  await otra.getByRole("button", { name: "Ajustes y datos" }).waitFor();
  await page.bringToFront(); // las passkeys solo se piden en la pestaña que está delante
  await page.getByRole("dialog", { name: /Protege tus datos/ }).getByRole("button", { name: "Activar" }).click();
  await expect(page.getByText("Bloqueo activado.")).toBeVisible();
  await expect(otra.getByText(/Se ha activado el bloqueo de Mis Finanzas en otra pestaña/)).toBeVisible();
  await otra.evaluate(() => localStorage.setItem("finz:movs:v1", "en claro"));
  await page.waitForTimeout(500);
  await page.reload();
  expect(JSON.stringify(await enClaro(page))).not.toContain("en claro");
});
