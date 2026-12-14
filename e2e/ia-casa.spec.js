import { test, expect } from "@playwright/test";

// Datos inventados. El dueño deja su IA a una persona invitada; ella la usa con un botón y sus
// preguntas van al servidor con SU contraseña (no hay claves que copiar).
const WORKER = "https://backend-de-prueba.example";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" };
const mov = { id: 1, date: "2026-11-03T12:00:00.000Z", concept: "COMPRA DE PRUEBA", pattern: "COMPRA DE PRUEBA", amount: -40, category: "Supermercado", confirmed: true };

test("el dueño deja su IA a una persona, con tope", async ({ page }) => {
  const patches = [];
  let ia = false;
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/miembros" && req.method() === "PATCH") { patches.push(JSON.parse(req.postData())); ia = true; return route.fulfill({ status: 200, headers: cors, body: "{}" }); }
    if (url.pathname === "/miembros") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ iaServidor: true, usoDueno: { n: 12, coste: 0.4 }, miembros: [{ id: "0123456789abcdef", nombre: "Ana", creado: Date.now(), usado: Date.now(), ia, iaTope: 300, iaUso: { n: 0, coste: 0 } }] }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-del-dueno-largo-de-prueba-123", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Tus datos y sincronización/ }).click();
  await expect(page.getByText(/Tu IA a través del servidor este mes: 12 consultas/)).toBeVisible();
  await page.getByLabel("Puede usar tu IA").check();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({ ia: true, iaTope: 300 });
  await expect(page.getByLabel("Consultas al mes de Ana")).toBeVisible();
});

test("la invitada usa la IA de casa con un botón y pregunta a través del servidor", async ({ page }) => {
  const llamadas = [];
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/chat/completions") {
      llamadas.push({ auth: req.headers().authorization, model: JSON.parse(req.postData()).model });
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "Respuesta de la IA de casa" }, finish_reason: "stop" }] }) });
    }
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-de-la-invitada-largo-de-prueba", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:llave:v1", "A".repeat(43));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Inteligencia artificial/ }).click();
  await page.getByRole("button", { name: "Usar la IA de casa" }).click();
  await expect(page.getByText("Estás usando la IA de quien te invitó.", { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('nav[aria-label="Secciones"]:visible').getByRole("button", { name: /Asistente/ }).click();
  await page.getByLabel("Pregunta al asistente").fill("¿Cuánto gasté en noviembre?");
  await page.getByRole("button", { name: "Enviar pregunta" }).click();
  await expect(page.getByText("Respuesta de la IA de casa")).toBeVisible();
  expect(llamadas[0].auth).toBe("Bearer token-de-la-invitada-largo-de-prueba");
});

test("si quien la invitó le deja su IA, a la invitada se le activa sola", async ({ page }) => {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/miembros/yo") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ rol: "miembro", ia: true, iaTope: 300 }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-de-la-invitada-largo-de-prueba", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:llave:v1", "A".repeat(43));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => { const c = JSON.parse(localStorage.getItem("finz:cfg:v1") || "{}"); return !!(c.aiOn && c.ai?.casa); })).toBe(true);
});

test("gasto de IA: se suma, se compara con el presupuesto anual y la IA se para al llegar", async ({ page }) => {
  await page.addInitScript((m) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, mov);
  await page.goto("/");
  // La app se carga después de la página (por si está bloqueada): se espera a que esté montada.
  await page.getByRole("button", { name: "Ajustes y datos" }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("finz-ia-gasto", { detail: 2.2 })));
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Inteligencia artificial/ }).click();
  await expect(page.getByText("Tu gasto en IA")).toBeVisible();
  await expect(page.getByText(/de 15 €/)).toBeVisible();
  await page.getByLabel("Presupuesto anual de IA en euros").fill("1");
  await page.getByRole("button", { name: "Guardar presupuesto" }).click();
  await expect(page.getByText(/Has llegado a tu presupuesto/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:ia-limite")).bloqueado)).toBe(true);
  await page.getByRole("button", { name: "Seguir usándola este año" }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:ia-limite")).bloqueado)).toBe(false);
});

test("la invitada usa el mismo modelo que quien la invitó", async ({ page }) => {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/miembros/yo") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ rol: "miembro", ia: true, iaTope: 300, iaModelo: "proveedor/modelo-del-dueno" }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-de-la-invitada-largo-de-prueba", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:llave:v1", "A".repeat(43));
    localStorage.setItem("finz:ia-casa-comprobada", "1");
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ aiOn: true, ai: { provider: "openai_compat", casa: true, baseUrl: "", apiKey: "", model: "otro/modelo-barato" } }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("finz:cfg:v1") || "{}").ai?.model)).toBe("proveedor/modelo-del-dueno");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Inteligencia artificial/ }).click();
  await expect(page.getByText("proveedor/modelo-del-dueno")).toBeVisible();
});

