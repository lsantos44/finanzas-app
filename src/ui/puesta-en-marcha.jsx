import { C } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { Check, ChevronRight, Download, PlusSquare, Share, Smartphone, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/* ============================================================
   PUESTA EN MARCHA: instalar la app y una lista de pasos con progreso
   ============================================================ */

const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

// ¿Dónde estamos? iPhone/iPad (Safari y compañía), Android, o un ordenador; y si ya es la app instalada.
export function dispositivo() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent || "";
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  let instalada = false;
  try { instalada = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true; } catch { /* noop */ }
  return { ios, android, movil: ios || android, instalada };
}

// Android/Chrome avisa de que se puede instalar: se guarda el aviso para ofrecer el botón.
let avisoInstalar = null;
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); avisoInstalar = e; });

/* Cómo instalarla, en pantallas: el iPhone no tiene botón de instalar; hay que hacerlo desde
   Compartir. Y un aviso que ahorra disgustos: la app instalada y Safari guardan los datos por
   separado. */
export function GuiaInstalar({ onClose, tieneDatos }) {
  const d = dispositivo();
  const [paso, setPaso] = useState(0);
  const pasosIOS = [
    { icono: Share, titulo: "Toca Compartir", texto: "Es el cuadrado con una flecha hacia arriba. En Safari está abajo, en el centro (o arriba a la derecha en el iPad)." },
    { icono: PlusSquare, titulo: "«Añadir a pantalla de inicio»", texto: "Baja en el menú hasta encontrarlo. Si no lo ves, pulsa «Editar acciones» al final y añádelo." },
    { icono: Check, titulo: "Pulsa «Añadir»", texto: "Arriba a la derecha. Aparecerá el icono de Mis finanzas junto a tus apps: ábrela siempre desde ahí." },
  ];
  return (
    <Modal title="Instálala en tu móvil" subtitle="30 segundos, como una app más" onClose={onClose}
      footer={<div className="flex w-full items-center justify-between gap-2">
        {d.ios && paso > 0 ? <Btn onClick={() => setPaso(paso - 1)}>Atrás</Btn> : <span />}
        {d.ios && paso < pasosIOS.length - 1 ? <Btn kind="primary" onClick={() => setPaso(paso + 1)}>Siguiente <ChevronRight size={14} /></Btn> : <Btn kind="primary" onClick={onClose}>Entendido</Btn>}
      </div>}>
      {d.ios ? (
        <div className="space-y-4">
          <div className="flex justify-center gap-1.5" aria-hidden="true">
            {pasosIOS.map((_, i) => <span key={i} className="h-1.5 w-8 rounded-full" style={{ background: i <= paso ? C.accent : C.line }} />)}
          </div>
          {(() => { const p = pasosIOS[paso]; const I = p.icono; return (
            <div className="flex flex-col items-center gap-3 text-center">
              <span className="grid h-20 w-20 place-items-center rounded-3xl" style={{ background: C.accentSoft, color: C.accent }}><I size={38} /></span>
              <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: C.accent }}>Paso {paso + 1} de {pasosIOS.length}</div>
              <h3 className="text-lg font-semibold">{p.titulo}</h3>
              <p className="max-w-xs text-sm text-slate-600">{p.texto}</p>
            </div>
          ); })()}
          {tieneDatos && (
            <p className="rounded-xl border p-3 text-xs" style={{ borderColor: C.warn, color: C.warn }}>
              Ojo: la app instalada empieza vacía, porque el iPhone guarda aparte los datos de Safari y los de la app. Para llevarte lo que ya tienes aquí: Ajustes → Copia de seguridad → <strong>Exportar copia</strong>, y en la app instalada <strong>Restaurar una copia</strong> (o, si tienes tu servidor, abre allí tu enlace de acceso).
            </p>
          )}
        </div>
      ) : d.android ? (
        <div className="space-y-3 text-sm text-slate-600">
          {avisoInstalar ? <Btn kind="primary" onClick={async () => { await avisoInstalar.prompt(); avisoInstalar = null; onClose(); }}><Download size={14} /> Instalar la app</Btn>
            : <p>En Chrome, toca el menú <strong>⋮</strong> (arriba a la derecha) y luego <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.</p>}
          <p className="text-xs">Aparecerá el icono de Mis finanzas con tus apps. Ábrela siempre desde ahí.</p>
        </div>
      ) : (
        <div className="space-y-3 text-sm text-slate-600">
          <p>En el ordenador no hace falta instalar nada: guarda esta página en marcadores. Si usas Chrome o Edge, también puedes instalarla con el icono de la barra de direcciones.</p>
          <p className="text-xs">Para el móvil, abre <strong>misfinanzas.cc</strong> en él y sigue estos pasos allí.</p>
        </div>
      )}
    </Modal>
  );
}

