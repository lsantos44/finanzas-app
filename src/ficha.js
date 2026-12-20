import { INTERNAL_SET, RENTA_CONCEPTO, RENTA_CUOTA, calcRentaInmueble, expandParts, isRefund, rentaConceptos, stripAccents, tipoActivo } from "./core.js";
import { estadoPrestamo } from "./prestamo.js";

/* Ficha de un activo: lo que la app ya sabe por tus movimientos (lo que entra, lo que sale, los
   recibos que vuelven cada año) más lo que tú le dices (valor, contrato, renovación del seguro).
   Aquí solo hay cuentas, sin React, para poder probarlas.

   Campos del activo que usa (todos opcionales):
   - contrato: { inicio, fin: "AAAA-MM-DD", renta, fianza, avisarDia }   (piso en alquiler)
   - seguroRenueva: "MM-DD"   · itv: "AAAA-MM-DD"   · kmAnio   · m2 */

const DIA = 86400000;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const fechaCorta = (d) => `${d.getDate()} ${MESES[d.getMonth()]}`;
export const fechaLarga = (d) => `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
const iso = (s) => (s ? new Date(String(s).slice(0, 10) + "T12:00:00") : null);
const valida = (d) => d instanceof Date && !isNaN(d);
const inicioDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const diasHasta = (d, hoy) => Math.round((inicioDia(d) - inicioDia(hoy)) / DIA);
const sumarMeses = (d, n) => {
  const y = d.getFullYear(), m = d.getMonth() + n;
  return new Date(y, m, Math.min(d.getDate(), new Date(y, m + 1, 0).getDate()), 12);
};
const mesesEntre = (a, b) => (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());

/* Trozos de movimientos que van a este activo (con divisiones), del más reciente al más antiguo. */
export function partesDe(movs, assets, nombre) {
  const out = [];
  for (const m of movs) {
    if (m.omit) continue;
    for (const p of expandParts(m, assets)) if (p.asset === nombre && !INTERNAL_SET.has(p.cat)) out.push({ date: m.date, amount: p.amount, cat: p.cat, mov: m });
  }
  return out.sort((a, b) => b.date - a.date);
}

/* Últimos 12 meses (el actual incluido): lo que entra y sale cada mes, el desglose y los medios.
   Las devoluciones restan del gasto en vez de contar como ingreso. */
export function resumenFicha(asset, partes, hoy = new Date()) {
  const fin = hoy.getFullYear() * 12 + hoy.getMonth();
  const meses = Array.from({ length: 12 }, (_, i) => {
    const k = fin - 11 + i;
    return { y: Math.floor(k / 12), m: k % 12, label: MESES[k % 12], ingreso: 0, gasto: 0, neto: 0 };
  });
  const cats = new Map();
  let primera = null;
  for (const p of partes) {
    const k = p.date.getFullYear() * 12 + p.date.getMonth();
    if (k > fin || k < fin - 11) continue;
    const mes = meses[k - (fin - 11)];
    if (!primera || p.date < primera) primera = p.date;
    if (p.amount < 0 || isRefund(p.mov)) {
      mes.gasto -= p.amount;
      cats.set(p.cat, (cats.get(p.cat) || 0) - p.amount);
    } else mes.ingreso += p.amount;
  }
  for (const x of meses) x.neto = x.ingreso - x.gasto;
  const ingreso = meses.reduce((s, x) => s + x.ingreso, 0);
  const gasto = meses.reduce((s, x) => s + x.gasto, 0);
  // Meses con datos: desde el primer movimiento de la ventana (un activo nuevo no se divide entre 12).
  const nMeses = primera ? Math.max(1, mesesEntre(primera, hoy) + 1) : 12;
  const desglose = [...cats.entries()].filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const cuota = desglose.filter(([c]) => RENTA_CONCEPTO[c] === RENTA_CUOTA).reduce((s, [, v]) => s + v, 0);
  // De la cuota del préstamo, la parte que es capital no es gasto: es deuda que baja.
  const ep = asset?.prestamo ? estadoPrestamo(asset.prestamo, hoy) : null;
  const capitalMes = ep && ep.deuda > 0 ? Math.max(0, ep.cuota - ep.deuda * ep.r) : 0;
  const capital = Math.min(cuota, capitalMes * Math.min(12, nMeses));
  return {
    meses, ingreso, gasto, neto: ingreso - gasto, nMeses, desglose, cuota, capital,
    alMes: (ingreso - gasto) / nMeses, ingresoAnual: (ingreso / nMeses) * 12, gastoAnual: (gasto / nMeses) * 12,
  };
}

/* El alquiler: último cobro, día habitual y si este mes ya ha llegado. */
export function estadoAlquiler(asset, partes, hoy = new Date()) {
  const cobros = partes.filter((p) => p.amount > 0 && !isRefund(p.mov) && (p.cat === "Alquileres cobrados" || asset?.uso === "alquiler"));
  if (!cobros.length && !asset?.contrato?.renta) return null;
  const ultimo = cobros[0] || null;
  const dias = cobros.slice(0, 6).map((p) => p.date.getDate()).sort((a, b) => a - b);
  const diaTipico = dias.length ? dias[Math.floor(dias.length / 2)] : null;
  const esteMes = !!ultimo && ultimo.date.getFullYear() === hoy.getFullYear() && ultimo.date.getMonth() === hoy.getMonth();
  const limite = asset?.contrato?.avisarDia || null;
  return {
    ultimo, diaTipico, esteMes,
    renta: asset?.contrato?.renta || (ultimo ? ultimo.amount : null),
    // Solo se avisa si lo has pedido y ya ha pasado el día que dijiste.
    sinCobrar: !!limite && !esteMes && hoy.getDate() > limite,
    limite,
  };
}

/* Nombre corto y reconocible de un recibo que vuelve cada año. */
function etiquetaRecibo(p, tipo) {
  const t = stripAccents(`${p.mov.concept || ""} ${p.mov.pattern || ""}`).toUpperCase();
  if (/\bITV\b/.test(t)) return { l: "ITV", clave: "itv" };
  if (p.cat === "Seguros" || /SEGURO|POLIZA/.test(t)) {
    if (/HOGAR|VIVIENDA|CASA/.test(t)) return { l: "Seguro de hogar", clave: "seguro" };
    if (/AUTO|COCHE|VEHIC|MOTO/.test(t)) return { l: "Seguro del coche", clave: "seguro" };
    return { l: tipo === "vehiculo" ? "Seguro del coche" : tipo === "inmueble" ? "Seguro de hogar" : "Seguro", clave: "seguro" };
  }
  if (/\bIBI\b|BIENES INMUEBLES/.test(t)) return { l: "IBI", clave: "ibi" };
  if (/IVTM|CIRCULACION|VEHICULOS DE TRACCION|IMPUESTO VEHICULOS/.test(t)) return { l: "Impuesto de circulación", clave: "ivtm" };
  if (/BASURA|RESIDUOS/.test(t)) return { l: "Tasa de basuras", clave: "basuras" };
  return null;
}

/* Próximos vencimientos: los recibos anuales del activo (sale la fecha del cobro del año pasado)
   y lo que tú has puesto (renovación del seguro, ITV, contrato). Lo tuyo manda. */
export function vencimientos(asset, partes, hoy = new Date()) {
  const tipo = tipoActivo(asset);
  const porClave = new Map();
  for (const p of partes) {
    if (p.amount >= 0) continue;
    const e = etiquetaRecibo(p, tipo);
    if (!e || porClave.has(e.clave)) continue; // partes va de reciente a antiguo: el primero es el último cargo
    let d = sumarMeses(p.date, 12);
    while (diasHasta(d, hoy) < -45) d = sumarMeses(d, 12);
    porClave.set(e.clave, { clave: e.clave, label: e.l, date: d, amount: -p.amount, deducido: true });
  }
  const proximaAnual = (mmdd) => {
    const [m, d] = String(mmdd).split("-").map(Number);
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    let f = new Date(hoy.getFullYear(), m - 1, Math.min(d, new Date(hoy.getFullYear(), m, 0).getDate()), 12);
    if (diasHasta(f, hoy) < 0) f = sumarMeses(f, 12);
    return f;
  };
  if (asset?.seguroRenueva) {
    const f = proximaAnual(asset.seguroRenueva);
    const prev = porClave.get("seguro");
    if (f) porClave.set("seguro", { clave: "seguro", label: prev?.label || (tipo === "vehiculo" ? "Seguro del coche" : "Seguro de hogar"), date: f, amount: prev?.amount ?? null, deducido: false });
  }
  if (asset?.itv) {
    const f = iso(asset.itv);
    if (valida(f)) porClave.set("itv", { clave: "itv", label: "ITV", date: f, amount: porClave.get("itv")?.amount ?? null, deducido: false });
  }
  const c = asset?.contrato || {};
  const finC = iso(c.fin);
  const act = proximaActualizacion(c, hoy);
  if (act) porClave.set("renta", { clave: "renta", label: "Actualizar la renta", date: act, amount: null, deducido: false });
  if (valida(finC) && diasHasta(finC, hoy) >= 0) porClave.set("fin", { clave: "fin", label: "Fin del contrato", date: finC, amount: null, deducido: false });
  return [...porClave.values()].filter((v) => diasHasta(v.date, hoy) >= -45).sort((a, b) => a.date - b.date);
}

/* El próximo aniversario del contrato (cuando se puede actualizar la renta), si sigue vigente. */
export function proximaActualizacion(contrato, hoy = new Date()) {
  const ini = iso(contrato?.inicio);
  if (!valida(ini)) return null;
  let f = sumarMeses(ini, 12);
  while (diasHasta(f, hoy) < 0) f = sumarMeses(f, 12);
  const fin = iso(contrato?.fin);
  if (valida(fin) && f > fin) return null;
  return f;
}

/* El aviso corto de la tarjeta en la lista de activos. */
export function avisoActivo(asset, partes, hoy = new Date()) {
  const alq = asset?.uso === "alquiler" ? estadoAlquiler(asset, partes, hoy) : null;
  if (alq?.sinCobrar) return { tono: "neg", texto: `Alquiler sin cobrar este mes` };
  const v = vencimientos(asset, partes, hoy).find((x) => { const d = diasHasta(x.date, hoy); return d >= 0 && d <= 30; });
  if (v) {
    const d = diasHasta(v.date, hoy);
    const cuando = d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`;
    const texto = v.clave === "renta" ? `Actualizar renta ${cuando}` : v.clave === "fin" ? `Contrato: termina ${cuando}` : v.clave === "seguro" ? `Seguro: renueva ${cuando}` : `${v.label}: ${cuando}`;
    return { tono: d <= 15 ? "warn" : "acc", texto };
  }
  if (alq?.esteMes) return { tono: "ok", texto: `Cobrado el ${fechaCorta(alq.ultimo.date)}` };
  return null;
}

