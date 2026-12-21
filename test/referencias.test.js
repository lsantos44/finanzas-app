import { describe, it, expect } from "vitest";
import { normalizePattern, referenciasCambiadas } from "../src/core.js";

/* El banco cambia la referencia de un Bizum que ya tenías (datos inventados). */
let n = 1;
const mov = (dia, amount, concept, extra = {}) => ({
  id: n++, bankId: "h:" + n, date: new Date(dia + "T12:00:00"), amount, concept, pattern: normalizePattern(concept),
  accountUid: "u1", cuenta: "c1", file: "Santander", at: 1000, ...extra,
});
const fila = (dia, amount, concept, bankId, extra = {}) => ({ date: dia, amount, concept, bankId, accountUid: "u1", cuenta: "c1", ...extra });
// Lo que siempre llega igual, para que la descarga cubra del 1 al 10.
const marco = () => [fila("2026-12-01", -30, "SUPERMERCADO SOL", "r1"), fila("2026-12-10", -12, "FARMACIA LUNA", "r2")];
const conMarco = (movs) => [mov("2026-12-01", -30, "SUPERMERCADO SOL", { bankId: "r1" }), mov("2026-12-10", -12, "FARMACIA LUNA", { bankId: "r2" }), ...movs];

describe("el banco cambia la referencia de un movimiento", () => {
  it("el Bizum con otro concepto y otra referencia no vuelve a entrar: el que tenías se queda con la nueva", () => {
    const viejo = mov("2026-12-05", -15, "BIZUM ENVIADO", { bankId: "h:viejo", category: "Restauración", confirmed: true });
    const r = referenciasCambiadas(conMarco([viejo]), [...marco(), fila("2026-12-05", -15, "ANA PEREZ", "h:nuevo")]);
    expect([...r.saltar]).toEqual([2]);
    expect(r.referencias).toEqual([{ id: viejo.id, bankId: "h:nuevo" }]);
    expect(r.papelera).toEqual([]);
  });

  it("también si cambia la fecha (hasta 3 días)", () => {
    const viejo = mov("2026-12-05", -15, "BIZUM A ANA", { bankId: "h:viejo" });
    expect([...referenciasCambiadas(conMarco([viejo]), [...marco(), fila("2026-12-08", -15, "BIZUM A ANA", "h:nuevo")]).saltar]).toEqual([2]);
    expect(referenciasCambiadas(conMarco([viejo]), [...marco(), fila("2026-12-09", -15, "BIZUM A ANA", "h:nuevo")]).saltar.size).toBe(0);
  });

  it("dos Bizum iguales de verdad: el banco sigue mandando el viejo, así que el nuevo entra", () => {
    const viejo = mov("2026-12-05", -15, "BIZUM A ANA", { bankId: "h:a" });
    const r = referenciasCambiadas(conMarco([viejo]), [...marco(), fila("2026-12-05", -15, "BIZUM A ANA", "h:a"), fila("2026-12-05", -15, "BIZUM A ANA", "h:a#2")]);
    expect(r.saltar.size).toBe(0);
  });

  it("otro importe, otra cuenta o en el borde de la descarga: no se toca", () => {
    const viejo = mov("2026-12-05", -15, "BIZUM A ANA", { bankId: "h:viejo" });
    expect(referenciasCambiadas(conMarco([viejo]), [...marco(), fila("2026-12-05", -16, "BIZUM A ANA", "h:nuevo")]).saltar.size).toBe(0);
    const otraCuenta = [fila("2026-12-01", -30, "X", "o1", { cuenta: "c2", accountUid: "u2" }), fila("2026-12-05", -15, "BIZUM A ANA", "h:nuevo", { cuenta: "c2", accountUid: "u2" }), fila("2026-12-10", -1, "Y", "o2", { cuenta: "c2", accountUid: "u2" })];
    expect(referenciasCambiadas(conMarco([viejo]), otraCuenta).saltar.size).toBe(0);
    // El viejo cae en el primer día de lo descargado: puede que la descarga venga cortada ahí.
    const borde = mov("2026-12-01", -15, "BIZUM A ANA", { bankId: "h:viejo" });
    expect(referenciasCambiadas(conMarco([borde]), [...marco(), fila("2026-12-01", -15, "ANA", "h:nuevo")]).saltar.size).toBe(0);
  });

  it("si ya entró repetido por la bandeja del servidor, el repetido va a la papelera y el tuyo se queda", () => {
    const viejo = mov("2026-12-05", -15, "BIZUM ENVIADO", { bankId: "h:viejo", confirmed: true, at: 1000 });
    const repetido = mov("2026-12-05", -15, "ANA PEREZ", { bankId: "h:nuevo", at: 5000 });
    const r = referenciasCambiadas(conMarco([viejo, repetido]), [...marco(), fila("2026-12-05", -15, "ANA PEREZ", "h:nuevo")]);
    expect(r.referencias).toEqual([{ id: viejo.id, bankId: "h:nuevo" }]);
    expect(r.papelera).toEqual([repetido.id]);
  });

  it("si ya lo arreglaste a mano (borraste uno de los dos), no hace nada más", () => {
    const viejo = mov("2026-12-05", -15, "BIZUM ENVIADO", { bankId: "h:viejo", at: 1000 });
    const repetido = mov("2026-12-05", -15, "ANA PEREZ", { bankId: "h:nuevo", at: 5000, omit: 9000 });
    const r = referenciasCambiadas(conMarco([viejo, repetido]), [...marco(), fila("2026-12-05", -15, "ANA PEREZ", "h:nuevo")]);
    expect(r).toEqual({ saltar: new Set(), referencias: [], papelera: [] });
    const viejoBorrado = { ...viejo, omit: 9000 }, repetidoVivo = { ...repetido, omit: undefined };
    const r2 = referenciasCambiadas(conMarco([viejoBorrado, repetidoVivo]), [...marco(), fila("2026-12-05", -15, "ANA PEREZ", "h:nuevo")]);
    expect(r2.papelera).toEqual([]);
  });

  it("si lo borraste y vuelve con otra referencia, no reaparece", () => {
    const borrado = mov("2026-12-05", -15, "BIZUM ENVIADO", { bankId: "h:viejo", omit: 9000 });
    const r = referenciasCambiadas(conMarco([borrado]), [...marco(), fila("2026-12-05", -15, "ANA PEREZ", "h:nuevo")]);
    expect([...r.saltar]).toEqual([2]);
    expect(r.referencias).toEqual([{ id: borrado.id, bankId: "h:nuevo" }]);
  });
});