// En la portada, antes de traer nada: en un móvil que aún no tiene la app instalada.
export function AvisoInstalar() {
  const d = dispositivo();
  const [abierto, setAbierto] = useState(false);
  const [oculto, setOculto] = useState(() => leer("finz:aviso-instalar") === "no");
  if (!d.movil || d.instalada || oculto) return null;
  return (
    <>
      <div className="mt-5 flex items-center gap-3 rounded-2xl border-2 bg-white p-4" style={{ borderColor: C.accent }}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: C.accentSoft, color: C.accent }}><Smartphone size={20} /></span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Primero, instálala en tu móvil</div>
          <div className="text-xs text-slate-500">30 segundos. Hazlo antes de traer tus datos: {d.ios ? "en el iPhone, Safari y la app instalada guardan los datos por separado." : "así la tienes a mano como una app más."}</div>
          <div className="mt-2 flex gap-2">
            <Btn size="sm" kind="primary" onClick={() => setAbierto(true)}>Cómo se hace</Btn>
            <Btn size="sm" onClick={() => { guardar("finz:aviso-instalar", "no"); setOculto(true); }}>Ahora no</Btn>
          </div>
        </div>
      </div>
      {abierto && <GuiaInstalar onClose={() => setAbierto(false)} tieneDatos={false} />}
    </>
  );
}

/* Tu puesta en marcha: unos pocos pasos con su progreso, arriba del Resumen hasta completarlos.
   Cada paso se marca solo al hacerlo (se comprueba en la app, no se tacha a mano) y se celebra. */