/* Lo que cuesta de verdad un vehículo: lo que ves en el banco más la pérdida de valor. */
export function costeVehiculo(asset, r, hoy = new Date()) {
  const caja = r.gasto / r.nMeses;
  const pc = asset?.compra?.precio, fc = iso(asset?.compra?.fecha ? asset.compra.fecha + (asset.compra.fecha.length === 7 ? "-15" : "") : null);
  const hasta = iso(asset?.valorFecha) || hoy;
  const meses = valida(fc) ? Math.max(1, mesesEntre(fc, hasta)) : 0;
  const perdida = pc > 0 && asset?.value > 0 && meses ? Math.max(0, (pc - asset.value) / meses) : null;
  const total = caja + (perdida || 0);
  const porKm = asset?.kmAnio > 0 ? (total * 12) / asset.kmAnio : null;
  const segmentos = r.desglose.map(([cat, v]) => ({ l: cat, v: v / r.nMeses }));
  if (perdida) segmentos.push({ l: "Pérdida de valor", v: perdida, valor: true });
  segmentos.sort((a, b) => b.v - a.v);
  return { caja, perdida, total, porKm, segmentos };
}

/* Valor en el tiempo: compra → hoy, y por dónde iría en 3 años al mismo ritmo (orientativo). */
export function curvaValor(asset, hoy = new Date()) {
  const pc = asset?.compra?.precio, v = asset?.value;
  const fc = iso(asset?.compra?.fecha ? asset.compra.fecha + (asset.compra.fecha.length === 7 ? "-15" : "") : null);
  if (!(pc > 0 && v > 0 && valida(fc))) return null;
  const fv = iso(asset.valorFecha) || hoy;
  const anios = Math.max(1 / 12, (fv - fc) / (365.25 * DIA));
  const tasa = (v / pc) ** (1 / anios) - 1;
  const futuro = v * (1 + tasa) ** 3;
  return { desde: { date: fc, v: pc }, hoy: { date: fv, v }, futuro: { date: new Date(fv.getFullYear() + 3, fv.getMonth(), 15), v: futuro }, tasa };
}

