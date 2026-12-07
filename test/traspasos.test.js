import { describe, it, expect } from "vitest";
import { classifyForImport, emparejarTraspasos, entidadIban, DEFAULT_RULES, PRIO, normalizePattern } from "../src/core.js";
import { mk } from "./helpers.js";

// Datos inventados. Por la conexión con el banco, tus traspasos y lo que mandas al bróker
// llegan con TU nombre como concepto.
const YO = "ANA PEREZ GOMEZ";
const en = (cuenta, m, extra = {}) => Object.assign(m, { accountUid: cuenta }, extra);
const cat = (dec, m) => dec.get(m.id).cat;

describe("tus traspasos y tus aportaciones con tu propio nombre", () => {
  it("los 500 € vuelven a Ahorro aunque la regla del concepto diga Traspasos", () => {
    const hist = [
      en("A", mk(YO, -300, "2026-10-10", "Traspasos entre cuentas")),
      en("A", mk(YO, -500, "2026-10-05", "Ahorro e inversión")),
      en("A", mk(YO, -85, "2026-10-03", "Parking"), { assetName: "Garaje" }),
    ];
    // La regla sin importe que quedó al corregir el traspaso.
    const vieja = { k: normalizePattern(YO), cat: "Traspasos entre cuentas", prio: PRIO.personal, scope: "personal" };
    const fresh = [en("A", mk(YO, -500, "2026-11-05")), en("A", mk(YO, -85, "2026-11-03"))];
    const dec = classifyForImport(fresh, hist, [vieja, ...DEFAULT_RULES], { assetMem: { [normalizePattern(YO)]: "Garaje" } });
    expect(dec.get(fresh[0].id)).toMatchObject({ cat: "Ahorro e inversión", asset: null, confirmed: true });
    expect(dec.get(fresh[1].id)).toMatchObject({ cat: "Parking", asset: "Garaje" });
  });

  it("un traspaso entre dos cuentas tuyas se reconoce por las dos mitades", () => {
    const sale = en("A", mk(YO, -1200, "2026-11-10")), entra = en("B", mk(YO, 1200, "2026-11-11"));
    const dec = classifyForImport([sale, entra], [], DEFAULT_RULES);
    expect(cat(dec, sale)).toBe("Traspasos entre cuentas");
    expect(cat(dec, entra)).toBe("Traspasos entre cuentas");
    expect(dec.get(sale.id).confirmed).toBe(true);
  });

  it("no empareja en la misma cuenta, con Bizum, lejos en el tiempo ni contra algo ya clasificado", () => {
    const misma = [en("A", mk(YO, -40, "2026-11-10")), en("A", mk(YO, 40, "2026-11-10"))];
    expect(emparejarTraspasos(misma).fresh.size).toBe(0);
    const bizum = [en("A", mk("BIZUM ENVIADO LUIS", -25, "2026-11-10")), en("B", mk("BIZUM RECIBIDO EVA", 25, "2026-11-10"))];
    expect(emparejarTraspasos(bizum).fresh.size).toBe(0);
    const lejos = [en("A", mk(YO, -70, "2026-11-01")), en("B", mk(YO, 70, "2026-11-09"))];
    expect(emparejarTraspasos(lejos).fresh.size).toBe(0);
    const nomina = en("B", mk("EMPRESA INVENTADA SL", 900, "2026-11-10", "Nómina y pensión"));
    expect(emparejarTraspasos([en("A", mk(YO, -900, "2026-11-10"))], [nomina]).fresh.size).toBe(0);
  });

  it("si la otra mitad ya estaba (sin clasificar), también pasa a traspaso", () => {
    const vieja = en("B", mk(YO, 250, "2026-11-10"));
    vieja.category = "Otros ingresos"; vieja.confirmed = false;
    const nueva = en("A", mk(YO, -250, "2026-11-09"));
    const p = emparejarTraspasos([nueva], [vieja]);
    expect([...p.fresh]).toEqual([nueva.id]);
    expect([...p.existing]).toEqual([vieja.id]);
  });

  it("por la cuenta de destino: tuya, del bróker o una a la que ya mandaste", () => {
    const mia = en("A", mk(YO, -300, "2026-11-10"), { cpIban: "ES00 2100 0000 0000 0000 0001" });
    const broker = en("A", mk(YO, -500, "2026-11-05"), { cpIban: "ES0015440000000000000002" });
    const casero = en("A", mk("PERSONA INVENTADA", -85, "2026-11-03"), { cpIban: "ES0000490000000000000003" });
    const hist = [en("A", mk("OTRO NOMBRE", -90, "2026-10-03", "Parking"), { cpIban: "ES0000490000000000000003" })];
    const dec = classifyForImport([mia, broker, casero], hist, DEFAULT_RULES, { ibansPropios: ["ES0021000000000000000001"] });
    expect(cat(dec, mia)).toBe("Traspasos entre cuentas");
    expect(cat(dec, broker)).toBe("Ahorro e inversión");
    expect(cat(dec, casero)).toBe("Parking");
    expect(entidadIban("ES00 1544 0000")).toBe("1544");
  });

  it("el texto de la transferencia cuenta cuando el concepto es solo un nombre", () => {
    const m = en("A", mk(YO, -500, "2026-11-05"), { detalle: "Aportacion MyInvestor" });
    expect(cat(classifyForImport([m], [], DEFAULT_RULES), m)).toBe("Ahorro e inversión");
  });
});

