import { C, PRIV, fmtE0, nombreActivo, tipoActivo, tnum } from "../core.js";
import { analizarInversiones, evolucionPlan, planesDe, valorPlanEn } from "../inversiones.js";
import { deudaEn, estadoPrestamo, mesAnio, simularAmortizacion } from "../prestamo.js";
import { Card } from "./comunes.jsx";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

/* Tu patrimonio: lo que tienes menos lo que debes. Resumen ya cuenta lo que entra y sale; esto
   cuenta cuánto tienes y cómo crece. No repite el detalle de nadie: cada bloque lleva a su
   pestaña. Lo único propio es la deuda (préstamos e hipotecas, en la ficha de cada activo). */

const leerPrecios = () => { try { return JSON.parse(localStorage.getItem("finz:precios:v1") || "null"); } catch { return null; } };
const pct = (v, d = 0) => `${(v * 100).toLocaleString("es-ES", { maximumFractionDigits: d, minimumFractionDigits: d })} %`;
const conSigno = (v) => `${v > 0.5 ? "+" : v < -0.5 ? "−" : ""}${fmtE0(Math.abs(v))}`;
const finMes = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const duracion = (m) => { const a = Math.floor(m / 12), r = m % 12; return [a ? `${a} ${a === 1 ? "año" : "años"}` : "", r ? `${r} ${r === 1 ? "mes" : "meses"}` : ""].filter(Boolean).join(" y ") || "0 meses"; };

const BLOQUES = {
  liquidez: { l: "Liquidez", d: "Saldo de tus cuentas", color: "#0ea5e9" },
  inversiones: { l: "Inversiones", d: "Fondos, acciones y ETF", color: "#6366f1", tab: "inversiones" },
  jubilacion: { l: "Plan de pensiones", d: "No disponible hasta la jubilación", color: "#8b5cf6", tab: "inversiones" },
  inmueble: { l: "Inmuebles", color: "#10b981", tab: "activos" },
  vehiculo: { l: "Vehículos", color: "#f59e0b", tab: "activos" },
  otro: { l: "Otros bienes", color: "#94a3b8", tab: "activos" },
};

