import { describe, it, expect } from "vitest";
import { avisoActivo, compararCambio, completitud, costeVehiculo, curvaValor, datosRentaAnio, estadoAlquiler, partesDe, proximaActualizacion, rentaActualizada, resumenFicha, vencimientos } from "../src/ficha.js";
import { mk } from "./helpers.js";

const HOY = new Date("2026-12-20T12:00:00");
const conActivo = (m, nombre) => ({ ...m, assetName: nombre });

const piso = { id: "p", name: "Piso", emoji: "🔑", categories: [], uso: "alquiler", value: 150000, contrato: { renta: 750, inicio: "2025-01-15", fin: "2030-01-14" } };
const coche = { id: "c", name: "Coche", emoji: "🚗", categories: ["Combustible"], value: 9000, compra: { precio: 18000, fecha: "2021-06" }, valorFecha: "2026-12-01", kmAnio: 12000 };
const movs = [
  ...Array.from({ length: 12 }, (_, i) => conActivo(mk("TRANSFERENCIA ALQUILER PISO", 750, `2026-${String(i + 1).padStart(2, "0")}-02`, "Alquileres cobrados"), "Piso")),
  conActivo(mk("RECIBO COMUNIDAD", -80, "2026-03-05", "Vivienda"), "Piso"),
  conActivo(mk("ADEUDO SEGURO HOGAR POLIZA 1", -230, "2026-01-10", "Seguros"), "Piso"),
  conActivo(mk("AYUNTAMIENTO IBI URBANA", -410, "2025-11-20", "Impuestos"), "Piso"),
  conActivo(mk("TRASPASO", -500, "2026-04-01", "Traspasos entre cuentas"), "Piso"),
  mk("REPSOL ESTACION", -60, "2026-12-10", "Combustible"),
  mk("REPSOL ESTACION", -60, "2025-12-25", "Combustible"), // fuera de los 12 meses
  conActivo(mk("MAPFRE SEGURO AUTOMOVIL", -480, "2026-01-05", "Seguros"), "Coche"),
  conActivo(mk("ITV ESTACION", -46, "2025-03-20", "Taller y mantenimiento"), "Coche"),
];
const assets = [piso, coche];

describe("partes y resumen", () => {
  it("reúne lo de cada activo, por categoría o asignado a mano, sin traspasos", () => {
    const p = partesDe(movs, assets, "Piso");
    expect(p).toHaveLength(15);
    expect(p[0].date >= p.at(-1).date).toBe(true);
    expect(partesDe(movs, assets, "Coche").filter((x) => x.cat === "Combustible")).toHaveLength(2);
  });

  it("los últimos 12 meses: ingresos, gastos, neto al mes y desglose", () => {
    const r = resumenFicha(piso, partesDe(movs, assets, "Piso"), HOY);
    expect(r.meses).toHaveLength(12);
    expect(r.meses.at(-1).label).toBe("dic");
    expect(r.ingreso).toBe(750 * 12);
    expect(r.nMeses).toBe(12);
    expect(r.alMes).toBeCloseTo((9000 - 310) / 12, 6);
    expect(r.desglose.map(([c]) => c)).toEqual(["Seguros", "Vivienda"]);
  });
});

