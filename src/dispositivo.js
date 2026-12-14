/* Llave propia de este dispositivo para hablar con tu servidor.

   La contraseña del servidor solo sirve para dar de alta el dispositivo: a cambio el servidor da
   una llave (d1.…) que es la que se usa desde entonces. Si pierdes el móvil, en Ajustes → Accesos
   de otro dispositivo retiras solo esa llave; los demás siguen igual.

   La contraseña no se tira (hace falta para el enlace de acceso, el gestor de contraseñas o
   cambiarla): se guarda CIFRADA con una llave que solo da tu servidor y solo a este dispositivo
   mientras no lo retires. Retirado, lo que quede aquí ya no se puede descifrar. */
import { useEffect, useState } from "react";
import { separarCredencial, juntarCredencial } from "./cifrado.js";
import { DISPOSITIVO } from "./servidor.js";

export const MAESTRA_KEY = "finz:maestra:v1";
export const esLlaveDispositivo = (t) => typeof t === "string" && t.startsWith("d1.");

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(t).length + 3) % 4)), (c) => c.charCodeAt(0));
const aes = (llave) => crypto.subtle.importKey("raw", unb64u(llave), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
const limpia = (u) => String(u || "").replace(/\/+$/, "");

/* Da de alta este dispositivo con la contraseña y guarda la contraseña cifrada. Devuelve la llave
   nueva (o lanza si el servidor no quiere). */
export async function darDeAlta(workerUrl, contrasena) {
  const r = await fetch(limpia(workerUrl) + "/dispositivos/alta", {
    method: "POST",
    headers: { Authorization: "Bearer " + contrasena, "Content-Type": "application/json" },
    body: JSON.stringify({ nombre: DISPOSITIVO.nombre }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !esLlaveDispositivo(d.token) || !d.llave) throw new Error(d.error || "el servidor respondió " + r.status);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(d.llave), new TextEncoder().encode(contrasena));
  localStorage.setItem(MAESTRA_KEY, JSON.stringify({ v: 1, id: d.id, u: limpia(workerUrl), iv: b64u(iv), c: b64u(c) }));
  return { id: d.id, token: d.token };
}

/* La contraseña del servidor, para lo poco que la necesita (enlace de acceso, gestor, cambiarla).
   Con una llave de dispositivo se pide al servidor la llave que la descifra: hace falta conexión. */
export async function contrasenaDe(workerUrl, token) {
  if (!esLlaveDispositivo(token)) return token;
  const g = JSON.parse(localStorage.getItem(MAESTRA_KEY) || "null");
  if (!g || !g.c) throw new Error("este dispositivo no guarda la contraseña del servidor");
  const r = await fetch(limpia(workerUrl) + "/dispositivos/llave", { headers: { Authorization: "Bearer " + token } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.llave) throw new Error(d.error || "el servidor respondió " + r.status);
  const plano = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(g.iv) }, await aes(d.llave), unb64u(g.c));
  return new TextDecoder().decode(plano);
}

/* Lo mismo para una credencial completa (la de una invitada lleva además su llave de cifrado).
   Devuelve { valor, error, cargando }. */
export function useCredencialCompleta(workerUrl, credencial) {
  const { token, llave } = separarCredencial(credencial);
  const llaveDisp = esLlaveDispositivo(token);
  const [estado, setEstado] = useState(() => (llaveDisp ? { valor: "", error: "", cargando: true } : { valor: credencial || "", error: "", cargando: false }));
  useEffect(() => {
    if (!llaveDisp) { setEstado({ valor: credencial || "", error: "", cargando: false }); return undefined; }
    let vivo = true;
    setEstado({ valor: "", error: "", cargando: true });
    contrasenaDe(workerUrl, token)
      .then((c) => { if (vivo) setEstado({ valor: juntarCredencial(c, llave), error: "", cargando: false }); })
      .catch((e) => { if (vivo) setEstado({ valor: "", error: "No he podido recuperar la contraseña del servidor (" + e.message + "). Hace falta conexión.", cargando: false }); });
    return () => { vivo = false; };
  }, [workerUrl, credencial]); // eslint-disable-line react-hooks/exhaustive-deps
  return estado;
}

/* ---------- Accesos ---------- */
export const VISTOS_KEY = "finz:accesos-vistos";
export async function leerAccesos(workerUrl, token) {
  const r = await fetch(limpia(workerUrl) + "/accesos", { headers: { Authorization: "Bearer " + token } });
  if (r.status === 401) return { motivo: r.headers.get("X-Finz-Acceso") || "no-autorizado" };
  if (!r.ok) return { error: r.status };
  return { accesos: (await r.json()).accesos || [] };
}
export async function retirarAcceso(workerUrl, token, id) {
  const r = await fetch(limpia(workerUrl) + "/accesos?id=" + encodeURIComponent(id), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "el servidor respondió " + r.status);
}
export const leerVistos = () => { try { const v = JSON.parse(localStorage.getItem(VISTOS_KEY) || "null"); return Array.isArray(v) ? new Set(v) : null; } catch { return null; } };
export const guardarVistos = (set) => { try { localStorage.setItem(VISTOS_KEY, JSON.stringify([...set].slice(-200))); } catch { /* sigue */ } };
// Lo nuevo desde la última vez: ni este dispositivo ni lo ya retirado. La primera vez, todo lo que
// ya había se da por visto (no se avisa de tus propios dispositivos de siempre).
export function accesosNuevos(accesos) {
  const vistos = leerVistos();
  if (!vistos) { guardarVistos(new Set(accesos.map((a) => a.id))); return []; }
  return accesos.filter((a) => !a.actual && !a.revocado && !vistos.has(a.id));
}
export const marcarVistos = (accesos) => { const v = leerVistos() || new Set(); for (const a of accesos) v.add(a.id); guardarVistos(v); };

const regiones = (() => { try { return new Intl.DisplayNames(["es"], { type: "region" }); } catch { return null; } })();
export const lugarDe = (a) => [a.ciudad, a.pais ? (regiones?.of(a.pais) || a.pais) : ""].filter(Boolean).join(", ") || "lugar desconocido";
