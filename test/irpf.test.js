import { describe, it, expect } from "vitest";
import { baseAhorro, calcularRenta, compararModalidad, cuotaEscala, datosDeLaApp, ideasFinDeAnio, minimoPersonalFamiliar, reduccionTrabajo, rendimientoTrabajo } from "../src/irpf.js";
import { mk } from "./helpers.js";

describe("piezas de la ley", () => {
  it("escala estatal por tramos", () => {
    expect(cuotaEscala(12450)).toBeCloseTo(1182.75, 2);
    expect(cuotaEscala(26095)).toBeCloseTo(1182.75 + 930 + 884.25, 2);
    expect(cuotaEscala(0)).toBe(0);
  });

  it("reducción por rendimientos del trabajo (desde 2024)", () => {
    expect(reduccionTrabajo(14000)).toBe(7302);
    expect(reduccionTrabajo(16000)).toBeCloseTo(7302 - 1.75 * 1148, 2);
    expect(reduccionTrabajo(19000)).toBeCloseTo(2364.34 - 1.14 * (19000 - 17673.52), 2);
    expect(reduccionTrabajo(19747.5)).toBeCloseTo(0, 0);
    expect(reduccionTrabajo(25000)).toBe(0);
    expect(reduccionTrabajo(14000, 7000)).toBe(0); // otras rentas de más de 6.500 €
  });

  it("rendimiento del trabajo: nunca negativo por los gastos y la reducción", () => {
    const t = rendimientoTrabajo({ bruto: 9000, ss: 570 });
    expect(t.neto).toBe(0);
    const t2 = rendimientoTrabajo({ bruto: 30000, ss: 1905 });
    expect(t2.neto).toBeCloseTo(26095, 2);
  });

  it("mínimo personal y familiar", () => {
    expect(minimoPersonalFamiliar({}).total).toBe(5550);
    expect(minimoPersonalFamiliar({ hijos: 2, menores3: 1 }).total).toBe(5550 + (2400 + 2700 + 2800) / 2);
    expect(minimoPersonalFamiliar({ hijos: 2, menores3: 1 }, { conjunta: true }).total).toBe(5550 + 2400 + 2700 + 2800);
    expect(minimoPersonalFamiliar({ edad: "75mas", discapacidad: 65 }).total).toBe(5550 + 1150 + 1400 + 12000);
  });

  it("base del ahorro: pérdidas compensan intereses hasta el 25 %", () => {
    expect(baseAhorro(1000, -2000)).toBe(750);
    expect(baseAhorro(1000, 500)).toBe(1500);
    expect(baseAhorro(-100, 400)).toBe(300);
  });
});

describe("una declaración", () => {
  const base = { ccaa: "andalucia", personas: [{ bruto: 30000, ss: 1905, retenciones: 4500 }], familia: {} };

  it("trabajo solo: cuota estatal y autonómica media, retenciones y rango", () => {
    const r = calcularRenta(base);
    const estatal = cuotaEscala(26095) - cuotaEscala(5550);
    expect(r.cuotaEstatal).toBeCloseTo(estatal, 2);
    expect(r.cuotaIntegra).toBeCloseTo(estatal * 2, 2);
    expect(r.resultado).toBeCloseTo(estatal * 2 - 4500, 1);
    expect(r.rango[0]).toBeLessThan(r.resultado);
    expect(r.rango[1]).toBeGreaterThan(r.resultado);
  });

  it("la comunidad mueve el rango hacia donde suele ir", () => {
    const madrid = calcularRenta({ ...base, ccaa: "madrid" });
    const cat = calcularRenta({ ...base, ccaa: "cataluna" });
    expect(madrid.resultado).toBeLessThan(cat.resultado);
    expect(calcularRenta({ ...base, ccaa: "navarra" }).foral).toBe(true);
  });

  it("plan de pensiones: hasta 1.500 € y baja la cuota a tu tipo marginal", () => {
    const sin = calcularRenta(base);
    const con = calcularRenta({ ...base, personas: [{ ...base.personas[0], plan: 3000 }] });
    expect(con.plan).toBe(1500);
    expect(sin.resultado - con.resultado).toBeCloseTo(1500 * 0.3, 0); // 15 % estatal + 15 % autonómico
  });

  it("alquiler y ahorro suman; hipoteca de antes de 2013 y donativos deducen", () => {
    const r = calcularRenta({ ...base, inmobiliario: 2000, capitalMob: 500, ganancias: 1000, retencionesAhorro: 95, hipotecaPagada: 10000, donativos: 300 });
    expect(r.baseAhorro).toBe(1500);
    expect(r.cuotaAhorro).toBeCloseTo(285, 2);
    expect(r.deducHipoteca).toBeCloseTo(1356, 2);
    expect(r.deducDonativos).toBeCloseTo(200 + 20, 2);
    expect(r.retenciones).toBe(4595);
  });

  it("conjunta con una pareja sin ingresos suele salir mejor", () => {
    const m = compararModalidad(base, { bruto: 0, ss: 0 });
    expect(m.mejor).toBe("conjunta");
    const m2 = compararModalidad(base, { bruto: 30000, ss: 1905, retenciones: 4500 });
    expect(m2.mejor).toBe("individual");
  });

  it("ideas antes del 31 de diciembre", () => {
    const r = calcularRenta(base);
    const ideas = ideasFinDeAnio(base, r, { pareja: { bruto: 0, ss: 0 } });
    expect(ideas[0].k).toBe("plan");
    expect(ideas[0].importe).toBe(1500);
    expect(ideas[0].efecto).toBeLessThan(0);
    expect(ideas.find((i) => i.k === "conjunta").mejor).toBe("conjunta");
  });
});

