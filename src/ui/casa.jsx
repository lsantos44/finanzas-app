import { C, fmtCuando } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { CompartirAcceso } from "./portada.jsx";
import { Check, Lock, Trash2, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

/* Personas de casa: quien instaló el servidor invita a otra persona (su pareja, por ejemplo) a usar
   la app con un espacio propio en ese mismo servidor. La invitada no tiene que montar nada: abre un
   enlace y empieza. Su copia va cifrada con una llave de su dispositivo (ver cifrado.js), así que
   ni quien la invita puede leerla. Se comparte el servidor, no los datos. */

const INVITA_KEY = "invitacion";
const b64u = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (t) => decodeURIComponent(escape(atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4))));

export const enlaceInvitacion = (u, t, nombre) => `${window.location.origin}/#${INVITA_KEY}=${b64u(JSON.stringify({ v: 1, u, t, n: nombre }))}`;
export function parseInvitacion(text) {
  try {
    const m = String(text || "").match(new RegExp(INVITA_KEY + "=([A-Za-z0-9_-]+)"));
    if (!m) return null;
    const j = JSON.parse(unb64u(m[1]));
    const u = String(j.u || "").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(u) || !j.t) return null;
    return { u, t: String(j.t), n: String(j.n || "").slice(0, 40) };
  } catch { return null; }
}
export const LLEGA_CON_INVITACION = typeof window !== "undefined" && new RegExp(INVITA_KEY + "=").test(window.location.hash);

/* Ajustes → Tus datos y sincronización. Solo lo ve quien instaló el servidor (el servidor contesta
   403 a una invitada, y entonces no se pinta nada). */