describe("traspasos: lo que no lo es", () => {
  it("una compra en un comercio y su devolución en otra cuenta no son un traspaso", () => {
    const compra = en("A", mk("AMAZON EU SARL", -30, "2026-11-10")), dev = en("B", mk("AMAZON EU SARL", 30, "2026-11-11"));
    expect(emparejarTraspasos([compra, dev]).fresh.size).toBe(0);
  });
});

describe("el activo del garaje sigue en los 85 €", () => {
  it("con regla por importe sin activo, el activo sale de tus 85 € anteriores", () => {
    const hist = [
      en("A", mk(YO, -85, "2026-09-03", "Parking"), { assetName: "Garaje" }),
      en("A", mk(YO, -85, "2026-10-03", "Parking"), { assetName: "Garaje" }),
      en("A", mk(YO, -500, "2026-10-05", "Ahorro e inversión")),
    ];
    const k = normalizePattern(YO);
    const reglas = [
      { k, cat: "Parking", prio: PRIO.personal, scope: "personal", sign: "-", min: 72.25, max: 97.75 },
      { k, cat: "Ahorro e inversión", prio: PRIO.personal, scope: "personal", sign: "-", min: 425, max: 575 },
      ...DEFAULT_RULES,
    ];
    const fresh = [en("A", mk(YO, -85, "2026-11-03")), en("A", mk(YO, -500, "2026-11-05"))];
    const dec = classifyForImport(fresh, hist, reglas, { assetMem: { [k]: "Garaje" } });
    expect(dec.get(fresh[0].id)).toMatchObject({ cat: "Parking", asset: "Garaje" });
    expect(dec.get(fresh[1].id)).toMatchObject({ cat: "Ahorro e inversión", asset: null });
  });
});

describe("activos con el mismo nombre", async () => {
  const { juntarActivosRepetidos } = await import("../src/core.js");
  it("se quedan en uno: el que tiene valor, con las categorías de los dos", () => {
    const assets = [
      { id: "a1", name: "Coche", emoji: "🚗", value: 20000, categories: ["Combustible"] },
      { id: "a2", name: "coche", emoji: "🅿️", categories: ["Parking"], detalle: "plaza" },
      { id: "a3", name: "Casa", emoji: "🏠", categories: [] },
    ];
    const { assets: r, renombres } = juntarActivosRepetidos(assets);
    expect(r.map((a) => a.id)).toEqual(["a1", "a3"]);
    expect(r[0]).toMatchObject({ name: "Coche", emoji: "🚗", value: 20000, categories: ["Combustible", "Parking"] });
    expect(renombres.get("coche")).toBe("Coche");
    const sin = [{ id: "x", name: "Casa" }];
    expect(juntarActivosRepetidos(sin).assets).toBe(sin);
  });
});

