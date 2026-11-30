import { describe, it, expect } from "vitest";
import { runQuery } from "../src/core.js";

const D = (s) => new Date(s + "T12:00:00");
const mov = (id, concept, amount, date, category, extra = {}) => ({ id, concept, pattern: concept, amount, date: D(date), category, confirmed: true, ...extra });
const ctx = (movs) => ({ movs, assets: [{ name: "Coche", categories: ["Combustible"] }], groups: [], budgets: {} });

describe("el asistente cuenta igual que la app", () => {
  const movs = [
    mov(1, "MERCADONA", -100, "2026-10-02", "Supermercado"),
    mov(2, "AMAZON", -50, "2026-10-03", "Compras"),
    mov(3, "AMAZON", 20, "2026-10-08", "Compras"), // devolución: resta del gasto
    mov(4, "NOMINA", 2000, "2026-10-28", "Nómina y pensión"),
    mov(5, "MYINVESTOR", -500, "2026-10-05", "Ahorro e inversión"), // traspaso: ni gasto ni ingreso
    mov(6, "HERENCIA", 10000, "2026-10-10", "Otros ingresos", { extra: true }), // extraordinario: fuera
    mov(7, "REPSOL", -60, "2026-10-12", null, { splits: [{ cat: "Combustible", pct: 50 }, { cat: "Supermercado", pct: 50 }] }),
  ];
  it("totales: devoluciones restan, traspasos y extraordinarios no cuentan", () => {
    const { total } = runQuery(ctx(movs), {});
    expect(total.gasto).toBe(190); // 100 + 50 - 20 (devolución) + 60 (Repsol, repartido)
    expect(total.ingreso).toBe(2000);
    expect(total.traspasos_internos).toBe(500);
  });
  it("filtrar por categoría suma solo su parte de un reparto", () => {
    expect(runQuery(ctx(movs), { categorias: ["Combustible"] }).total.gasto).toBe(30);
    expect(runQuery(ctx(movs), { categorias: ["Compras"] }).total.gasto).toBe(30);
  });
  it("agrupar por categoría da las mismas cifras", () => {
    const filas = Object.fromEntries(runQuery(ctx(movs), { agrupar_por: "categoria" }).resultado.map((f) => [f.clave, f.gasto]));
    expect(filas).toMatchObject({ Supermercado: 130, Compras: 30, Combustible: 30 });
    expect(filas["Ahorro e inversión"]).toBeUndefined();
  });
  it("con incluir_extraordinarios sí cuenta la herencia", () => {
    expect(runQuery(ctx(movs), { incluir_extraordinarios: true }).total.ingreso).toBe(12000);
  });
});

describe("buscar movimientos como los escribe el banco (datos inventados)", () => {
  const movs = [
    { id: 1, date: new Date("2025-03-10T12:00:00Z"), concept: "RECIBO AYTO DE VILLAEJEMPLO IBI", pattern: "AYTO VILLAEJEMPLO", amount: -1074.3, category: "Impuestos" },
    { id: 2, date: new Date("2026-03-10T12:00:00Z"), concept: "RECIBO AYTO DE VILLAEJEMPLO IBI", pattern: "AYTO VILLAEJEMPLO", amount: -1074.3, category: "Impuestos" },
    { id: 3, date: new Date("2026-04-02T12:00:00Z"), concept: "FARMACIA CENTRAL", pattern: "FARMACIA CENTRAL", amount: -12.5, category: "Salud" },
  ];
  const ctx = { movs, assets: [], groups: [] };
  it("«ayuntamiento» encuentra AYTO, y 1074 € encuentra 1.074,30 €", async () => {
    const { runAgentTool } = await import("../src/core.js");
    const r = runAgentTool(ctx, "ver_movimientos", { texto: "ayuntamiento", importe_min: 1074, importe_max: 1074, orden: "fecha_asc" });
    expect(r.forModel?.encontrados ?? r.encontrados).toBe(2);
    const lista = (r.forModel || r).movimientos;
    expect(lista[0].fecha).toBe("2025-03-10");
  });
  it("si el texto no casa, devuelve lo que coincide en importe como «parecidos»", async () => {
    const { runAgentTool } = await import("../src/core.js");
    const r = runAgentTool(ctx, "ver_movimientos", { texto: "concello de otro sitio", importe_min: 1074, importe_max: 1074 });
    const o = r.forModel || r;
    expect(o.encontrados).toBe(2);
    expect(o.nota).toMatch(/no digas que no existe/);
  });
  it("plurales y palabras vacías", async () => {
    const { runAgentTool } = await import("../src/core.js");
    const o = (r => r.forModel || r)(runAgentTool(ctx, "ver_movimientos", { texto: "pagos de farmacias" }));
    expect(o.encontrados).toBe(1);
  });
});

it("un nombre concreto no trae a los de su grupo (Mercadona no es Carrefour)", async () => {
  const { runAgentTool } = await import("../src/core.js");
  const movs = [
    { id: 1, date: new Date("2026-03-10T12:00:00Z"), concept: "MERCADONA 123", pattern: "MERCADONA", amount: -40, category: "Supermercado" },
    { id: 2, date: new Date("2026-03-11T12:00:00Z"), concept: "CARREFOUR MARKET", pattern: "CARREFOUR", amount: -30, category: "Supermercado" },
  ];
  const ctx = { movs, assets: [], groups: [] };
  expect(runAgentTool(ctx, "ver_movimientos", { texto: "mercadona" }).encontrados).toBe(1);
  expect(runAgentTool(ctx, "ver_movimientos", { texto: "supermercado" }).encontrados).toBe(2);
  expect(runAgentTool(ctx, "ver_movimientos", { texto: "seguridad social" }).encontrados).toBe(0);
});