export function usePatrimonio({ assets, inversiones, movs, saldo, saldoSerie }) {
  return useMemo(() => {
    const hoy = new Date();
    // Inversiones con los precios que dejó guardados la pestaña (sin la cartera de ejemplo).
    const reales = { ...(inversiones || {}), posiciones: (inversiones?.posiciones || []).filter((p) => !p.ejemplo) };
    const a = reales.posiciones.length ? analizarInversiones(reales, leerPrecios() || { series: {}, meta: {} }, movs) : null;
    const hayCartera = !!(a && a.total > 0);
    // Planes de pensiones: son tuyos, pero aparte (no se pueden usar hasta la jubilación).
    const planes = planesDe(reales).map((pl) => evolucionPlan(pl, leerPrecios() || { series: {}, meta: {} })).filter((e) => !e.sinPrecio);
    // Liquidez: el saldo del banco al día; sin banco conectado, el último saldo de tus extractos.
    const ultimoExtracto = !saldo && saldoSerie?.length ? saldoSerie[saldoSerie.length - 1] : null;
    const valores = { liquidez: saldo ? saldo.amount : ultimoExtracto ? ultimoExtracto.saldo : 0, inversiones: hayCartera ? a.total : 0, jubilacion: planes.reduce((t, e) => t + e.valor, 0), inmueble: 0, vehiculo: 0, otro: 0 };
    const sinValor = [];
    let fueraInversion = 0; // activos «inversión» con valor: ya están en la pestaña Inversiones
    for (const x of assets || []) {
      const t = tipoActivo(x);
      if (t === "mascota") continue;
      if (t === "inversion") { if (x.value && hayCartera) { fueraInversion++; continue; } if (x.value) valores.inversiones += x.value; continue; }
      if (x.value) valores[t === "inmueble" || t === "vehiculo" ? t : "otro"] += x.value;
      else if (t === "inmueble" || t === "vehiculo") sinValor.push(x.name);
    }
    const prestamos = (assets || []).filter((x) => x.prestamo).map((x) => ({ asset: x, e: estadoPrestamo(x.prestamo, hoy) })).filter((p) => p.e);
    const deuda = prestamos.reduce((t, p) => t + p.e.deuda, 0);
    const activo = Object.values(valores).reduce((t, v) => t + Math.max(0, v), 0);
    if (!activo && !deuda) return null;

    // Evolución de los últimos 12 cierres de mes. Inmuebles y vehículos, con su valor de hoy.
    const fijos = valores.inmueble + valores.vehiculo + valores.otro;
    const serieSaldo = saldoSerie || null;
    const serieInv = hayCartera ? a.serie : null;
    const puntos = [];
    for (let i = 12; i >= 0; i--) {
      const d = i === 0 ? hoy : finMes(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1));
      let liq = valores.liquidez, inv = valores.inversiones, jub = valores.jubilacion;
      if (serieSaldo && i > 0) { const s = [...serieSaldo].reverse().find((x) => x.d <= d.getTime()); liq = s ? s.saldo : null; }
      if (serieInv && i > 0) { const k = iso(d); const s = [...serieInv].reverse().find((x) => x.d <= k); inv = s ? s.valor : 0; }
      if (planes.length && i > 0) { const k = iso(d); jub = planes.reduce((t, e) => t + valorPlanEn(e, k), 0); }
      const dd = prestamos.reduce((t, p) => t + deudaEn(p.asset.prestamo, d), 0);
      if (liq == null) continue;
      // En la tabla de cambios, el plan cuenta con las inversiones.
      puntos.push({ d, liq, inv: inv + jub, deuda: dd, neto: liq + inv + jub + fijos - dd });
    }
    let cambio = null;
    if (puntos.length >= 2 && (serieSaldo || serieInv || planes.length || prestamos.length)) {
      const p0 = puntos[0], p1 = puntos[puntos.length - 1];
      cambio = { desde: p0.d, neto: p1.neto - p0.neto, antes: { ...p0, fijos }, ahora: { ...p1, fijos } };
    }
    return { valores, activo, deuda, neto: activo - deuda, prestamos, sinValor, fueraInversion, sinSaldo: !saldo && !ultimoExtracto, saldoDeExtracto: ultimoExtracto ? new Date(ultimoExtracto.d) : null, puntos, cambio };
  }, [assets, inversiones, movs, saldo, saldoSerie]);
}