describe("repetidos al reconectar el banco", async () => {
  const { sinRepetidosDeSesion, repetidosDeSesion } = await import("../src/core.js");
  // Datos inventados: la misma cuenta bajada con dos conexiones (uid distinto), sin referencia fija.
  const dia = (d) => new Date(2026, 10, d, 12);
  const base = [
    { c: "SUPER EJEMPLO", a: -23.4, d: 3 }, { c: "CAFETERIA EJEMPLO", a: -2.1, d: 4 }, { c: "CAFETERIA EJEMPLO", a: -2.1, d: 4 },
    { c: "NOMINA EJEMPLO", a: 1500, d: 5 }, { c: "GASOLINERA EJEMPLO", a: -50, d: 7 },
  ];
  const deSesion = (uid, desde = 1, extra = {}) => base.map((x, i) => ({ id: desde + i, date: dia(x.d), concept: x.c, pattern: x.c, amount: x.a, bankId: `h:${uid}:${i}`, accountUid: uid, ...extra }));
  const filas = (uid, extra = {}) => base.map((x, i) => ({ date: `2026-11-${String(x.d).padStart(2, "0")}`, concept: x.c, amount: x.a, bankId: `h:${uid}:${i}`, accountUid: uid, ...extra }));

  it("al bajar otra vez la misma cuenta con otra conexión no entra nada repetido", () => {
    expect(sinRepetidosDeSesion(deSesion("aaaa"), filas("bbbb"))).toHaveLength(0);
  });
  it("lo nuevo de verdad sí entra, y los dos cafés iguales de la misma conexión se quedan", () => {
    const nuevas = [...filas("bbbb"), { date: "2026-11-08", concept: "LIBRERIA EJEMPLO", amount: -12, bankId: "h:bbbb:9", accountUid: "bbbb" }];
    expect(sinRepetidosDeSesion(deSesion("aaaa"), nuevas).map((r) => r.concept)).toEqual(["LIBRERIA EJEMPLO"]);
    expect(repetidosDeSesion(deSesion("aaaa"))).toEqual([]);
  });
  it("con la huella de la cuenta basta un movimiento; con huellas distintas son cuentas distintas", () => {
    const una = [{ date: "2026-11-03", concept: "SUPER EJEMPLO", amount: -23.4, bankId: "x1", accountUid: "bbbb", cuenta: "H1" }];
    expect(sinRepetidosDeSesion(deSesion("aaaa", 1, { cuenta: "H1" }), una)).toHaveLength(0);
    expect(sinRepetidosDeSesion(deSesion("aaaa", 1, { cuenta: "H2" }), una)).toHaveLength(1);
  });
  it("dos cuentas distintas con algún cargo igual no se juntan", () => {
    const otra = [{ date: "2026-11-03", concept: "SUPER EJEMPLO", amount: -23.4, bankId: "y1", accountUid: "cccc" }, { date: "2026-11-09", concept: "OTRA COSA", amount: -5, bankId: "y2", accountUid: "cccc" }, { date: "2026-11-06", concept: "MAS COSAS", amount: -8, bankId: "y3", accountUid: "cccc" }];
    expect(sinRepetidosDeSesion(deSesion("aaaa"), otra)).toHaveLength(3);
  });
  it("limpia los que ya entraron: se queda el revisado y el resto a la papelera", () => {
    const a = deSesion("aaaa", 1);
    const b = deSesion("bbbb", 100).map((m, i) => (i === 0 ? { ...m, confirmed: true } : m));
    const fuera = repetidosDeSesion([...a, ...b]);
    expect(fuera).toHaveLength(5);
    expect(fuera).toContain(1); // el súper de la primera conexión sale: el revisado es el de la segunda
    expect(fuera).not.toContain(100);
    expect(repetidosDeSesion([...a, ...b.map((m) => (fuera.includes(m.id) ? m : m))].map((m) => (fuera.includes(m.id) ? { ...m, omit: 1 } : m)))).toEqual([]);
  });
});
