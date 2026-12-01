import { C, fmtE0, tnum } from "../core.js";
import { calendarioAnual, estadoPrestamo, primeraCuota } from "../prestamo.js";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMemo, useState } from "react";

/* Dentro de la ficha de un activo con compra o hipoteca: lo que vale, lo que debes y lo que ya es
   tuyo a lo largo de los años, y a dónde va cada año tu cuota. Todo sale de la ficha del activo
   (precio y fecha de compra, valoración y préstamo); no hace falta nada más. */

const miles = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000).toLocaleString("es-ES")} k` : Math.round(v).toLocaleString("es-ES"));
const pct = (v) => `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
const deMes = (s) => (s ? new Date(`${s}-15T12:00:00`) : null);

function Cifra({ l, v, sub, color }) {
  return (
    <div className="rounded-lg p-2" style={{ background: C.surface }}>
      <div className="flex items-baseline justify-between gap-2 sm:block">
        <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{l}</div>
        <div className="text-sm font-semibold" style={{ ...tnum, color: color || C.ink }}>{v}</div>
      </div>
      {sub && <div className="text-[10px] leading-snug text-slate-500" style={tnum}>{sub}</div>}
    </div>
  );
}

function Pista({ active, payload, label, filas }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border px-2.5 py-1.5 text-xs shadow-sm" style={{ ...tnum, borderColor: C.line, background: C.surface }}>
      <div className="font-semibold">{label}</div>
      {filas(payload[0].payload).map(([t, v, c]) => <div key={t} className="flex justify-between gap-3"><span style={{ color: c }}>{t}</span><span>{fmtE0(v)}</span></div>)}
    </div>
  );
}