/* ¿Y si lo cambias? Coste de tener cada coche N años: lo que pierde de valor más lo que gasta.
   Supuestos a la vista: este pierde un 10 % al año y uno nuevo un 15 %; el nuevo gasta lo mismo
   salvo la mitad de taller. Sin intereses si se financia. */
export function compararCambio({ valor, gastoMes, tallerMes = 0, precioNuevo, anios = 5, pierdeEste = 0.10, pierdeNuevo = 0.15 }) {
  if (!(precioNuevo > 0)) return null;
  const perdidaEste = (valor || 0) * (1 - (1 - pierdeEste) ** anios);
  const perdidaNuevo = precioNuevo * (1 - (1 - pierdeNuevo) ** anios);
  const seguir = gastoMes * 12 * anios + perdidaEste;
  const cambiar = (gastoMes - tallerMes / 2) * 12 * anios + perdidaNuevo;
  return { seguir, cambiar, diferencia: cambiar - seguir, perdidaEste, perdidaNuevo, anios, pones: precioNuevo - (valor || 0) };
}

/* Lo que sabe la app y lo que falta, para «Completar la ficha». */
export function completitud(asset, partes, docs = 0, hoy = new Date()) {
  const tipo = tipoActivo(asset);
  const alquiler = asset?.uso === "alquiler";
  const venc = vencimientos(asset, partes, hoy);
  const sabe = [];
  const cobros = partes.filter((p) => p.amount > 0 && !isRefund(p.mov));
  if (cobros.length) sabe.push({ l: alquiler ? "Alquiler cobrado" : "Ingresos", d: `${cobros.length} cobros, el último el ${fechaLarga(cobros[0].date)}` });
  const cuota = partes.filter((p) => p.amount < 0 && RENTA_CONCEPTO[p.cat] === RENTA_CUOTA);
  if (cuota.length) sabe.push({ l: "Cuota del préstamo", d: `${cuota.length} cuotas cargadas` });
  const recibos = venc.filter((v) => v.deducido);
  if (recibos.length) sabe.push({ l: "Recibos de cada año", d: recibos.map((v) => v.label).join(", ") + ", con sus importes y fechas" });
  const otros = new Set(partes.filter((p) => p.amount < 0 && RENTA_CONCEPTO[p.cat] !== RENTA_CUOTA).map((p) => p.cat));
  if (otros.size) sabe.push({ l: "Gastos", d: [...otros].slice(0, 4).join(", ") + (otros.size > 4 ? "…" : "") });
  if (asset?.compra?.precio) sabe.push({ l: "Compra", d: "la pusiste al crear el activo" });

  const pide = [{ k: "value", l: "Cuánto vale hoy", hecho: asset?.value > 0 }];
  if (alquiler) {
    pide.push({ k: "renta", l: "Renta del contrato", hecho: asset?.contrato?.renta > 0 });
    pide.push({ k: "inicio", l: "Inicio del contrato", hecho: !!asset?.contrato?.inicio });
    pide.push({ k: "fin", l: "Fin del contrato", hecho: !!asset?.contrato?.fin });
    pide.push({ k: "fianza", l: "Fianza", hecho: asset?.contrato?.fianza > 0 });
  }
  if (tipo === "inmueble" || tipo === "vehiculo") pide.push({ k: "seguro", l: "Cuándo renueva el seguro", hecho: !!asset?.seguroRenueva });
  if (tipo === "vehiculo") {
    pide.push({ k: "compra", l: "Precio y fecha de compra", hecho: asset?.compra?.precio > 0 && !!asset?.compra?.fecha });
    pide.push({ k: "km", l: "Kilómetros al año", hecho: asset?.kmAnio > 0 });
    pide.push({ k: "itv", l: "Próxima ITV", hecho: !!asset?.itv });
  }
  const opcional = [{ k: "docs", l: "Documentos", hecho: docs > 0 }];
  if (tipo === "inmueble") {
    opcional.push({ k: "m2", l: "Metros cuadrados", hecho: asset?.m2 > 0 });
    opcional.push({ k: "ref", l: "Referencia catastral", hecho: !!asset?.fiscal?.refCatastral });
  }
  const total = sabe.length + pide.length;
  const hechos = sabe.length + pide.filter((p) => p.hecho).length;
  return { sabe, pide, opcional, total, hechos };
}

