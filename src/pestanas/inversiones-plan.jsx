import { C, fmtE0, tnum } from "../core.js";
import { Btn, Card } from "../ui/comunes.jsx";
import { evolucionPlan } from "../inversiones.js";
import { fechaLarga } from "./inversiones-panel.jsx";
import { Lock, Pencil, Trash2 } from "lucide-react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/* Planes de pensiones: solo ver cómo evolucionan. Van aparte de la cartera (no se pueden tocar
   hasta la jubilación), sin cierre del día ni Renta. El valor sale del valor liquidativo que
   publica la gestora cada día (con 1–2 días de retraso), por las participaciones. */
const fechaCorta = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const signo = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
const pctTxt = (v) => `${signo(v)}${Math.abs(v * 100).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

function UnPlan({ p, datos, onEditar, onQuitar }) {
  const ev = evolucionPlan(p, datos);
  const color = ev.ganancia == null ? C.muted : ev.ganancia >= 0 ? C.income : C.expense;
  return (
    <div className="border-t pt-3 first:border-0 first:pt-0" style={{ borderColor: C.line }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{p.nombre}</div>
          <div className="text-[11px] text-slate-500">{p.entidad && p.entidad !== "Sin entidad" ? `${p.entidad} · ` : ""}tuyo desde el {fechaLarga(ev.inicio)}</div>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={onEditar} aria-label={`Editar ${p.nombre}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Pencil size={14} /></button>
          <button type="button" onClick={onQuitar} aria-label={`Quitar ${p.nombre}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Trash2 size={14} /></button>
        </div>
      </div>
      {ev.sinPrecio ? (
        <p className="mt-2 text-xs text-slate-500">Aún no hay valores liquidativos de este plan{ev.base ? ` (empezó valiendo ${fmtE0(ev.base)})` : ""}. Llegan de tu servidor; si en un día sigue así, edítalo y búscalo otra vez.</p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1" style={tnum}>
            <span className="text-2xl font-bold tracking-tight">{fmtE0(ev.valor)}</span>
            <span className="text-sm font-semibold" style={{ color }}>{signo(ev.ganancia)}{fmtE0(Math.abs(ev.ganancia))} ({pctTxt(ev.pct)})</span>
            <span className="text-[11px] text-slate-500">desde que es tuyo ({fmtE0(ev.base)})</span>
          </div>
          <div className="mt-2 h-28" aria-label={`Evolución de ${p.nombre}`}>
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
                <Tooltip formatter={(v) => [fmtE0(v), "Valor"]} labelFormatter={(f) => fechaLarga(f)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#plan-${p.id})`} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[11px] text-slate-500" style={tnum}>
            Valor liquidativo del {fechaLarga(ev.fecha)}{ev.ultimoDia != null ? ` · ese día ${signo(ev.ultimoDia)}${fmtE0(Math.abs(ev.ultimoDia))}` : ""}. Lo publica la gestora con 1–2 días de retraso: puede no cuadrar al céntimo con tu banco.
          </p>
        </>
      )}
    </div>
  );
}

export function PlanesPensiones({ planes, datos, onEditar, onQuitar, onAnadir }) {
  if (!planes.length) return null;
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Lock size={14} className="text-slate-400" /> {planes.length === 1 ? "Plan de pensiones" : "Planes de pensiones"}</h3>
          <p className="text-[11px] text-slate-500">Aparte de tu cartera: no se puede usar hasta la jubilación y no entra en el cierre del día.</p>
        </div>
        {onAnadir && <Btn size="sm" onClick={onAnadir}>Añadir</Btn>}
      </div>
      <div className="space-y-3">
        {planes.map((p) => <UnPlan key={p.id} p={p} datos={datos} onEditar={() => onEditar(p)} onQuitar={() => onQuitar(p.id)} />)}
      </div>
    </Card>
  );
}
