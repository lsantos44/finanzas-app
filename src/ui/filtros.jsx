import { C, CAT_FILTER_GROUPS, monthLabelLong, tnum } from "../core.js";
import { Btn, MultiSelect, Seg } from "./comunes.jsx";
import { Filter, Tag } from "lucide-react";

/* Barra de filtros (periodo, categorías, activos, etiquetas): va en la carga inicial, así que vive
   aparte de los paneles de movimientos, que se cargan al abrirlos. */
export function FiltersBar({ filters, setFilters, monthsAvail, yearsAvail, assets, groups }) {
  const f = filters;
  const set = (patch) => setFilters({ ...f, ...patch });
  const lastMonth = monthsAvail[monthsAvail.length - 1];
  const prevMonth = monthsAvail[monthsAvail.length - 2];
  return (
    // En móvil, dos filas fijas: arriba el periodo y abajo los filtros. Antes era una sola fila
    // que se desplazaba de lado sin ninguna pista, y la mitad de las opciones no se veían.
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
     <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Seg ariaLabel="Periodo" value={f.periodType} onChange={(v) => set({ periodType: v, ...(v === "month" && !f.month ? { month: lastMonth } : {}) })}
        options={[{ v: "all", l: "Todo" }, { v: "year", l: "Año" }, { v: "month", l: "Mes" }, { v: "custom", l: "Rango" }]} />
      {f.periodType === "year" && (
        <select value={f.year} onChange={(e) => set({ year: +e.target.value })} aria-label="Año" className="shrink-0 rounded-lg border bg-white px-2 py-1.5 text-sm" style={{ borderColor: C.line, ...tnum }}>
          {yearsAvail.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      )}
      {f.periodType === "month" && (
        <>
          <select value={f.month} onChange={(e) => set({ month: e.target.value })} aria-label="Mes" className="min-w-0 shrink rounded-lg border bg-white px-2 py-1.5 text-sm" style={{ borderColor: C.line }}>
            {monthsAvail.map((m) => <option key={m} value={m}>{monthLabelLong(m)}</option>)}
          </select>
          {/* En el móvil sobran: el desplegable ya elige el mes. */}
          <span className="hidden gap-2 sm:flex">
            <Btn size="sm" kind="subtle" className="shrink-0" onClick={() => set({ month: lastMonth })} disabled={!lastMonth}>Último mes</Btn>
            <Btn size="sm" kind="subtle" className="shrink-0" onClick={() => set({ month: prevMonth })} disabled={!prevMonth}>Mes anterior</Btn>
          </span>
        </>
      )}
      {f.periodType === "custom" && (
        <div className="flex shrink-0 items-center gap-1.5 text-sm">
          <input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} aria-label="Desde" className="rounded-lg border px-2 py-1.5 text-sm" style={{ borderColor: C.line }} />
          <span className="text-slate-400">–</span>
          <input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} aria-label="Hasta" className="rounded-lg border px-2 py-1.5 text-sm" style={{ borderColor: C.line }} />
        </div>
      )}
     </div>
      {/* En el móvil, los filtros en una sola fila a partes iguales. */}
      <div className="grid auto-cols-fr grid-flow-col gap-1.5 sm:ml-auto sm:flex sm:gap-2">
        <MultiSelect label="Categorías" icon={<Filter size={13} />} groups={CAT_FILTER_GROUPS} selected={f.cats} onChange={(s) => set({ cats: s })} />
        {assets.length > 0 && <MultiSelect label="Activos" options={assets.map((a) => a.name)} selected={f.assetsSel} onChange={(s) => set({ assetsSel: s })} />}
        {groups.length > 0 && <MultiSelect label="Grupos" icon={<Tag size={13} />} options={groups.map((g) => g.name)} selected={f.groupsSel} onChange={(s) => set({ groupsSel: s })} />}
      </div>
    </div>
  );
}

/* ============================================================
   DRILL-DOWN (corrección por contexto + etiquetado de grupos)
   ============================================================ */