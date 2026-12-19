import { describe, it, expect, afterEach } from "vitest";
import { buildICS, fmtE, fmtE0, nfEUR, setPrivado } from "../src/core.js";

describe("modo privacidad", () => {
  afterEach(() => setPrivado(false));
  it("tapa los importes de pantalla y los devuelve al quitarlo", () => {
    expect(fmtE(1234.5)).toMatch(/1\.234,50/);
    setPrivado(true);
    expect(fmtE(1234.5)).toBe("••••\u00a0€");
    expect(fmtE0(-80)).toBe("••••\u00a0€");
    expect(nfEUR.format(10)).toBe("••••\u00a0€");
    setPrivado(false);
    expect(fmtE0(1234)).toMatch(/1\.234/);
  });
  it("el calendario exportado lleva los importes de verdad aunque esté activo", () => {
    setPrivado(true);
    const ics = buildICS([{ date: new Date(2026, 11, 20), amount: 42.5, label: "CARGO EJEMPLO", cadence: "mensual" }]);
    expect(ics).toMatch(/42\\?,50/); // en ICS las comas van escapadas
    expect(ics).not.toContain("••••");
  });
});
