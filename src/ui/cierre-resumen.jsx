import { C, fmtE0, tnum } from "../core.js";
import { analizarInversiones, cierreDelDia, textoProximo, tituloCierre } from "../inversiones.js";
import { useVistosFondos } from "./cierre-vistos.js";
import { conEjemplo } from "../inversiones-ejemplo.js";
import { ChevronRight, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { usePorQueCierre } from "./cierre-ia.js";
import { useEffect, useMemo } from "react";

/* Una línea arriba del Resumen, siempre: el último cierre de tus inversiones, con su fecha y
   cuándo llega el siguiente. Con los precios que la pestaña Inversiones dejó guardados (sin gráficos). */
const leerPrecios = () => { try { return JSON.parse(localStorage.getItem("finz:precios:v1") || "null"); } catch { return null; } };
const pct = (v) => (v == null || !isFinite(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`);

export function LineaCierre({ inversiones, movs, onAbrir, ai, aiOn, onGuardarIA }) {
  const [vistos, guardarVistos] = useVistosFondos();
  const c = useMemo(() => {
    if (!inversiones?.posiciones?.length) return null;
    const datos = conEjemplo(leerPrecios() || { series: {}, meta: {} }, inversiones);
    return cierreDelDia(analizarInversiones(inversiones, datos, movs), datos, new Date(), vistos);
  }, [inversiones, movs, vistos]);
  useEffect(() => { if (c?.vistos) guardarVistos(c.vistos); }, [c, guardarVistos]);
  // El «por qué» se pide desde aquí también: el Resumen es lo primero que ves al abrir.
  const { iaHoy, pidiendo } = usePorQueCierre({ c, ai, aiOn, guardada: inversiones?.cierreIA || null, onGuardar: onGuardarIA });
  if (!c) return null;
  const col = Math.abs(c.hoy) < 0.5 ? C.muted : c.hoy > 0 ? C.income : C.expense;
  const I = c.hoy >= 0 ? TrendingUp : TrendingDown;
  return (
    <button type="button" onClick={onAbrir} className="mb-4 flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ borderColor: C.line, background: C.surface }}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: c.hoy >= 0 ? C.incomeSoft : C.expenseSoft, color: col }}><I size={18} /></span>
      <span className="min-w-0 flex-1" style={tnum}>
        <span className="block text-xs text-slate-500">Tus inversiones · {tituloCierre(c)}</span>
        <span className="block text-sm font-semibold" style={{ color: col }}>{c.hoy > 0.5 ? "+" : c.hoy < -0.5 ? "−" : ""}{fmtE0(Math.abs(c.hoy))} ({pct(c.pct)})</span>
        <span className="block truncate text-[11px] text-slate-500">{c.plataformas.filter((g) => Math.abs(g.hoy) >= 0.5).map((g) => `${g.nombre} ${pct(g.pct)}`).join(" · ") || "sin cambios"}</span>
        <span className="block text-[10px] text-slate-400">{textoProximo(c.proximo)}</span>
        {aiOn && c.notable && (iaHoy?.texto || pidiendo) && <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium" style={{ color: C.accent }}><Sparkles size={11} /> {iaHoy?.texto ? "Por qué: ya tienes la explicación" : "Buscando por qué se ha movido…"}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-slate-400" />
    </button>
  );
}
