import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Check, ChevronLeft, ChevronRight, Copy, FileText, Lock, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { C, PRIV, TIPOS_ACTIVO, calcImputacion, calcRentaInmueble, catColor, fmtDate, fmtE, fmtE0, fmtPct, lockBodyScroll, nombreActivo, rentaConceptos, tipoActivo, tnum, unlockBodyScroll } from "../core.js";
import { Btn, Card, Modal } from "../ui/comunes.jsx";
import { Hipoteca } from "../ui/patrimonio.jsx";
import { estadoPrestamo, mesAnio } from "../prestamo.js";
import { InmuebleGraficas } from "./activos-inmueble.jsx";
import {
  avisoActivo, compararCambio, completitud, costeVehiculo, curvaValor, datosRentaAnio, diasHasta, estadoAlquiler, fechaCorta, fechaLarga,
  partesDe, proximaActualizacion, rentaActualizada, resumenFicha, vencimientos,
} from "../ficha.js";
import { MAX_BYTES, TIPOS, borrarDoc, docsDisponibles, guardarDoc, leerDoc, listarDocs } from "../docs.js";

/* ============================================================
   FICHA DE UN ACTIVO (se abre al tocar su tarjeta en Activos)
   ============================================================ */
const USO = { alquiler: "🔑 En alquiler", vivienda: "Vivienda habitual", segunda: "Sin alquilar" };
const signo = (v) => (v >= 0 ? "+" : "−") + fmtE0(Math.abs(v));

// La etiqueta corta de la tarjeta («Cobrado el 2 dic», «Seguro: renueva en 13 días»).
export function AvisoTarjeta({ aviso }) {
  if (!aviso) return null;
  const st = { ok: { background: C.incomeSoft, color: C.income }, acc: { background: C.accentSoft, color: C.accent }, warn: { background: C.warnSoft, color: C.warn }, neg: { background: C.expenseSoft, color: C.expense } }[aviso.tono];
  return <span className="mt-1 inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold" style={st}>{aviso.texto}</span>;
}
export { avisoActivo, partesDe };

function Seccion({ titulo, extra, children, style }) {
  return (
    <Card className="p-4" style={style}>
      {titulo && <div className="mb-2 flex items-baseline justify-between gap-2"><h3 className="text-sm font-semibold">{titulo}</h3>{extra && <span className="text-xs text-slate-500">{extra}</span>}</div>}
      {children}
    </Card>
  );
}
const Fila = ({ l, v, color, fuerte }) => (
  <div className={`flex items-center justify-between gap-3 border-t py-2 text-sm first:border-t-0 ${fuerte ? "font-semibold" : ""}`} style={{ borderColor: C.line }}>
    <span className="min-w-0 truncate text-slate-700">{l}</span><span className="shrink-0" style={{ ...tnum, color }}>{v}</span>
  </div>
);
const Dato = ({ l, v, color, sub }) => (
  <div className="min-w-0 rounded-xl px-2.5 py-2" style={{ background: C.surfaceAlt }}>
    <div className="truncate text-[11px] text-slate-500">{l}</div>
    <div className="truncate text-base font-semibold" style={{ ...tnum, color: color || C.ink }}>{v}</div>
    {sub && <div className="truncate text-[10px] text-slate-400">{sub}</div>}
  </div>
);

/* Barras de 12 meses. `campo` = neto (con negativos en rojo) o gasto. */
function BarrasMes({ meses, campo = "neto" }) {
  const vals = meses.map((m) => (campo === "gasto" ? m.gasto : m.neto));
  const max = Math.max(1, ...vals.map(Math.abs));
  const hayNeg = vals.some((v) => v < 0);
  const alto = 64, cero = hayNeg ? alto * (Math.max(...vals, 0) / (Math.max(...vals, 0) + Math.max(...vals.map((v) => -v), 0) || 1)) : alto;
  const color = (v) => (campo === "gasto" ? C.expense : v < 0 ? C.expense : C.income);
  return (
    <div role="img" aria-label={`Por meses: ${meses.map((m, i) => `${m.label} ${fmtE0(vals[i])}`).join(", ")}`}>
      <div className="relative flex items-stretch gap-1" style={{ height: alto }}>
        {vals.map((v, i) => {
          const h = (Math.abs(v) / max) * (hayNeg ? alto / 2 : alto);
          return (
            <div key={i} className="relative flex-1">
              <div className="absolute inset-x-0 rounded-sm" style={{ background: color(v), opacity: v ? 0.8 : 0.15, height: Math.max(v ? 2 : 1, h), ...(v >= 0 ? { bottom: alto - cero } : { top: cero }) }} title={`${meses[i].label}: ${fmtE0(v)}`} />
            </div>
          );
        })}
        <div className="absolute inset-x-0 border-t" style={{ top: cero, borderColor: C.lineStrong }} />
      </div>
      <div className="mt-1 flex gap-1 text-center text-[10px] text-slate-400">{meses.map((m, i) => <span key={i} className="flex-1">{m.label[0].toUpperCase()}</span>)}</div>
    </div>
  );
}

function Alerta({ tono = "warn", titulo, children }) {
  const st = tono === "neg" ? { background: C.expenseSoft, color: C.expense } : { background: C.warnSoft, color: C.warn };
  return (
    <div className="flex gap-2.5 rounded-2xl border p-3.5" style={{ ...st, borderColor: C.line }} role="status">
      <Bell size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm" style={{ color: C.ink }}>
        <div className="font-semibold">{titulo}</div>
        <div className="mt-0.5 text-[13px]" style={{ color: C.ink2 }}>{children}</div>
      </div>
    </div>
  );
}

