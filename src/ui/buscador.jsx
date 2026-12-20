import { C, PRIV, catColor, fmtDate, fmtE, fmtE0, lockBodyScroll, tnum, unlockBodyScroll } from "../core.js";
import { buscar, construirIndice } from "../buscador.js";
import { ChevronRight, CornerDownLeft, FileText, LayoutGrid, Search, Settings, SlidersHorizontal, Store, Tag, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

/* La lupa de la cabecera: busca en todo (comercios, categorías, activos, movimientos,
   pestañas y ajustes) y en todo el historial. En el móvil ocupa la pantalla; en el ordenador
   es una ventana centrada que se abre también con Ctrl K o «/», se maneja con las flechas y
   enseña a la derecha el resumen del comercio marcado. */

const MESES = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const FILTROS = [["todo", "Todo"], ["comercios", "Comercios"], ["categorias", "Categorías"], ["activos", "Activos"], ["movimientos", "Movimientos"], ["destinos", "Ir a"]];

function Fila({ activo, onClick, onHover, icono, titulo, priv, detalle, derecha, derechaColor, idx }) {
  return (
    <button type="button" id={`busq-${idx}`} role="option" aria-selected={activo} onClick={onClick} onMouseMove={onHover}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left focus-visible:outline-none"
      style={activo ? { background: C.accentSoft } : undefined}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-base" style={{ background: C.surfaceAlt, color: C.ink2 }}>{icono}</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-medium ${priv ? PRIV : ""}`}>{titulo}</span>
        {detalle && <span className="block truncate text-xs" style={{ color: C.muted }}>{detalle}</span>}
      </span>
      {derecha != null && <span className="shrink-0 text-sm font-semibold" style={{ ...tnum, color: derechaColor || C.ink }}>{derecha}</span>}
      <ChevronRight size={16} className="shrink-0" style={{ color: C.faint }} />
    </button>
  );
}

function Vista({ c, anio, onVer }) {
  const max = Math.max(...c.meses, 1);
  const media = c.nAnio ? c.gastoAnio / c.nAnio : 0;
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div>
        <div className={`truncate text-base font-bold ${PRIV}`}>{c.pattern}</div>
        <div className="flex items-center gap-1.5 text-xs" style={{ color: C.muted }}><span className="h-2 w-2 rounded-sm" style={{ background: catColor(c.cat) }} />{c.cat} · {c.n} {c.n === 1 ? "movimiento" : "movimientos"} en total</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div><div className="text-xs" style={{ color: C.muted }}>{c.ingresoAnio > c.gastoAnio ? "Ingresado" : "Gastado"} en {anio}</div><div className="text-lg font-semibold" style={tnum}>{fmtE0(Math.max(c.gastoAnio, c.ingresoAnio))}</div></div>
        <div><div className="text-xs" style={{ color: C.muted }}>Media por cargo</div><div className="text-lg font-semibold" style={tnum}>{c.nAnio ? fmtE0(media) : "–"}</div></div>
      </div>
      {c.gastoAnio > 0 && (
        <div role="img" aria-label={`Gasto por mes en ${anio}`}>
          <div className="flex h-16 items-end gap-1">
            {c.meses.map((v, i) => <div key={i} className="flex-1 rounded-sm" style={{ height: `${Math.max(v / max * 100, v ? 6 : 3)}%`, background: v ? C.accent : C.line }} />)}
          </div>
          <div className="mt-1 flex gap-1 text-[9px]" style={{ color: C.faint }}>{MESES.map((m, i) => <span key={i} className="flex-1 text-center">{m}</span>)}</div>
        </div>
      )}
      {c.ultima && <div className="text-xs" style={{ color: C.muted }}>Último: {fmtDate(c.ultima)}</div>}
      <button type="button" onClick={onVer} className="mt-auto rounded-lg px-3 py-2 text-sm font-semibold text-white" style={{ background: C.accent }}>Ver sus movimientos</button>
    </div>
  );
}

