/* Bloqueo con Face ID / huella dentro de la app: el ajuste y la propuesta de activarlo.
   La parte que cifra está en ../boveda.js; la pantalla de bloqueo, en ./pantalla-bloqueo.jsx. */
import { useEffect, useState } from "react";
import { Fingerprint, Lock, ShieldCheck } from "lucide-react";
import { C } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { RECHAZO_KEY, activarBloqueo, bloquearYa, bloqueoActivo, bloqueoDisponible, confirmarBloqueo, quitarBloqueo } from "../boveda.js";

// «Ahora no» se respeta un mes; después se vuelve a proponer una vez.
const REPROPONER_MS = 30 * 86400000;

export function useBloqueoDisponible() {
  const [ok, setOk] = useState(null);
  useEffect(() => { let vivo = true; bloqueoDisponible().then((x) => { if (vivo) setOk(x); }); return () => { vivo = false; }; }, []);
  return ok;
}

// ¿Toca proponerlo al abrir? Solo con copia en el servidor (si se pierde la passkey, los datos
// vuelven de allí) y si no se dijo «Ahora no» hace poco.
export function tocaProponerBloqueo() {
  if (bloqueoActivo()) return false;
  try { const n = Number(localStorage.getItem(RECHAZO_KEY) || 0); return !n || Date.now() - n > REPROPONER_MS; } catch { return false; }
}

// Activar, en uno o dos toques: si el navegador pide otro para sacar la llave (Safari), el mismo
// botón pasa a «Confirmar».
function useActivar(conServidor, alAcabar) {
  const [estado, setEstado] = useState({ ocupado: false, error: "", paso2: false });
  const activar = async () => {
    const paso2 = estado.paso2;
    setEstado({ ocupado: true, error: "", paso2 });
    try { await (paso2 ? confirmarBloqueo() : activarBloqueo({ conServidor })); setEstado({ ocupado: false, error: "", paso2: false }); alAcabar?.(); }
    catch (e) {
      if (e.paso2) { setEstado({ ocupado: false, error: e.message, paso2: true }); return; }
      setEstado({ ocupado: false, error: e.message === "Cancelado." ? "Cancelado: no se ha cambiado nada." : (e.message || "No se ha podido activar."), paso2: paso2 && e.message === "Cancelado." });
    }
  };
  return [estado, activar];
}
const textoBoton = (e) => (e.ocupado ? "Activando…" : e.paso2 ? "Confirmar" : "Activar");

export function OfertaBloqueo({ conServidor, onCerrar }) {
  const [hecho, setHecho] = useState(false);
  const [estado, activar] = useActivar(conServidor, () => setHecho(true));
  const ahoraNo = () => { try { localStorage.setItem(RECHAZO_KEY, String(Date.now())); } catch { /* sigue */ } onCerrar(); };
  if (hecho) {
    return (
      <Modal title="Datos protegidos" onClose={onCerrar} footer={<Btn kind="primary" onClick={onCerrar} className="w-full justify-center">Hecho</Btn>}>
        <div className="space-y-2 text-sm text-slate-600">
          <p className="flex items-center gap-2 font-medium" style={{ color: C.income }}><ShieldCheck size={18} /> Bloqueo activado.</p>
          <p>Lo que la app guarda en este dispositivo ya está cifrado. Cada vez que la abras (o vuelvas tras 5 minutos fuera) te pedirá la cara, la huella o el PIN.</p>
          <p className="text-xs text-slate-500">Se puede quitar en Ajustes → Tus datos y sincronización.</p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Protege tus datos con Face ID o huella" onClose={ahoraNo}
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Btn onClick={ahoraNo} disabled={estado.ocupado} className="justify-center">Ahora no</Btn>
          <Btn kind="primary" onClick={activar} disabled={estado.ocupado} className="justify-center"><Fingerprint size={15} /> {textoBoton(estado)}</Btn>
        </div>
      )}>
      <div className="space-y-2 text-sm text-slate-600">
        <p>Tus movimientos, tu contraseña del servidor y todo lo demás que la app guarda en este dispositivo quedarán <strong>cifrados</strong>. Solo se abren con tu cara, tu huella o el PIN del dispositivo.</p>
        <p>Así, si alguien usa este dispositivo sin ti o un programa malicioso copia lo que guarda el navegador, no puede leer nada.</p>
        <p className="text-xs text-slate-500">Se crea una passkey llamada «Bloqueo de Mis Finanzas». Si algún día la pierdes, borras los datos de este dispositivo y entras con tu enlace de acceso: vuelven desde tu servidor.</p>
        {estado.error && <p role="alert" className="text-xs" style={{ color: C.warn }}>{estado.error}</p>}
      </div>
    </Modal>
  );
}

export function BloqueoAjustes({ conServidor }) {
  const disponible = useBloqueoDisponible();
  const [activo, setActivo] = useState(bloqueoActivo());
  const [estado, activar] = useActivar(conServidor, () => setActivo(true));
  if (!activo && disponible === null) return null;
  return (
    <section>
      <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Lock size={14} /> Bloqueo con Face ID o huella</h3>
      {activo ? (
        <>
          <p className="mt-1 text-sm text-slate-600">Activado: lo que la app guarda en este dispositivo está cifrado y se abre con tu cara, tu huella o el PIN. Se bloquea sola tras 5 minutos fuera.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn size="sm" onClick={() => bloquearYa()}><Lock size={13} /> Bloquear ahora</Btn>
            <Btn size="sm" kind="subtle" onClick={() => {
              if (window.confirm("Tus datos volverán a guardarse sin cifrar en este dispositivo.\n\n¿Quitar el bloqueo?")) quitarBloqueo();
            }}>Quitar el bloqueo</Btn>
          </div>
        </>
      ) : disponible ? (
        <>
          <p className="mt-1 text-sm text-slate-600">Cifra lo que la app guarda en este dispositivo; solo se abre con tu cara, tu huella o el PIN del dispositivo.</p>
          {!conServidor && <p className="mt-1 text-xs" style={{ color: C.warn }}>Sin copia en un servidor: si pierdes la passkey, lo de este dispositivo no se podrá recuperar.</p>}
          <Btn size="sm" kind="primary" className="mt-2" onClick={activar} disabled={estado.ocupado}><Fingerprint size={13} /> {textoBoton(estado)}</Btn>
          {estado.error && <p role="alert" className="mt-1 text-xs" style={{ color: C.warn }}>{estado.error}</p>}
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-500">Este navegador no lo permite (hace falta Face ID, huella o Windows Hello con passkeys). En un iPhone o Android recientes, sí.</p>
      )}
    </section>
  );
}