export function Hipoteca({ asset, e, movs, sinTitulo }) {
  const [extra, setExtra] = useState(10000);
  const sim = useMemo(() => simularAmortizacion(e, extra), [e, extra]);
  // El último cargo de la cuota en tu banco, para comprobar que la app va al día.
  const ultimo = useMemo(() => (movs || []).filter((m) => m.amount < 0 && m.category === "Hipoteca y préstamos" && Math.abs(-m.amount - e.cuota) <= e.cuota * 0.03)
    .reduce((u, m) => (!u || m.date > u.date ? m : u), null), [movs, e.cuota]);
  const tuyo = asset.value ? asset.value - e.deuda : null;
  const fmtPct = (v) => (v * 100).toLocaleString("es-ES", { maximumFractionDigits: 2 });
  if (!e.quedan) return <p className="text-sm text-emerald-700">🎉 <span className={PRIV}>{asset.name}</span>: préstamo pagado.</p>;
  const inter = e.proxima.interes, cap = e.proxima.capital;
  return (
    <div className="rounded-xl border p-3" style={{ borderColor: C.line }}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{sinTitulo ? "Hipoteca" : <>{asset.emoji} Hipoteca · {nombreActivo(asset)}</>}</h3>
        <span className="text-xs text-slate-500" style={tnum}>cuota {e.pagadas} de {e.plazo}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: C.surfaceAlt }} role="img" aria-label={`Devuelto el ${pct(e.pctAmortizado, 1)} del capital`}>
        <div className="h-full rounded-full" style={{ width: `${Math.max(1, e.pctAmortizado * 100)}%`, background: C.income }} />
      </div>
      <p className="mt-1 text-[11px] text-slate-500" style={tnum}>Has devuelto {fmtE0(e.amortizado)} de {fmtE0(e.capital)} ({pct(e.pctAmortizado, 1)})</p>
      <div className="mt-2 grid grid-cols-3 gap-2" style={tnum}>
        <div><div className="text-[11px] text-slate-500">Te queda</div><div className="text-sm font-semibold" style={{ color: C.expense }}>{fmtE0(e.deuda)}</div></div>
        <div><div className="text-[11px] text-slate-500">Terminas</div><div className="text-sm font-semibold">{e.fin.toLocaleDateString("es-ES", { month: "short", year: "numeric" }).replace(".", "")}</div></div>
        <div><div className="text-[11px] text-slate-500">{e.tinDado ? "Tipo fijo" : "Tipo implícito"}</div><div className="text-sm font-semibold">{fmtPct(e.tin)} %</div></div>
      </div>

      <div className="mt-3">
        <p className="text-xs text-slate-600" style={tnum}>De tu próxima cuota de {fmtE0(e.cuota)}: <strong style={{ color: C.expense }}>{fmtE0(inter)} son intereses</strong> y <strong style={{ color: C.income }}>{fmtE0(cap)} bajan tu deuda</strong>.</p>
        <div className="mt-1 flex h-2 overflow-hidden rounded-full">
          <div style={{ width: `${(inter / e.cuota) * 100}%`, background: C.expense, opacity: 0.7 }} />
          <div style={{ width: `${(cap / e.cuota) * 100}%`, background: C.income }} />
        </div>
        {e.cruce
          ? <p className="mt-1.5 text-xs text-slate-600">🎯 En <strong>{mesAnio(e.cruce.fecha)}</strong> (cuota {e.cruce.cuota}) empezarás a pagar más capital que intereses. Desde ahí, cada mes es más tuya.</p>
          : <p className="mt-1.5 text-xs text-slate-600">✅ Ya pagas más capital que intereses: cada mes es más tuya.</p>}
      </div>

      <p className="mt-2 text-xs text-slate-600" style={tnum}>En intereses llevas <strong>{fmtE0(e.interesesPagados)}</strong> y te quedan <strong>{fmtE0(e.interesesRestantes)}</strong>: en total, {fmtE0(e.interesesTotales)}, el {pct(e.interesesTotales / e.capital)} de lo que pediste.</p>
      {tuyo != null && <p className="mt-1 text-xs text-slate-600" style={tnum}>Lo que de verdad es tuyo de <span className={PRIV}>{asset.name}</span>: <strong>{fmtE0(tuyo)}</strong> ({fmtE0(asset.value)} que vale − {fmtE0(e.deuda)} que debes){asset.value > 0 ? `, el ${pct(Math.max(0, tuyo) / asset.value)}` : ""}.</p>}
      {e.aviso && <p className="mt-1 text-[11px]" style={{ ...tnum, color: C.warn }}>Tus datos no cuadran del todo (con ese capital, tipo y plazo la cuota sería {fmtE0(e.aviso.cuotaTeorica)}). Lo que te queda sale de tu cuota y tu tipo; para afinarlo, pon en la ficha el capital pendiente que diga tu banco.</p>}
      {ultimo && <p className="mt-1 text-[11px] text-slate-400" style={tnum}>Último cargo en tu banco: {ultimo.date.toLocaleDateString("es-ES", { day: "numeric", month: "short" })} · {fmtE0(-ultimo.amount)}</p>}

      <details className="mt-3 rounded-lg px-3 py-2" style={{ background: C.surfaceAlt }}>
        <summary className="cursor-pointer text-xs font-semibold text-slate-700">¿Y si amortizas?</summary>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Cantidad a amortizar">
          {[3000, 5000, 10000, 20000].map((v) => (
            <button key={v} type="button" onClick={() => setExtra(v)} aria-pressed={extra === v}
              className="rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              style={extra === v ? { borderColor: C.accent, background: C.accentSoft, color: C.accent } : { borderColor: C.line, background: C.surface }}>{fmtE0(v)}</button>
          ))}
        </div>
        {sim && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2" style={tnum}>
            <div className="rounded-lg border p-2" style={{ borderColor: C.line, background: C.surface }}>
              <div className="text-[11px] font-medium text-slate-500">Reduciendo plazo</div>
              <div className="text-sm font-semibold" style={{ color: C.income }}>Ahorras {fmtE0(sim.plazo.ahorro)}</div>
              <div className="text-[11px] text-slate-600">y terminas {duracion(sim.plazo.meses)} antes</div>
            </div>
            <div className="rounded-lg border p-2" style={{ borderColor: C.line, background: C.surface }}>
              <div className="text-[11px] font-medium text-slate-500">Reduciendo cuota</div>
              <div className="text-sm font-semibold" style={{ color: C.income }}>Ahorras {fmtE0(sim.cuotaMenor.ahorro)}</div>
              <div className="text-[11px] text-slate-600">y pagas {fmtE0(sim.cuotaMenor.menos)} menos al mes</div>
            </div>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Amortizar rinde lo mismo que el tipo de tu préstamo ({fmtPct(e.tin)} % al año), seguro y sin impuestos. Invertir ese dinero puede rendir más, pero con riesgo y tributando. Tu banco puede cobrar comisión: en variable, hasta el 0,25 % los 3 primeros años o el 0,15 % los 5 primeros; en fija, hasta el 2 % los 10 primeros años y el 1,5 % después.</p>
      </details>
    </div>
  );
}

