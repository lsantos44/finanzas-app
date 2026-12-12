import { afterEach, describe, expect, it, vi } from "vitest";
import { aiExplicarInversiones, pareceCortada } from "../src/core.js";

// Datos inventados. Lo que se manda a la IA para explicar el cierre de un día.
const items = [
  { nombre: "Fondo Tecnología Ejemplo", isin: "IE00TEST0001", tipo: "fondo", pct: 0.052, fecha: "2026-11-27" },
  { nombre: "Empresa Uno", ticker: "UNO.PA", tipo: "accion", pct: -0.019, fecha: "2026-12-01" },
];
const respuesta = (annotations) => ({ ok: true, json: async () => ({ choices: [{ message: { content: "Contexto.\n- **Empresa Uno** (−1,9 %): motivo.", annotations } }] }) });

describe("explicar el cierre del día", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("manda la sesión con su fecha completa (año incluido) y la fecha de cada fondo, con búsqueda web", async () => {
    let cuerpo;
    vi.stubGlobal("fetch", vi.fn(async (_u, init) => { cuerpo = JSON.parse(init.body); return respuesta([{ type: "url_citation", url_citation: { url: "https://x" } }]); }));
    const r = await aiExplicarInversiones({ provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", model: "m", apiKey: "k" }, { desde: "2026-12-01", hasta: "2026-12-01", items });
    const user = cuerpo.messages.find((m) => m.role === "user").content;
    expect(user).toMatch(/Sesión de bolsa del martes, 1 de diciembre de 2026/);
    expect(user).toMatch(/valor publicado del viernes, 27 de noviembre de 2026/);
    expect(user).not.toMatch(/Periodo:/);
    // Ahorro: 3 resultados web y poco razonamiento desde el primer intento.
    expect(cuerpo.plugins).toEqual([{ id: "web", max_results: 3 }]);
    expect(cuerpo.reasoning).toEqual({ effort: "low" });
    // Tarea automática: con el modelo económico, no con el del asistente («m»).
    expect(cuerpo.model).toBe("anthropic/claude-haiku-5.5");
    expect(cuerpo.messages[0].content).toMatch(/no hagas preguntas|no las cuestiones/i);
    expect(r.conWeb).toBe(true);
  });
  it("si la respuesta llega cortada, se repite con más margen y poco razonamiento", async () => {
    const cuerpos = [];
    vi.stubGlobal("fetch", vi.fn(async (_u, init) => {
      cuerpos.push(JSON.parse(init.body));
      const corta = cuerpos.length === 1;
      return { ok: true, json: async () => ({ choices: [{ finish_reason: corta ? "length" : "stop", message: { content: corta ? "Contexto.\n- **Empresa Uno** (−1,9 %): por" : "Contexto.\n- **Empresa Uno** (−1,9 %): motivo completo." } }] }) };
    }));
    const r = await aiExplicarInversiones({ provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", model: "m", apiKey: "k" }, { desde: "2026-12-01", hasta: "2026-12-01", items });
    expect(cuerpos).toHaveLength(2);
    expect(cuerpos[1].max_tokens).toBeGreaterThan(cuerpos[0].max_tokens);
    expect(cuerpos[1].reasoning).toEqual({ effort: "low" });
    expect(r.texto).toMatch(/motivo completo\.$/);
  });
  it("si el segundo intento falla, se queda el primero y dice por qué", async () => {
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      n++;
      if (n === 1) return { ok: true, json: async () => ({ choices: [{ finish_reason: "length", message: { content: "Contexto.\n- **Empresa Uno** (−1,9 %): cayó con" } }] }) };
      const cuerpo = { error: { message: "Insufficient credits" } };
      return { ok: false, status: 402, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) };
    }));
    const r = await aiExplicarInversiones({ provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", model: "m", apiKey: "k" }, { desde: "2026-12-01", hasta: "2026-12-01", items });
    expect(n).toBe(2);
    expect(r.texto).toMatch(/^Contexto\./);
    expect(r.texto).toMatch(/cortada y al volver a pedirla ha fallado: .+/);
  });
  it("detecta un texto a medias aunque el proveedor diga que ha terminado", async () => {
    expect(pareceCortada("Contexto.\n- **Vertiv** (+4,1 %): subió tras")).toBe(true);
    expect(pareceCortada("Contexto.\n- **Vertiv (+4,1 %): subió.")).toBe(true);
    expect(pareceCortada("Contexto.\n- **Vertiv** (+4,1 %): subió por sus resultados.")).toBe(false);
    expect(pareceCortada("- **Fondo** (+1 %): se movió con el mercado (sector tecnológico)")).toBe(false);
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      n++;
      return { ok: true, json: async () => ({ choices: [{ finish_reason: "stop", message: { content: n === 1 ? "Contexto.\n- **Vertiv** (+4,1 %): subió tras" : "Contexto.\n- **Vertiv** (+4,1 %): subió por sus resultados." } }] }) };
    }));
    const r = await aiExplicarInversiones({ provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", model: "m", apiKey: "k" }, { desde: "2026-12-04", hasta: "2026-12-04", items });
    expect(n).toBe(2);
    expect(r.texto).toMatch(/resultados\.$/);
  });
  it("si la búsqueda no trae fuentes, lo dice", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respuesta([])));
    const r = await aiExplicarInversiones({ provider: "openai_compat", baseUrl: "https://openrouter.ai/api/v1", model: "m", apiKey: "k" }, { desde: "2026-12-01", hasta: "2026-12-01", items });
    expect(r.conWeb).toBe(false);
  });
  it("a través de la IA de casa también pide la búsqueda web", async () => {
    let cuerpo;
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify({ workerUrl: "https://servidor.test", token: "t", connections: [] }) } });
    vi.stubGlobal("fetch", vi.fn(async (_u, init) => { cuerpo = JSON.parse(init.body); return respuesta(undefined); }));
    await aiExplicarInversiones({ provider: "openai_compat", casa: true, baseUrl: "", model: "m" }, { desde: "2026-12-01", hasta: "2026-12-01", items }).catch(() => {});
    expect(cuerpo?.plugins?.[0]?.id).toBe("web");
  });
  it("sin búsqueda web (otro proveedor), le dice que avise una vez y no pida nada", async () => {
    let cuerpo;
    vi.stubGlobal("fetch", vi.fn(async (_u, init) => { cuerpo = JSON.parse(init.body); return respuesta(undefined); }));
    const r = await aiExplicarInversiones({ provider: "openai_compat", baseUrl: "https://api.mistral.ai/v1", model: "m", apiKey: "k" }, { desde: "2026-11-01", hasta: "2026-12-01", items });
    expect(cuerpo.plugins).toBeUndefined();
    expect(cuerpo.messages[0].content).toMatch(/Sin búsqueda web/);
    expect(cuerpo.messages.find((m) => m.role === "user").content).toMatch(/Periodo: del domingo, 1 de noviembre de 2026 al martes, 1 de diciembre de 2026/);
    expect(r.conWeb).toBe(false);
  });
});

describe("libro de gasto de IA", async () => {
  const { sumarGastoIA, juntarGastoIA, gastoIAEn } = await import("../src/core.js");
  it("suma por dispositivo y mes, y al juntar copias no cuenta dos veces", () => {
    let movil = sumarGastoIA({}, "movil", "2026-12", 0.02);
    movil = sumarGastoIA(movil, "movil", "2026-12", 0.03);
    const pc = sumarGastoIA({}, "pc", "2026-12", 0.01);
    const junto = juntarGastoIA(juntarGastoIA(movil, pc), movil); // la misma copia dos veces
    expect(gastoIAEn(junto, "2026-12")).toBeCloseTo(0.06, 6);
    expect(gastoIAEn(junto, "2026")).toBeCloseTo(0.06, 6);
    expect(gastoIAEn(junto, "2025")).toBe(0);
  });
});