describe("lo que sabe la app", () => {
  it("intereses en bruto, aportaciones al plan y alquileres", () => {
    const movs = [
      mk("INTERESES CUENTA", 81, "2026-06-30", "Inversiones"),
      mk("APORTACION PLAN DE PENSIONES INDEXADO", -500, "2026-03-01", "Ahorro e inversión"),
      mk("INTERESES CUENTA", 50, "2025-06-30", "Inversiones"),
    ];
    const d = datosDeLaApp({ movs, anio: 2026, alquileres: [{ nombre: "Piso", rendimiento: 1790 }], ganancias: { saldo: 1200, base: 900, retenciones: 30, ventas: [1, 2] } });
    expect(d.capitalMob).toBe(100);
    expect(d.retencionesAhorro).toBe(49);
    expect(d.plan).toBe(500);
    expect(d.inmobiliario).toBe(1790);
    expect(d.ganancias).toBe(900);
  });
});

describe("Comunidad de Madrid: escala y mínimos propios", () => {
  it("parte autonómica con la escala de Madrid y su mínimo de 5.956,65 €", () => {
    const r = calcularRenta({ ccaa: "madrid", personas: [{ bruto: 30000, ss: 1905, retenciones: 4500 }], familia: {} });
    const esc = [[13362.22, 8.5], [19004.63, 10.7], [35425.68, 12.8], [57320.4, 17.4], [Infinity, 20.5]];
    const aut = cuotaEscala(26095, esc) - cuotaEscala(5956.65, esc);
    expect(r.exacta).toBe(true);
    expect(r.cuotaAutonomica).toBeCloseTo(aut, 2);
    expect(r.cuotaEstatal).toBeCloseTo(cuotaEscala(26095) - cuotaEscala(5550), 2);
    expect(r.marginalGeneral).toBeCloseTo(0.15 + 0.128, 6);
    // Sin la incertidumbre de la escala, el rango es solo la holgura.
    expect(r.rango[1] - r.rango[0]).toBeLessThan(250);
  });
});

describe("Lo que la app ya sabe para la Renta", () => {
  it("junta el alquiler de la ficha, la hipoteca de la vivienda, los intereses y la nómina", async () => {
    const { reunirDatosRenta } = await import("../src/irpf.js");
    const d = (s) => new Date(s + "T12:00:00");
    const movs = [
      ...Array.from({ length: 12 }, (_, i) => ({ id: "a" + i, date: d(`2026-${String(i + 1).padStart(2, "0")}-03`), amount: 800, concept: "TRANSFERENCIA INQUILINO", category: "Alquileres cobrados", assetName: "Piso" })),
      { id: "ibi", date: d("2026-06-10"), amount: -400, concept: "IBI", category: "Impuestos y tasas", assetName: "Piso" },
      ...Array.from({ length: 12 }, (_, i) => ({ id: "h" + i, date: d(`2026-${String(i + 1).padStart(2, "0")}-01`), amount: -600, concept: "RECIBO PRESTAMO", category: "Hipoteca y préstamos", assetName: "Casa" })),
      { id: "n1", date: d("2026-01-28"), amount: 1900, concept: "NOMINA", category: "Nómina y pensión" },
      { id: "i1", date: d("2026-03-01"), amount: 81, concept: "INTERESES", category: "Inversiones" },
      { id: "p1", date: d("2026-11-20"), amount: -300, concept: "APORTACION PLAN DE PENSIONES", category: "Otros" },
    ];
    const assets = [
      { id: "x1", name: "Piso", emoji: "🏠", uso: "alquiler", categories: [], fiscal: { diasArrendado: 365, intereses: { 2026: 0 }, valorCatastral: 60000, pctConstruccion: 50, reduccion: 50 } },
      { id: "x2", name: "Casa", emoji: "🏡", uso: "vivienda", categories: [] },
    ];
    const r = reunirDatosRenta({ movs, assets, anio: 2026 });
    expect(r.alquileres).toHaveLength(1);
    expect(r.alquileres[0].faltan).toEqual([]);
    // 9.600 − 400 − 3 % × 60.000 × 50 % = 8.300, reducido al 50 % = 4.150
    expect(r.inmobiliario).toBeCloseTo(4150, 0);
    expect(r.hipoteca).toBe(7200);
    expect(r.nomina).toBe(1900);
    expect(r.capitalMob).toBeCloseTo(100, 2);
    expect(r.plan).toBe(300);
  });
});
