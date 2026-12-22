import { C, fmtE, fmtE0, tnum } from "../core.js";
import { Btn, Card } from "../ui/comunes.jsx";
import { evolucionPlan } from "../inversiones.js";
import { colorDe, fechaLarga, pct } from "./inversiones-panel.jsx";
import { ChevronDown, ChevronRight, Lock, Pencil, Trash2 } from "lucide-react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMemo, useState } from "react";

/* Planes de pensiones: solo ver cómo evolucionan. Van aparte de la cartera (no se pueden tocar
   hasta la jubilación), sin cierre del día ni Renta. El valor sale del valor liquidativo que
   publica la gestora cada día (con 1–2 días de retraso), por las participaciones.
   Plegado como las plataformas: se ve el total y lo ganado; el detalle, al tocar. */
const fechaCorta = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const fechaMedia = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
const eur = (v) => (v == null ? "–" : `${v > 0 ? "+" : ""}${fmtE(v)}`);

// Las fuentes extra del valor liquidativo (quefondos y Finect, en tu servidor): solo se dice
// algo si fallan, para saber por qué el valor va con retraso.
function FuentesExtra({ extra }) {
  if (!extra?.error) return null;
  return <p className="mt-1 text-[11px]" style={{ color: C.expense }}>No he podido leer el último valor en quefondos o Finect: {extra.error}</p>;
}

function UnPlan({ ev, varios, onEditar, onQuitar, extra }) {
  const { p } = ev;
  const color = colorDe(ev.ganancia);
  return (
    <div className="px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {varios && <div className="truncate text-sm font-medium">{p.nombre}</div>}
          <div className="text-xs text-slate-500">{p.entidad && p.entidad !== "Sin entidad" ? `${p.entidad} · ` : ""}tuyo desde el {fechaMedia(ev.inicio)}</div>
        </div>
        <div className="-mr-1.5 -mt-1 flex shrink-0">
          <button type="button" onClick={onEditar} aria-label={`Editar ${p.nombre}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Pencil size={14} /></button>
          <button type="button" onClick={onQuitar} aria-label={`Quitar ${p.nombre}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Trash2 size={14} /></button>
        </div>
      </div>
      {ev.sinHistoria ? (
        <div className="mt-2 rounded-xl px-3 py-2 text-xs" style={{ background: C.expenseSoft, color: C.ink }}>
          <p>Necesito tus participaciones. Solo tengo valores liquidativos desde el {fechaMedia(ev.sinHistoria)} y el plan es tuyo desde el {fechaMedia(ev.inicio)}, así que no puedo saber cuántas tienes a partir de lo que valía entonces.</p>
          <p className="mt-1">Salen en la app del banco, en el detalle del plan. Edítalo, toca «Sé el número de participaciones» y ponlas: lo que valía al empezar se mantiene.</p>
          <Btn size="sm" className="mt-2" onClick={onEditar}>Poner participaciones</Btn>
        </div>
      ) : ev.sinPrecio ? (
        <p className="mt-2 text-xs text-slate-500">Aún no hay valores liquidativos de este plan{ev.base ? ` (empezó valiendo ${fmtE0(ev.base)})` : ""}. Si mañana sigue así, edítalo y búscalo otra vez.</p>
      ) : (
        <>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: C.line, ...tnum }}>
            <span><span className="block text-[11px] text-slate-500">Valía</span><span className="font-semibold">{fmtE0(ev.base)}</span></span>
            <span className="text-slate-400" aria-hidden="true">→</span>
            <span className="text-right"><span className="block text-[11px] text-slate-500">Vale</span><span className="font-semibold" style={{ color }}>{fmtE0(ev.valor)}</span></span>
          </div>
          <div className="mt-3 h-32" aria-label={`Evolución de ${p.nombre}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ev.serie.map(([f, v]) => ({ f, v: Math.round(v) }))} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={`plan-${p.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="f" tickFormatter={fechaCorta} tick={{ fontSize: 10, fill: C.muted }} axisLine={false} tickLine={false} minTickGap={40} />
                <YAxis hide domain={["dataMin", "dataMax"]} />
                <ReferenceLine y={Math.round(ev.base)} stroke={C.lineStrong} strokeDasharray="3 3" />
                <Tooltip cursor={{ stroke: C.lineStrong }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const { f, v } = payload[0].payload;
                  return (
                    <div className="rounded-xl border bg-white px-3 py-2 text-xs shadow-lg" style={{ borderColor: C.line, ...tnum }}>
                      <div className="font-medium">{fechaLarga(f)}</div>
                      <div className="mt-0.5 font-semibold">{fmtE0(v)}</div>
                      <div style={{ color: colorDe(v - ev.base) }}>{v - ev.base > 0.5 ? "+" : ""}{fmtE0(v - ev.base)}</div>
                    </div>
                  );
                }} />
                <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#plan-${p.id})`} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[11px] text-slate-500" style={tnum}>
            Valor del {fechaCorta(ev.fecha)}{ev.ultimoDia != null ? ` (${ev.ultimoDia > 0.5 ? "+" : ""}${fmtE0(ev.ultimoDia)} ese día)` : ""} · llega con 1–2 días de retraso
          </p>
          <FuentesExtra extra={extra} />
        </>
      )}
    </div>
  );
}

export function PlanesPensiones({ planes, datos, onEditar, onQuitar, onAnadir, solo }) {
  const [abierto, setAbierto] = useState(Boolean(solo));
  const evs = useMemo(() => planes.map((p) => evolucionPlan(p, datos)), [planes, datos]);
  if (!planes.length) return null;
  const con = evs.filter((e) => !e.sinPrecio);
  const valor = con.reduce((s, e) => s + e.valor, 0);
  const base = con.reduce((s, e) => s + e.base, 0);
  const ganancia = con.length ? valor - base : null;
  const varios = planes.length > 1;
  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setAbierto((x) => !x)} aria-expanded={abierto}
        className="flex w-full items-center gap-2 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
        {abierto ? <ChevronDown size={16} className="shrink-0 text-slate-400" /> : <ChevronRight size={16} className="shrink-0 text-slate-400" />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{varios ? "Planes de pensiones" : "Plan de pensiones"}</div>
          <div className="flex min-w-0 items-center gap-1 text-xs text-slate-500"><Lock size={11} className="shrink-0" aria-hidden="true" /><span className="truncate">{varios ? `${planes.length} planes` : planes[0].nombre}</span></div>
        </div>
        <div className="shrink-0 text-right" style={tnum}>
          <div className="font-semibold">{con.length ? fmtE0(valor) : "–"}</div>
          {ganancia != null && <div className="text-xs" style={{ color: colorDe(ganancia) }}>{eur(ganancia)} ({pct(base ? ganancia / base : null)})</div>}
        </div>
      </button>
      {abierto && (
        <div className="border-t" style={{ borderColor: C.line }}>
          <div className="divide-y" style={{ borderColor: C.line }}>
            {evs.map((ev) => <UnPlan key={ev.p.id} ev={ev} varios={varios} extra={datos?.meta?.[ev.p.simbolo]?.extra} onEditar={() => onEditar(ev.p)} onQuitar={() => onQuitar(ev.p.id)} />)}
          </div>
          <div className="flex items-center justify-between gap-2 border-t px-4 py-2.5 text-[11px] text-slate-500" style={{ borderColor: C.line }}>
            <span>No se puede usar hasta la jubilación. No suma en tu cartera ni en el cierre del día.</span>
            {onAnadir && <Btn size="sm" onClick={onAnadir}>Añadir</Btn>}
          </div>
        </div>
      )}
    </Card>
  );
}