/* Aviso de actualizar la renta, con el % que diga el contrato y el mensaje para el inquilino. */
function AvisoRenta({ fecha, renta }) {
  const [pct, setPct] = useState("");
  const [copiado, setCopiado] = useState(false);
  const p = parseFloat(String(pct).replace(",", "."));
  const nueva = renta > 0 && isFinite(p) ? rentaActualizada(renta, p) : null;
  const texto = nueva ? `Hola. Como dice el contrato, el ${fechaLarga(fecha)} se actualiza la renta un ${String(p).replace(".", ",")} %: pasa de ${fmtE(renta)} a ${fmtE(nueva)} al mes. Un saludo.` : "";
  return (
    <Alerta titulo={`El ${fechaLarga(fecha)} se cumple un año del contrato`}>
      Puedes actualizar la renta con el índice que diga tu contrato (lo publica el INE).
      {renta > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">Subida
            <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" placeholder="2,2" aria-label="Porcentaje de actualización"
              className="w-16 rounded-lg border bg-white px-2 py-1 text-sm" style={{ ...tnum, borderColor: C.line }} /> %</label>
          {nueva && <span className="text-xs">de {fmtE(renta)} a <b style={tnum}>{fmtE(nueva)}</b></span>}
          {nueva && (
            <button type="button" className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: C.accent }}
              onClick={() => { navigator.clipboard?.writeText(texto).then(() => setCopiado(true), () => {}); }}>
              <Copy size={13} /> {copiado ? "Copiado" : "Copiar mensaje para el inquilino"}
            </button>
          )}
        </div>
      )}
    </Alerta>
  );
}

function CurvaValor({ c }) {
  const w = 320, h = 96, pad = 6;
  const x0 = c.desde.date.getTime(), x2 = c.futuro.date.getTime();
  const vmax = Math.max(c.desde.v, c.hoy.v, c.futuro.v), vmin = Math.min(c.desde.v, c.hoy.v, c.futuro.v);
  const X = (t) => pad + ((t - x0) / (x2 - x0 || 1)) * (w - 2 * pad);
  const Y = (v) => pad + (1 - (v - vmin) / (vmax - vmin || 1)) * (h - 30);
  const p0 = [X(x0), Y(c.desde.v)], p1 = [X(c.hoy.date.getTime()), Y(c.hoy.v)], p2 = [X(x2), Y(c.futuro.v)];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 w-full" role="img" aria-label={`Valor: ${fmtE0(c.desde.v)} en ${c.desde.date.getFullYear()}, ${fmtE0(c.hoy.v)} hoy, unos ${fmtE0(c.futuro.v)} en ${c.futuro.date.getFullYear()}`}>
      <line x1="0" y1={h - 20} x2={w} y2={h - 20} stroke={C.line} />
      <path d={`M${p0[0]} ${p0[1]} L${p1[0]} ${p1[1]}`} stroke={C.accent} strokeWidth="2.5" fill="none" />
      <path d={`M${p1[0]} ${p1[1]} L${p2[0]} ${p2[1]}`} stroke={C.accent} strokeWidth="2.5" fill="none" strokeDasharray="5 5" />
      <circle cx={p1[0]} cy={p1[1]} r="4" fill={C.accent} />
      <text x={pad} y={h - 6} fontSize="10" fill={C.muted}>{c.desde.date.getFullYear()} · {fmtE0(c.desde.v)}</text>
      <text x={p1[0]} y={Math.max(10, p1[1] - 8)} fontSize="10" fill={C.accent} textAnchor="middle">hoy</text>
      <text x={w - pad} y={h - 6} fontSize="10" fill={C.muted} textAnchor="end">{c.futuro.date.getFullYear()} · ~{fmtE0(c.futuro.v)}</text>
    </svg>
  );
}

function CambiarCoche({ asset, r }) {
  const [abierto, setAbierto] = useState(false);
  const [precio, setPrecio] = useState("");
  const gastoMes = r.gasto / r.nMeses;
  const tallerMes = (r.desglose.find(([c]) => c === "Taller y mantenimiento")?.[1] || 0) / r.nMeses;
  const cmp = compararCambio({ valor: asset.value || 0, gastoMes, tallerMes, precioNuevo: parseFloat(String(precio).replace(/\./g, "").replace(",", ".")) });
  return (
    <Seccion>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">¿Y si lo cambias?</h3><p className="mt-0.5 text-xs text-slate-500">Lo que te costaría uno nuevo en 5 años frente a seguir con este.</p></div>
        {!abierto && <Btn size="sm" onClick={() => setAbierto(true)}>Comparar</Btn>}
      </div>
      {abierto && (
        <div className="mt-3 space-y-2">
          <label className="block text-xs font-medium text-slate-600">Precio del coche nuevo
            <input value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" placeholder="25.000" autoFocus
              className="mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm" style={{ ...tnum, borderColor: C.line }} /></label>
          {cmp && (<>
            <Fila l="Seguir con este 5 años" v={fmtE0(cmp.seguir)} />
            <Fila l="Cambiarlo" v={fmtE0(cmp.cambiar)} />
            <p className="text-sm font-medium" style={{ color: cmp.diferencia > 0 ? C.expense : C.income }}>
              {cmp.diferencia > 0 ? `Cambiarlo te costaría unos ${fmtE0(cmp.diferencia)} más en 5 años (${fmtE0(cmp.diferencia / 60)} al mes).` : `Cambiarlo te ahorraría unos ${fmtE0(-cmp.diferencia)} en 5 años.`}
            </p>
            <p className="text-[11px] leading-relaxed text-slate-500">Cuenta lo que gasta cada uno y lo que pierde de valor: este, un 10 % al año ({fmtE0(cmp.perdidaEste)}); el nuevo, un 15 % ({fmtE0(cmp.perdidaNuevo)}). El nuevo gasta lo mismo en gasolina, seguro y parking, y la mitad en taller. Sin intereses si lo financias. Además pondrías {fmtE0(Math.max(0, cmp.pones))} de tu bolsillo al comprarlo{asset.value ? ", dando este a su valor" : ""}.</p>
          </>)}
        </div>
      )}
    </Seccion>
  );
}

