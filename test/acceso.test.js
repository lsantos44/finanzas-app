// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { makeAccessLink, abrirAcceso, parseAccessLink } from "../src/core.js";

describe("enlace de acceso cifrado", () => {
  it("ida y vuelta con la clave correcta; falla con otra", async () => {
    const link = await makeAccessLink("https://finanzas.ejemplo.workers.dev", "token-secreto-123", "clave larga 123");
    expect(link).not.toContain("token-secreto-123");
    const p = parseAccessLink(link);
    expect(p.u).toBe("https://finanzas.ejemplo.workers.dev");
    expect(await abrirAcceso(p.cif, "clave larga 123")).toBe("token-secreto-123");
    await expect(abrirAcceso(p.cif, "otra clave")).rejects.toThrow();
  }, 30000);
  it("rechaza basura y URLs que no son http(s)", () => {
    expect(parseAccessLink("hola")).toBeNull();
    const bad = btoa(JSON.stringify({ u: "javascript:alert(1)", t: "x" }));
    expect(parseAccessLink("#acceso=" + bad)).toBeNull();
  });
});

describe("copia de seguridad cifrada", () => {
  it("ida y vuelta con una copia de varios megas; otra clave no la abre", async () => {
    const { cifrarCopia, descifrarCopia, esCopiaCifrada } = await import("../src/core.js");
    const grande = JSON.stringify({ movs: Array.from({ length: 40000 }, (_, i) => ({ id: i, concept: "COMPRA EJEMPLO " + i, amount: -i / 100 })) });
    const archivo = await cifrarCopia(grande, "una clave larga de prueba");
    expect(esCopiaCifrada(archivo)).toBe(true);
    expect(JSON.stringify(archivo)).not.toContain("EJEMPLO");
    expect(await descifrarCopia(archivo.cifrado, "una clave larga de prueba")).toBe(grande);
    await expect(descifrarCopia(archivo.cifrado, "otra clave larga de prueba")).rejects.toThrow();
    expect(esCopiaCifrada({ movs: [], cfg: {} })).toBe(false);
  }, 30000);
});