test("el dueño le dice a su servidor qué modelo usa", async ({ page }) => {
  const puts = [];
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/miembros/ia-modelo" && req.method() === "PUT") { puts.push(JSON.parse(req.postData())); return route.fulfill({ status: 200, headers: cors, body: "{}" }); }
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-del-dueno-largo-de-prueba-123", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ aiOn: true, ai: { provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", apiKey: "clave-de-prueba", model: "proveedor/modelo-del-dueno" } }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  await expect.poll(() => puts.length, { timeout: 10000 }).toBe(1);
  // Y también su modelo económico para las tareas automáticas, para que casa use el mismo.
  expect(puts[0]).toEqual({ modelo: "proveedor/modelo-del-dueno", modeloAuto: "anthropic/claude-haiku-5.5" });
});

test("con la IA a través de su servidor, el dueño ve su saldo de OpenRouter", async ({ page }) => {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/ia/saldo") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ saldo: 8.19, comprado: 20, usado: 11.81, hoy: 0.01, semana: 0.2, mes: 0.35 }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-del-dueno-largo-de-prueba-123", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ aiOn: true, ai: { provider: "openai_compat", baseUrl: w + "/v1", apiKey: "", model: "proveedor/modelo" } }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  await page.getByRole("button", { name: "Ajustes y datos" }).click();
  await page.getByRole("button", { name: /Inteligencia artificial/ }).click();
  await expect(page.getByText("Disponible en OpenRouter")).toBeVisible();
  await expect(page.getByText("8,19 $", { exact: true })).toBeVisible();
});

test("con 1 € o menos en OpenRouter, el Resumen avisa para recargar", async ({ page }) => {
  await page.route(WORKER + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/ia/saldo") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ saldo: 0.8, usado: 19.2 }) });
    return route.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.addInitScript(([w, m]) => {
    if (sessionStorage.getItem("preparado")) return;
    sessionStorage.setItem("preparado", "1");
    localStorage.setItem("finz:bank:v1", JSON.stringify({ workerUrl: w, token: "token-del-dueno-largo-de-prueba-123", connections: [], pending: null, auto: false }));
    localStorage.setItem("finz:cfg:v1", JSON.stringify({ aiOn: true, ai: { provider: "openai_compat", baseUrl: w + "/v1", apiKey: "", model: "proveedor/modelo" } }));
    localStorage.setItem("finz:movs:v1", JSON.stringify({ v: 1, movs: [m] }));
  }, [WORKER, mov]);
  await page.goto("/");
  const aviso = page.getByRole("alert").filter({ hasText: "en OpenRouter" });
  await expect(aviso).toBeVisible();
  await expect(aviso.getByRole("link", { name: "Recargar" })).toHaveAttribute("href", /openrouter\.ai/);
  await aviso.getByRole("button", { name: "Mañana" }).click();
  await expect(aviso).toBeHidden();
});