export function PersonasDeCasa({ workerUrl, token }) {
  const [estado, setEstado] = useState("cargando"); // cargando | dueno | oculto | error
  const [lista, setLista] = useState([]);
  const [nombre, setNombre] = useState("");
  const [nueva, setNueva] = useState(null); // { nombre, link }
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const base = (workerUrl || "").replace(/\/+$/, "");
  const pedir = useCallback((path, opts = {}) => fetch(base + path, { ...opts, headers: { Authorization: "Bearer " + token, ...(opts.body ? { "Content-Type": "application/json" } : {}) } }), [base, token]);
  const cargar = useCallback(async () => {
    try {
      const r = await pedir("/miembros");
      if (r.status === 403 || r.status === 401 || r.status === 404) { setEstado("oculto"); return; }
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !Array.isArray(d.miembros)) { setEstado("oculto"); return; }
      setLista(d.miembros); setEstado("dueno");
    } catch { setEstado("error"); }
  }, [pedir]);
  useEffect(() => { if (base && token) cargar(); else setEstado("oculto"); }, [base, token, cargar]);
  if (estado === "oculto" || estado === "cargando") return null;

  const invitar = async () => {
    const n = nombre.trim();
    if (!n) { setMsg("Escribe su nombre."); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await pedir("/miembros", { method: "POST", body: JSON.stringify({ nombre: n }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.token) throw new Error(d.error || "el servidor devolvió " + r.status);
      setNueva({ nombre: d.nombre, link: enlaceInvitacion(base, d.token, d.nombre) });
      setNombre("");
      cargar();
    } catch (e) { setMsg("No se pudo crear la invitación: " + e.message); }
    finally { setBusy(false); }
  };
  const quitar = async (m) => {
    if (!window.confirm(`Vas a quitar a ${m.nombre}.\n\nDeja de poder entrar y se borra todo lo suyo de tu servidor (su copia cifrada y su historial). Lo que tenga en su móvil no se toca.\n\n¿Continuar?`)) return;
    setBusy(true);
    try {
      const r = await pedir("/miembros?id=" + encodeURIComponent(m.id), { method: "DELETE" });
      if (!r.ok) throw new Error("el servidor devolvió " + r.status);
      if (nueva?.nombre === m.nombre) setNueva(null);
      cargar();
    } catch (e) { setMsg("No se pudo quitar: " + e.message); }
    finally { setBusy(false); }
  };
  const texto = nueva ? `Te invito a Mis Finanzas, la app con la que llevo mis cuentas. Tendrás tu propio espacio, cifrado: yo no puedo ver tus datos ni tú los míos.\n\nÁbrelo en tu móvil (vale una sola vez):\n${nueva.link}` : "";
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); setMsg("Invitación copiada. Mándasela por WhatsApp o email."); } catch { setMsg("No se pudo copiar."); } };
  const compartir = async () => { try { await navigator.share({ title: "Invitación a Mis Finanzas", text: texto }); } catch { /* cancelado */ } };

  return (
    <section>
      <h3 className="text-sm font-semibold">Personas de casa</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        Invita a alguien de casa a usar la app con <strong>su propio espacio</strong> en tu servidor, sin montar nada. Sus datos se cifran en su móvil: tú no puedes verlos, ni esa persona los tuyos. Compartís el servidor, no los datos.
      </p>
      {estado === "error" && <p className="mt-1 text-xs text-rose-700">No se pudo consultar tu servidor. Inténtalo en un rato.</p>}
      {lista.length > 0 && (
        <ul className="mt-2 divide-y rounded-xl border" style={{ borderColor: C.line }}>
          {lista.map((m) => (
            <li key={m.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-800">{m.nombre}</span>
                <span className="block text-[11px] text-slate-500">{m.usado ? `Activa · último uso ${fmtCuando(m.usado)}` : "Invitación sin abrir todavía"}</span>
              </span>
              <button type="button" onClick={() => quitar(m)} disabled={busy} aria-label={`Quitar a ${m.nombre}`}
                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      {nueva ? (
        <div className="mt-2 rounded-xl border p-3" style={{ borderColor: C.line, background: C.surfaceAlt }}>
          <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700"><Check size={15} /> Invitación para {nueva.nombre} lista</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">Mándasela y que la abra en <strong>su</strong> móvil. Vale una sola vez: al abrirla, su móvil cambia la contraseña y el enlace deja de servir. Esta es la única vez que la verás.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {typeof navigator !== "undefined" && navigator.share && <Btn size="sm" kind="primary" onClick={compartir}>Compartir…</Btn>}
            <Btn size="sm" kind={typeof navigator !== "undefined" && navigator.share ? "secondary" : "primary"} onClick={copiar}>Copiar invitación</Btn>
            <Btn size="sm" onClick={() => setNueva(null)}>Hecho</Btn>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") invitar(); }} maxLength={40}
            placeholder="Su nombre" aria-label="Nombre de la persona a invitar"
            className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ borderColor: C.line }} />
          <Btn size="sm" kind="primary" onClick={invitar} disabled={busy}><UserPlus size={14} /> Invitar</Btn>
        </div>
      )}
      {msg && <p className="mt-1 text-xs text-slate-500">{msg}</p>}
      <details className="mt-2 text-[11px] leading-relaxed text-slate-500">
        <summary className="cursor-pointer font-medium text-slate-600">Qué comparte y qué no</summary>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li><strong>Separado:</strong> sus movimientos, reglas, inversiones, ajustes y su historial de versiones. Cifrados con una llave que solo está en sus dispositivos.</li>
          <li><strong>Compartido:</strong> tu servidor de Cloudflare (gratis para dos de sobra) y tu app de Enable Banking para conectar bancos. Si tu app de Enable Banking está en modo personal, sus cuentas se vinculan una vez desde tu panel de Enable Banking.</li>
          <li><strong>La IA:</strong> la pone cada uno con su propia clave (la de tu servidor solo la usas tú).</li>
          <li><strong>Si pierde su llave</strong> (todos sus dispositivos y su enlace personal), su copia del servidor no se puede leer: ni tú ni nadie tiene una de repuesto. La app le insiste en mandarse su enlace por email al empezar.</li>
          <li><strong>Quitarla</strong> borra todo lo suyo de tu servidor al momento.</li>
        </ul>
      </details>
    </section>
  );
}

/* Abrir la invitación en el móvil de la invitada. Dos pasos: empezar (su espacio, su llave) y
   guardar su enlace personal, que es su única forma de recuperar la copia si pierde el móvil. */
export function AceptarInvitacion({ inv, ocupado, onAceptar, onClose }) {
  const [paso, setPaso] = useState("hola"); // hola | llave
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const host = (() => { try { return new URL(ocupado || "").host; } catch { return ocupado; } })();
  const empezar = async () => {
    setBusy(true); setRes(null);
    const r = await onAceptar(inv);
    setBusy(false);
    if (r?.ok) { setRes(r); setPaso("llave"); } else setRes(r || { ok: false, text: "No se pudo empezar." });
  };
  if (paso === "llave") {
    return (
      <Modal title="Guarda tu llave" onClose={onClose}
        footer={<Btn kind="primary" onClick={onClose} className="w-full justify-center sm:w-auto">Hecho, seguir</Btn>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p className="flex items-center gap-1.5 font-medium text-emerald-700"><Check size={15} /> Tu espacio está listo{res?.aviso ? "" : " y guardado en el servidor"}.</p>
          {res?.aviso && <p className="text-xs text-amber-700">{res.aviso}</p>}
          <p>Tus datos se guardan <strong>cifrados</strong> con una llave que está solo en este móvil. Para entrar desde otro dispositivo, o si pierdes este, necesitas <strong>tu enlace personal</strong>: lleva tu acceso y tu llave.</p>
          <p className="rounded-lg px-2.5 py-2 text-xs font-medium" style={{ background: C.warnSoft, color: C.warn }}>Mándatelo ahora por email. Si pierdes el móvil sin él, tus datos del servidor no se pueden recuperar: nadie más tiene tu llave.</p>
          <CompartirAcceso workerUrl={res?.workerUrl} token={res?.credencial} compacto />
          <p className="text-xs text-slate-500">También lo tienes después en Ajustes → Tus datos y sincronización.</p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Te han invitado a Mis Finanzas" onClose={onClose}
      footer={<div className="flex gap-2"><Btn kind="primary" onClick={empezar} disabled={busy || !!ocupado}>{busy ? "Preparando…" : "Empezar"}</Btn><Btn onClick={onClose}>Ahora no</Btn></div>}>
      <div className="space-y-3 text-sm text-slate-600">
        <p>{inv.n ? <>Hola, <strong>{inv.n}</strong>. </> : null}Alguien de tu casa te ha preparado un <strong>espacio propio</strong> en su servidor para que lleves tus cuentas. No tienes que montar nada.</p>
        <ul className="space-y-2">
          <li className="flex gap-2"><Lock size={15} className="mt-0.5 shrink-0" style={{ color: C.accent }} /><span><strong>Tus datos son solo tuyos.</strong> Se cifran en este móvil con una llave que no sale de tus dispositivos: ni quien te invita puede verlos.</span></li>
          <li className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0" style={{ color: C.accent }} /><span>La invitación vale <strong>una sola vez</strong>: al empezar, este móvil cambia la contraseña y el enlace deja de servir.</span></li>
          <li className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0" style={{ color: C.accent }} /><span>Después te guiamos: instalar la app, traer tus movimientos y conectar tu banco.</span></li>
        </ul>
        {ocupado && <p className="rounded-lg px-2.5 py-2 text-xs" style={{ background: C.warnSoft, color: C.warn }}>Este navegador ya usa Mis Finanzas con otra cuenta ({host}). Abre la invitación en el móvil de la persona invitada.</p>}
        {res && !res.ok && <p className="text-sm text-rose-700">{res.text}</p>}
      </div>
    </Modal>
  );
}
