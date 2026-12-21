import { C, fmtE0, tnum } from "../core.js";
import { usePorQueCierre } from "../ui/cierre-ia.js";
import { Card } from "../ui/comunes.jsx";
import { cierreDelDia, diaCorto, textoProximo, tituloCierre } from "../inversiones.js";
import { useVistosFondos } from "../ui/cierre-vistos.js";
import { TextoIA } from "./inversiones-panel.jsx";
import { ChevronDown, ChevronRight, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/* Cierre del día, siempre arriba de Inversiones: el último cierre (con su fecha y cuándo llega
   el siguiente), cuánto se ha movido cada plataforma y, los días con un movimiento notable, por qué (tu IA con búsqueda
   web, una vez por sesión; solo nombres y porcentajes, nunca tus importes). */
const ABIERTO_KEY = "finz:cierre-abierto";
const pct = (v) => (v == null || !isFinite(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`);
const eur = (v) => `${v > 0.5 ? "+" : v < -0.5 ? "−" : ""}${fmtE0(Math.abs(v))}`;
const color = (v) => (v == null || Math.abs(v) < 0.5 ? C.muted : v > 0 ? C.income : C.expense);

/* La explicación se guarda con tus datos (`guardada` / `onGuardar`, dentro de tus inversiones), que
   viajan a tu servidor: se pide UNA vez y la ven todos tus dispositivos. Antes de pedirla se
   espera un poco, para que llegue la copia del servidor si otro dispositivo ya la pidió. */
export function CierreDia({ a, datos, ai, aiOn, onAbrir, guardada, onGuardar }) {
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((x) => x + 1), 5 * 60000); return () => clearInterval(t); }, []);
  const [vistos, guardarVistos] = useVistosFondos();
  const c = useMemo(() => cierreDelDia(a, datos, new Date(), vistos), [a, datos, vistos, Math.floor(Date.now() / 300000)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (c?.vistos) guardarVistos(c.vistos); }, [c, guardarVistos]);
  // Plegable: plegado se ve una línea con el total; se recuerda cómo lo dejaste.
  const [abierto, setAbierto] = useState(() => { try { return localStorage.getItem(ABIERTO_KEY) === "1"; } catch { return false; } });
  const alternar = () => setAbierto((x) => { try { localStorage.setItem(ABIERTO_KEY, x ? "0" : "1"); } catch { /* sigue */ } return !x; });
  const { iaHoy, pidiendo, pedir, fallo } = usePorQueCierre({ c, ai, aiOn, guardada, onGuardar });
  if (!c) return null;
  const max = Math.max(...c.plataformas.map((g) => Math.abs(g.hoy)), 1);
  return (
    <Card className="p-4">
      {/* Como la línea del Resumen: icono, fecha del cierre, importe grande y las plataformas.
          Al tocar, se despliega el detalle. */}
      <button type="button" onClick={alternar} aria-expanded={abierto} className="flex w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: c.hoy >= 0 ? C.incomeSoft : C.expenseSoft, color: color(c.hoy) }}>{c.hoy >= 0 ? <TrendingUp size={19} /> : <TrendingDown size={19} />}</span>
        <span className="min-w-0 flex-1" style={tnum}>
          <h2 className="truncate text-xs font-medium text-slate-500">{tituloCierre(c)}</h2>
          <span className="block text-lg font-bold leading-tight" style={{ color: color(c.hoy) }}>{eur(c.hoy)} <span className="text-sm font-semibold">({pct(c.pct)})</span></span>
          <span className="block truncate text-[11px] text-slate-500">{c.plataformas.filter((g) => Math.abs(g.hoy) >= 0.5).map((g) => `${g.nombre} ${pct(g.pct)}`).join(" · ") || "sin cambios"}</span>
          <span className="block text-[10px] text-slate-400">{textoProximo(c.proximo)}</span>
        </span>
        {abierto ? <ChevronDown size={18} className="shrink-0 text-slate-400" /> : <ChevronRight size={18} className="shrink-0 text-slate-400" />}
      </button>
      {abierto && <>
      <div className="mt-3 space-y-3 border-t pt-3" style={{ borderColor: C.line }}>
        {c.plataformas.map((g) => (
          <div key={g.nombre}>
            <div className="flex items-baseline justify-between gap-2 text-sm" style={tnum}>
              <span className="truncate">{g.nombre}</span>
              <span className="shrink-0 font-semibold" style={{ color: g.sinNuevo ? C.muted : color(g.hoy) }}>{g.sinNuevo ? `sin valor nuevo desde el ${diaCorto(g.sinNuevo)}` : Math.abs(g.hoy) < 0.5 ? "sin cambio" : `${eur(g.hoy)} · ${pct(g.pct)}`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: C.line }} aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.abs(g.hoy) / max) * 100)}%`, background: g.hoy >= 0 ? C.income : C.expense }} />
            </div>
            <div className="mt-1 text-[11px] text-slate-500" style={tnum}>
              {g.movidos.length > 0 && <>Lo que más se movió: {g.movidos.map((x, i) => <span key={x.id}>{i ? " · " : ""}<button type="button" className="font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ color: C.accent }} onClick={() => onAbrir?.(x.id)}>{x.nombre}</button> <span style={{ color: color(x.pct) }}>{pct(x.pct)}</span></span>)}</>}
              {g.fondosFecha && <span className="block">Fondos: cambio del {diaCorto(g.fondosFecha)} (publican su valor con 1–2 días de retraso)</span>}
              {g.sinNuevo && <span className="block">Su último cambio ya salió en un cierre anterior.</span>}
              {g.enCurso > 0 && <span className="block">{g.enCurso === 1 ? "1 acción de EE. UU. sigue" : `${g.enCurso} acciones de EE. UU. siguen`} cotizando hasta las 22:00</span>}
            </div>
          </div>
        ))}
      </div>
      {aiOn && c.notable && (
        <div className="mt-3 rounded-xl p-3" style={{ background: C.surfaceAlt }}>
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold" style={{ color: C.accent }}><Sparkles size={13} /> Por qué</div>
          {iaHoy?.texto ? <><div className="text-sm"><TextoIA texto={iaHoy.texto} /></div>{pidiendo ? <p className="mt-1 text-xs text-slate-500">Volviendo a pedirla…</p> : fallo && <p className="mt-1 text-xs" style={{ color: C.expense }}>No se ha podido volver a pedir: {fallo}</p>}<p className="mt-1 text-[10px] text-slate-400">{iaHoy.conWeb === false ? "Resumen de tu IA sin búsqueda web (contexto general)" : "Resumen de tu IA con búsqueda web"} · puede equivocarse · <button type="button" className="underline" onClick={pedir} disabled={pidiendo}>Volver a pedir</button></p></>
            : pidiendo ? <p className="text-xs text-slate-500">Buscando las noticias del día…</p>
            : c.enCurso ? <p className="text-xs text-slate-500">Lo explicaré al cierre de EE. UU. (22:00).</p>
            : <p className="text-xs text-slate-500">{iaHoy?.error || fallo ? `No se pudo: ${iaHoy?.error || fallo}. ` : ""}<button type="button" className="underline" onClick={pedir}>Explicármelo</button></p>}
        </div>
      )}
      </>}
    </Card>
  );
}
