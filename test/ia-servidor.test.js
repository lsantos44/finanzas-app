import { afterEach, describe, expect, it, vi } from "vitest";
import { aiChatWithTools } from "../src/core.js";

// Datos inventados. La IA a través de tu servidor usa la contraseña actual del servidor.
describe("IA a través de tu servidor", () => {
  afterEach(() => vi.unstubAllGlobals());
  const banco = () => vi.stubGlobal("window", { localStorage: { getItem: (k) => (k === "finz:bank:v1" ? JSON.stringify({ workerUrl: "https://servidor.test", token: "contrasena-nueva", connections: [] }) : null) }, dispatchEvent: () => {} });
  const cfg = { provider: "openai_compat", baseUrl: "https://servidor.test/v1", model: "m", apiKey: "contrasena-vieja" };
  it("manda la contraseña actual del servidor, no la que se copió en la clave", async () => {
    banco();
    let auth;
    vi.stubGlobal("fetch", vi.fn(async (_u, init) => { auth = init.headers.Authorization; return { ok: true, json: async () => ({ choices: [{ message: { content: "hola" } }] }) }; }));
    const r = await aiChatWithTools(cfg, { system: "s", history: [{ role: "user", content: "hola" }], tools: [], runTool: () => ({}) });
    expect(r).toBe("hola");
    expect(auth).toBe("Bearer contrasena-nueva");
  });
  it("si el servidor no reconoce la contraseña, lo dice claro", async () => {
    banco();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401, json: async () => { throw new Error("no es JSON"); } })));
    await expect(aiChatWithTools(cfg, { system: "s", history: [{ role: "user", content: "hola" }], tools: [], runTool: () => ({}) })).rejects.toThrow(/tu servidor no reconoce la contraseña/);
  });
  it("si tu servidor tiene otra dirección en Ajustes → IA, lo reconoce y usa su contraseña actual", async () => {
    const ls = new Map([["finz:bank:v1", JSON.stringify({ workerUrl: "https://servidor.test", token: "contrasena-nueva", connections: [] })]]);
    vi.stubGlobal("window", { localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)) }, dispatchEvent: () => {} });
    const auths = [];
    vi.stubGlobal("fetch", vi.fn(async (u, init) => {
      if (String(u).endsWith("/version")) return { ok: true, json: async () => ({ version: "2026-12-12", rasgos: ["ia-compartida", "ia-saldo"] }) };
      auths.push(init.headers.Authorization);
      if (init.headers.Authorization !== "Bearer contrasena-nueva") return { ok: false, status: 401, clone() { return this; }, json: async () => { throw new Error("no es JSON"); } };
      return { ok: true, json: async () => ({ choices: [{ message: { content: "hola" } }] }) };
    }));
    const otro = { provider: "openai_compat", baseUrl: "https://alias.test/v1", model: "m", apiKey: "contrasena-vieja" };
    const pregunta = { system: "s", history: [{ role: "user", content: "hola" }], tools: [], runTool: () => ({}) };
    expect(await aiChatWithTools(otro, pregunta)).toBe("hola");
    expect(auths).toEqual(["Bearer contrasena-vieja", "Bearer contrasena-nueva"]);
    expect(ls.get("finz:ia-servidor-alias")).toBe("alias.test");
    // La próxima vez, directamente con la buena.
    expect(await aiChatWithTools(otro, pregunta)).toBe("hola");
    expect(auths.at(-1)).toBe("Bearer contrasena-nueva");
    expect(auths).toHaveLength(3);
  });
  it("a otra dirección que no es tu servidor no le manda tu contraseña", async () => {
    banco();
    const auths = [];
    vi.stubGlobal("fetch", vi.fn(async (u, init) => {
      if (String(u).startsWith("https://otro.test") && String(u).endsWith("/version")) return { ok: false, status: 404, json: async () => ({}) };
      if (String(u).endsWith("/version")) return { ok: true, json: async () => ({ version: "2026-12-12", rasgos: ["ia-compartida"] }) };
      auths.push(init.headers.Authorization);
      return { ok: false, status: 401, clone() { return this; }, json: async () => { throw new Error("no es JSON"); } };
    }));
    await expect(aiChatWithTools({ provider: "openai_compat", baseUrl: "https://otro.test/v1", model: "m", apiKey: "su-clave" }, { system: "s", history: [{ role: "user", content: "hola" }], tools: [], runTool: () => ({}) })).rejects.toThrow(/Error 401 del proveedor de IA \(otro\.test\)/);
    expect(auths).toEqual(["Bearer su-clave"]);
  });
});
