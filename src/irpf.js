import { calcImputacion } from "./core.js";
import { datosRentaAnio, partesDe, rentaDeInmueble } from "./ficha.js";
import { impuestoAhorro, resumenAnual, ventasFIFO } from "./fiscal-inversiones.js";

/* ============================================================
   ESTIMACIÓN DE LA RENTA (IRPF, territorio común) — sin interfaz; pruebas en test/irpf.test.js
   ============================================================
   Lo que sí se calcula con las reglas de la ley:
   - Trabajo: bruto − Seguridad Social y cuotas − 2.000 € de otros gastos − reducción por
     rendimientos del trabajo (art. 20, valores desde 2024).
   - Base general: trabajo + alquileres (ya reducidos) + imputaciones − plan de pensiones
     (máximo 1.500 € y 30 % del trabajo) − 3.400 € si es conjunta.
   - Base del ahorro: intereses y dividendos + ganancias por ventas, compensándose entre sí hasta
     el 25 %. Tipos del ahorro de fiscal-inversiones.js.
   - Mínimo personal y familiar (estatal), deducción por hipoteca de antes de 2013 (15 % de hasta
     9.040 €) y donativos (80 % de los primeros 250 €, 40 % del resto).
   Lo que es aproximado y por eso se da un rango:
   - La escala autonómica: se usa la estatal como escala media y el rango se abre hacia donde
     suele ir cada comunidad. País Vasco y Navarra (forales) no se calculan.
   - Deducciones autonómicas (alquiler, guardería…): solo si las pones tú.
   No es asesoramiento fiscal: es para planificar y para contrastar el borrador. */

export const ESCALA_ESTATAL = [[12450, 9.5], [20200, 12], [35200, 15], [60000, 18.5], [300000, 22.5], [Infinity, 24.5]];

// Cómo suele quedar la parte autonómica frente a la escala media: [más baja, más alta].
const SESGO = { bajo: [0.85, 1.0], medio: [0.95, 1.05], alto: [1.0, 1.12] };
export const CCAA = [
  ["andalucia", "Andalucía", "medio"], ["aragon", "Aragón", "medio"], ["asturias", "Principado de Asturias", "alto"],
  ["baleares", "Illes Balears", "medio"], ["canarias", "Canarias", "medio"], ["cantabria", "Cantabria", "medio"],
  ["castillalamancha", "Castilla-La Mancha", "medio"], ["castillayleon", "Castilla y León", "medio"], ["cataluna", "Cataluña", "alto"],
  ["ceuta", "Ceuta", "medio"], ["extremadura", "Extremadura", "medio"], ["galicia", "Galicia", "medio"], ["madrid", "Comunidad de Madrid", "bajo"],
  ["melilla", "Melilla", "medio"], ["murcia", "Región de Murcia", "medio"], ["rioja", "La Rioja", "medio"], ["valencia", "Comunitat Valenciana", "alto"],
  ["paisvasco", "País Vasco", "foral"], ["navarra", "Navarra", "foral"],
].map(([k, l, sesgo]) => ({ k, l, sesgo }));

/* Escalas autonómicas exactas, copiadas de la norma de cada comunidad. Con una, la parte autonómica
   se calcula con su escala y sus mínimos (si los tiene propios) y el rango se estrecha. */
export const ESCALAS_AUTONOMICAS = {
  // Comunidad de Madrid: art. 1 del Texto Refundido (Decreto Legislativo 1/2010), tal como la
  // recoge el Manual práctico de Renta 2025 de la Agencia Tributaria. Sus mínimos son los estatales
  // incrementados (5.956,65 € el personal, 1.234,26 € y 1.502,58 € por edad, 3.219,81 € y 9.659,44 €
  // por discapacidad: todos ×1,07327); a los de descendientes se aplica el mismo factor.
  madrid: {
    escala: [[13362.22, 8.5], [19004.63, 10.7], [35425.68, 12.8], [57320.4, 17.4], [Infinity, 20.5]],
    minimos: (familia, opc) => {
      const m = minimoPersonalFamiliar(familia, opc);
      const f = 5956.65 / 5550;
      return m.total * f;
    },
    fuente: "Escala y mínimos de la Comunidad de Madrid (Manual de Renta 2025 de la Agencia Tributaria)",
  },
};

const r2 = (v) => Math.round(v * 100) / 100;
// «1.500» (toLocaleString no separa los miles de cuatro cifras en español).
const miles = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export function cuotaEscala(base, escala = ESCALA_ESTATAL) {
  let t = 0, prev = 0;
  for (const [hasta, tipo] of escala) {
    if (base <= prev) break;
    t += (Math.min(base, hasta) - prev) * tipo / 100;
    prev = hasta;
  }
  return t;
}
const tipoEn = (base, escala = ESCALA_ESTATAL) => (escala.find(([hasta]) => base < hasta) || escala.at(-1))[1];

