/* Accesos a tu servidor: la llave propia de este dispositivo, el aviso cuando entra algo nuevo y
   la lista en Ajustes para retirar un dispositivo. La parte que habla con el servidor está en
   ../dispositivo.js. */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, KeyRound, MonitorSmartphone, ShieldAlert, X } from "lucide-react";
import { C, fmtCuando, loadBank, saveBank } from "../core.js";
import { Btn } from "./comunes.jsx";
import { accesosNuevos, darDeAlta, esLlaveDispositivo, leerAccesos, lugarDe, marcarVistos, retirarAcceso } from "../dispositivo.js";
import { borrarDatosLocales } from "../boveda.js";

const limpia = (u) => String(u || "").replace(/\/+$/, "");
const REVISAR_MS = 15 * 60000;

/* Este dispositivo cambia la contraseña por su propia llave en cuanto su servidor lo permite.
   onLlave(vieja, nueva): la app sustituye la contraseña allí donde estuviera copiada (la IA). */
export function useLlaveDispositivo({ activo, workerUrl, token, onLlave }) {
  const enCurso = useRef(false);
  useEffect(() => {
    if (!activo || !workerUrl || !token || esLlaveDispositivo(token) || enCurso.current) return;
    enCurso.current = true;
    (async () => {
      try {
        const v = await fetch(limpia(workerUrl) + "/version").then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!v?.rasgos?.includes("dispositivos")) return;
        const b = loadBank();
        if (b.workerUrl !== workerUrl || b.token !== token) return; // cambió mientras tanto
        const d = await darDeAlta(workerUrl, token);
        saveBank({ ...loadBank(), token: d.token });
        onLlave(token, d.token);
      } catch { /* se reintenta la próxima vez que se abra la app */ }
      finally { enCurso.current = false; }
    })();
  }, [activo, workerUrl, token]); // eslint-disable-line react-hooks/exhaustive-deps
}

/* Revisa los accesos al abrir, cada 15 minutos y al volver a la app. Si a este dispositivo lo han
   retirado desde otro, borra lo que tiene de la app (sus datos siguen en tu servidor). */
