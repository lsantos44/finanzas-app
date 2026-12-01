/* Préstamos e hipotecas (sistema francés: cuota fija, cada mes se pagan los intereses del capital
   pendiente y el resto amortiza).

   Con lo que cualquiera sabe de memoria (lo que pidió, la cuota, cuántas cuotas son y cuántas
   lleva) sale todo lo demás: el tipo de interés implícito, lo que debe hoy, cuánto lleva pagado
   en intereses, cuánto le queda, cuándo termina y qué pasaría si amortiza. Si el banco dice otra
   cosa (una hipoteca variable que ya ha cambiado de cuota), se puede poner el capital pendiente
   que dice el banco y se recalcula desde ahí.

   Préstamo: { capital, cuota, plazo, pagadas, ref: "AAAA-MM-DD", pendiente? }
   - pagadas: cuotas pagadas a fecha `ref`; desde ahí suma una por mes.
   - pendiente: capital pendiente a fecha `ref` según el banco (opcional). */

const n = (v) => (typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", ".")));

// Capital pendiente tras k cuotas.
export const saldoTras = (capital, r, cuota, k) => (r === 0 ? capital - cuota * k : capital * (1 + r) ** k - cuota * (((1 + r) ** k - 1) / r));

// Tipo mensual con el que `cuotas` pagos de `cuota` devuelven `capital`.
export function tipoMensual(capital, cuota, cuotas) {
  if (!(capital > 0 && cuota > 0 && cuotas > 0) || cuota * cuotas <= capital) return 0;
  let lo = 0, hi = 0.05;
  for (let i = 0; i < 200; i++) {
    const r = (lo + hi) / 2;
    const c = (capital * r) / (1 - (1 + r) ** -cuotas);
    if (c < cuota) lo = r; else hi = r;
  }
  return (lo + hi) / 2;
}

// Meses enteros entre dos fechas contando el mismo día del mes (1 de dic → 1 de ene = 1).
// Negativo si `hasta` es anterior.
export function mesesEntre(desde, hasta) {
  const a = new Date(desde + "T12:00:00"), b = hasta instanceof Date ? hasta : new Date(hasta + "T12:00:00");
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (m > 0 && b.getDate() < a.getDate()) m--;
  else if (m < 0 && b.getDate() > a.getDate()) m++;
  return m;
}
const sumarMeses = (fecha, k) => { const d = new Date(fecha); d.setDate(1); d.setMonth(d.getMonth() + k); return d; };
export const mesAnio = (d) => d.toLocaleDateString("es-ES", { month: "long", year: "numeric" });

// Cuántos meses para devolver `saldo` con `cuota` al tipo r (para amortizar reduciendo plazo).
function mesesParaPagar(saldo, r, cuota) {
  if (saldo <= 0) return 0;
  if (r === 0) return Math.ceil(saldo / cuota);
  if (cuota <= saldo * r) return Infinity;
  return Math.ceil(-Math.log(1 - (saldo * r) / cuota) / Math.log(1 + r));
}

export const prestamoValido = (p) => !!p && n(p.capital) > 0 && n(p.cuota) > 0 && n(p.plazo) > 0;

/* Estado del préstamo hoy. Devuelve null si faltan datos. */
export function estadoPrestamo(p, hoy = new Date()) {
  if (!prestamoValido(p)) return null;
  const capital = n(p.capital), cuota = n(p.cuota), plazo = Math.round(n(p.plazo));
  const pagadasRef = Math.max(0, Math.round(n(p.pagadas) || 0));
  const pagadas = Math.min(plazo, Math.max(0, pagadasRef + (p.ref ? mesesEntre(p.ref, hoy) : 0)));
  const quedan = plazo - pagadas;
  // Con el capital pendiente del banco, el tipo sale de lo que queda (sirve para variables).
  const pendRef = n(p.pendiente);
  let r, deuda;
  if (pendRef > 0 && pagadasRef < plazo) {
    r = tipoMensual(pendRef, cuota, plazo - pagadasRef);
    deuda = Math.max(0, saldoTras(pendRef, r, cuota, pagadas - pagadasRef));
  } else {
    r = tipoMensual(capital, cuota, plazo);
    deuda = Math.max(0, saldoTras(capital, r, cuota, pagadas));
  }
  if (quedan === 0) deuda = 0;
  const amortizado = capital - deuda;
  const interesesPagados = Math.max(0, cuota * pagadas - amortizado);
  const interesesRestantes = Math.max(0, cuota * quedan - deuda);
  const interesProxima = deuda * r;
  // A partir de qué cuota pagas más capital que intereses. Tras k cuotas más, los intereses de la
  // siguiente son c + (D·r − c)(1+r)^k; se busca el primer k en que bajan de c/2.
  let cruce = null;
  if (r > 0 && quedan && deuda * r >= cuota / 2 && cuota > deuda * r) {
    const k = Math.floor(Math.log(cuota / 2 / (cuota - deuda * r)) / Math.log(1 + r)) + 1;
    if (isFinite(k) && pagadas + k + 1 <= plazo) cruce = { cuota: pagadas + k + 1, fecha: sumarMeses(hoy, k + 1) };
  }
  return {
    capital, cuota, plazo, pagadas, quedan, r, tin: r * 12, deuda, amortizado,
    pctAmortizado: amortizado / capital, interesesPagados, interesesRestantes,
    interesesTotales: interesesPagados + interesesRestantes,
    proxima: quedan ? { interes: interesProxima, capital: Math.min(deuda, cuota - interesProxima) } : null,
    fin: quedan ? sumarMeses(hoy, quedan) : null, cruce,
  };
}

/* Amortizar `extra` € hoy: reduciendo plazo (misma cuota) o reduciendo cuota (mismo plazo).
   `comision`: % que cobra el banco por amortizar (0 si no se sabe). */
export function simularAmortizacion(e, extra, comision = 0) {
  if (!e || !(extra > 0) || e.deuda <= 0) return null;
  const x = Math.min(extra, e.deuda);
  const nueva = e.deuda - x, coste = (x * comision) / 100;
  const mesesPlazo = mesesParaPagar(nueva, e.r, e.cuota);
  const plazo = { meses: e.quedan - mesesPlazo, ahorro: e.interesesRestantes - Math.max(0, e.cuota * mesesPlazo - nueva) - coste };
  const cuotaNueva = e.r === 0 ? nueva / e.quedan : (nueva * e.r) / (1 - (1 + e.r) ** -e.quedan);
  const cuotaMenor = { cuota: cuotaNueva, menos: e.cuota - cuotaNueva, ahorro: e.interesesRestantes - Math.max(0, cuotaNueva * e.quedan - nueva) - coste };
  return { extra: x, coste, plazo, cuotaMenor };
}

/* Deuda pendiente al final de cada mes, para la evolución del patrimonio. */
export function deudaEn(p, fecha) {
  const e = estadoPrestamo(p, fecha);
  return e ? e.deuda : 0;
}
