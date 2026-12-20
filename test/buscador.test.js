import { describe, it, expect } from "vitest";
import { construirIndice, buscar, importeDe, DESTINOS } from "../src/buscador.js";
import { mk } from "./helpers.js";

const HOY = new Date("2026-06-15T12:00:00");
const movs = () => [
  mk("COMPRA TARJ. SUPER LUNA 0001", -40, "2026-01-10", "Supermercado"),
  mk("COMPRA TARJ. SUPER LUNA 0002", -39.9, "2026-03-02", "Supermercado"),
  mk("DEVOLUCION COMPRA TARJ. SUPER LUNA 0003", 9.9, "2026-03-05", "Supermercado"),
  mk("COMPRA TARJ. SUPER LUNA 0004", -100, "2025-12-20", "Supermercado"),
  mk("TRASPASO A CUENTA AHORRO", -500, "2026-02-01", "Traspasos entre cuentas"),
  mk("RECIBO GIMNASIO SOLAR", -30, "2026-04-01", "Deporte"),
  { ...mk("COMPRA TARJ. SUPER LUNA 0005", -999, "2026-04-02", "Supermercado"), omit: true },
];

describe("importeDe", () => {
  it("entiende las formas habituales de escribir un importe", () => {
    expect(importeDe("39,90")).toBe(39.9);
    expect(importeDe("39.90")).toBe(39.9);
    expect(importeDe("1.234,50")).toBe(1234.5);
    expect(importeDe("-30 €")).toBe(30);
    expect(importeDe("luna")).toBeNull();
    expect(importeDe("0")).toBeNull();
  });
});

describe("construirIndice", () => {
  const ix = construirIndice(movs(), [], HOY);

  it("suma el gasto del año restando devoluciones y sin contar otros años ni lo omitido", () => {
    const luna = ix.comercios.filter((c) => c.key.includes("SUPER LUNA"));
    const gasto = luna.reduce((s, c) => s + c.gastoAnio, 0);
    expect(gasto).toBeCloseTo(40 + 39.9 - 9.9, 2);
    expect(luna.reduce((s, c) => s + c.n, 0)).toBe(4);
  });

  it("los traspasos no cuentan como gasto", () => {
    const k = ix.categorias.find((c) => c.cat === "Traspasos entre cuentas");
    expect(k.interno).toBe(true);
    expect(k.gastoAnio).toBe(0);
    expect(k.nAnio).toBe(1);
  });

  it("guarda el gasto por meses para el gráfico", () => {
    const k = ix.comercios.find((c) => c.key.includes("GIMNASIO"));
    expect(k.meses[3]).toBe(30);
    expect(k.cat).toBe("Deporte");
  });
});

describe("buscar", () => {
  const ix = construirIndice(movs(), [{ name: "Coche familiar", emoji: "🚗", categories: ["Coche y transporte"], detalle: "Gasolina" }], HOY);

  it("con menos de dos letras no busca", () => {
    expect(buscar("l", ix).movimientos).toEqual([]);
  });

  it("ignora tildes y mayúsculas y encuentra comercios, categorías y movimientos de todo el historial", () => {
    const r = buscar("súper", ix);
    expect(r.comercios.length).toBeGreaterThan(0);
    expect(r.categorias.map((c) => c.cat)).toContain("Supermercado");
    expect(r.nMovimientos).toBe(4); // incluye el de 2025, no el omitido
    expect(r.movimientos[0].date >= r.movimientos.at(-1).date).toBe(true);
  });

  it("un importe busca movimientos por su valor, con o sin signo", () => {
    const r = buscar("39,90", ix);
    expect(r.importe).toBe(39.9);
    expect(r.movimientos.map((m) => m.concept)).toEqual(["COMPRA TARJ. SUPER LUNA 0002"]);
    expect(r.comercios).toEqual([]);
  });

  it("encuentra activos por nombre, detalle o categoría", () => {
    expect(buscar("gasol", ix).activos.map((a) => a.name)).toEqual(["Coche familiar"]);
    expect(buscar("transporte", ix).activos).toHaveLength(1);
  });

  it("lleva a pestañas y ajustes por palabras que alguien usaría", () => {
    expect(buscar("irpf", ix).destinos.map((d) => d.id)).toContain("ideas");
    expect(buscar("copia de seguridad", ix).destinos.map((d) => d.id)).toContain("sync");
    expect(buscar("openrouter", ix).destinos.map((d) => d.id)).toEqual(["ia"]);
    expect(DESTINOS.every((d) => d.key === d.key.toUpperCase())).toBe(true);
  });

  it("lo que empieza por la consulta va antes que lo que solo la contiene", () => {
    const ix2 = construirIndice([mk("PEDALUNA SL", -500, "2026-05-01", "Ropa"), mk("LUNA CAFE", -3, "2026-05-02", "Restauración")], [], HOY);
    expect(buscar("luna", ix2).comercios[0].key.startsWith("LUNA")).toBe(true);
  });
});
