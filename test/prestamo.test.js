import { describe, expect, it } from "vitest";
import { calendarioAnual, estadoPrestamo, mesesEntre, saldoTras, simularAmortizacion, tipoMensual } from "../src/prestamo.js";

// Datos inventados: 200.000 € a 30 años (360 cuotas) al 3 % → cuota 843,21 €.
const P = { capital: 200000, cuota: 843.21, plazo: 360, pagadas: 60, ref: "2026-06-01" };

describe("préstamo francés", () => {
  it("saca el tipo implícito de capital, cuota y plazo", () => {
    expect(tipoMensual(200000, 843.21, 360) * 12).toBeCloseTo(0.03, 4);
    expect(tipoMensual(1200, 100, 12)).toBe(0);
  });
  it("estado a la fecha de referencia", () => {
    const e = estadoPrestamo(P, new Date("2026-06-01T12:00:00"));
    expect(e.pagadas).toBe(60);
    expect(e.tin).toBeCloseTo(0.03, 4);
    expect(e.deuda).toBeCloseTo(saldoTras(200000, 0.0025, 843.21, 60), -1);
    expect(e.interesesPagados + e.amortizado).toBeCloseTo(843.21 * 60, 2);
    expect(e.interesesTotales).toBeCloseTo(843.21 * 360 - 200000, 0);
    expect(e.proxima.interes + e.proxima.capital).toBeCloseTo(843.21, 2);
  });
  it("cada mes suma una cuota pagada", () => {
    expect(estadoPrestamo(P, new Date("2026-07-01T12:00:00")).pagadas).toBe(61);
    expect(estadoPrestamo(P, new Date("2026-06-30T12:00:00")).pagadas).toBe(60);
    expect(estadoPrestamo(P, new Date("2025-06-01T12:00:00")).pagadas).toBe(48);
    expect(mesesEntre("2026-12-01", "2027-01-01")).toBe(1);
  });
  it("cruce: la primera cuota con más capital que intereses", () => {
    const e = estadoPrestamo(P, new Date("2026-06-01T12:00:00"));
    expect(e.cruce).not.toBeNull();
    const r = e.r, c = 843.21;
    const interesDe = (k) => saldoTras(200000, r, c, k - 1) * r; // cuota número k
    expect(interesDe(e.cruce.cuota)).toBeLessThan(c / 2);
    expect(interesDe(e.cruce.cuota - 1)).toBeGreaterThanOrEqual(c / 2);
  });
  it("amortizar: reducir plazo ahorra más intereses que reducir cuota", () => {
    const e = estadoPrestamo(P, new Date("2026-06-01T12:00:00"));
    const s = simularAmortizacion(e, 10000);
    expect(s.plazo.meses).toBeGreaterThan(0);
    expect(s.plazo.ahorro).toBeGreaterThan(s.cuotaMenor.ahorro);
    expect(s.cuotaMenor.menos).toBeGreaterThan(0);
    expect(simularAmortizacion(e, 10000, 0.5).plazo.ahorro).toBeCloseTo(s.plazo.ahorro - 50, 6);
  });
  it("con el capital pendiente del banco recalcula desde ahí (hipoteca variable)", () => {
    const e = estadoPrestamo({ ...P, cuota: 950, pendiente: 180000 }, new Date("2026-06-01T12:00:00"));
    expect(e.deuda).toBeCloseTo(180000, 0);
    expect(e.tin).toBeGreaterThan(0.03);
  });
  it("con el tipo fijo conocido, la deuda es el valor de las cuotas que quedan", () => {
    const e = estadoPrestamo({ ...P, tin: 3 }, new Date("2026-06-01T12:00:00"));
    expect(e.tinDado).toBe(true);
    expect(e.deuda).toBeCloseTo(saldoTras(200000, 0.0025, 843.21, 60), -1);
    expect(e.aviso).toBeNull();
    const raro = estadoPrestamo({ ...P, tin: 3.5 }, new Date("2026-06-01T12:00:00"));
    expect(raro.aviso.cuotaTeorica).toBeGreaterThan(843.21 * 1.01);
  });
  it("calendario anual: suma las cuotas y acaba en cero", () => {
    const cal = calendarioAnual({ ...P, tin: 3 }, new Date("2026-06-01T12:00:00"));
    const total = cal.reduce((t, a) => t + a.intereses + a.capital, 0);
    expect(total).toBeCloseTo(843.21 * 360, -2);
    expect(cal.at(-1).deuda).toBeLessThan(1);
    expect(cal.find((a) => a.anio === 2025).pasado).toBe(true);
    expect(cal.find((a) => a.anio === 2027).pasado).toBe(false);
  });
  it("sin datos suficientes no inventa", () => {
    expect(estadoPrestamo({ capital: 1000 })).toBeNull();
    const fin = estadoPrestamo({ ...P, pagadas: 360 }, new Date("2026-06-01T12:00:00"));
    expect(fin.deuda).toBe(0);
    expect(fin.proxima).toBeNull();
  });
});