export function InmuebleGraficas({ a }) {
  const [vista, setVista] = useState("valor");
  const d = useMemo(() => {
    const hoy = new Date();
    const e = a.prestamo ? estadoPrestamo(a.prestamo, hoy) : null;
    const cal = a.prestamo ? calendarioAnual(a.prestamo, hoy) : [];
    const precio = a.compra?.precio || null, gastos = a.compra?.gastos || 0;
    const p1 = e ? primeraCuota(a.prestamo, hoy) : null;
    const fechaCompra = deMes(a.compra?.fecha) || (p1 ? new Date(p1.getFullYear(), p1.getMonth() - 1, 15, 12) : null);
    const valor = a.value || null;
    const fechaValor = a.valorFecha ? new Date(a.valorFecha + "T12:00:00") : hoy;
    // Valor en cada momento: de la compra a la última valoración en línea recta; después, el de hoy.
    const valorEn = (t) => {
      if (!valor) return precio || 0;
      if (!precio || !fechaCompra || t >= fechaValor) return valor;
      if (t <= fechaCompra) return precio;
      return precio + (valor - precio) * ((t - fechaCompra) / (fechaValor - fechaCompra));
    };
    const anioHoy = hoy.getFullYear();
    const desde = fechaCompra ? fechaCompra.getFullYear() : cal[0]?.anio ?? anioHoy;
    const hasta = cal.length ? cal[cal.length - 1].anio : anioHoy + 5;
    const deudaAnio = new Map(cal.map((x) => [x.anio, x.deuda]));
    const puntos = [];
    for (let y = desde; y <= hasta; y++) {
      const t = y === anioHoy ? hoy : y === desde && fechaCompra ? fechaCompra : new Date(y, 11, 31, 12);
      const deuda = y === anioHoy && e ? e.deuda : y === desde && fechaCompra && e ? e.capital : (deudaAnio.get(y) ?? 0);
      const v = valorEn(t);
      puntos.push({ x: String(y), anio: y, valor: v, deuda: Math.min(deuda, v), tuyo: Math.max(0, v - deuda), futuro: y > anioHoy });
    }
    const coste = precio ? precio + gastos : null;
    const anios = fechaCompra && fechaValor > fechaCompra ? (fechaValor - fechaCompra) / (365.25 * 864e5) : null;
    const reval = valor && coste ? { abs: valor - coste, pct: valor / coste - 1, anual: anios >= 1 ? (valor / coste) ** (1 / anios) - 1 : null } : null;
    const tuyo = valor != null ? valor - (e ? e.deuda : 0) : null;
    const bolsillo = e && precio ? Math.max(0, coste - e.capital) + e.cuota * e.pagadas : null;
    return { e, cal, puntos, reval, tuyo, bolsillo, valor, coste, gastos, anioHoy };
  }, [a]);
  const { e, cal, puntos, reval, tuyo, bolsillo, valor, anioHoy } = d;
  if (!puntos.length || (!valor && !e)) return null;
  const barras = cal.map((x) => ({ ...x, x: String(x.anio) }));
  const hoyX = String(anioHoy);

  return (
    <div className="mt-4 rounded-xl border p-3" style={{ borderColor: C.line }}>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:gap-2">
        {reval && <Cifra l="Revalorización" v={`${reval.abs >= 0 ? "+" : "−"}${fmtE0(Math.abs(reval.abs))}`} color={reval.abs >= 0 ? C.income : C.expense}
          sub={`${pct(reval.pct)} sobre ${fmtE0(d.coste)}${d.gastos ? " con impuestos" : " (sin impuestos)"}${reval.anual != null ? ` · ${pct(reval.anual)}/año` : ""}`} />}
        {tuyo != null && <Cifra l="Lo tuyo" v={fmtE0(tuyo)} color={C.income} sub={e && valor ? `el ${Math.round((tuyo / valor) * 100)} % · debes el ${Math.round((e.deuda / valor) * 100)} % de lo que vale` : null} />}
        {bolsillo != null && tuyo != null && <Cifra l="De tu bolsillo" v={fmtE0(bolsillo)}
          sub={`entrada${d.gastos ? " e impuestos" : ""} + ${e.pagadas} cuotas · lo tuyo vale ${fmtE0(Math.abs(tuyo - bolsillo))} ${tuyo >= bolsillo ? "más" : "menos"}`} />}
      </div>

      <div className="mt-3 flex gap-1 text-xs" role="tablist" aria-label="Gráfica">
        {[["valor", "Valor y deuda"], ...(barras.length ? [["cuota", "Tu cuota, año a año"]] : [])].map(([v, l]) => (
          <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => setVista(v)}
            className="rounded-full border px-2.5 py-1 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            style={vista === v ? { borderColor: C.accent, background: C.accentSoft, color: C.accent } : { borderColor: C.line }}>{l}</button>
        ))}
      </div>

      {vista === "valor" ? (
        <>
          <div className="mt-2 h-48" role="img" aria-label="Valor del inmueble, deuda y parte tuya por año">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={puntos} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.line} vertical={false} />
                <XAxis dataKey="x" tick={{ fontSize: 10, fill: C.muted }} interval="preserveStartEnd" minTickGap={18} />
                <YAxis tickFormatter={miles} tick={{ fontSize: 10, fill: C.muted }} width={44} />
                <Tooltip content={<Pista filas={(p) => [["Vale", p.valor, C.ink], ["Tuyo", p.tuyo, C.income], ["Debes", p.deuda, C.expense]]} />} />
                <Area type="monotone" dataKey="tuyo" stackId="1" stroke={C.income} fill={C.income} fillOpacity={0.35} isAnimationActive={false} />
                <Area type="monotone" dataKey="deuda" stackId="1" stroke={C.expense} fill={C.expense} fillOpacity={0.25} isAnimationActive={false} />
                <ReferenceLine x={hoyX} stroke={C.accent} strokeDasharray="4 3" label={{ value: "hoy", position: "insideTopRight", fontSize: 10, fill: C.accent }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            <span style={{ color: C.income }}>■</span> lo tuyo · <span style={{ color: C.expense }}>■</span> lo que debes; juntos, lo que vale. {d.coste ? "De la compra a la última valoración, en línea recta; " : ""}desde hoy, con el valor de hoy (no se inventa cuánto subirá).
          </p>
        </>
      ) : (
        <>
          <div className="mt-2 h-48" role="img" aria-label="Intereses y capital pagados cada año">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barras} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.line} vertical={false} />
                <XAxis dataKey="x" tick={{ fontSize: 10, fill: C.muted }} interval="preserveStartEnd" minTickGap={18} />
                <YAxis tickFormatter={miles} tick={{ fontSize: 10, fill: C.muted }} width={44} />
                <Tooltip content={<Pista filas={(p) => [["Intereses", p.intereses, C.expense], ["Capital (baja la deuda)", p.capital, C.income]]} />} />
                <Bar dataKey="capital" stackId="c" fill={C.income} isAnimationActive={false} />
                <Bar dataKey="intereses" stackId="c" fill={C.expense} fillOpacity={0.7} isAnimationActive={false} />
                <ReferenceLine x={hoyX} stroke={C.accent} strokeDasharray="4 3" label={{ value: "hoy", position: "insideTopRight", fontSize: 10, fill: C.accent }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500" style={tnum}>
            <span style={{ color: C.income }}>■</span> capital (baja tu deuda) · <span style={{ color: C.expense }}>■</span> intereses. En {anioHoy}: {fmtE0(barras.find((x) => x.anio === anioHoy)?.intereses || 0)} de intereses{barras.length > 2 ? <>; en {barras.at(-2).anio}, {fmtE0(barras.at(-2).intereses)}</> : null}.
          </p>
        </>
      )}
    </div>
  );
}
