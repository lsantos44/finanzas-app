import { C, aiExplicarInversiones, fmtE0, tnum } from "../core.js";
import { Card } from "../ui/comunes.jsx";
import { cierreDelDia, ventanaCierre } from "../inversiones.js";
import { TextoIA } from "./inversiones-panel.jsx";
import { ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/* Cierre del día: de 17:35 a las 9:00 del siguiente día de bolsa, arriba de Inversiones. Cuánto
   se ha movido cada plataforma y, los días con un movimiento notable, por qué (tu IA con búsqueda
   web, una vez por sesión; solo nombres y porcentajes, nunca tus importes). */
const IA_KEY = "finz:cierre-ia:v1";
const ABIERTO_KEY = "finz:cierre-abierto";
const leerIA = () => { try { return JSON.parse(localStorage.getItem(IA_KEY) || "null"); } catch { return null; } };
const pct = (v) => (v == null || !isFinite(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`);
const eur = (v) => `${v > 0.5 ? "+" : v < -0.5 ? "−" : ""}${fmtE0(Math.abs(v))}`;
const color = (v) => (v == null || Math.abs(v) < 0.5 ? C.muted : v > 0 ? C.income : C.expense);
const dia = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });

export function CierreDia({ a, datos, ai, aiOn, onAbrir }) {
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((x) => x + 1), 5 * 60000); return () => clearInterval(t); }, []);
  const visible = ventanaCierre();
  const c = useMemo(() => (visible ? cierreDelDia(a, datos) : null), [a, datos, visible]);
  const [ia, setIa] = useState(leerIA);
  // Plegable: plegado se ve una línea con el total; se recuerda cómo lo dejaste.
  const [abierto, setAbierto] = useState(() => { try { return localStorage.getItem(ABIERTO_KEY) === "1"; } catch { return false; } });
  const alternar = () => setAbierto((x) => { try { localStorage.setItem(ABIERTO_KEY, x ? "0" : "1"); } catch { /* sigue */ } return !x; });
  const [pidiendo, setPidiendo] = useState(false);
  const iaHoy = ia && c && ia.sesion === c.sesion ? ia : null;
  // «Por qué», solo los días con un movimiento notable y con la sesión ya cerrada (EE. UU.
  // incluido), una vez por sesión. Si falla, no se reintenta en bucle: queda el botón.
  useEffect(() => {
    if (!c || !aiOn || !c.notable || c.enCurso || iaHoy || pidiendo || !c.paraIA.length) return;
    let intentado = null;
    try { intentado = sessionStorage.getItem(IA_KEY); } catch { /* sin almacenamiento */ }
    if (intentado === c.sesion) return;
    try { sessionStorage.setItem(IA_KEY, c.sesion); } catch { /* sigue */ }
    pedir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.sesion, c?.notable, c?.enCurso, aiOn]);
  const pedir = async () => {
    setPidiendo(true);
    try {
      const r = await aiExplicarInversiones(ai, { desde: dia(c.sesion), hasta: dia(c.sesion), items: c.paraIA });
      const v = { sesion: c.sesion, texto: r.texto };
      try { localStorage.setItem(IA_KEY, JSON.stringify(v)); } catch { /* sin espacio */ }
      setIa(v);
    } catch (e) { setIa({ sesion: c.sesion, error: e.message }); }
    finally { setPidiendo(false); }
  };
  if (!c) return null;
  const max = Math.max(...c.plataformas.map((g) => Math.abs(g.hoy)), 1);
  return (
    <Card className="p-4">
      <button type="button" onClick={alternar} aria-expanded={abierto} className="flex w-full items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        {abierto ? <ChevronDown size={16} className="shrink-0 text-slate-400" /> : <ChevronRight size={16} className="shrink-0 text-slate-400" />}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{c.enCurso ? "Hoy, al cierre de Europa" : "Cierre de hoy"}<span className="ml-1.5 text-[11px] font-normal text-slate-500">{dia(c.sesion)}</span></h2>
        {!abierto && <span className="shrink-0 text-sm font-semibold" style={{ ...tnum, color: color(c.hoy) }}>{eur(c.hoy)} · {pct(c.pct)}</span>}
      </button>
      {abierto && <>
      <div className="mt-1" style={tnum}>
        <div className="text-2xl font-bold tracking-tight" style={{ color: color(c.hoy) }}>{eur(c.hoy)}</div>
        <div className="text-sm" style={{ color: color(c.hoy) }}>{pct(c.pct)} <span className="text-slate-500">· tus inversiones {c.enCurso ? "hasta ahora" : "hoy"}</span></div>
      </div>
      <div className="mt-3 space-y-3 border-t pt-3" style={{ borderColor: C.line }}>
        {c.plataformas.map((g) => (
          <div key={g.nombre}>
            <div className="flex items-baseline justify-between gap-2 text-sm" style={tnum}>
              <span className="truncate">{g.nombre}</span>
              <span className="shrink-0 font-semibold" style={{ color: color(g.hoy) }}>{Math.abs(g.hoy) < 0.5 ? "sin cambio" : `${eur(g.hoy)} · ${pct(g.pct)}`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: C.line }} aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.abs(g.hoy) / max) * 100)}%`, background: g.hoy >= 0 ? C.income : C.expense }} />
            </div>
            <div className="mt-1 text-[11px] text-slate-500" style={tnum}>
              {g.movidos.length > 0 && <>Lo que más se movió: {g.movidos.map((x, i) => <span key={x.id}>{i ? " · " : ""}<button type="button" className="underline-offset-2 hover:underline" onClick={() => onAbrir?.(x.id)}>{x.nombre}</button> <span style={{ color: color(x.pct) }}>{pct(x.pct)}</span></span>)}</>}
              {g.fondosFecha && <span className="block">Fondos con valor del {dia(g.fondosFecha)} (publican con 1–2 días de retraso)</span>}
              {g.enCurso > 0 && <span className="block">{g.enCurso === 1 ? "1 acción de EE. UU. sigue" : `${g.enCurso} acciones de EE. UU. siguen`} cotizando hasta las 22:00</span>}
            </div>
          </div>
        ))}
      </div>
      {aiOn && c.notable && (
        <div className="mt-3 rounded-xl p-3" style={{ background: C.surfaceAlt }}>
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold" style={{ color: C.accent }}><Sparkles size={13} /> Por qué</div>
          {iaHoy?.texto ? <><div className="text-sm"><TextoIA texto={iaHoy.texto} /></div><p className="mt-1 text-[10px] text-slate-400">Resumen de tu IA con búsqueda web · puede equivocarse</p></>
            : pidiendo ? <p className="text-xs text-slate-500">Buscando las noticias del día…</p>
            : c.enCurso ? <p className="text-xs text-slate-500">Lo explicaré al cierre de EE. UU. (22:00).</p>
            : <p className="text-xs text-slate-500">{iaHoy?.error ? `No se pudo: ${iaHoy.error}. ` : ""}<button type="button" className="underline" onClick={pedir}>Explicármelo</button></p>}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">Se queda hasta mañana a las 9:00.</p>
      </>}
    </Card>
  );
}