/* El año para la Renta: el pasado si hay datos (es el que se declara), si no el actual. */
const anioRentaDe = (partes) => {
  const y = new Date().getFullYear();
  return partes.some((p) => p.date.getFullYear() === y - 1) ? y - 1 : y;
};
function calcRenta(asset, partes, anio) {
  const d = datosRentaAnio(partes, anio);
  const conceptos = rentaConceptos(d.cats);
  const reparacion = conceptos.find(([ap]) => ap === "Reparación y conservación")?.[1].total || 0;
  const calc = calcRentaInmueble({ ingreso: d.ingreso, gastoDeducible: d.gasto - d.cuota, reparacion, fiscal: asset.fiscal || {}, anio });
  return { d, conceptos, calc };
}

function PestanaResumen({ asset, partes, r, onDrill, onCompletar, onTab, agg, periodLabel, onSave, onAnadirPrestamo }) {
  const hoy = new Date();
  const tipo = tipoActivo(asset);
  const alquiler = asset.uso === "alquiler";
  const alq = alquiler ? estadoAlquiler(asset, partes, hoy) : null;
  const venc = vencimientos(asset, partes, hoy);
  const ep = asset.prestamo ? estadoPrestamo(asset.prestamo) : null;
  const deuda = ep?.deuda || 0;
  const comp = completitud(asset, partes);
  const act = alquiler ? proximaActualizacion(asset.contrato, hoy) : null;
  const pronto = venc.find((v) => v.clave !== "renta" && v.clave !== "fin" && diasHasta(v.date, hoy) >= 0 && diasHasta(v.date, hoy) <= 30);
  const ingP = agg?.byAssetIncome.get(asset.name) || 0, gasP = agg?.byAsset.get(asset.name) || 0;
  const desde = r.nMeses < 12 ? `desde ${r.meses[12 - r.nMeses].label}` : "últimos 12 meses";
  const capitalAnual = (r.capital / r.nMeses) * 12;
  const coche = tipo === "vehiculo" ? costeVehiculo(asset, r, hoy) : null;
  const curva = curvaValor(asset, hoy);
  const renta = alquiler ? (() => { const anio = anioRentaDe(partes); return { anio, ...calcRenta(asset, partes, anio) }; })() : null;
  const valorViejo = asset.value && asset.valorFecha && diasHasta(new Date(asset.valorFecha + "T12:00:00"), hoy) < -365;

  return (
    <div className="space-y-3">
      {alq?.sinCobrar && <Alerta tono="neg" titulo="El alquiler de este mes no ha llegado">{alq.diaTipico ? `Suele llegar el día ${alq.diaTipico}. ` : ""}{alq.ultimo ? `El último fue el ${fechaLarga(alq.ultimo.date)} (${fmtE0(alq.ultimo.amount)}).` : ""}</Alerta>}
      {act && diasHasta(act, hoy) <= 60 && <AvisoRenta fecha={act} renta={alq?.renta || 0} />}
      {pronto && (
        <Alerta tono={diasHasta(pronto.date, hoy) <= 15 ? "neg" : "warn"} titulo={`${pronto.label}: ${pronto.clave === "seguro" ? "renueva" : "toca"} el ${fechaLarga(pronto.date)}`}>
          {pronto.amount ? `El año pasado fueron ${fmtE0(pronto.amount)}. ` : ""}{pronto.clave === "seguro" ? `Si quieres comparar, aún tienes ${diasHasta(pronto.date, hoy)} días.` : ""}
        </Alerta>
      )}
      {comp.hechos < comp.total && (
        <button type="button" onClick={onCompletar} className="flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left hover:bg-slate-50" style={{ borderColor: C.line, background: C.surface }}>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Completa la ficha · {comp.hechos} de {comp.total}</div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: C.surfaceAlt }}><div className="h-full rounded-full" style={{ width: `${(comp.hechos / comp.total) * 100}%`, background: C.income }} /></div>
            <div className="mt-1 text-xs text-slate-500">Faltan: {comp.pide.filter((p) => !p.hecho).map((p) => p.l.toLowerCase()).join(", ")}</div>
          </div>
          <ChevronRight size={18} className="shrink-0 text-slate-400" />
        </button>
      )}

      {/* El periodo elegido arriba, como hasta ahora: lleva a sus movimientos. */}
      {(ingP > 0 || gasP > 0) && (
        <div className={`grid gap-2 ${ingP > 0 ? "grid-cols-2" : "grid-cols-1"}`} style={tnum}>
          {ingP > 0 && <button type="button" onClick={() => onDrill({ type: "asset", key: asset.name, sign: "in", label: `${asset.emoji} ${asset.name} · ingresos` })} className="rounded-xl border p-2.5 text-left hover:bg-slate-50" style={{ borderColor: C.line, background: C.surface }}>
            <div className="text-[11px] text-slate-500">Ingresos</div><div className="font-semibold" style={{ color: C.income }}>{fmtE0(ingP)}</div><div className="truncate text-[10px] text-slate-400">{periodLabel}</div></button>}
          <button type="button" onClick={() => onDrill({ type: "asset", key: asset.name, sign: "out", label: `${asset.emoji} ${asset.name} · gastos` })} className="rounded-xl border p-2.5 text-left hover:bg-slate-50" style={{ borderColor: C.line, background: C.surface }}>
            <div className="text-[11px] text-slate-500">Gastos</div><div className="font-semibold" style={{ color: gasP ? C.expense : C.muted }}>{fmtE0(gasP)}</div><div className="truncate text-[10px] text-slate-400">{periodLabel}</div></button>
        </div>
      )}

      {tipo === "vehiculo" ? (<>
        <Seccion>
          <div className="flex items-end justify-between gap-2">
            <div><div className="text-xs font-medium text-slate-500">{coche.perdida ? "Te cuesta de verdad" : "Te cuesta"}</div><div className="text-2xl font-bold" style={tnum}>{fmtE0(coche.total)}<span className="text-sm font-medium text-slate-500">/mes</span></div></div>
            <div className="text-right">{coche.porKm ? <><div className="text-[11px] text-slate-500">por kilómetro</div><div className="font-semibold" style={tnum}>{fmtE(coche.porKm)}</div></> : <button type="button" onClick={onCompletar} className="text-xs font-medium" style={{ color: C.accent }}>¿Cuánto por km?</button>}</div>
          </div>
          {coche.total > 0 && (
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full" role="img" aria-label="En qué se va">
              {coche.segmentos.map((s) => <div key={s.l} style={{ width: `${(s.v / coche.total) * 100}%`, background: s.valor ? C.faint : catColor(s.l) }} />)}
            </div>
          )}
          <div className="mt-2">{coche.segmentos.map((s) => <Fila key={s.l} l={<span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.valor ? C.faint : catColor(s.l) }} />{s.l}</span>} v={fmtE0(s.v)} />)}</div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            {coche.perdida ? `En tus movimientos se ven ${fmtE0(coche.caja)} al mes (${desde}); la pérdida de valor es lo que no ves.` : <>Son los gastos de tus movimientos ({desde}). <button type="button" onClick={onCompletar} className="font-medium underline" style={{ color: C.accent }}>Pon el precio y la fecha de compra</button> para contar también lo que pierde de valor.</>}
          </p>
        </Seccion>
        {curva && (
          <Seccion titulo="Lo que vale" extra={<span style={tnum}>{fmtE0(asset.value)}</span>}>
            <CurvaValor c={curva} />
            <p className="mt-1 text-[11px] text-slate-500">La línea discontinua sigue el mismo ritmo de los últimos años ({fmtPct(curva.tasa)} al año). Es una orientación, no una tasación.</p>
          </Seccion>
        )}
      </>) : tipo === "inmueble" && !asset.value ? (
        <button type="button" onClick={onCompletar} className="flex w-full items-center gap-3 rounded-2xl border border-dashed p-3.5 text-left hover:bg-slate-50" style={{ borderColor: C.lineStrong }}>
          <div className="min-w-0 flex-1"><div className="text-sm font-semibold">¿Cuánto vale, más o menos?</div><div className="text-xs text-slate-500">Con su valor verás lo que es tuyo frente a lo que debes{asset.uso === "alquiler" ? " y su rentabilidad" : ""}.</div></div>
          <ChevronRight size={18} className="shrink-0 text-slate-400" />
        </button>
      ) : tipo === "inmueble" ? (
        <Seccion>
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-slate-500">Vale hoy</div>
              <div className="text-2xl font-bold" style={tnum}>{asset.value ? fmtE0(asset.value) : "–"}</div>
              <div className="text-[11px] text-slate-500">{asset.value ? <>valoración tuya{asset.valorFecha ? `, ${mesAnio(new Date(asset.valorFecha + "T12:00:00"))}` : ""} · </> : null}<button type="button" onClick={onCompletar} className="font-medium" style={{ color: C.accent }}>{asset.value ? "actualizar" : "pon cuánto vale"}</button></div>
            </div>
            {asset.compra?.precio > 0 && asset.value > 0 && (
              <div className="text-right text-xs text-slate-500">
                {asset.compra.fecha && <div>Comprado en {asset.compra.fecha.slice(0, 4)}</div>}
                <div className="font-semibold" style={{ ...tnum, color: asset.value >= asset.compra.precio ? C.income : C.expense }}>{signo(((asset.value - asset.compra.precio) / asset.compra.precio) * 100).replace(" €", " %").replace(/\./g, "")}</div>
                <div>por {fmtE0(asset.compra.precio)}</div>
              </div>
            )}
          </div>
          {valorViejo && <p className="mt-2 text-[11px]" style={{ color: C.warn }}>Hace más de un año que pusiste su valor.</p>}
          {asset.value > 0 && deuda > 0 && (<>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full">
              <div style={{ width: `${Math.max(0, (1 - deuda / asset.value) * 100)}%`, background: C.income, opacity: 0.75 }} />
              <div style={{ flex: 1, background: C.expense, opacity: 0.45 }} />
            </div>
            <div className="mt-1.5 flex justify-between text-xs" style={tnum}><span>Lo tuyo <b>{fmtE0(asset.value - deuda)}</b></span><span>Debes <b>{fmtE0(deuda)}</b></span></div>
          </>)}
          {(asset.prestamo || asset.compra) && <div className="mt-3"><InmuebleGraficas a={asset} /></div>}
        </Seccion>
      ) : null}

      {alquiler ? (
        <Seccion titulo="Lo que te deja" extra={desde}>
          <div className="grid grid-cols-3 gap-2">
            <Dato l="En tu bolsillo" v={`${signo(r.alMes)}`} sub="al mes" color={r.alMes >= 0 ? C.income : C.expense} />
            <Dato l="Rent. bruta" v={asset.value ? fmtPct(r.ingresoAnual / asset.value) : "–"} sub={asset.value ? "al año" : "falta su valor"} />
            <Dato l="Rent. neta" v={asset.value ? fmtPct((r.ingresoAnual - r.gastoAnual + capitalAnual) / asset.value) : "–"} sub={asset.value ? "sin el capital" : "falta su valor"} />
          </div>
          <div className="mt-3"><BarrasMes meses={r.meses} /></div>
          <div className="mt-2">
            <Fila l="Alquiler cobrado" v={signo(r.ingreso)} color={C.income} />
            {r.desglose.map(([c, v]) => <Fila key={c} l={c} v={signo(-v)} color={C.expense} />)}
            <Fila l="En tu bolsillo" v={signo(r.neto)} color={r.neto >= 0 ? C.income : C.expense} fuerte />
          </div>
          {r.capital > 0 && <p className="mt-1 text-[11px] text-slate-500">De la cuota del préstamo, unos {fmtE0(r.capital)} son capital: no es gasto, es deuda que baja y piso que pasa a ser tuyo.</p>}
        </Seccion>
      ) : r.gasto > 0 ? (
        tipo !== "vehiculo" && (
          <Seccion titulo="Lo que te cuesta" extra={desde}>
            <div className="text-2xl font-bold" style={tnum}>{fmtE0(r.gasto / r.nMeses)}<span className="text-sm font-medium text-slate-500">/mes</span></div>
            <div className="mt-3"><BarrasMes meses={r.meses} campo="gasto" /></div>
            <div className="mt-2">{r.desglose.slice(0, 8).map(([c, v]) => <Fila key={c} l={c} v={fmtE0(v)} />)}</div>
            {r.capital > 0 && <p className="mt-1 text-[11px] text-slate-500">De la cuota del préstamo, unos {fmtE0(r.capital)} son capital: deuda que baja, no dinero perdido.</p>}
          </Seccion>
        )
      ) : null}

      {alquiler && (
        <Seccion titulo="Contrato">
          {alq?.renta ? <Fila l="Renta" v={`${fmtE0(alq.renta)}/mes`} /> : null}
          {alq?.ultimo && <Fila l="Último cobro" v={`${fechaCorta(alq.ultimo.date)} · ${fmtE0(alq.ultimo.amount)} ✓`} color={C.income} />}
          {asset.contrato?.fianza > 0 && <Fila l="Fianza" v={fmtE0(asset.contrato.fianza)} />}
          {asset.contrato?.inicio && <Fila l="Empezó" v={fechaLarga(new Date(asset.contrato.inicio + "T12:00:00"))} />}
          {asset.contrato?.fin && <Fila l="Termina" v={fechaLarga(new Date(asset.contrato.fin + "T12:00:00"))} />}
          {!asset.contrato?.renta && !asset.contrato?.fin && <button type="button" onClick={onCompletar} className="mt-1 text-xs font-medium" style={{ color: C.accent }}>Añade la renta, la fianza y las fechas del contrato</button>}
          <label className="mt-2 flex items-center gap-2.5 text-[13px] text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={!!asset.contrato?.avisarDia} onChange={(e) => onSave({ contrato: { ...(asset.contrato || {}), avisarDia: e.target.checked ? (alq?.diaTipico ? Math.min(28, alq.diaTipico + 3) : 5) : undefined } })} />
            Avísame si el alquiler no ha llegado{asset.contrato?.avisarDia ? ` el día ${asset.contrato.avisarDia}` : ""}
          </label>
        </Seccion>
      )}

      {ep && (
        <Seccion titulo={tipo === "inmueble" ? "Hipoteca" : "Préstamo"}>
          {ep.quedan ? (<>
            <div className="flex h-2.5 overflow-hidden rounded-full" style={{ background: C.surfaceAlt }}><div style={{ width: `${Math.min(100, (1 - ep.deuda / ep.capital) * 100)}%`, background: C.accent }} /></div>
            <div className="mt-1.5 flex justify-between text-xs text-slate-500" style={tnum}><span>Pagado {fmtE0(ep.capital - ep.deuda)}</span><span>Quedan {fmtE0(ep.deuda)} de {fmtE0(ep.capital)}</span></div>
            <div className="mt-1"><Fila l="Cuota" v={`${fmtE0(ep.cuota)}/mes · ${(ep.tin * 100).toLocaleString("es-ES", { maximumFractionDigits: 2 })} %`} />{ep.fin && <Fila l="Termina" v={mesAnio(ep.fin)} />}</div>
            <details className="mt-1"><summary className="cursor-pointer text-xs font-medium" style={{ color: C.accent }}>Detalle y simulador</summary><div className="pt-2"><Hipoteca asset={asset} e={ep} sinTitulo /></div></details>
          </>) : <p className="text-sm text-slate-500">Pagada.</p>}
        </Seccion>
      )}

      {!ep && (tipo === "inmueble" || tipo === "vehiculo") && (
        <button type="button" onClick={onAnadirPrestamo} className="inline-flex items-center gap-1 px-1 text-xs font-medium hover:underline" style={{ color: C.accent }}>
          <Plus size={13} /> Añadir hipoteca o préstamo
        </button>
      )}

      {venc.length > 0 && (
        <Seccion titulo="Próximos vencimientos">
          {venc.slice(0, 6).map((v) => {
            const d = diasHasta(v.date, hoy);
            return <Fila key={v.clave} l={v.label} v={`${d < 0 ? "pendiente · " : ""}${fechaCorta(v.date)}${v.date.getFullYear() !== hoy.getFullYear() && v.clave === "fin" ? ` ${v.date.getFullYear()}` : ""}${v.amount ? ` · ~${fmtE0(v.amount)}` : ""}`} color={d <= 15 ? C.warn : undefined} />;
          })}
          {venc.some((v) => v.deducido) && <p className="mt-1 text-[11px] text-slate-500">Las fechas e importes salen de los cobros del año pasado. <button type="button" onClick={onCompletar} className="font-medium underline" style={{ color: C.accent }}>Corregir</button></p>}
        </Seccion>
      )}

      {tipo === "vehiculo" && <CambiarCoche asset={asset} r={r} />}

      {renta && (
        <button type="button" onClick={() => onTab("renta")} className="flex w-full items-center gap-3 rounded-2xl border p-4 text-left hover:bg-slate-50" style={{ borderColor: C.line, background: C.surface }}>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Para la Renta {renta.anio}</div>
            <div className="mt-0.5 text-xs text-slate-500" style={tnum}>
              {renta.calc.faltan.length ? `Rendimiento antes de amortización: ${fmtE0(renta.d.ingreso - (renta.d.gasto - renta.d.cuota))} · faltan datos de la ficha fiscal` : <>Rendimiento neto {fmtE0(renta.calc.neto)} · con la reducción del {renta.calc.pctReduccion} % tributas <b>{fmtE0(renta.calc.netoReducido)}</b></>}
            </div>
          </div>
          <ChevronRight size={18} className="shrink-0 text-slate-400" />
        </button>
      )}
    </div>
  );
}