export function Buscador({ movs, assets, onClose, onDrill, onTab, onAjustes, onActivo, onAvanzada }) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState("todo");
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const indice = useMemo(() => construirIndice(movs, assets), [movs, assets]);
  const r = useMemo(() => buscar(q, indice), [q, indice]);
  const cerrarRef = useRef(onClose);
  cerrarRef.current = onClose;
  useEffect(() => { lockBodyScroll(); return () => unlockBodyScroll(); }, []);
  useEffect(() => { setSel(0); }, [q, filtro]);

  const cuentas = { comercios: r.nComercios || r.comercios.length, categorias: r.categorias.length, activos: r.activos.length, movimientos: r.nMovimientos, destinos: r.destinos.length };
  const ver = (g) => filtro === "todo" || filtro === g;
  const items = [];
  if (ver("comercios")) for (const c of r.comercios) items.push({ g: "comercios", c, ir: () => onDrill({ type: "pattern", key: c.pattern, label: c.pattern, todo: true }) });
  if (ver("categorias")) for (const k of r.categorias) items.push({ g: "categorias", k, ir: () => onDrill({ type: "cat", key: k.cat, label: k.cat, todo: true }) });
  if (ver("activos")) for (const a of r.activos) items.push({ g: "activos", a, ir: () => onActivo(a) });
  const tope = filtro === "movimientos" ? 50 : r.importe != null ? 20 : 5;
  if (ver("movimientos")) for (const m of r.movimientos.slice(0, tope)) items.push({ g: "movimientos", m, ir: () => onDrill({ type: "ids", ids: [m.id], label: m.concept, todo: true }) });
  const verTodos = r.nMovimientos > 1 ? () => onDrill({ type: "ids", ids: r.ids, label: `Buscar «${q.trim()}»`, todo: true }) : null;
  if (ver("movimientos") && verTodos && r.nMovimientos > tope) items.push({ g: "movimientos", todos: true, ir: verTodos });
  if (ver("destinos")) for (const d of r.destinos) items.push({ g: "destinos", d, ir: () => (d.tipo === "tab" ? onTab(d.id) : onAjustes(d.id)) });
  const activo = items[Math.min(sel, items.length - 1)];

  const tecla = (e) => {
    if (e.key === "Escape") { e.preventDefault(); cerrarRef.current?.(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === "Enter" && activo) { e.preventDefault(); activo.ir(); }
  };
  useEffect(() => { document.getElementById(`busq-${sel}`)?.scrollIntoView?.({ block: "nearest" }); }, [sel]);

  const TITULOS = { comercios: "Comercios", categorias: "Categorías", activos: "Activos", movimientos: r.importe != null ? `Movimientos de ${fmtE(r.importe)}` : `Movimientos · ${r.nMovimientos}`, destinos: "Ir a" };
  let grupoPrevio = null;
  const filas = items.map((it, i) => {
    const cab = it.g !== grupoPrevio ? <div key={`h-${it.g}`} className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide" style={{ color: C.muted }}>{TITULOS[it.g]}</div> : null;
    grupoPrevio = it.g;
    const comun = { key: i, idx: i, activo: i === sel, onClick: it.ir, onHover: () => setSel(i) };
    let fila;
    if (it.c) fila = <Fila {...comun} icono={<Store size={17} />} titulo={it.c.pattern} priv detalle={`${it.c.cat} · ${it.c.nAnio ? `${it.c.nAnio} en ${indice.anio}` : `último ${fmtDate(it.c.ultima)}`}`}
      derecha={it.c.gastoAnio > 0 ? fmtE0(-it.c.gastoAnio) : it.c.ingresoAnio > 0 ? fmtE0(it.c.ingresoAnio) : null} derechaColor={it.c.gastoAnio > 0 ? C.expense : C.income} />;
    else if (it.k) fila = <Fila {...comun} icono={<Tag size={17} style={{ color: catColor(it.k.cat) }} />} titulo={it.k.cat}
      detalle={`${it.k.nAnio} movimientos en ${indice.anio}${it.k.interno ? " · traspasos, no cuentan como gasto" : ""}`}
      derecha={it.k.gastoAnio > 0 ? fmtE0(-it.k.gastoAnio) : it.k.ingresoAnio > 0 ? fmtE0(it.k.ingresoAnio) : null} derechaColor={it.k.gastoAnio > 0 ? C.expense : C.income} />;
    else if (it.a) fila = <Fila {...comun} icono={it.a.emoji || "📦"} titulo={it.a.name} priv detalle={it.a.detalle || (it.a.categories || []).join(", ")} derecha={it.a.value ? fmtE0(it.a.value) : null} />;
    else if (it.m) fila = <Fila {...comun} icono={<FileText size={17} />} titulo={it.m.concept} priv detalle={`${fmtDate(it.m.date)} · ${it.m.splits ? "dividido" : it.m.category || "Otros"}`} derecha={fmtE(it.m.amount)} derechaColor={it.m.amount < 0 ? C.expense : C.income} />;
    else if (it.todos) fila = <Fila {...comun} icono={<FileText size={17} />} titulo={`Ver los ${r.nMovimientos} movimientos`} detalle="con todo el historial, para corregirlos o etiquetarlos" />;
    else if (it.d) fila = <Fila {...comun} icono={it.d.tipo === "tab" ? <LayoutGrid size={17} /> : <Settings size={17} />} titulo={it.d.t} detalle={it.d.d} />;
    return [cab, fila];
  });

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-hidden sm:pt-[8vh]">
      <div className="absolute inset-0 hidden bg-slate-900/40 anim-fade sm:block" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Buscar" onKeyDown={tecla}
        className="relative flex h-full w-full flex-col overflow-hidden sm:h-auto sm:max-h-[80vh] sm:max-w-3xl sm:rounded-2xl sm:shadow-2xl"
        style={{ background: C.surface, color: C.ink, paddingTop: "env(safe-area-inset-top)" }}>
        <div className="flex items-center gap-2 border-b px-3 py-3" style={{ borderColor: C.line }}>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border-2 px-3 py-2" style={{ borderColor: C.accent }}>
            <Search size={17} className="shrink-0" style={{ color: C.muted }} />
            <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Buscar en todo"
              role="combobox" aria-expanded={items.length > 0} aria-controls="busq-lista" aria-activedescendant={activo ? `busq-${Math.min(sel, items.length - 1)}` : undefined}
              placeholder="Comercio, categoría, activo, importe…" enterKeyHint="search" autoComplete="off"
              className="w-full min-w-0 bg-transparent text-base focus:outline-none" style={{ color: C.ink }} />
            {q && <button type="button" onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="Borrar la búsqueda" className="shrink-0 rounded p-1" style={{ color: C.muted }}><X size={15} /></button>}
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg px-2 py-2 text-sm font-medium sm:hidden" style={{ color: C.accent }}>Cerrar</button>
          <kbd className="hidden shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] sm:block" style={{ borderColor: C.line, color: C.muted }}>esc</kbd>
        </div>
        {items.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto border-b px-3 py-2" style={{ borderColor: C.line }} role="group" aria-label="Filtrar resultados">
            {FILTROS.filter(([v]) => v === "todo" || cuentas[v]).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)}
                className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium"
                style={filtro === v ? { background: C.accent, borderColor: C.accent, color: "#fff" } : { borderColor: C.line, color: C.ink2 }}>
                {l}{v !== "todo" ? ` ${cuentas[v]}` : ""}
              </button>
            ))}
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          <div id="busq-lista" role="listbox" aria-label="Resultados" className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
            {q.trim().length < 2 ? (
              <div className="space-y-3 px-3 py-4 text-sm" style={{ color: C.muted }}>
                <p>Busca un comercio, una categoría, un activo, un importe (por ejemplo <b style={{ color: C.ink }}>39,90</b>) o una sección de la app. Busca en <b style={{ color: C.ink }}>todo el historial</b>, no solo en el periodo elegido.</p>
                <button type="button" onClick={onAvanzada} className="inline-flex items-center gap-1.5 font-medium" style={{ color: C.accent }}><SlidersHorizontal size={14} /> Buscar por rango de importe o solo ingresos / gastos</button>
              </div>
            ) : items.length === 0 ? (
              <p className="px-3 py-6 text-sm" style={{ color: C.muted }}>Nada con «{q.trim()}» en tus movimientos, activos ni ajustes.</p>
            ) : filas}
          </div>
          {activo?.c && (
            <div className="hidden w-72 shrink-0 border-l sm:block" style={{ borderColor: C.line, background: C.surfaceAlt }}>
              <Vista c={activo.c} anio={indice.anio} onVer={activo.ir} />
            </div>
          )}
        </div>
        <div className="hidden gap-4 border-t px-4 py-2 text-[11px] sm:flex" style={{ borderColor: C.line, color: C.muted }}>
          <span>↑↓ moverte</span><span className="inline-flex items-center gap-1"><CornerDownLeft size={11} /> abrir</span><span>Ctrl K o / desde cualquier pestaña</span>
        </div>
      </div>
    </div>
  );
}
