import { useCallback, useEffect, useState } from "react";

/* Qué valores de fondos ha enseñado ya el cierre en este dispositivo (ver cierreDelDia): para que
   el movimiento de un fondo salga una vez, el día que llega su valor, y no en cada cierre
   siguiente. Lo comparten la línea del Resumen y la tarjeta de Inversiones. */
const KEY = "finz:cierre-fondos:v1";
const EVENTO = "finz-cierre-fondos";
const leer = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };

export function useVistosFondos() {
  const [vistos, setVistos] = useState(leer);
  useEffect(() => {
    const h = () => setVistos(leer());
    window.addEventListener(EVENTO, h);
    return () => window.removeEventListener(EVENTO, h);
  }, []);
  // Guarda el mapa que devuelve cierreDelDia si ha cambiado.
  const guardar = useCallback((nuevo) => {
    if (!nuevo) return;
    const txt = JSON.stringify(nuevo);
    if (txt === JSON.stringify(leer())) return;
    try { localStorage.setItem(KEY, txt); } catch { /* sin acceso: se repetirá, como antes */ }
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  return [vistos, guardar];
}