/* Reducción por obtención de rendimientos del trabajo (art. 20 LIRPF, desde 2024), sobre el
   rendimiento neto previo (bruto menos Seguridad Social y cuotas, sin los 2.000 €). Solo si las
   demás rentas no pasan de 6.500 €. */
export function reduccionTrabajo(rnPrevio, otrasRentas = 0) {
  if (otrasRentas > 6500 || rnPrevio <= 0) return 0;
  if (rnPrevio <= 14852) return 7302;
  if (rnPrevio <= 17673.52) return 7302 - 1.75 * (rnPrevio - 14852);
  if (rnPrevio <= 19747.5) return 2364.34 - 1.14 * (rnPrevio - 17673.52);
  return 0;
}

export function rendimientoTrabajo({ bruto = 0, ss = 0, cuotas = 0 } = {}, otrasRentas = 0) {
  const previo = Math.max(0, bruto - ss - Math.min(cuotas || 0, 500));
  const otros = Math.min(2000, previo);
  const reduccion = Math.min(reduccionTrabajo(previo, otrasRentas), previo - otros);
  return { bruto, ss, previo, otros, reduccion, neto: Math.max(0, previo - otros - reduccion) };
}

/* Mínimo personal y familiar (cuantías estatales). `hijosMitad`: los hijos se reparten con el
   otro progenitor (lo normal si cada uno hace la suya). */
export function minimoPersonalFamiliar({ edad = "menos65", discapacidad = 0, hijos = 0, menores3 = 0, hijosMitad = true, ascendientes = 0, ascendientes75 = 0 } = {}, { conjunta = false } = {}) {
  let m = 5550 + (edad === "65a74" || edad === "75mas" ? 1150 : 0) + (edad === "75mas" ? 1400 : 0);
  let desc = 0;
  for (let i = 0; i < hijos; i++) desc += [2400, 2700, 4000][i] ?? 4500;
  desc += Math.min(menores3, hijos) * 2800;
  if (hijosMitad && !conjunta) desc /= 2;
  const asc = ascendientes * 1150 + Math.min(ascendientes75, ascendientes) * 1400;
  const disc = discapacidad >= 65 ? 12000 : discapacidad >= 33 ? 3000 : 0;
  return { personal: m, descendientes: desc, ascendientes: asc, discapacidad: disc, total: m + desc + asc + disc };
}

/* Base del ahorro: saldos de rendimientos (intereses, dividendos) y de ganancias; uno negativo
   compensa al otro hasta el 25 % (art. 49). */
export function baseAhorro(capitalMob, ganancias) {
  let rcm = capitalMob, gp = ganancias;
  if (rcm < 0 && gp > 0) { const c = Math.min(-rcm, gp * 0.25); gp -= c; rcm = 0; }
  if (gp < 0 && rcm > 0) { const c = Math.min(-gp, rcm * 0.25); rcm -= c; gp = 0; }
  return Math.max(0, rcm) + Math.max(0, gp);
}

