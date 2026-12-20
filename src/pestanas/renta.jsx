import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert, Lightbulb, Receipt } from "lucide-react";
import { C, PRIV, fmtE0, lockBodyScroll, tnum, unlockBodyScroll } from "../core.js";
import { Btn, Card, Seg, useBackClose } from "../ui/comunes.jsx";
import { CCAA, calcularRenta, compararModalidad, ideasFinDeAnio, reunirDatosRenta } from "../irpf.js";

/* «Tu Renta»: lo que la app ya sabe, lo que falta (la nómina y tu situación) y la estimación con
   su margen. Lo que escribes aquí se queda en este dispositivo (cifrado si tienes el bloqueo). */
export const RENTA_KEY = "finz:renta:v1";
const VACIO = { ccaa: "madrid", pareja: false, modalidad: "individual", familia: {}, hipoteca2013: false, anios: {} };
const leer = () => {
  try { return { ...VACIO, ...(JSON.parse(localStorage.getItem(RENTA_KEY) || "null") || {}) }; } catch { return VACIO; }
};

// «32.500,50», «32500», «32.500» → número; vacío → null.
export function parseNum(s) {
  let t = String(s ?? "").trim().replace(/[\s€]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const fmtCampo = (v) => (v == null ? "" : v.toLocaleString("es-ES", { maximumFractionDigits: 2 }));

/* Años que tiene sentido mirar: el actual (para planificar) y, hasta junio, el pasado (el que se
   declara ahora). */
export function aniosRenta(hoy = new Date()) {
  const y = hoy.getFullYear();
  return hoy.getMonth() < 6 ? [y - 1, y] : [y];
}

export const textoResultado = (v) => (v < -0.5 ? `Te devuelven unos ${fmtE0(-v)}` : v > 0.5 ? `Te sale a pagar unos ${fmtE0(v)}` : "Te sale a cero");
export function textoRango([a, b]) {
  if (b < 0) return `entre ${fmtE0(-b)} y ${fmtE0(-a)} a devolver`;
  if (a >= 0) return `entre ${fmtE0(a)} y ${fmtE0(b)} a pagar`;
  return `entre ${fmtE0(-a)} a devolver y ${fmtE0(b)} a pagar`;
}

/* El cálculo completo con lo guardado y lo que sabe la app. */
function useCalculo(st, app, anio) {
  return useMemo(() => {
    const e = st.anios[anio] || {};
    const yo = e.yo || {};
    if (yo.bruto == null) return { listo: false, e };
    const plan = e.plan ?? app.plan;
    const familia = { ...st.familia, hijosMitad: !!st.pareja };
    const d = {
      ccaa: st.ccaa, personas: [{ bruto: yo.bruto, ss: yo.ss || 0, retenciones: yo.retenciones || 0, plan }],
      inmobiliario: app.inmobiliario, imputaciones: app.imputaciones, capitalMob: app.capitalMob, ganancias: app.ganancias,
      retencionesAhorro: app.retencionesAhorro, donativos: e.donativos || 0, otrasDeducciones: e.otras || 0,
      hipotecaPagada: st.hipoteca2013 ? (e.hipotecaPagada ?? app.hipoteca) : 0, familia,
    };
    const p = e.pareja || {};
    const pareja = st.pareja && st.modalidad !== "individual" ? { bruto: p.bruto || 0, ss: p.ss || 0, retenciones: p.retenciones || 0 } : null;
    let r, comp = null;
    if (pareja && st.modalidad === "conjunta") r = calcularRenta({ ...d, personas: [...d.personas, pareja], conjunta: true, familia: { ...familia, hijosMitad: false } });
    else r = calcularRenta(d);
    if (r.foral) return { listo: true, foral: r.comunidad, e };
    if (pareja && st.modalidad === "ambas") comp = compararModalidad(d, pareja);
    const esteAnio = anio === new Date().getFullYear();
    const ideas = esteAnio ? ideasFinDeAnio(d, r) : [];
    return { listo: true, d, r, comp, ideas, e, pareja };
  }, [st, app, anio]);
}

function Seccion({ titulo, icono, children, extra }) {
  return (
    <Card className="p-4">
      {titulo && <div className="mb-2 flex items-baseline justify-between gap-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold">{icono}{titulo}</h3>{extra}</div>}
      {children}
    </Card>
  );
}
const Fila = ({ l, v, color, fuerte, sub }) => (
  <div className={`flex items-baseline justify-between gap-3 border-t py-2 text-sm first:border-t-0 ${fuerte ? "font-semibold" : ""}`} style={{ borderColor: C.line }}>
    <span className="min-w-0 text-slate-700">{l}{sub && <span className="block text-xs font-normal text-slate-500">{sub}</span>}</span>
    <span className="shrink-0" style={{ ...tnum, color }}>{v}</span>
  </div>
);

function Campo({ label, ayuda, value, onChange, id }) {
  const [txt, setTxt] = useState(fmtCampo(value));
  const ultimo = useRef(value);
  useEffect(() => { if (value !== ultimo.current) { ultimo.current = value; setTxt(fmtCampo(value)); } }, [value]);
  return (
    <label className="block" htmlFor={id}>
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="mt-1 flex items-center rounded-lg border bg-white px-3" style={{ borderColor: C.line }}>
        <input id={id} inputMode="decimal" autoComplete="off" className={`w-full bg-transparent py-2 text-sm outline-none ${PRIV}`} style={tnum} value={txt}
          onChange={(ev) => { setTxt(ev.target.value); const n = parseNum(ev.target.value); ultimo.current = n; onChange(n); }} />
        <span className="text-sm text-slate-400">€</span>
      </div>
      {ayuda && <span className="mt-1 block text-[11px] leading-snug text-slate-500">{ayuda}</span>}
    </label>
  );
}
function Contador({ label, value = 0, onChange, max = 10 }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-slate-700">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Menos: ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)} className="grid h-8 w-8 place-items-center rounded-lg border text-base disabled:opacity-30" style={{ borderColor: C.line }}>−</button>
        <span className="w-6 text-center font-medium" style={tnum} aria-live="polite">{value}</span>
        <button type="button" aria-label={`Más: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} className="grid h-8 w-8 place-items-center rounded-lg border text-base disabled:opacity-30" style={{ borderColor: C.line }}>+</button>
      </div>
    </div>
  );
}

/* ---------- Qué necesito ---------- */
function QueNecesito({ st, set, setAnio, anio, app, onActivo, onVer }) {
  const e = st.anios[anio] || {};
  const yo = e.yo || {}, pa = e.pareja || {};
  const f = st.familia || {};
  const setF = (k, v) => set({ ...st, familia: { ...f, [k]: v } });
  const setE = (patch) => setAnio({ ...e, ...patch });
  const tengo = [];
  for (const a of app.alquileres) {
    tengo.push({
      k: a.id, l: `${a.emoji || "🏠"} ${a.nombre}`,
      v: a.uso === "segunda" ? (a.faltan.length ? "falta el valor catastral" : `imputación ${fmtE0(a.imputacion)}`) : `${fmtE0(a.ingreso)} cobrados`,
      sub: a.uso === "segunda" ? "Sin alquilar: tributa una renta imputada" : a.faltan.length ? `Falta en su ficha: ${a.faltan.join(", ")}` : `Tributas por ${fmtE0(a.rendimiento)}`,
      warn: a.faltan.length > 0, ir: () => onActivo(a.id),
    });
  }
  if (app.resumenVentas?.ventas?.length) tengo.push({ k: "ventas", l: "Ventas de inversiones", v: `${app.ventas} venta${app.ventas === 1 ? "" : "s"}`, sub: `Saldo ${app.resumenVentas.saldo >= 0 ? "+" : "−"}${fmtE0(Math.abs(app.resumenVentas.saldo))}` });
  if (app.capitalMob > 0) tengo.push({ k: "int", l: "Intereses y dividendos", v: fmtE0(app.capitalMob), sub: "En bruto; el banco ya retuvo el 19 %" });
  if (app.plan > 0) tengo.push({ k: "plan", l: "Aportado al plan de pensiones", v: fmtE0(app.plan) });
  if (app.hipoteca > 0) tengo.push({ k: "hip", l: "Pagado de hipoteca (vivienda habitual)", v: fmtE0(app.hipoteca), sub: "Solo cuenta si la compraste antes de 2013" });

  return (
    <div className="space-y-3">
      <Seccion titulo="Ya lo tengo" icono={<Check size={15} style={{ color: C.income }} />} extra={<span className="text-xs text-slate-500">de tus movimientos</span>}>
        {tengo.length === 0 ? <p className="text-sm text-slate-500">Aún no veo alquileres, ventas de inversiones, intereses ni plan de pensiones en {anio}.</p> : (
          <div>
            {tengo.map((t) => (
              <button key={t.k} type="button" disabled={!t.ir} onClick={t.ir} className="flex w-full items-start gap-2 border-t py-2 text-left text-sm first:border-t-0 disabled:cursor-default" style={{ borderColor: C.line }}>
                {t.warn ? <CircleAlert size={15} className="mt-0.5 shrink-0" style={{ color: C.warn }} /> : <Check size={15} className="mt-0.5 shrink-0" style={{ color: C.income }} />}
                <span className="min-w-0 flex-1"><span className={`block ${PRIV}`}>{t.l}</span>{t.sub && <span className="block text-xs text-slate-500">{t.sub}</span>}</span>
                <span className="shrink-0 font-medium" style={tnum}>{t.v}</span>
                {t.ir && <ChevronRight size={14} className="mt-0.5 shrink-0 text-slate-300" />}
              </button>
            ))}
          </div>
        )}
      </Seccion>

      <Seccion titulo="Lo que me falta: tu nómina" icono={<Receipt size={15} style={{ color: C.accent }} />}>
        <p className="mb-3 text-xs leading-snug text-slate-500">Del año entero. Lo tienes en la nómina de diciembre (los acumulados), en el certificado de retenciones que te da la empresa en enero o, desde marzo, en tus datos fiscales de la Agencia Tributaria.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo id="r-bruto" label="Sueldo bruto anual" value={yo.bruto} onChange={(v) => setE({ yo: { ...yo, bruto: v } })}
            ayuda={app.nomina > 0 ? `Este año has cobrado ${fmtE0(app.nomina)} netos de nómina.` : null} />
          <Campo id="r-ss" label="Seguridad Social" value={yo.ss} onChange={(v) => setE({ yo: { ...yo, ss: v } })} ayuda="Lo que te descuentan (suele ser un 6,5 %)." />
          <Campo id="r-ret" label="Retenciones de IRPF" value={yo.retenciones} onChange={(v) => setE({ yo: { ...yo, retenciones: v } })} ayuda="Lo que te han retenido en el año." />
        </div>
        <p className="mt-3 text-[11px] text-slate-500">Pronto podrás subir el PDF de tus datos fiscales para rellenarlo solo.</p>
      </Seccion>

      <Seccion titulo="Tu situación">
        <label className="block text-xs font-medium text-slate-600" htmlFor="r-ccaa">Dónde vives</label>
        <select id="r-ccaa" value={st.ccaa} onChange={(ev) => set({ ...st, ccaa: ev.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm" style={{ borderColor: C.line }}>
          {CCAA.map((c) => <option key={c.k} value={c.k}>{c.l}</option>)}
        </select>
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!st.pareja} onChange={(ev) => set({ ...st, pareja: ev.target.checked, modalidad: ev.target.checked ? st.modalidad : "individual" })} /> Vivo en pareja (casados o pareja de hecho)</label>
          {st.pareja && (
            <div className="rounded-xl p-3" style={{ background: C.bg }}>
              <div className="mb-2 text-xs font-medium text-slate-600">Cómo declaráis</div>
              <Seg ariaLabel="Modalidad" value={st.modalidad} onChange={(v) => set({ ...st, modalidad: v })}
                options={[{ v: "individual", l: "Cada uno la suya" }, { v: "conjunta", l: "Conjunta" }, { v: "ambas", l: "Calcula las dos" }]} />
              {st.modalidad !== "individual" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Campo id="p-bruto" label="Bruto de tu pareja" value={pa.bruto} onChange={(v) => setE({ pareja: { ...pa, bruto: v } })} ayuda="0 si no tiene ingresos." />
                  <Campo id="p-ss" label="Su Seguridad Social" value={pa.ss} onChange={(v) => setE({ pareja: { ...pa, ss: v } })} />
                  <Campo id="p-ret" label="Sus retenciones" value={pa.retenciones} onChange={(v) => setE({ pareja: { ...pa, retenciones: v } })} />
                </div>
              )}
            </div>
          )}
        </div>
        <div className="mt-3 border-t pt-2" style={{ borderColor: C.line }}>
          <Contador label="Hijos que viven contigo (menores de 25)" value={f.hijos || 0} onChange={(v) => set({ ...st, familia: { ...f, hijos: v, menores3: Math.min(f.menores3 || 0, v) } })} />
          {(f.hijos || 0) > 0 && <Contador label="De ellos, menores de 3 años" value={f.menores3 || 0} max={f.hijos} onChange={(v) => setF("menores3", v)} />}
          <Contador label="Padres o abuelos mayores de 65 que viven contigo" value={f.ascendientes || 0} onChange={(v) => set({ ...st, familia: { ...f, ascendientes: v, ascendientes75: Math.min(f.ascendientes75 || 0, v) } })} />
          {(f.ascendientes || 0) > 0 && <Contador label="De ellos, mayores de 75" value={f.ascendientes75 || 0} max={f.ascendientes} onChange={(v) => setF("ascendientes75", v)} />}
        </div>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">Tu edad
            <select value={f.edad || "menos65"} onChange={(ev) => setF("edad", ev.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" style={{ borderColor: C.line }}>
              <option value="menos65">Menos de 65</option><option value="65a74">De 65 a 74</option><option value="75mas">75 o más</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">Discapacidad
            <select value={f.discapacidad || 0} onChange={(ev) => setF("discapacidad", Number(ev.target.value))} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" style={{ borderColor: C.line }}>
              <option value={0}>No</option><option value={33}>Del 33 % al 64 %</option><option value={65}>65 % o más</option>
            </select>
          </label>
        </div>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!st.hipoteca2013} onChange={(ev) => set({ ...st, hipoteca2013: ev.target.checked })} />
          <span>Compré mi vivienda habitual con hipoteca antes de 2013<span className="block text-xs text-slate-500">Desgrava el 15 % de lo pagado, hasta 9.040 € al año.</span></span></label>
        {st.hipoteca2013 && (
          <div className="mt-2"><Campo id="r-hip" label={`Pagado de hipoteca en ${anio}`} value={e.hipotecaPagada ?? (app.hipoteca || null)} onChange={(v) => setE({ hipotecaPagada: v })}
            ayuda={app.hipoteca > 0 ? "Sale de los recibos de tu vivienda habitual; cámbialo si no es así." : "Capital más intereses del año."} /></div>
        )}
      </Seccion>

      <Seccion titulo="Si lo tienes (opcional)">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo id="r-plan" label="Aportado al plan de pensiones" value={e.plan ?? (app.plan || null)} onChange={(v) => setE({ plan: v })} ayuda={app.plan > 0 ? "Lo he visto en tus movimientos." : "Hasta 1.500 € al año."} />
          <Campo id="r-don" label="Donativos" value={e.donativos} onChange={(v) => setE({ donativos: v })} ayuda="A ONG, fundaciones…" />
          <Campo id="r-otras" label="Otras deducciones" value={e.otras} onChange={(v) => setE({ otras: v })}
            ayuda={st.ccaa === "madrid" ? "Las de Madrid: alquiler siendo joven, nacimiento o adopción, gastos educativos, cuidado de hijos…" : "Las de tu comunidad, si te corresponden."} />
        </div>
      </Seccion>

      <Btn kind="primary" className="w-full justify-center" onClick={onVer}>Ver la estimación <ChevronRight size={14} /></Btn>
    </div>
  );
}

/* ---------- Estimación ---------- */
function Estimacion({ calc, st, anio, app, onNecesito, onInversiones, onActivo }) {
  if (!calc.listo) {
    return (
      <Seccion>
        <p className="text-sm text-slate-600">Para estimarla me falta tu sueldo bruto, la Seguridad Social y las retenciones del año.</p>
        <Btn kind="primary" className="mt-3" onClick={onNecesito}>Ponerlos <ChevronRight size={14} /></Btn>
      </Seccion>
    );
  }
  if (calc.foral) return <Seccion><p className="text-sm text-slate-600">{calc.foral} tiene su propio IRPF (régimen foral) y aún no lo calculo.</p></Seccion>;
  const { r, comp } = calc;
  const mejorConj = comp?.mejor === "conjunta";
  const principal = comp ? (mejorConj ? comp.conjunta : comp.individual) : r.resultado;
  const rango = comp ? (mejorConj ? comp.conj.rango : [comp.yo.rango[0] + comp.suya.rango[0], comp.yo.rango[1] + comp.suya.rango[1]]) : r.rango;
  const detalle = comp && mejorConj ? comp.conj : r;
  const esteAnio = anio === new Date().getFullYear();
  const ideas = [...calc.ideas];
  if (esteAnio && app.ganancias > 0) ideas.push({ k: "perdidas", titulo: `Llevas ${fmtE0(app.ganancias)} de ganancias por ventas`, detalle: "Si tienes inversiones en pérdidas, venderlas antes del 31 compensa. En Inversiones › Impuestos ves cuáles y cuánto.", ir: onInversiones, irL: "Ver en Inversiones" });
  if (esteAnio) for (const a of app.alquileres) if (a.faltan.length) ideas.push({ k: "f" + a.id, titulo: `Completa la ficha fiscal de ${a.nombre}`, detalle: `Sin ${a.faltan[0]} el alquiler sale peor de lo que es (falta la amortización o la reducción).`, ir: () => onActivo(a.id), irL: "Abrir la ficha" });
  const conColor = (v) => (v < -0.5 ? C.income : v > 0.5 ? C.expense : C.ink);

  return (
    <div className="space-y-3">
      <Card className="p-5 text-center">
        <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Renta {anio}{comp ? (mejorConj ? " · conjunta" : " · cada uno la suya") : r.conjunta ? " · conjunta" : ""}</div>
        <div className="mt-1 text-2xl font-semibold" style={{ ...tnum, color: conColor(principal) }} data-testid="renta-resultado">{textoResultado(principal)}</div>
        <div className="mt-1 text-sm text-slate-500" style={tnum}>{textoRango(rango)}</div>
        <p className="mt-3 text-xs leading-snug text-slate-500">
          {r.exacta ? `Con la escala y los mínimos de la ${r.comunidad}: el margen solo cubre redondeos y lo que no sé.` : `Con una escala autonómica aproximada para ${r.comunidad}: por eso el margen es más ancho.`}
        </p>
      </Card>

      {comp && (
        <div className="grid grid-cols-2 gap-3">
          {[["individual", "Cada uno la suya", comp.individual, `tú ${textoCorto(comp.yo.resultado)} · tu pareja ${textoCorto(comp.suya.resultado)}`], ["conjunta", "Conjunta", comp.conjunta, null]].map(([k, l, v, sub]) => (
            <div key={k} className="rounded-xl border p-3" style={{ borderColor: comp.mejor === k ? C.income : C.line, background: comp.mejor === k ? "rgba(16,185,129,.06)" : undefined }}>
              <div className="text-xs font-medium text-slate-500">{l}{comp.mejor === k && " · mejor"}</div>
              <div className="mt-0.5 text-base font-semibold" style={{ ...tnum, color: conColor(v) }}>{textoCorto(v)}</div>
              {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
            </div>
          ))}
        </div>
      )}

      {ideas.length > 0 && (
        <Seccion titulo={esteAnio ? "Antes del 31 de diciembre" : "Ideas"} icono={<Lightbulb size={15} style={{ color: C.warn }} />}>
          {ideas.map((i) => (
            <div key={i.k} className="border-t py-2.5 first:border-t-0" style={{ borderColor: C.line }}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className={`font-medium ${PRIV}`}>{i.titulo}</span>
                {i.efecto != null && <span className="shrink-0 font-semibold" style={{ ...tnum, color: i.efecto < 0 ? C.income : C.expense }}>{i.efecto < 0 ? `−${fmtE0(-i.efecto)}` : `+${fmtE0(i.efecto)}`}</span>}
              </div>
              <p className="mt-0.5 text-xs leading-snug text-slate-500">{i.detalle}</p>
              {i.ir && <button type="button" onClick={i.ir} className="mt-1 text-xs font-medium" style={{ color: C.accent }}>{i.irL} ›</button>}
            </div>
          ))}
        </Seccion>
      )}

      <Seccion titulo="De dónde sale">
        <Fila l="Trabajo" sub="Bruto − Seguridad Social − 2.000 € − reducción" v={fmtE0(detalle.trabajo)} />
        {detalle.inmobiliario > 0 && <Fila l="Alquileres" v={fmtE0(detalle.inmobiliario)} />}
        {detalle.imputaciones > 0 && <Fila l="Imputación de inmuebles" v={fmtE0(detalle.imputaciones)} />}
        {detalle.plan > 0 && <Fila l="Plan de pensiones" v={`−${fmtE0(detalle.plan)}`} />}
        {detalle.conjunta && <Fila l="Reducción por conjunta" v={`−${fmtE0(3400)}`} />}
        <Fila l="Base general" v={fmtE0(detalle.baseGeneral)} fuerte />
        <Fila l="Mínimo personal y familiar" sub={detalle.exacta && Math.abs(detalle.minimoAutonomico - detalle.minimo.total) > 1 ? `La parte que no tributa. Para la cuota autonómica, ${fmtE0(detalle.minimoAutonomico)}` : "La parte que no tributa"} v={fmtE0(detalle.minimo.total)} />
        <Fila l="Cuota estatal" v={fmtE0(detalle.cuotaEstatal)} />
        <Fila l={`Cuota autonómica${detalle.exacta ? "" : " (aprox.)"}`} v={fmtE0(detalle.cuotaAutonomica)} />
        {(detalle.baseAhorro > 0 || detalle.cuotaAhorro > 0) && <>
          <Fila l="Base del ahorro" sub="Intereses, dividendos y ventas" v={fmtE0(detalle.baseAhorro)} />
          <Fila l="Cuota del ahorro" v={fmtE0(detalle.cuotaAhorro)} />
        </>}
        {detalle.deducciones > 0 && <Fila l="Deducciones" v={`−${fmtE0(detalle.deducciones)}`} />}
        <Fila l="Ya te han retenido" v={`−${fmtE0(detalle.retenciones)}`} />
        <Fila l="Resultado" v={textoCorto(detalle.resultado)} color={conColor(detalle.resultado)} fuerte />
        <p className="mt-2 text-[11px] text-slate-500" style={tnum}>Tu tipo marginal: {(Math.round(detalle.marginalGeneral * 1000) / 10).toLocaleString("es-ES")} % · cada 100 € más de sueldo son unos {Math.round(detalle.marginalGeneral * 100)} € de impuesto.</p>
      </Seccion>

      <Seccion titulo="Fechas" icono={<CalendarDays size={15} className="text-slate-500" />}>
        <p className="text-sm text-slate-600">La Renta {anio} se presenta en {anio + 1}: la campaña suele abrir a principios de abril y acaba el 30 de junio. Si te sale a pagar y lo domicilias, hasta unos días antes (el 25 de junio, normalmente).</p>
      </Seccion>
      <p className="px-1 text-[11px] leading-relaxed text-slate-500">Estimación orientativa con las reglas del IRPF de territorio común; no sustituye al borrador de la Agencia Tributaria ni al asesoramiento fiscal. Lo que escribes se queda en este dispositivo.</p>
    </div>
  );
}
const textoCorto = (v) => (v < -0.5 ? `${fmtE0(-v)} a devolver` : v > 0.5 ? `${fmtE0(v)} a pagar` : "0 €");

/* ---------- Panel ---------- */
function PanelRenta({ st, set, anio, setAnioSel, app, calc, onClose, onActivo, onInversiones }) {
  const [tab, setTab] = useState(calc.listo ? "estimacion" : "necesito");
  const cerrarRef = useRef(onClose);
  cerrarRef.current = onClose;
  const cuerpo = useRef(null);
  useBackClose(true, onClose);
  useEffect(() => {
    lockBodyScroll();
    const h = (e) => { if (e.key === "Escape" && document.querySelectorAll('[role="dialog"][aria-modal="true"]').length <= 1) cerrarRef.current?.(); };
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); unlockBodyScroll(); };
  }, []);
  const ir = (t) => { setTab(t); cuerpo.current?.scrollTo?.(0, 0); };
  const anios = aniosRenta();
  const setAnio = (datos) => set({ ...st, anios: { ...st.anios, [anio]: datos } });
  const sub = [CCAA.find((c) => c.k === st.ccaa)?.l, st.pareja ? { individual: "cada uno la suya", conjunta: "conjunta", ambas: "individual y conjunta" }[st.modalidad] : "individual"].filter(Boolean).join(" · ");

  return createPortal(
    <div className="fixed inset-0 z-30 flex justify-end overflow-hidden">
      <div className="absolute inset-0 hidden bg-slate-900/30 anim-fade sm:block" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={`Tu Renta ${anio}`} className="relative flex h-full w-full flex-col overflow-hidden shadow-2xl anim-slide sm:max-w-xl" style={{ background: C.bg, color: C.ink }}>
        <div className="shrink-0 border-b" style={{ borderColor: C.line, background: C.surface, paddingTop: "env(safe-area-inset-top)" }}>
          <div className="flex items-center gap-2 px-2 py-2">
            <button type="button" onClick={onClose} aria-label="Volver" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><ChevronLeft size={22} /></button>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-semibold">Tu Renta {anio}</h2>
              <p className="truncate text-xs text-slate-500">{sub}</p>
            </div>
            {anios.length > 1 && (
              <div className="flex gap-1 pr-2" role="group" aria-label="Año de la Renta">
                {anios.map((y) => <button key={y} type="button" aria-pressed={y === anio} onClick={() => setAnioSel(y)} className="rounded-full border px-2.5 py-1 text-xs font-medium" style={y === anio ? { background: C.accent, color: "#fff", borderColor: C.accent } : { borderColor: C.line }}>{y}</button>)}
              </div>
            )}
          </div>
          <div className="flex gap-5 px-4 text-sm" role="tablist" aria-label="Secciones de la Renta">
            {[["necesito", "Qué necesito"], ["estimacion", "Estimación"]].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => ir(k)}
                className="shrink-0 border-b-2 py-2.5 font-medium" style={tab === k ? { borderColor: C.accent, color: C.accent } : { borderColor: "transparent", color: C.muted }}>{l}</button>
            ))}
          </div>
        </div>
        <div ref={cuerpo} className="flex-1 overflow-y-auto overscroll-contain px-4 py-3" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }} role="tabpanel">
          {tab === "necesito"
            ? <QueNecesito st={st} set={set} setAnio={setAnio} anio={anio} app={app} onActivo={onActivo} onVer={() => ir("estimacion")} />
            : <Estimacion calc={calc} st={st} anio={anio} app={app} onNecesito={() => ir("necesito")} onInversiones={onInversiones} onActivo={onActivo} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* La tarjeta de la pestaña Ideas y, al tocarla, el panel. */
export function RentaIdeas({ movs, assets, inversiones, abierta, onAbrir, onCerrar, onActivo, onInversiones }) {
  const [st, setSt] = useState(leer);
  const anios = aniosRenta();
  const [anio, setAnioSel] = useState(anios[anios.length - 1]);
  const set = (nuevo) => { setSt(nuevo); try { localStorage.setItem(RENTA_KEY, JSON.stringify(nuevo)); } catch { /* sin acceso */ } };
  const app = useMemo(() => reunirDatosRenta({ movs, assets, inversiones, anio }), [movs, assets, inversiones, anio]);
  const calc = useCalculo(st, app, anio);
  let linea, color = C.ink;
  if (!calc.listo) linea = "Ponle tu sueldo bruto y te digo si te devuelven o te toca pagar.";
  else if (calc.foral) linea = "Régimen foral: aún no lo calculo.";
  else {
    const v = calc.comp ? Math.min(calc.comp.individual, calc.comp.conjunta) : calc.r.resultado;
    linea = textoResultado(v);
    color = v < -0.5 ? C.income : v > 0.5 ? C.expense : C.ink;
  }
  const esteAnio = anio === new Date().getFullYear();
  const n = esteAnio && calc.listo && !calc.foral ? calc.ideas.length + (app.ganancias > 0 ? 1 : 0) + app.alquileres.filter((a) => a.faltan.length).length : 0;
  return (
    <>
      <button type="button" onClick={onAbrir} aria-haspopup="dialog" className="flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left hover:bg-slate-50" style={{ borderColor: C.line }}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl" style={{ background: C.bg }}>🧾</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Tu Renta {anio}</span>
          <span className="block text-sm" style={{ ...tnum, color }}>{linea}</span>
          {n > 0 && <span className="block text-xs text-slate-500">{n} idea{n > 1 ? "s" : ""} antes del 31 de diciembre</span>}
        </span>
        <ChevronRight size={16} className="shrink-0 text-slate-300" />
      </button>
      {abierta && <PanelRenta st={st} set={set} anio={anio} setAnioSel={setAnioSel} app={app} calc={calc} onClose={onCerrar}
        onActivo={(id) => { onCerrar(); onActivo(id); }} onInversiones={() => { onCerrar(); onInversiones(); }} />}
    </>
  );
}