function PestanaMovimientos({ asset, partes, onDrill }) {
  const lista = partes.slice(0, 40);
  return (
    <div className="space-y-3">
      <Btn kind="primary" className="w-full justify-center" onClick={() => onDrill({ type: "asset", key: asset.name, label: `${asset.emoji} ${asset.name}`, todo: true })}>Ver todos y editarlos <ChevronRight size={14} /></Btn>
      {lista.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Aún no hay movimientos de este activo.</p> : (
        <Card className="divide-y px-4" style={{ borderColor: C.line }}>
          {lista.map((p, i) => (
            <div key={i} className="flex items-center gap-3 py-2.5 text-sm" style={{ borderColor: C.line }}>
              <div className="min-w-0 flex-1"><div className={`truncate ${PRIV}`}>{p.mov.concept}</div><div className="text-xs text-slate-500">{fmtDate(p.date)} · {p.cat}</div></div>
              <span className="shrink-0 font-medium" style={{ ...tnum, color: p.amount < 0 ? C.expense : C.income }}>{fmtE(p.amount)}</span>
            </div>
          ))}
        </Card>
      )}
      {partes.length > lista.length && <p className="text-center text-xs text-slate-500">Y {partes.length - lista.length} más.</p>}
    </div>
  );
}

function PestanaRenta({ asset, partes, onEditar }) {
  const anios = [...new Set(partes.map((p) => p.date.getFullYear()))].sort((a, b) => b - a);
  const [anio, setAnio] = useState(() => anioRentaDe(partes));
  if (asset.uso === "segunda") {
    const im = calcImputacion({ fiscal: asset.fiscal || {}, anio });
    return (
      <Seccion titulo={`Imputación de rentas ${anio}`}>
        <p className="text-sm text-slate-600">{im.falta ? <>Pon el valor catastral en la ficha fiscal (<button type="button" className="font-medium underline" style={{ color: C.accent }} onClick={onEditar}>editar</button>) para calcularla.</> : <>Se suma a tu base general: <b style={tnum}>{fmtE0(im.imputacion)}</b>.</>}</p>
      </Seccion>
    );
  }
  const { d, conceptos, calc } = calcRenta(asset, partes, anio);
  return (
    <div className="space-y-3">
      {anios.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Año de la renta">
          {anios.map((y) => <button key={y} type="button" aria-pressed={y === anio} onClick={() => setAnio(y)} className="rounded-full border px-3 py-1 text-xs font-medium" style={y === anio ? { background: C.accent, color: "#fff", borderColor: C.accent } : { borderColor: C.line }}>{y}</button>)}
        </div>
      )}
      <Seccion titulo={`Cálculo para la renta ${anio}`}>
        <Fila l="Ingresos íntegros" v={fmtE0(d.ingreso)} color={C.income} />
        {conceptos.map(([ap, e]) => <Fila key={ap} l={ap} v={fmtE0(e.total)} />)}
        {calc.faltan.length > 0 ? (
          <p className="mt-2 text-xs" style={{ color: C.warn }}>Para calcular amortización y reducción, completa la ficha fiscal (<button type="button" className="font-medium underline" onClick={onEditar}>editar</button>): {calc.faltan.join(", ")}.</p>
        ) : (<>
          <Fila l="Amortización" v={fmtE0(-calc.amortizacion)} />
          <Fila l="Rendimiento neto" v={fmtE0(calc.neto)} fuerte />
          <Fila l={`Reducción ${calc.pctReduccion} %`} v={fmtE0(-calc.reduccion)} />
          <Fila l="Tributas por" v={fmtE0(calc.netoReducido)} fuerte />
          {calc.titularidad !== 100 && <Fila l={`Tu parte (${calc.titularidad} %)`} v={fmtE0(calc.tuParte)} />}
          {calc.exceso > 0 && <p className="mt-1 text-xs" style={{ color: C.warn }}>Intereses y reparación superan los ingresos en {fmtE0(calc.exceso)}: se deduce en los 4 años siguientes.</p>}
        </>)}
        {d.cuota > 0 && <p className="mt-2 text-[11px] text-slate-500">La cuota del préstamo ({fmtE0(d.cuota)}) no se resta entera: solo sus intereses, que van en la ficha fiscal.</p>}
      </Seccion>
      <p className="text-[11px] leading-relaxed text-slate-500">Para exportarlo con todos tus inmuebles, usa «Informe para la Renta» en la lista de Activos. Cifras orientativas; no sustituye al asesoramiento fiscal.</p>
    </div>
  );
}