/* Una declaración. Importes anuales en euros. */
export function calcularRenta(d) {
  const { ccaa = "madrid", personas = [], inmobiliario = 0, imputaciones = 0, capitalMob = 0, ganancias = 0,
    retencionesAhorro = 0, donativos = 0, hipotecaPagada = 0, otrasDeducciones = 0, conjunta = false, familia = {} } = d;
  const reg = CCAA.find((c) => c.k === ccaa) || CCAA[0];
  if (reg.sesgo === "foral") return { foral: true, comunidad: reg.l };
  const otrasRentas = inmobiliario + imputaciones + capitalMob + Math.max(0, ganancias);
  const trabajos = personas.map((p) => rendimientoTrabajo(p, otrasRentas));
  const trabajo = trabajos.reduce((t, x) => t + x.neto, 0);
  // Plan de pensiones: el límite es por persona (1.500 € y 30 % de su trabajo).
  const plan = personas.reduce((t, p, i) => t + Math.min(p.plan || 0, 1500, 0.3 * trabajos[i].neto), 0);
  const generalBruta = trabajo + inmobiliario + imputaciones;
  let general = Math.max(0, generalBruta - plan);
  let ahorro = baseAhorro(capitalMob, ganancias);
  // Conjunta (biparental): 3.400 € menos, primero de la general y lo que sobre, del ahorro.
  if (conjunta) { const r = Math.min(3400, general); general -= r; ahorro = Math.max(0, ahorro - (3400 - r)); }
  const min = minimoPersonalFamiliar(familia, { conjunta });
  const minGeneral = Math.min(min.total, general);
  const minAhorro = Math.min(min.total - minGeneral, ahorro);

  const estatal = Math.max(0, cuotaEscala(general) - cuotaEscala(minGeneral));
  const exacta = ESCALAS_AUTONOMICAS[reg.k];
  let autonomicaMedia = estatal; // sin escala exacta: la estatal como escala media
  let minA = min.total;
  if (exacta) {
    minA = exacta.minimos ? exacta.minimos(familia, { conjunta }) : min.total;
    autonomicaMedia = Math.max(0, cuotaEscala(general, exacta.escala) - cuotaEscala(Math.min(minA, general), exacta.escala));
  }
  const [bajo, alto] = exacta ? [1, 1] : SESGO[reg.sesgo];
  const cuotaAhorro = Math.max(0, impuestoAhorro(ahorro) - impuestoAhorro(minAhorro));
  const baseLiq = general + ahorro;
  const deducHipoteca = 0.15 * Math.min(9040, hipotecaPagada || 0);
  const don = Math.min(donativos || 0, 0.1 * baseLiq);
  const deducDonativos = 0.8 * Math.min(250, don) + 0.4 * Math.max(0, don - 250);
  const deducciones = deducHipoteca + deducDonativos + (otrasDeducciones || 0);
  const retTrabajo = personas.reduce((t, p) => t + (p.retenciones || 0), 0);
  const retenciones = retTrabajo + (retencionesAhorro || 0);
  const resultadoCon = (aut) => Math.max(0, estatal + aut + cuotaAhorro - deducciones) - retenciones;
  const centro = resultadoCon(autonomicaMedia * (bajo + alto) / 2);
  const extremos = [resultadoCon(autonomicaMedia * bajo), resultadoCon(autonomicaMedia * alto)];
  // Lo que no sabemos de los datos (pequeños ajustes, redondeos): ±2 % de la cuota y 50 € mínimo.
  const holgura = Math.max(50, 0.02 * (estatal * 2 + cuotaAhorro));
  const cuotaIntegra = estatal + autonomicaMedia * (bajo + alto) / 2 + cuotaAhorro;
  return {
    comunidad: reg.l, sesgo: reg.sesgo, conjunta,
    trabajos, trabajo, plan, inmobiliario, imputaciones, capitalMob, ganancias,
    baseGeneral: general, baseAhorro: ahorro, minimo: min, minGeneral, minAhorro,
    cuotaEstatal: estatal, cuotaAutonomica: autonomicaMedia * (bajo + alto) / 2, cuotaAhorro, cuotaIntegra,
    deducciones, deducHipoteca, deducDonativos, cuotaLiquida: Math.max(0, cuotaIntegra - deducciones),
    retenciones, retTrabajo, retencionesAhorro,
    resultado: r2(centro), // > 0 a pagar, < 0 a devolver
    rango: [r2(Math.min(...extremos) - holgura), r2(Math.max(...extremos) + holgura)],
    exacta: !!exacta, fuenteEscala: exacta?.fuente || null, minimoAutonomico: r2(minA),
    marginalGeneral: (tipoEn(general) + (exacta ? tipoEn(general, exacta.escala) : tipoEn(general) * (bajo + alto) / 2)) / 100,
    marginalAhorro: (ahorro < 6000 ? 0.19 : ahorro < 50000 ? 0.21 : ahorro < 200000 ? 0.23 : ahorro < 300000 ? 0.27 : 0.3),
  };
}

/* Individual (cada uno la suya) frente a conjunta, para una pareja. `pareja` puede no tener
   ingresos (es cuando la conjunta suele salir mejor). Las rentas del capital van a quien declara. */
export function compararModalidad(d, pareja) {
  const yo = calcularRenta({ ...d, conjunta: false });
  if (yo.foral) return null;
  const suya = calcularRenta({ ccaa: d.ccaa, personas: [pareja], familia: { ...d.familia, edad: pareja.edad || "menos65", discapacidad: 0, ascendientes: 0, ascendientes75: 0 }, conjunta: false });
  const individual = yo.resultado + suya.resultado;
  const conj = calcularRenta({ ...d, personas: [...d.personas, pareja], conjunta: true, familia: { ...d.familia, hijosMitad: false } });
  return { individual, conjunta: conj.resultado, mejor: conj.resultado < individual - 1 ? "conjunta" : "individual", diferencia: Math.abs(individual - conj.resultado), yo, suya, conj };
}

