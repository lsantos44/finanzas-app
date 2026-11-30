import { C } from "../core.js";
import { useEffect, useRef, useState } from "react";

/* Barra de pestañas que se reordena como las apps del iPhone: mantén pulsada una pestaña medio
   segundo, todas tiemblan y la arrastras a su sitio (en el ordenador, igual con el ratón).
   «Listo» (o Esc, o tocar fuera) termina. El orden se guarda en este dispositivo.
   `variante`: "abajo" (móvil, iconos con texto) o "arriba" (ordenador, pestañas en fila). */
const ESPERA = 450; // ms pulsando para entrar a ordenar

export const ORDEN_KEY = "finz:tabs-orden";
export const leerOrden = () => { try { const v = JSON.parse(localStorage.getItem(ORDEN_KEY) || "null"); return Array.isArray(v) ? v : null; } catch { return null; } };
export const guardarOrden = (ids) => { try { localStorage.setItem(ORDEN_KEY, JSON.stringify(ids)); } catch { /* sin almacenamiento */ } };
// Las pestañas en el orden guardado; las que no estén (nuevas) van al final en su orden de siempre.
export const ordenarPestanas = (todas, orden) => {
  if (!orden?.length) return todas;
  const pos = new Map(orden.map((id, i) => [id, i]));
  return [...todas].sort((a, b) => (pos.get(a.id) ?? 1000 + todas.indexOf(a)) - (pos.get(b.id) ?? 1000 + todas.indexOf(b)));
};

export function BarraPestanas({ tabs, tab, onTab, onReordenar, variante }) {
  const [ordenando, setOrdenando] = useState(false);
  const [arrastrando, setArrastrando] = useState(null);
  const refs = useRef({});
  const pulsacion = useRef(null); // { id, x, y, timer }
  const recienEntrado = useRef(false);
  const abajo = variante === "abajo";

  useEffect(() => {
    if (!ordenando) return;
    const esc = (e) => { if (e.key === "Escape") setOrdenando(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [ordenando]);

  const mover = (id, x) => {
    const ids = tabs.map((t) => t.id);
    const de = ids.indexOf(id);
    // A qué hueco apunta el dedo: el de la pestaña cuyo centro queda más cerca.
    let a = de, mejor = Infinity;
    ids.forEach((k, i) => { const r = refs.current[k]?.getBoundingClientRect(); if (!r) return; const d = Math.abs(x - (r.left + r.width / 2)); if (d < mejor) { mejor = d; a = i; } });
    if (a === de) return;
    ids.splice(de, 1); ids.splice(a, 0, id);
    onReordenar(ids);
  };

  const down = (e, id) => {
    if (e.button != null && e.button !== 0) return;
    const el = e.currentTarget;
    if (ordenando) { setArrastrando(id); try { el.setPointerCapture(e.pointerId); } catch { /* sin captura */ } return; }
    const p = { id, x: e.clientX, y: e.clientY, pid: e.pointerId };
    p.timer = setTimeout(() => {
      recienEntrado.current = true;
      setOrdenando(true); setArrastrando(id);
      try { el.setPointerCapture(p.pid); } catch { /* sin captura */ }
      try { navigator.vibrate?.(15); } catch { /* sin vibración */ }
    }, ESPERA);
    pulsacion.current = p;
  };
  const move = (e) => {
    const p = pulsacion.current;
    if (p?.timer && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) { clearTimeout(p.timer); pulsacion.current = null; }
    if (arrastrando) { e.preventDefault(); mover(arrastrando, e.clientX); }
  };
  const up = () => {
    if (pulsacion.current?.timer) clearTimeout(pulsacion.current.timer);
    pulsacion.current = null;
    setArrastrando(null);
  };
  const click = (e, id) => {
    if (ordenando || recienEntrado.current) { e.preventDefault(); recienEntrado.current = false; return; }
    onTab(id);
  };

  const boton = (t) => {
    const I = t.icon;
    const on = tab === t.id;
    const moviendo = arrastrando === t.id;
    return (
      <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button"
        onPointerDown={(e) => down(e, t.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={(e) => click(e, t.id)} onContextMenu={(e) => e.preventDefault()}
        aria-label={ordenando ? `${t.label}: arrastra para mover` : undefined}
        className={`${abajo ? "flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px]" : "-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm"} select-none font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${ordenando && !moviendo ? "finz-tiembla" : ""} ${!abajo && !on ? "border-transparent text-slate-500 hover:text-slate-800" : ""}`}
        style={{
          // Abajo (móvil) sin gestos del navegador: si no, al arrastrar tras la pulsación larga el
          // iPhone se queda el gesto para desplazar la página y cancela el arrastre.
          WebkitTouchCallout: "none", touchAction: abajo || ordenando ? "none" : "manipulation",
          ...(abajo ? { color: on ? C.accent : C.muted } : on ? { borderColor: C.accent, color: C.accent } : {}),
          ...(moviendo ? { transform: "scale(1.15)", opacity: 0.85, zIndex: 1 } : {}),
          transition: "transform .12s",
        }}>
        {abajo ? <><I size={20} strokeWidth={on ? 2.4 : 1.9} /> {t.short || t.label}</> : <><I size={15} /> {t.label}</>}
      </button>
    );
  };

  if (abajo) {
    return (
      <>
        {ordenando && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setOrdenando(false)} aria-hidden="true" />
            <div className="fixed inset-x-0 z-30 flex items-center justify-between gap-2 border-t px-4 py-2 text-xs sm:hidden" role="status"
              style={{ bottom: "calc(58px + env(safe-area-inset-bottom, 0px))", borderColor: C.line, background: C.surface }}>
              <span className="text-slate-600">Arrastra las pestañas a su sitio</span>
              <button type="button" onClick={() => setOrdenando(false)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white" style={{ background: C.accent }}>Listo</button>
            </div>
          </>
        )}
        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t sm:hidden" style={{ borderColor: C.line, background: C.surface, paddingBottom: "env(safe-area-inset-bottom, 0px)" }} aria-label="Secciones">
          {tabs.map(boton)}
        </nav>
      </>
    );
  }
  return (
    <nav className="mb-4 hidden items-center gap-1 border-b sm:flex" style={{ borderColor: C.line }} aria-label="Secciones">
      {tabs.map(boton)}
      {ordenando && (
        <span className="ml-auto flex items-center gap-2 pb-1 text-xs text-slate-500" role="status">
          Arrastra las pestañas a su sitio
          <button type="button" onClick={() => setOrdenando(false)} className="rounded-lg px-3 py-1 text-xs font-semibold text-white" style={{ background: C.accent }}>Listo</button>
        </span>
      )}
    </nav>
  );
}