function PestanaDocumentos({ asset, onCambio }) {
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const input = useRef(null);
  useEffect(() => {
    let vivo = true;
    listarDocs(asset.id).then((l) => { if (vivo) { setDocs(l); onCambio?.(l.length); } }, (e) => { if (vivo) setError(e.message); });
    return () => { vivo = false; };
  }, [asset.id, version, onCambio]);
  if (!docsDisponibles()) return <p className="text-sm text-slate-500">Este navegador no deja guardar documentos.</p>;
  const subir = async (files) => {
    setError(null);
    for (const f of files) { try { await guardarDoc(asset.id, f); } catch (e) { setError(e.message); } }
    setVersion((v) => v + 1);
  };
  const abrir = async (d) => {
    try {
      const { blob, nombre } = await leerDoc(d.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.target = "_blank"; a.rel = "noopener"; if (!/^(application\/pdf|image\/)/.test(blob.type)) a.download = nombre;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { setError(e.message); }
  };
  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept={TIPOS} multiple hidden onChange={(e) => { subir([...e.target.files]); e.target.value = ""; }} aria-label="Elegir documentos" />
      <Btn kind="primary" className="w-full justify-center" onClick={() => input.current?.click()}><Upload size={14} /> Añadir documento</Btn>
      {error && <p className="text-xs" style={{ color: C.expense }}>{error}</p>}
      {docs && docs.length === 0 && <p className="py-4 text-center text-sm text-slate-500">El contrato, la escritura, la póliza del seguro… en PDF o foto, hasta {MAX_BYTES / 1024 / 1024} MB.</p>}
      {docs && docs.length > 0 && (
        <Card className="divide-y px-4" style={{ borderColor: C.line }}>
          {docs.map((d) => (
            <div key={d.id} className="flex items-center gap-3 py-2.5" style={{ borderColor: C.line }}>
              <FileText size={18} className="shrink-0 text-slate-400" />
              <button type="button" onClick={() => abrir(d)} className="min-w-0 flex-1 text-left">
                <div className={`truncate text-sm font-medium ${PRIV}`}>{d.nombre}</div>
                <div className="text-xs text-slate-500">{fmtDate(new Date(d.fecha))} · {(d.bytes / 1024 / 1024).toLocaleString("es-ES", { maximumFractionDigits: 1 })} MB</div>
              </button>
              <button type="button" aria-label={`Borrar ${d.nombre}`} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                onClick={async () => { if (window.confirm(`¿Borrar «${d.nombre}» de este dispositivo?`)) { await borrarDoc(d.id); setVersion((v) => v + 1); } }}><Trash2 size={16} /></button>
            </div>
          ))}
        </Card>
      )}
      <p className="flex gap-1.5 text-[11px] leading-relaxed text-slate-500"><Lock size={13} className="mt-0.5 shrink-0" /> Se guardan cifrados solo en este dispositivo: no se suben a tu servidor ni van en la copia de seguridad. Con el bloqueo con Face ID o huella activado, nadie los abre sin ti.</p>
    </div>
  );
}

/* Completar la ficha: lo que ya sé por tus movimientos y lo que me dices tú. */
export function CompletarFicha({ asset, partes, docs, onSave, onClose, onDocs }) {
  const comp = completitud(asset, partes, docs);
  const tipo = tipoActivo(asset);
  const alquiler = asset.uso === "alquiler";
  const venc = vencimientos(asset, partes);
  const seguroDeducido = venc.find((v) => v.clave === "seguro" && v.deducido);
  const [f, setF] = useState(() => ({
    value: asset.value ?? "", renta: asset.contrato?.renta ?? "", fianza: asset.contrato?.fianza ?? "", inicio: asset.contrato?.inicio || "", fin: asset.contrato?.fin || "",
    seguro: asset.seguroRenueva ? `${new Date().getFullYear()}-${asset.seguroRenueva}` : "", precio: asset.compra?.precio ?? "", fechaCompra: asset.compra?.fecha || "",
    kmAnio: asset.kmAnio ?? "", itv: asset.itv || "", m2: asset.m2 ?? "", ref: asset.fiscal?.refCatastral || "",
  }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const num = (v) => { const n = parseFloat(String(v).replace(/\./g, "").replace(",", ".")); return isFinite(n) && n > 0 ? n : undefined; };
  const guardar = () => {
    const hoyIso = new Date().toISOString().slice(0, 10);
    const value = num(f.value);
    const patch = { value, valorFecha: value ? (value === asset.value && asset.valorFecha ? asset.valorFecha : hoyIso) : undefined };
    if (alquiler) {
      const c = { ...(asset.contrato || {}), renta: num(f.renta), fianza: num(f.fianza), inicio: f.inicio || undefined, fin: f.fin || undefined };
      patch.contrato = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));
    }
    if (tipo === "inmueble" || tipo === "vehiculo") patch.seguroRenueva = f.seguro ? f.seguro.slice(5, 10) : undefined;
    if (tipo === "vehiculo") {
      const precio = num(f.precio);
      patch.compra = precio ? { ...(asset.compra || {}), precio, ...(f.fechaCompra ? { fecha: f.fechaCompra } : {}) } : asset.compra;
      patch.kmAnio = num(f.kmAnio);
      patch.itv = f.itv || undefined;
    }
    if (tipo === "inmueble") {
      patch.m2 = num(f.m2);
      if (f.ref.trim() || asset.fiscal?.refCatastral) patch.fiscal = { ...(asset.fiscal || {}), refCatastral: f.ref.trim() || undefined };
    }
    onSave(patch);
    onClose();
  };
  const campo = (k, l, props = {}, nota) => (
    <label className="block text-xs font-medium text-slate-600">{l}
      <input value={f[k]} onChange={set(k)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm font-normal" style={{ ...tnum, borderColor: C.line }} {...props} />
      {nota && <span className="mt-0.5 block text-[11px] font-normal text-slate-500">{nota}</span>}
    </label>
  );
  return (
    <Modal title="Completa la ficha" subtitle={nombreActivo(asset)} onClose={onClose}
      footer={<div className="flex gap-2"><Btn onClick={onClose} className="flex-1 justify-center">Más tarde</Btn><Btn kind="primary" onClick={guardar} className="flex-1 justify-center">Guardar</Btn></div>}>
      <div className="space-y-4">
        <div>
          <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">{comp.hechos} de {comp.total} datos</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full" style={{ background: C.surfaceAlt }}><div className="h-full" style={{ width: `${(comp.hechos / comp.total) * 100}%`, background: C.income }} /></div>
          <p className="mt-1.5 text-[11px] text-slate-500">Todo es opcional. Con lo que pongas, la ficha enseña lo que puede; lo que falte, simplemente no sale.</p>
        </div>
        {comp.sabe.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold">Ya lo sé por tus movimientos</h3>
            {comp.sabe.map((s) => (
              <div key={s.l} className="flex gap-2.5 border-t py-2 text-sm first:border-t-0" style={{ borderColor: C.line }}>
                <Check size={15} className="mt-0.5 shrink-0" style={{ color: C.income }} />
                <div className="min-w-0"><div className="font-medium">{s.l}</div><div className={`text-xs text-slate-500 ${PRIV}`}>{s.d}</div></div>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Me lo dices tú</h3>
          {campo("value", "Cuánto vale hoy, más o menos (€)", { inputMode: "decimal", placeholder: tipo === "vehiculo" ? "14.500" : "150.000" }, "Una cifra redonda vale.")}
          {alquiler && (<>
            <div className="grid grid-cols-2 gap-3">
              {campo("renta", "Renta (€/mes)", { inputMode: "decimal" })}
              {campo("fianza", "Fianza (€)", { inputMode: "decimal" })}
              {campo("inicio", "Inicio del contrato", { type: "date" })}
              {campo("fin", "Fin del contrato", { type: "date" })}
            </div>
          </>)}
          {(tipo === "inmueble" || tipo === "vehiculo") && campo("seguro", "El seguro renueva", { type: "date" }, seguroDeducido && !asset.seguroRenueva ? `Por el cobro del año pasado, sería el ${fechaLarga(seguroDeducido.date)}. Confírmalo o cámbialo.` : "Solo cuenta el día y el mes: te aviso cada año.")}
          {tipo === "vehiculo" && (<>
            <div className="grid grid-cols-2 gap-3">
              {campo("precio", "Precio de compra (€)", { inputMode: "decimal" })}
              {campo("fechaCompra", "Cuándo lo compraste", { type: "month" })}
              {campo("kmAnio", "Km al año", { inputMode: "numeric", placeholder: "12.000" })}
              {campo("itv", "Próxima ITV", { type: "date" })}
            </div>
          </>)}
        </div>
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Opcional</h3>
          {tipo === "inmueble" && <div className="grid grid-cols-2 gap-3">{campo("m2", "Metros cuadrados", { inputMode: "numeric" })}{campo("ref", "Referencia catastral", { placeholder: "En el recibo del IBI", autoCapitalize: "characters" })}</div>}
          <button type="button" onClick={onDocs} className="flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm" style={{ borderColor: C.line }}>
            <span>Documentos (contrato, escritura, póliza…){docs ? ` · ${docs}` : ""}</span><Upload size={16} style={{ color: C.accent }} />
          </button>
          <p className="flex gap-1.5 text-[11px] text-slate-500"><Lock size={13} className="mt-0.5 shrink-0" /> Los documentos se guardan cifrados solo en este dispositivo.</p>
        </div>
      </div>
    </Modal>
  );
}

export function FichaActivo({ asset, assets, movs, agg, periodLabel, onClose, onEditar, onSave, onDrill }) {
  const [tab, setTab] = useState("resumen");
  const [completar, setCompletar] = useState(false);
  const [nDocs, setNDocs] = useState(0);
  const partes = useMemo(() => partesDe(movs, assets, asset.name), [movs, assets, asset.name]);
  const r = useMemo(() => resumenFicha(asset, partes), [asset, partes]);
  const tipo = tipoActivo(asset);
  const conRenta = asset.uso === "alquiler" || asset.uso === "segunda";
  const pestanas = [["resumen", "Resumen"], ["movimientos", "Movimientos"], ...(conRenta ? [["renta", "Renta"]] : []), ["documentos", "Documentos"]];
  const cerrarRef = useRef(onClose);
  cerrarRef.current = onClose;
  useEffect(() => {
    lockBodyScroll();
    // Escape cierra la ficha salvo que haya otra ventana encima (que se cierra sola).
    const h = (e) => { if (e.key === "Escape" && document.querySelectorAll('[role="dialog"][aria-modal="true"]').length <= 1) cerrarRef.current?.(); };
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); unlockBodyScroll(); };
  }, []);
  const contrato = asset.contrato || {};
  const sub = [USO[asset.uso] || TIPOS_ACTIVO.find((t) => t.v === tipo)?.l.replace(/^\S+\s/, ""),
    contrato.inicio && asset.uso === "alquiler" ? `desde ${mesAnio(new Date(contrato.inicio + "T12:00:00")).replace(/ de /, " ")}` : null,
    asset.m2 ? `${asset.m2} m²` : null, asset.kmAnio ? `${asset.kmAnio.toLocaleString("es-ES")} km/año` : null].filter(Boolean).join(" · ");

  return createPortal(
    <div className="fixed inset-0 z-30 flex justify-end overflow-hidden">
      <div className="absolute inset-0 hidden bg-slate-900/30 anim-fade sm:block" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={`Ficha de ${asset.name}`} className="relative flex h-full w-full flex-col overflow-hidden shadow-2xl anim-slide sm:max-w-xl" style={{ background: C.bg, color: C.ink }}>
        <div className="shrink-0 border-b" style={{ borderColor: C.line, background: C.surface, paddingTop: "env(safe-area-inset-top)" }}>
          <div className="flex items-center gap-2 px-2 py-2">
            <button type="button" onClick={onClose} aria-label="Volver" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><ChevronLeft size={22} /></button>
            <span className="text-2xl">{asset.emoji}</span>
            <div className="min-w-0 flex-1">
              <h2 className={`truncate text-base font-semibold ${PRIV}`}>{nombreActivo(asset)}</h2>
              <p className={`truncate text-xs text-slate-500 ${PRIV}`}>{sub}</p>
            </div>
            <button type="button" onClick={() => onEditar(asset)} aria-label="Editar" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><Pencil size={18} /></button>
          </div>
          <div className="flex gap-5 overflow-x-auto px-4 text-sm" role="tablist" aria-label="Secciones de la ficha">
            {pestanas.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className="shrink-0 border-b-2 py-2.5 font-medium" style={tab === k ? { borderColor: C.accent, color: C.accent } : { borderColor: "transparent", color: C.muted }}>{l}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }} role="tabpanel">
          {tab === "resumen" && <PestanaResumen asset={asset} partes={partes} r={r} agg={agg} periodLabel={periodLabel} onDrill={onDrill} onCompletar={() => setCompletar(true)} onTab={setTab} onSave={onSave} onAnadirPrestamo={() => onEditar(asset, { prestamo: true })} />}
          {tab === "movimientos" && <PestanaMovimientos asset={asset} partes={partes} onDrill={onDrill} />}
          {tab === "renta" && <PestanaRenta asset={asset} partes={partes} onEditar={() => onEditar(asset)} />}
          {tab === "documentos" && <PestanaDocumentos asset={asset} onCambio={setNDocs} />}
        </div>
      </div>
      {completar && <CompletarFicha asset={asset} partes={partes} docs={nDocs} onSave={onSave} onClose={() => setCompletar(false)} onDocs={() => { setCompletar(false); setTab("documentos"); }} />}
    </div>,
    document.body,
  );
}