export function PuestaEnMarcha({ estado, acciones }) {
  const d = dispositivo();
  const pasos = [
    d.movil && { id: "instalar", titulo: "Instala la app en tu móvil", texto: "Como una app más, a un toque.", hecho: d.instalada, accion: "Cómo se hace", ir: acciones.instalar },
    // Con el servidor listo (te han invitado, o ya lo montaste), lo cómodo es conectar el banco.
    acciones.banco
      ? { id: "datos", titulo: "Conecta tu banco", texto: "Tus movimientos entran solos, sin descargar nada. Un par de minutos.", hecho: estado.tieneDatos, accion: "Conectar mi banco", ir: acciones.banco, accion2: "o sube un archivo", ir2: acciones.importar }
      : { id: "datos", titulo: "Trae tus movimientos", texto: "El archivo de tu banco (Excel o CSV) o conectando el banco.", hecho: estado.tieneDatos, accion: "Traer movimientos", ir: acciones.importar },
    { id: "revisar", titulo: "Enseña a la app lo que no conoce", texto: estado.pendientes ? `${estado.pendientes === 1 ? "1 movimiento espera" : `${estado.pendientes} movimientos esperan`} categoría: con cada uno aprende para la próxima vez.` : "Todo clasificado.", hecho: estado.tieneDatos && !estado.pendientes, accion: "Revisarlos", ir: acciones.pendientes },
    { id: "copia", titulo: "Pon tus datos a salvo", texto: "Una copia de seguridad o tu servidor privado: si cambias de móvil, no pierdes nada.", hecho: estado.aSalvo, accion: "Hacer una copia", ir: acciones.copia },
    { id: "ia", titulo: "Activa la ayuda de la IA", texto: "Reconoce comercios raros y responde preguntas sobre tus gastos.", hecho: estado.ia, accion: "Activarla", ir: acciones.ia, opcional: true },
    { id: "inversiones", titulo: "Añade tus inversiones", texto: "Fondos, acciones y planes, todos juntos.", hecho: estado.inversiones, accion: "Añadirlas", ir: acciones.inversiones, opcional: true },
  ].filter(Boolean);
  const hechos = pasos.filter((p) => p.hecho).length;
  const obligatorios = pasos.filter((p) => !p.opcional);
  const listos = obligatorios.every((p) => p.hecho);
  const [oculta, setOculta] = useState(() => leer("finz:puesta-en-marcha") === "oculta");
  const [abierta, setAbierta] = useState(true);
  // Celebrar lo recién completado (lo que no estaba hecho la última vez que se vio).
  const [fiesta, setFiesta] = useState(null);
  const vistos = useRef(null);
  useEffect(() => {
    const antes = new Set(JSON.parse(leer("finz:pasos-hechos") || "[]"));
    const ahora = pasos.filter((p) => p.hecho).map((p) => p.id);
    const nuevo = vistos.current ? ahora.find((id) => !antes.has(id)) : null;
    vistos.current = true;
    guardar("finz:pasos-hechos", JSON.stringify(ahora));
    if (nuevo) { setFiesta(pasos.find((p) => p.id === nuevo)?.titulo || null); const t = setTimeout(() => setFiesta(null), 3500); return () => clearTimeout(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasos.map((p) => (p.hecho ? 1 : 0)).join("")]);
  if (oculta) return null;
  return (
    <div className="relative mb-4 overflow-hidden rounded-2xl border bg-white" style={{ borderColor: C.line }}>
      {fiesta && (
        <div role="status" className="finz-fiesta absolute inset-x-0 top-0 z-10 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white" style={{ background: C.income }}>
          <Sparkles size={15} /> ¡Hecho! {fiesta} · {hechos} de {pasos.length}
        </div>
      )}
      <button type="button" onClick={() => setAbierta((x) => !x)} aria-expanded={abierta} className="flex w-full items-center gap-3 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
        <span className="relative grid h-11 w-11 shrink-0 place-items-center">
          <svg viewBox="0 0 36 36" className="absolute inset-0" aria-hidden="true">
            <circle cx="18" cy="18" r="15.5" fill="none" stroke={C.line} strokeWidth="3.5" />
            <circle cx="18" cy="18" r="15.5" fill="none" stroke={listos ? C.income : C.accent} strokeWidth="3.5" strokeLinecap="round"
              strokeDasharray={`${(hechos / pasos.length) * 97.4} 97.4`} transform="rotate(-90 18 18)" style={{ transition: "stroke-dasharray .6s" }} />
          </svg>
          <span className="text-xs font-bold">{hechos}/{pasos.length}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{listos ? "¡Lista para usar!" : "Tu puesta en marcha"}</span>
          <span className="block text-xs text-slate-500">{listos ? "Lo esencial está hecho. Lo opcional, cuando quieras." : `Te faltan ${obligatorios.filter((p) => !p.hecho).length} pasos para tenerla a punto.`}</span>
        </span>
        <ChevronRight size={16} className={`shrink-0 text-slate-400 transition-transform ${abierta ? "rotate-90" : ""}`} />
      </button>
      {abierta && (
        <ol className="space-y-1.5 border-t px-4 py-3" style={{ borderColor: C.line }}>
          {pasos.map((p) => (
            <li key={p.id} className="flex items-start gap-3 rounded-xl p-2" style={{ background: p.hecho ? C.surfaceAlt : "transparent" }}>
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold"
                style={p.hecho ? { background: C.income, color: "#fff" } : { border: `2px solid ${C.lineStrong}`, color: C.muted }}>
                {p.hecho ? <Check size={14} strokeWidth={3} /> : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-medium ${p.hecho ? "text-slate-400 line-through" : ""}`}>{p.titulo}{p.opcional && <span className="ml-1.5 text-[10px] font-normal text-slate-400">opcional</span>}</span>
                {!p.hecho && <span className="block text-xs text-slate-500">{p.texto}</span>}
                {!p.hecho && p.ir && <button type="button" onClick={p.ir} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold" style={{ color: C.accent }}>{p.accion} <ChevronRight size={12} /></button>}
                {!p.hecho && p.ir2 && <button type="button" onClick={p.ir2} className="ml-3 mt-1 text-xs text-slate-500 underline">{p.accion2}</button>}
              </span>
            </li>
          ))}
          <li className="flex justify-end pt-1">
            <button type="button" onClick={() => { guardar("finz:puesta-en-marcha", "oculta"); setOculta(true); }} className="inline-flex items-center gap-1 text-xs text-slate-500 underline"><X size={12} /> {listos ? "Ocultar" : "No mostrar más"}</button>
          </li>
        </ol>
      )}
    </div>
  );
}

// Datos de la demo: un aviso con la salida para empezar con los tuyos.
export function AvisoDemo({ onEmpezar }) {
  return (
    <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border p-3 text-sm" style={{ borderColor: C.accent, background: C.accentSoft }}>
      <span>Estás viendo <strong>datos de ejemplo</strong>. Explóralos y, cuando quieras, empieza con los tuyos.</span>
      <Btn size="sm" kind="primary" onClick={onEmpezar}>Empezar con mis datos</Btn>
    </div>
  );
}
