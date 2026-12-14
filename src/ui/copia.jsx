import { ACCESS_MIN, C, descifrarCopia } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { Lock, ShieldAlert } from "lucide-react";
import { useState } from "react";

/* Copia de seguridad cifrada. Un archivo con todos tus movimientos acaba en Descargas, en la nube,
   en un pendrive o adjunto en un correo: por defecto va cifrado con una clave tuya. Sin cifrar
   sigue siendo posible (para abrirlo en otro programa), pero avisando. */

const campo = "mt-1 w-full rounded-lg border px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
const sinAyudas = { autoCapitalize: "off", autoCorrect: "off", spellCheck: false };

export function ExportarCopia({ onExportar, onClose }) {
  const [pass, setPass] = useState("");
  const [repite, setRepite] = useState("");
  const [sinCifrar, setSinCifrar] = useState(false);
  const [estado, setEstado] = useState(null); // null | "cifrando" | { error }
  const corta = pass.length < ACCESS_MIN;
  const distinta = !corta && repite !== pass;
  const exportar = async (clave) => {
    setEstado("cifrando");
    try { await onExportar(clave); onClose(); } catch (e) { setEstado({ error: "No se pudo exportar la copia: " + e.message }); }
  };
  return (
    <Modal title="Exportar copia de seguridad" onClose={onClose}
      footer={sinCifrar
        ? <div className="flex flex-wrap gap-2"><Btn kind="danger" onClick={() => exportar(null)} disabled={estado === "cifrando"}>Exportar sin cifrar</Btn><Btn onClick={() => setSinCifrar(false)}>Mejor cifrada</Btn></div>
        : <div className="flex flex-wrap gap-2"><Btn kind="primary" onClick={() => exportar(pass)} disabled={corta || distinta || estado === "cifrando"}><Lock size={14} /> {estado === "cifrando" ? "Cifrando…" : "Exportar cifrada"}</Btn><Btn onClick={onClose}>Cancelar</Btn></div>}>
      {sinCifrar ? (
        <div className="space-y-2 text-sm text-slate-600">
          <p className="flex items-start gap-2 rounded-lg p-2.5 text-xs" style={{ background: C.warnSoft, color: C.warn }}>
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            <span>El archivo llevará todos tus movimientos, saldos y patrimonio <strong>legibles para cualquiera</strong> que lo abra: si se queda en Descargas, se sube a la nube o se adjunta a un correo, ahí estarán.</span>
          </p>
          <p className="text-xs text-slate-500">Úsalo solo si necesitas abrirlo con otro programa. Las claves de IA no van en la copia.</p>
        </div>
      ) : (
        <div className="space-y-3 text-sm text-slate-600">
          <p>La copia va cifrada: sin la clave no se puede leer, aunque el archivo acabe en la nube o en un correo. <strong>Si la olvidas, la copia no se puede abrir</strong>: guárdala en tu gestor de contraseñas.</p>
          <label className="block text-xs font-medium text-slate-600">Clave de la copia <span className="font-normal text-slate-400">(mínimo {ACCESS_MIN} caracteres)</span>
            <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" {...sinAyudas}
              placeholder="Una frase que recuerdes" className={campo} style={{ borderColor: C.line }} />
          </label>
          <label className="block text-xs font-medium text-slate-600">Repítela
            <input type="password" value={repite} onChange={(e) => setRepite(e.target.value)} autoComplete="new-password" {...sinAyudas}
              onKeyDown={(e) => { if (e.key === "Enter" && !corta && !distinta) exportar(pass); }}
              className={campo} style={{ borderColor: distinta && repite ? C.warn : C.line }} />
          </label>
          {distinta && repite && <p className="text-xs" style={{ color: C.warn }}>No coinciden.</p>}
          {estado?.error && <p role="alert" className="text-xs text-rose-700">{estado.error}</p>}
          <button type="button" className="text-xs text-slate-500 underline" onClick={() => setSinCifrar(true)}>Exportar sin cifrar…</button>
        </div>
      )}
    </Modal>
  );
}

// Pide la clave de una copia cifrada. Resuelve con el JSON descifrado, o null si cancelas.
export function AbrirCopia({ cifrado, onListo }) {
  const [pass, setPass] = useState("");
  const [estado, setEstado] = useState(null); // null | "abriendo" | "mal"
  const abrir = async () => {
    if (!pass) return;
    setEstado("abriendo");
    try { onListo(await descifrarCopia(cifrado, pass)); } catch { setEstado("mal"); }
  };
  return (
    <Modal title="Copia cifrada" onClose={() => onListo(null)}
      footer={<div className="flex gap-2"><Btn kind="primary" onClick={abrir} disabled={!pass || estado === "abriendo"}>{estado === "abriendo" ? "Abriendo…" : "Abrir copia"}</Btn><Btn onClick={() => onListo(null)}>Cancelar</Btn></div>}>
      <div className="space-y-3 text-sm text-slate-600">
        <p>Esta copia está cifrada. Escribe la clave que elegiste al exportarla.</p>
        <label className="block text-xs font-medium text-slate-600">Clave de la copia
          <input type="password" value={pass} autoFocus onChange={(e) => { setPass(e.target.value); setEstado(null); }} autoComplete="current-password" {...sinAyudas}
            onKeyDown={(e) => { if (e.key === "Enter") abrir(); }} className={campo} style={{ borderColor: estado === "mal" ? C.warn : C.line }} />
        </label>
        {estado === "mal" && <p role="alert" className="text-xs" style={{ color: C.warn }}>Esa no es la clave de esta copia.</p>}
      </div>
    </Modal>
  );
}
