import { loadBank } from "./core.js";

/* Hablar con tu servidor (el Worker): dirección, contraseña y peticiones con límite de tiempo.
   No dependen de nada de la pantalla (leen la conexión del disco), así que viven fuera de App. */

// Quién guarda cada copia en el servidor: un identificador de este navegador y un nombre legible.
// En el iPhone, la app instalada y Safari son DOS dispositivos (cada uno con sus propios datos):
// saber cuál guardó explica el aviso de «otro dispositivo» y, si fue este mismo, se resuelve solo.
export const DISPOSITIVO = (() => {
  let id = "";
  try { id = localStorage.getItem("finz:dispositivo") || ""; if (!id) { id = Math.random().toString(36).slice(2, 12); localStorage.setItem("finz:dispositivo", id); } } catch { /* sin almacenamiento */ }
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent || "";
  const equipo = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Ordenador";
  let instalada = false;
  try { instalada = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true; } catch { /* noop */ }
  const nav = /CriOS|Chrome/.test(ua) ? "Chrome" : /FxiOS|Firefox/.test(ua) ? "Firefox" : /Edg/.test(ua) ? "Edge" : /Safari/.test(ua) ? "Safari" : "navegador";
  return { id, nombre: `${equipo} · ${instalada ? "app instalada" : nav}` };
})();
export const textoConflicto = (quien) => `Tienes cambios de este dispositivo que no llegaron a subirse, y ${quien ? `otra copia de la app (${quien})` : "otro dispositivo"} ha guardado después. No se ha perdido nada: decide qué conservar en Ajustes → Sincronizar con tu servidor.`;
// La página se está cerrando o recargando: lo que falle a partir de aquí es por eso (el navegador
// corta las peticiones en curso), no un error del banco ni del servidor.
let saliendo = false;
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { saliendo = true; });
export const estaSaliendo = () => saliendo;
export const marcarSaliendo = () => { saliendo = true; };
export const esDeRed = (e) => e?.name === "TypeError" || /no hubo respuesta|failed to fetch|load failed|network/i.test(e?.message || "");


export const bankHeaders = () => { const b = loadBank(); return b.token ? { Authorization: "Bearer " + b.token } : {}; };
// Sin límite de tiempo, una petición que no vuelve dejaba `bankBusy` en true y el candado de
// sincronización atascado: los botones Sincronizar y Reconectar quedaban muertos y parecía
// que la app ignoraba los clics. Todo lo bancario pasa por aquí.
export const bankFetch = async (path, ms = 45000) => {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(bankBase() + path, { headers: bankHeaders(), signal: ac.signal });
  } catch (e) {
    if (e.name === "AbortError") throw new Error(`no hubo respuesta en ${Math.round(ms / 1000)} s; vuelve a intentarlo en un rato`);
    throw e;
  } finally { clearTimeout(t); }
};
export const bankBase = () => (loadBank().workerUrl || "").replace(/\/+$/, "");

