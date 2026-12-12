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
});
