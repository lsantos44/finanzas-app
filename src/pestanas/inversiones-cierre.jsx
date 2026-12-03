import { C, aiExplicarInversiones, fmtE0, tnum } from "../core.js";
import { Card } from "../ui/comunes.jsx";
import { cierreDelDia, textoProximo } from "../inversiones.js";
import { TextoIA } from "./inversiones-panel.jsx";
import { ChevronDown, ChevronRight, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

/* Cierre del día, siempre arriba de Inversiones: el último cierre (con su fecha y cuándo llega
   el siguiente), cuánto se ha movido cada plataforma y, los días con un movimiento notable, por qué (tu IA con búsqueda
   web, una vez por sesión; solo nombres y porcentajes, nunca tus importes). */
// v2: la explicación anterior iba sin año y sin la fecha de cada fondo; se vuelve a pedir.
const IA_KEY = "finz:cierre-ia:v2";
const ABIERTO_KEY = "finz:cierre-abierto";
const leerIA = () => { try { return JSON.parse(localStorage.getItem(IA_KEY) || "null"); } catch { return null; } };
const pct = (v) => (v == null || !isFinite(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toLocaleString("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`);
const eur = (v) => `${v > 0.5 ? "+" : v < -0.5 ? "−" : ""}${fmtE0(Math.abs(v))}`;
const color = (v) => (v == null || Math.abs(v) < 0.5 ? C.muted : v > 0 ? C.income : C.expense);
const dia = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

/* La explicación se guarda con tus datos (`guardada` / `onGuardar`, dentro de tus inversiones), que
   viajan a tu servidor: se pide UNA vez y la ven todos tus dispositivos. Antes de pedirla se
   espera un poco, para que llegue la copia del servidor si otro dispositivo ya la pidió. */
export function CierreDia({ a, datos, ai, aiOn, onAbrir, guardada, onGuardar }) {
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((x) => x + 1), 5 * 60000); return () => clearInterval(t); }, []);
  const c = useMemo(() => cierreDelDia(a, datos), [a, datos, Math.floor(Date.now() / 300000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [iaLocal, setIa] = useState(leerIA);
  const ia = guardada && (!iaLocal || guardada.sesion >= iaLocal.sesion) ? guardada : iaLocal;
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
    const t = setTimeout(() => {
      try { sessionStorage.setItem(IA_KEY, c.sesion); } catch { /* sigue */ }
      pedir();
    }, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.sesion, c?.notable, c?.enCurso, aiOn, iaHoy?.sesion]);
  const pedir = async () => {
    setPidiendo(true);
    try {
      const r = await aiExplicarInversiones(ai, { desde: c.sesion, hasta: c.sesion, items: c.paraIA });
      const v = { sesion: c.sesion, texto: r.texto, conWeb: r.conWeb };
      try { localStorage.setItem(IA_KEY, JSON.stringify(v)); } catch { /* sin espacio */ }
      setIa(v);
      onGuardar?.(v);
    } catch (e) { setIa({ sesion: c.sesion, error: e.message }); }
    finally { setPidiendo(false); }
  };
  if (!c) return null;
  const max = Math.max(...c.plataformas.map((g) => Math.abs(g.hoy)), 1);
  return (
    <Card className="p-4">
      {/* Como la línea del Resumen: icono, fecha del cierre, importe grande y las plataformas.
          Al tocar, se despliega el detalle. */}
      <button type="button" onClick={alternar} aria-expanded={abierto} className="flex w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: c.hoy >= 0 ? C.incomeSoft : C.expenseSoft, color: color(c.hoy) }}>{c.hoy >= 0 ? <TrendingUp size={19} /> : <TrendingDown size={19} />}</span>
        <span className="min-w-0 flex-1" style={tnum}>
          <h2 className="truncate text-xs font-medium text-slate-500">{c.enCurso ? `Al cierre de Europa · ${dia(c.sesion)} · EE. UU. abierta` : `Cierre del ${dia(c.sesion)}`}</h2>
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
              <span className="shrink-0 font-semibold" style={{ color: color(g.hoy) }}>{Math.abs(g.hoy) < 0.5 ? "sin cambio" : `${eur(g.hoy)} · ${pct(g.pct)}`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: C.line }} aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.abs(g.hoy) / max) * 100)}%`, background: g.hoy >= 0 ? C.income : C.expense }} />
            </div>
            <div className="mt-1 text-[11px] text-slate-500" style={tnum}>
              {g.movidos.length > 0 && <>Lo que más se movió: {g.movidos.map((x, i) => <span key={x.id}>{i ? " · " : ""}<button type="button" className="font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ color: C.accent }} onClick={() => onAbrir?.(x.id)}>{x.nombre}</button> <span style={{ color: color(x.pct) }}>{pct(x.pct)}</span></span>)}</>}
              {g.fondosFecha && <span className="block">Fondos con valor del {dia(g.fondosFecha)} (publican con 1–2 días de retraso)</span>}
              {g.enCurso > 0 && <span className="block">{g.enCurso === 1 ? "1 acción de EE. UU. sigue" : `${g.enCurso} acciones de EE. UU. siguen`} cotizando hasta las 22:00</span>}
            </div>
          </div>
        ))}
      </div>
      {aiOn && c.notable && (
        <div className="mt-3 rounded-xl p-3" style={{ background: C.surfaceAlt }}>
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold" style={{ color: C.accent }}><Sparkles size={13} /> Por qué</div>
          {iaHoy?.texto ? <><div className="text-sm"><TextoIA texto={iaHoy.texto} /></div><p className="mt-1 text-[10px] text-slate-400">{iaHoy.conWeb === false ? "Resumen de tu IA sin búsqueda web (contexto general)" : "Resumen de tu IA con búsqueda web"} · puede equivocarse · <button type="button" className="underline" onClick={pedir} disabled={pidiendo}>Volver a pedir</button></p></>
            : pidiendo ? <p className="text-xs text-slate-500">Buscando las noticias del día…</p>
            : c.enCurso ? <p className="text-xs text-slate-500">Lo explicaré al cierre de EE. UU. (22:00).</p>
            : <p className="text-xs text-slate-500">{iaHoy?.error ? `No se pudo: ${iaHoy.error}. ` : ""}<button type="button" className="underline" onClick={pedir}>Explicármelo</button></p>}
        </div>
      )}
      </>}
    </Card>
  );
}
