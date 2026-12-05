import { aiExplicarInversiones, pareceCortada } from "../core.js";
import { useCallback, useEffect, useRef, useState } from "react";

/* El «por qué» del cierre: se pide solo, una vez por sesión, en cuanto la app sabe que el día ha
   sido notable, esté donde esté (la línea del Resumen o la tarjeta de Inversiones). Antes solo lo
   pedía la tarjeta de Inversiones, así que si no la abrías, o te ibas antes de 6 s, no salía. Se
   guarda con tus datos (`guardada` / `onGuardar`) para que lo vean todos tus dispositivos. */
// v2: la explicación anterior iba sin año y sin la fecha de cada fondo; se vuelve a pedir.
export const IA_KEY = "finz:cierre-ia:v2";
const leerIA = () => { try { return JSON.parse(localStorage.getItem(IA_KEY) || "null"); } catch { return null; } };
const enMarcha = new Map(); // sesión -> promesa: si la línea y la tarjeta piden a la vez, una sola petición
// sesión -> motivo del último fallo. Fuera del componente para que la línea del Resumen y la
// tarjeta lo vean aunque se monten después: antes el error quedaba tapado por la explicación
// guardada (a medias) y parecía que «Volver a pedir» no hacía nada.
const fallos = new Map();

export function usePorQueCierre({ c, ai, aiOn, guardada, onGuardar }) {
  const [iaLocal, setIa] = useState(leerIA);
  const [pidiendo, setPidiendo] = useState(false);
  const [, setVersion] = useState(0);
  const ia = guardada && (!iaLocal || guardada.sesion >= iaLocal.sesion) ? guardada : iaLocal;
  const iaHoy = ia && c && ia.sesion === c.sesion ? ia : null;
  const pedir = useCallback(async () => {
    if (!c?.paraIA?.length) return;
    const sesion = c.sesion;
    setPidiendo(true);
    fallos.delete(sesion);
    try {
      let p = enMarcha.get(sesion);
      if (!p) {
        p = aiExplicarInversiones(ai, { desde: sesion, hasta: sesion, items: c.paraIA }).finally(() => enMarcha.delete(sesion));
        enMarcha.set(sesion, p);
      }
      const r = await p;
      const v = { sesion, texto: r.texto, conWeb: r.conWeb };
      try { localStorage.setItem(IA_KEY, JSON.stringify(v)); } catch { /* sin espacio */ }
      setIa(v);
      onGuardar?.(v);
    } catch (e) {
      const msg = e?.message || String(e);
      fallos.set(sesion, msg);
      setIa({ sesion, error: msg });
      setVersion((n) => n + 1);
    }
    finally { setPidiendo(false); }
  }, [c?.sesion, c?.paraIA, ai, onGuardar]);
  // Por ref: `onGuardar` suele llegar nuevo en cada render y reiniciaría la espera sin fin.
  const pedirRef = useRef(pedir);
  pedirRef.current = pedir;
  // Solo los días notables, con la sesión cerrada (EE. UU. incluida) y una vez por sesión: si
  // falla, no se reintenta en bucle (queda el botón). Se espera un poco por si llega la copia del
  // servidor con la explicación que ya pidió otro dispositivo.
  useEffect(() => {
    // Una explicación guardada a medias (de antes del arreglo, o de un proveedor que corta sin
    // avisar) se vuelve a pedir sola, una vez por sesión.
    const corta = !!iaHoy?.texto && pareceCortada(iaHoy.texto);
    if (!c || !aiOn || !c.notable || c.enCurso || (iaHoy?.texto && !corta) || pidiendo || !c.paraIA?.length) return;
    const clave = corta ? IA_KEY + ":corta" : IA_KEY;
    let intentado = null;
    try { intentado = sessionStorage.getItem(clave); } catch { /* sin almacenamiento */ }
    if (intentado === c.sesion) return;
    const t = setTimeout(() => {
      try { sessionStorage.setItem(clave, c.sesion); } catch { /* sigue */ }
      pedirRef.current();
    }, 4000);
    return () => clearTimeout(t);
  }, [c?.sesion, c?.notable, c?.enCurso, aiOn, iaHoy?.texto]); // eslint-disable-line react-hooks/exhaustive-deps
  const fallo = c && !pidiendo ? fallos.get(c.sesion) || null : null;
  return { iaHoy, pidiendo, pedir, fallo };
}