export function PatrimonioCard({ assets, inversiones, movs, saldo, saldoSerie, onIr }) {
  const p = usePatrimonio({ assets, inversiones, movs, saldo, saldoSerie });
  if (!p) return null;
  const bloques = Object.entries(p.valores).filter(([, v]) => v > 0).map(([k, v]) => ({ k, v, ...BLOQUES[k] })).sort((a, b) => b.v - a.v);
  const fila = "flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-sm";
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Tu patrimonio</h2>
        <span className="text-[11px] text-slate-400">lo que tienes − lo que debes</span>
      </div>
      <div className="mt-1 text-2xl font-semibold" style={{ ...tnum, color: p.neto >= 0 ? C.ink : C.expense }}>{p.neto < 0 ? "−" : ""}{fmtE0(Math.abs(p.neto))}</div>
      {/* Reparto */}
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label="Reparto de lo que tienes">
        {bloques.map((b) => <div key={b.k} style={{ width: `${(b.v / p.activo) * 100}%`, background: b.color }} />)}
      </div>
      <div className="mt-2 space-y-0.5">
        {bloques.map((b) => {
          const dentro = <>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: b.color }} />
            <span className="min-w-0 flex-1">{b.l}</span>
            <span className="text-xs text-slate-400" style={tnum}>{pct(b.v / p.activo)}</span>
            <span className="w-24 text-right font-medium" style={tnum}>{fmtE0(b.v)}</span>
          </>;
          return b.tab
            ? <button key={b.k} type="button" onClick={() => onIr?.(b.tab)} className={`${fila} hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}>{dentro}<ChevronRight size={14} className="shrink-0 text-slate-300" /></button>
            : <div key={b.k} className={fila}>{dentro}<span className="w-3.5" /></div>;
        })}
        {p.deuda > 0 && (
          <button type="button" onClick={() => onIr?.("activos")} className={`${fila} hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: C.expense }} />
            <span className="min-w-0 flex-1">Deudas</span>
            <span className="w-24 text-right font-medium" style={{ ...tnum, color: C.expense }}>−{fmtE0(p.deuda)}</span>
            <ChevronRight size={14} className="shrink-0 text-slate-300" />
          </button>
        )}
      </div>
      {p.cambio && (
        <details className="mt-3 rounded-xl border px-3 py-2" style={{ borderColor: C.line }}>
          <summary className="cursor-pointer text-xs font-semibold text-slate-700">Hace 12 meses y hoy</summary>
          <table className="mt-2 w-full text-[11px] sm:text-xs" style={tnum}>
            <thead><tr className="text-[10px] uppercase tracking-wide text-slate-400"><th className="py-1 text-left font-medium" /><th className="py-1 text-right font-medium">{p.cambio.desde.toLocaleDateString("es-ES", { month: "short", year: "numeric" }).replace(".", "")}</th><th className="py-1 text-right font-medium">Hoy</th><th className="py-1 text-right font-medium">Cambio</th></tr></thead>
            <tbody className="divide-y" style={{ borderColor: C.line }}>
              {[["Cuentas", p.cambio.antes.liq, p.cambio.ahora.liq, 1], ["Inversiones", p.cambio.antes.inv, p.cambio.ahora.inv, 1], ["Bienes", p.cambio.antes.fijos, p.cambio.ahora.fijos, 1], ["Deudas", p.cambio.antes.deuda, p.cambio.ahora.deuda, -1]].filter(([, x0, x1]) => x0 || x1).map(([l, x0, x1, sg]) => (
                <tr key={l}><td className="py-1.5 pr-2 text-slate-600">{l}</td><td className="py-1.5 pl-2 text-right" style={sg < 0 ? { color: C.expense } : undefined}>{fmtE0(x0)}</td><td className="py-1.5 pl-2 text-right" style={sg < 0 ? { color: C.expense } : undefined}>{fmtE0(x1)}</td><td className="py-1.5 pl-2 text-right font-medium" style={{ color: Math.abs(x1 - x0) < 0.5 ? C.muted : (x1 - x0) * sg > 0 ? C.income : C.expense }}>{Math.abs(x1 - x0) < 0.5 ? "=" : conSigno(x1 - x0)}</td></tr>
              ))}
              <tr className="font-semibold"><td className="py-1.5 pr-2">Patrimonio</td><td className="py-1.5 pl-2 text-right">{fmtE0(p.cambio.antes.neto)}</td><td className="py-1.5 text-right">{fmtE0(p.cambio.ahora.neto)}</td><td className="py-1.5 text-right" style={{ color: p.cambio.neto >= 0 ? C.income : C.expense }}>{conSigno(p.cambio.neto)}</td></tr>
            </tbody>
          </table>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">Las cuentas y las inversiones incluyen todo lo que ha entrado (también una herencia o lo que has invertido), no solo lo que has ganado. Bienes (inmuebles y vehículos), con su valor de hoy.</p>
        </details>
      )}
      {(p.sinSaldo || p.saldoDeExtracto || p.sinValor.length > 0 || p.fueraInversion > 0) && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
          {p.sinSaldo && <li>· Falta tu liquidez: conecta tu banco para sumar el saldo de tus cuentas.</li>}
          {p.saldoDeExtracto && <li>· Liquidez según tu último extracto ({p.saldoDeExtracto.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}).</li>}
          {p.sinValor.length > 0 && <li>· Sin valor: {p.sinValor.join(", ")}. <button type="button" className="underline" onClick={() => onIr?.("activos")}>Pónselo en Activos</button> para que cuente.</li>}
          {p.fueraInversion > 0 && <li>· {p.fueraInversion === 1 ? "Un activo de inversión no se suma" : `${p.fueraInversion} activos de inversión no se suman`}: ya cuentan tus posiciones de Inversiones.</li>}
        </ul>
      )}

      {/* Las hipotecas, en una línea cada una: el detalle está en la ficha del activo. */}
      {p.prestamos.length > 0 && (
        <div className="mt-2 space-y-1">
          {p.prestamos.map(({ asset, e }) => (
            <button key={asset.id || asset.name} type="button" onClick={() => onIr?.("activos", asset.id)} className="flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ ...tnum, borderColor: C.line }}>
              <span className="text-lg">{asset.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">Hipoteca · {nombreActivo(asset)}</span>
                <span className="block text-[11px] text-slate-500">{e.quedan ? `Te quedan ${fmtE0(e.deuda)} · termina en ${mesAnio(e.fin)} · cuota ${e.pagadas} de ${e.plazo}` : "Pagada"}</span>
              </span>
              <span className="text-[11px] font-medium" style={{ color: C.accent }}>Ver</span>
              <ChevronRight size={14} className="shrink-0 text-slate-300" />
            </button>
          ))}
        </div>
      )}
      {p.prestamos.length === 0 && (
        <p className="mt-2 text-[11px] text-slate-500">¿Tienes hipoteca o un préstamo? Añádelo en la ficha del activo (Activos → ✏️) y verás cuánto te queda, lo que pagas en intereses y qué pasaría si amortizas.</p>
      )}
    </Card>
  );
}