export function useAccesos({ activo, workerUrl, token }) {
  const [nuevos, setNuevos] = useState([]);
  const [caducado, setCaducado] = useState(false);
  const ultima = useRef(0);
  const revisar = useCallback(async () => {
    if (!activo || !workerUrl || !esLlaveDispositivo(token)) return;
    ultima.current = Date.now();
    const r = await leerAccesos(workerUrl, token).catch(() => null);
    if (!r) return;
    if (r.motivo === "retirado") {
      borrarDatosLocales();
      try { sessionStorage.setItem("finz:retirado", "1"); } catch { /* sigue */ }
      window.location.reload();
      return;
    }
    if (r.motivo === "caducado") { setCaducado(true); return; }
    if (r.accesos) setNuevos(accesosNuevos(r.accesos));
  }, [activo, workerUrl, token]);
  useEffect(() => {
    if (!activo || !esLlaveDispositivo(token)) return undefined;
    const t0 = setTimeout(revisar, 3000);
    const t = setInterval(revisar, REVISAR_MS);
    const vis = () => { if (document.visibilityState === "visible" && Date.now() - ultima.current > 5 * 60000) revisar(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(t0); clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [activo, token, revisar]);
  const visto = useCallback(() => { marcarVistos(nuevos); setNuevos([]); }, [nuevos]);
  return { nuevos, caducado, visto, revisar };
}

export const fueRetirado = () => { try { const x = sessionStorage.getItem("finz:retirado"); sessionStorage.removeItem("finz:retirado"); return !!x; } catch { return false; } };

export function AvisoAccesos({ nuevos, onSoyYo, onRevisar }) {
  if (!nuevos.length) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border p-3 text-sm" style={{ borderColor: C.warn, background: C.warnSoft, color: C.warn }}>
      <div className="flex items-start gap-2">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <strong>{nuevos.length === 1 ? "Nuevo acceso a tu servidor" : `${nuevos.length} accesos nuevos a tu servidor`}</strong>
          <ul className="mt-1 space-y-0.5">
            {nuevos.slice(0, 4).map((a) => (
              <li key={a.id}>{a.tipo === "dispositivo" ? "Dispositivo nuevo" : "Con tu contraseña"}: {a.nombre} · {lugarDe(a)} · {fmtCuando(a.creado)}</li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn size="sm" onClick={onSoyYo}>Soy yo</Btn>
            <Btn size="sm" kind="primary" onClick={onRevisar}>No lo reconozco</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AvisoCaducado({ onEntrar }) {
  return (
    <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <strong>La contraseña de tu servidor ha cambiado.</strong> Este dispositivo tiene que volver a entrar con la nueva (tus datos de aquí no se tocan).
        <div className="mt-2"><Btn size="sm" kind="primary" onClick={onEntrar}>Entrar con la nueva</Btn></div>
      </div>
    </div>
  );
}

/* Ajustes → Tus datos y sincronización → Accesos a tu servidor. */
export function AccesosAjustes({ workerUrl, token }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const cargar = useCallback(async () => {
    const r = await leerAccesos(workerUrl, token).catch((e) => ({ error: e.message }));
    if (r.accesos) { setLista(r.accesos); marcarVistos(r.accesos); setError(""); }
    else setError(r.error ? "No he podido leer los accesos (" + r.error + ")." : "Tu servidor no reconoce este dispositivo.");
  }, [workerUrl, token]);
  useEffect(() => { if (esLlaveDispositivo(token)) cargar(); }, [cargar, token]);
  if (!workerUrl || !token) return null;
  if (!esLlaveDispositivo(token)) {
    return (
      <section>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold"><MonitorSmartphone size={14} /> Accesos a tu servidor</h3>
        <p className="mt-1 text-sm text-slate-500">Cuando tu servidor esté al día, este dispositivo tendrá su propia llave y aquí verás quién entra y desde dónde.</p>
      </section>
    );
  }
  const retirar = async (a) => {
    const esteMismo = a.actual;
    const texto = a.tipo === "dispositivo"
      ? (esteMismo
        ? "Este dispositivo dejará de entrar en tu servidor y se borrará lo que tiene de la app (tus datos siguen en el servidor).\n\n¿Retirarlo?"
        : `«${a.nombre}» dejará de entrar en tu servidor. Si lo abre, se borrará lo que tenga de la app.\n\n¿Retirarlo?`)
      : `Se quita de la lista. Ojo: quien entró así tiene tu contraseña. Si no fuiste tú, cámbiala (más abajo, «Contraseña del servidor»).\n\n¿Quitarlo de la lista?`;
    if (!window.confirm(texto)) return;
    try {
      await retirarAcceso(workerUrl, token, a.id);
      if (esteMismo) { borrarDatosLocales(); window.location.reload(); return; }
      if (a.tipo === "dispositivo") setAviso(`«${a.nombre}» retirado. Si crees que alguien tiene tu contraseña del servidor, cámbiala también.`);
      cargar();
    } catch (e) { setError("No se ha podido: " + e.message); }
  };
  const activos = (lista || []).filter((a) => !a.revocado);
  const retirados = (lista || []).filter((a) => a.revocado);
  return (
    <section>
      <h3 className="flex items-center gap-1.5 text-sm font-semibold"><MonitorSmartphone size={14} /> Accesos a tu servidor</h3>
      <p className="mt-1 text-xs text-slate-500">Cada dispositivo entra con su propia llave. Si pierdes uno, retíralo aquí: deja de entrar y, si se abre, borra lo que tiene de la app. La contraseña del servidor solo sirve para añadir dispositivos, y cada alta te avisa en los demás.</p>
      {error && <p role="alert" className="mt-1 text-xs" style={{ color: C.warn }}>{error}</p>}
      {aviso && <p role="status" className="mt-1 flex items-start gap-1 text-xs" style={{ color: C.warn }}><KeyRound size={12} className="mt-0.5 shrink-0" />{aviso}</p>}
      {lista === null && !error && <p className="mt-1 text-xs text-slate-400">Cargando…</p>}
      <ul className="mt-2 divide-y rounded-xl border" style={{ borderColor: C.line }}>
        {activos.map((a) => (
          <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.nombre}{a.actual && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">este dispositivo</span>}</p>
              <p className="truncate text-xs text-slate-500">{a.tipo === "dispositivo" ? "Dispositivo" : "Con la contraseña"} · {lugarDe(a)} · último uso {fmtCuando(a.ultimo)}</p>
            </div>
            <button type="button" onClick={() => retirar(a)} aria-label={(a.tipo === "dispositivo" ? "Retirar " : "Quitar de la lista ") + a.nombre}
              className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              {a.tipo === "dispositivo" ? <span className="text-xs font-semibold">Retirar</span> : <X size={14} />}
            </button>
          </li>
        ))}
        {!activos.length && lista && <li className="px-3 py-2 text-xs text-slate-500">Nada todavía.</li>}
      </ul>
      {retirados.length > 0 && (
        <p className="mt-1 text-[11px] text-slate-400">Retirados: {retirados.map((a) => a.nombre).join(", ")}.</p>
      )}
    </section>
  );
}