describe("alquiler", () => {
  it("último cobro, día habitual y aviso si no ha llegado el día que dijiste", () => {
    const p = partesDe(movs, assets, "Piso");
    const a = estadoAlquiler(piso, p, HOY);
    expect(a.esteMes).toBe(true);
    expect(a.diaTipico).toBe(2);
    expect(a.sinCobrar).toBe(false);
    const enero = new Date("2027-01-07T12:00:00");
    expect(estadoAlquiler({ ...piso, contrato: { ...piso.contrato, avisarDia: 5 } }, p, enero).sinCobrar).toBe(true);
    expect(estadoAlquiler(piso, p, enero).sinCobrar).toBe(false); // sin pedirlo no se avisa
  });

  it("el aniversario del contrato y la renta actualizada", () => {
    expect(proximaActualizacion(piso.contrato, HOY).toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(proximaActualizacion({ inicio: "2025-01-15", fin: "2026-12-31" }, HOY)).toBeNull();
    expect(rentaActualizada(750, 2.2)).toBe(766.5);
  });
});

describe("vencimientos y avisos", () => {
  it("recibos anuales a partir del cobro del año pasado; lo que pones tú manda", () => {
    const p = partesDe(movs, assets, "Piso");
    const v = vencimientos(piso, p, HOY);
    const seguro = v.find((x) => x.clave === "seguro");
    expect(seguro.label).toBe("Seguro de hogar");
    expect(seguro.date.toISOString().slice(0, 10)).toBe("2027-01-10");
    expect(v.find((x) => x.clave === "ibi").date.getFullYear()).toBe(2026); // nov 2026: aún «pendiente»
    const v2 = vencimientos({ ...piso, seguroRenueva: "03-01" }, p, HOY);
    expect(v2.find((x) => x.clave === "seguro").deducido).toBe(false);
    expect(v2.find((x) => x.clave === "seguro").amount).toBe(230);
  });

  it("la tarjeta: lo urgente primero y, si no, el cobro del mes", () => {
    const p = partesDe(movs, assets, "Piso");
    expect(avisoActivo(piso, p, HOY).texto).toMatch(/^Seguro: renueva en 21 días/);
    const sinSeguro = p.filter((x) => x.cat !== "Seguros");
    const sinRenta = { ...piso, contrato: { renta: 750 } };
    expect(avisoActivo(sinRenta, sinSeguro, HOY)).toEqual({ tono: "ok", texto: "Cobrado el 2 dic" });
  });
});

describe("vehículo", () => {
  it("coste real con la pérdida de valor y por km", () => {
    const p = partesDe(movs, assets, "Coche");
    const r = resumenFicha(coche, p, HOY);
    const c = costeVehiculo(coche, r, HOY);
    expect(c.perdida).toBeCloseTo(9000 / 66, 1); // jun 2021 → dic 2026
    expect(c.total).toBeCloseTo(c.caja + c.perdida, 6);
    expect(c.porKm).toBeCloseTo((c.total * 12) / 12000, 6);
    expect(c.segmentos.some((s) => s.valor)).toBe(true);
  });

  it("sin precio de compra no inventa la pérdida de valor", () => {
    const r = resumenFicha(coche, [], HOY);
    expect(costeVehiculo({ ...coche, compra: undefined }, r, HOY).perdida).toBeNull();
    expect(curvaValor({ ...coche, compra: undefined }, HOY)).toBeNull();
  });

  it("curva de valor y comparar con uno nuevo", () => {
    const cv = curvaValor(coche, HOY);
    expect(cv.tasa).toBeLessThan(0);
    expect(cv.futuro.v).toBeLessThan(9000);
    const cmp = compararCambio({ valor: 9000, gastoMes: 200, tallerMes: 40, precioNuevo: 25000 });
    expect(cmp.seguir).toBeCloseTo(200 * 60 + 9000 * (1 - 0.9 ** 5), 6);
    expect(cmp.cambiar).toBeCloseTo(180 * 60 + 25000 * (1 - 0.85 ** 5), 6);
    expect(compararCambio({ valor: 9000, gastoMes: 200, precioNuevo: 0 })).toBeNull();
  });
});

describe("completar la ficha y la renta del año", () => {
  it("separa lo que sabe la app de lo que falta", () => {
    const c = completitud(piso, partesDe(movs, assets, "Piso"), 0, HOY);
    expect(c.sabe.map((s) => s.l)).toContain("Alquiler cobrado");
    expect(c.pide.find((x) => x.k === "fianza").hecho).toBe(false);
    expect(c.pide.find((x) => x.k === "renta").hecho).toBe(true);
    expect(c.hechos).toBeLessThan(c.total);
  });

  it("ingresos y gastos de un año con su desglose", () => {
    const d = datosRentaAnio(partesDe(movs, assets, "Piso"), 2026);
    expect(d.ingreso).toBe(9000);
    expect(d.gasto).toBe(310);
    expect(d.cats).toEqual([["Seguros", 230], ["Vivienda", 80]]);
  });
});