/* Lo que aún puedes hacer antes del 31 de diciembre. */
export function ideasFinDeAnio(d, r, { pareja = null } = {}) {
  const ideas = [];
  const yo = d.personas[0] || {};
  const tope = Math.min(1500, 0.3 * (r.trabajos[0]?.neto || 0));
  const hueco = Math.max(0, Math.floor((tope - Math.min(yo.plan || 0, tope)) / 50) * 50);
  if (hueco >= 100) {
    const con = calcularRenta({ ...d, personas: [{ ...yo, plan: (yo.plan || 0) + hueco }, ...d.personas.slice(1)] });
    const ahorro = r.resultado - con.resultado;
    if (ahorro > 5) ideas.push({ k: "plan", titulo: `Aporta ${miles(hueco)} € al plan de pensiones`, detalle: "Baja tu base general. El dinero queda en el plan hasta la jubilación (o 10 años desde que lo aportas).", efecto: -ahorro, importe: hueco });
  }
  if (pareja) {
    const m = compararModalidad(d, pareja);
    if (m) ideas.push({ k: "conjunta", titulo: "Declaración conjunta", detalle: m.mejor === "conjunta" ? `Os conviene: pagáis ${miles(m.diferencia)} € menos entre los dos.` : "No os conviene: pagaríais más que cada uno la suya.", efecto: m.mejor === "conjunta" ? -m.diferencia : m.diferencia, mejor: m.mejor });
  }
  return ideas;
}

/* Lo que la app ya sabe para la Renta de `anio`, a partir de tus movimientos, activos e
   inversiones. Lo calculan otras partes de la app; aquí solo se junta. */
const PLAN_RE = /PLAN(ES)? (DE )?PENSION|PLAN DE PREVISION|\bPPI\b|\bEPSV\b|PLAN INDIVIDUAL DE AHORRO/;
export function datosDeLaApp({ movs = [], anio, alquileres = [], ganancias = null }) {
  let intereses = 0, plan = 0;
  for (const m of movs) {
    if (m.omit || m.date.getFullYear() !== anio) continue;
    const t = String(m.concept || "").toUpperCase();
    if (m.amount > 0 && m.category === "Inversiones") intereses += m.amount;
    if (m.amount < 0 && PLAN_RE.test(t)) plan -= m.amount;
  }
  // El banco ingresa los intereses y dividendos ya con el 19 % retenido: se recupera el bruto.
  const capitalMob = intereses / 0.81;
  const inmobiliario = alquileres.reduce((t, a) => t + (a.rendimiento || 0), 0);
  const imputaciones = alquileres.reduce((t, a) => t + (a.imputacion || 0), 0);
  return {
    capitalMob: r2(capitalMob), retencionesAhorro: r2(capitalMob - intereses + (ganancias?.retenciones || 0)),
    // Con pérdidas de años anteriores ya compensadas; un saldo negativo del año compensa intereses.
    ganancias: ganancias ? r2(ganancias.saldo < 0 ? ganancias.saldo : ganancias.base) : 0, ventas: ganancias?.ventas?.length || 0,
    plan: r2(plan), inmobiliario: r2(inmobiliario), imputaciones: r2(imputaciones), alquileres,
  };
}

/* Todo lo que la app ya sabe para la Renta de `anio`: alquileres e inmuebles sin alquilar (de sus
   fichas), ventas de inversiones (FIFO), intereses y dividendos, plan de pensiones, lo pagado de
   la hipoteca de la vivienda habitual y la nómina neta cobrada (pista para el bruto). */
export function reunirDatosRenta({ movs = [], assets = [], inversiones = null, anio }) {
  const alquileres = [];
  let hipoteca = 0;
  for (const a of assets) {
    if (a.uso !== "alquiler" && a.uso !== "segunda" && a.uso !== "vivienda") continue;
    const partes = partesDe(movs, assets, a.name);
    if (a.uso === "vivienda") { hipoteca += datosRentaAnio(partes, anio).cuota; continue; }
    if (a.uso === "segunda") {
      const im = calcImputacion({ fiscal: a.fiscal || {}, anio });
      alquileres.push({ id: a.id, nombre: a.name, emoji: a.emoji, uso: a.uso, rendimiento: 0, imputacion: im.imputacion || 0, faltan: im.falta ? ["valor catastral"] : [] });
      continue;
    }
    const { d, calc } = rentaDeInmueble(a, partes, anio);
    if (!d.ingreso && !d.gasto) continue;
    alquileres.push({ id: a.id, nombre: a.name, emoji: a.emoji, uso: a.uso, ingreso: d.ingreso, rendimiento: calc.faltan.length ? Math.max(0, d.ingreso - (d.gasto - d.cuota)) : calc.tuParte, imputacion: calc.imputacion || 0, faltan: calc.faltan });
  }
  let ganancias = null;
  const pos = inversiones?.posiciones || [];
  if (pos.some((p) => p.ops?.length)) ganancias = resumenAnual(ventasFIFO(pos, null), anio, inversiones.extranjeras || []);
  let nomina = 0;
  for (const m of movs) if (!m.omit && m.amount > 0 && m.category === "Nómina y pensión" && m.date.getFullYear() === anio) nomina += m.amount;
  return { ...datosDeLaApp({ movs, anio, alquileres, ganancias }), hipoteca: r2(hipoteca), nomina: r2(nomina), resumenVentas: ganancias };
}