/* Para la Renta: lo del año `anio` con sus gastos por categoría (como el informe por inmueble). */
export function datosRentaAnio(partes, anio) {
  let ingreso = 0, gasto = 0;
  const cats = new Map();
  for (const p of partes) {
    if (p.date.getFullYear() !== anio) continue;
    if (p.amount < 0 || isRefund(p.mov)) { gasto -= p.amount; cats.set(p.cat, (cats.get(p.cat) || 0) - p.amount); } else ingreso += p.amount;
  }
  const lista = [...cats.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const cuota = lista.filter(([c]) => RENTA_CONCEPTO[c] === RENTA_CUOTA).reduce((s, [, v]) => s + v, 0);
  return { ingreso, gasto, cats: lista, cuota };
}

/* El cálculo del alquiler de un inmueble para la Renta de `anio`: ingresos, gastos por concepto
   y el rendimiento con amortización y reducción (calcRentaInmueble). */
export function rentaDeInmueble(asset, partes, anio) {
  const d = datosRentaAnio(partes, anio);
  const conceptos = rentaConceptos(d.cats);
  const reparacion = conceptos.find(([ap]) => ap === "Reparación y conservación")?.[1].total || 0;
  const calc = calcRentaInmueble({ ingreso: d.ingreso, gastoDeducible: d.gasto - d.cuota, reparacion, fiscal: asset.fiscal || {}, anio });
  return { d, conceptos, calc };
}

/* El aviso de actualizar la renta con el % que diga el contrato (IPC, el índice del INE…). */
export const rentaActualizada = (renta, pct) => Math.round(renta * (1 + pct / 100) * 100) / 100;
