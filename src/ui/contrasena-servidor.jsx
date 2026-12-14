import { C, b64u, recordarAcceso } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { CompartirAcceso } from "./portada.jsx";
import { Check, Copy, KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { useCredencialCompleta } from "../dispositivo.js";

/* La contraseña de tu servidor (PROXY_TOKEN) es la llave de todo: tus datos, tus bancos y tu IA.
   Aquí se ve si es fuerte y se cambia por una aleatoria sin perder nada: el servidor traslada tus
   datos de la antigua a la nueva (secreto PROXY_TOKEN_ANTERIOR). */

export const fuerza = (t) => {
  const s = String(t || "");
  const clases = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(s)).length;
  return { fuerte: s.length >= 32 || (s.length >= 20 && clases >= 3), largo: s.length };
};
const generar = () => b64u(crypto.getRandomValues(new Uint8Array(32))); // 43 caracteres, 256 bits

function Copiar({ texto, etiqueta }) {
  const [hecho, setHecho] = useState(false);
  return (
    <Btn size="sm" onClick={async () => { try { await navigator.clipboard.writeText(texto); setHecho(true); setTimeout(() => setHecho(false), 1500); } catch { /* sin permiso */ } }}>
      {hecho ? <Check size={13} /> : <Copy size={13} />} {hecho ? "Copiada" : etiqueta}
    </Btn>
  );
}

export function ContrasenaServidor({ workerUrl, token: credencial, rasgos, onGuardar }) {
  const [abierto, setAbierto] = useState(false);
  // Este dispositivo usa su propia llave: la contraseña se pide descifrada a tu servidor.
  const { valor: token, error, cargando } = useCredencialCompleta(workerUrl, credencial);
  const f = fuerza(token);
  if (!workerUrl || !credencial || cargando) return null;
  if (error) return <p role="alert" className="text-xs" style={{ color: C.warn }}>{error}</p>;
  return (
    <div className="rounded-xl border p-2.5" style={{ borderColor: f.fuerte ? C.line : C.warn, background: f.fuerte ? undefined : C.warnSoft }}>
      <div className="flex items-center gap-2 text-xs">
        {f.fuerte ? <Check size={14} style={{ color: C.income }} /> : <ShieldAlert size={14} style={{ color: C.warn }} />}
        <span className="min-w-0 flex-1" style={{ color: f.fuerte ? undefined : C.warn }}>
          {f.fuerte ? "Contraseña del servidor fuerte." : `Contraseña del servidor débil (${f.largo} caracteres): quien la adivine entra en tus datos y tus bancos.`}
        </span>
        <Btn size="sm" kind={f.fuerte ? "subtle" : "primary"} onClick={() => setAbierto(true)}><KeyRound size={13} /> {f.fuerte ? "Cambiar" : "Cambiarla"}</Btn>
      </div>
      {abierto && <CambiarContrasena workerUrl={workerUrl} actual={token} rasgos={rasgos} onGuardar={onGuardar} onClose={() => setAbierto(false)} />}
    </div>
  );
}

function CambiarContrasena({ workerUrl, actual, rasgos, onGuardar, onClose }) {
  const [nueva, setNueva] = useState(generar);
  const [estado, setEstado] = useState(null); // null | "probando" | { ok, text, aviso }
  const listo = estado && estado.ok;
  const sabe = !rasgos || rasgos.includes("cambio-contrasena");
  const comprobar = async () => {
    setEstado("probando");
    const base = workerUrl.replace(/\/+$/, "");
    try {
      const st = await fetch(base + "/store/status", { headers: { Authorization: "Bearer " + nueva } });
      const d = await st.json().catch(() => ({}));
      if (st.status === 401) { setEstado({ ok: false, text: "Tu servidor aún no acepta la nueva. ¿Has pulsado Deploy en Cloudflare? Tarda unos segundos: vuelve a probar." }); return; }
      if (!st.ok || d.rol !== "dueno") { setEstado({ ok: false, text: "El servidor respondió " + st.status + ". Revisa los pasos." }); return; }
      // La primera entrada con la nueva ya ha trasladado tus datos (si pusiste la anterior).
      const cp = await fetch(base + "/store", { headers: { Authorization: "Bearer " + nueva } });
      const copia = await cp.json().catch(() => ({}));
      onGuardar(nueva);
      recordarAcceso(base, nueva);
      setEstado({ ok: true, aviso: copia.empty ? "No veo tu copia con la nueva contraseña: ¿pusiste PROXY_TOKEN_ANTERIOR? Tus datos siguen en este dispositivo y se guardarán con la nueva, pero el historial de versiones anterior no se trasladará." : null });
    } catch (e) { setEstado({ ok: false, text: "No se pudo contactar con tu servidor: " + e.message }); }
  };
  return (
    <Modal title="Cambiar la contraseña del servidor" onClose={onClose}
      footer={listo ? <Btn kind="primary" onClick={onClose}>Hecho</Btn>
        : <div className="flex gap-2"><Btn kind="primary" onClick={comprobar} disabled={estado === "probando" || !sabe}>{estado === "probando" ? "Comprobando…" : "Ya está: comprobar y usar la nueva"}</Btn><Btn onClick={onClose}>Cancelar</Btn></div>}>
      {listo ? (
        <div className="space-y-3 text-sm text-slate-600">
          <p className="flex items-center gap-2 font-medium text-emerald-700"><Check size={16} /> Listo: este dispositivo ya usa la nueva y la antigua no abre nada.</p>
          {estado.aviso && <p className="rounded-lg p-2.5 text-xs" style={{ background: C.warnSoft, color: C.warn }}>{estado.aviso}</p>}
          <p><strong>Mándate tu enlace de acceso nuevo</strong>: el de antes ya no sirve. En tus otros dispositivos, entra con él.</p>
          <CompartirAcceso workerUrl={workerUrl} token={nueva} compacto />
          <p className="text-xs text-slate-500">Cuando todos tus dispositivos estén al día, puedes borrar el secreto PROXY_TOKEN_ANTERIOR en Cloudflare (no abre nada; solo sirve para el traslado).</p>
        </div>
      ) : (
        <div className="space-y-4 text-sm text-slate-600">
          {!sabe && <p className="rounded-lg p-2.5 text-xs" style={{ background: C.warnSoft, color: C.warn }}>Tu servidor aún no sabe trasladar tus datos a una contraseña nueva. Actualízalo primero (el aviso de «servidor desactualizado» en Ajustes explica cómo).</p>}
          <div>
            <p className="font-medium text-slate-800">1. Tu nueva contraseña</p>
            <p className="mt-1 break-all rounded-lg border px-2.5 py-2 font-mono text-xs" style={{ borderColor: C.line, background: C.surfaceAlt }}>{nueva}</p>
            <div className="mt-1.5 flex gap-2"><Copiar texto={nueva} etiqueta="Copiar" /><Btn size="sm" onClick={() => { setNueva(generar()); setEstado(null); }}><RefreshCw size={13} /> Otra</Btn></div>
            <p className="mt-1 text-[11px] text-slate-500">Aleatoria, de 43 caracteres: imposible de adivinar. No hace falta que la recuerdes; viaja en tu enlace de acceso.</p>
          </div>
          <div>
            <p className="font-medium text-slate-800">2. En Cloudflare</p>
            <p className="text-xs text-slate-500">dash.cloudflare.com → Workers y Pages → tu Worker → Settings → Variables and Secrets.</p>
            <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-xs">
              <li><strong>Add</strong> → tipo <em>Secret</em> → nombre <code>PROXY_TOKEN_ANTERIOR</code> → valor: tu contraseña actual. <span className="ml-1 inline-block align-middle"><Copiar texto={actual} etiqueta="Copiar la actual" /></span><span className="block text-slate-500">Sirve para que el servidor traslade tus datos a la nueva.</span></li>
              <li>En <code>PROXY_TOKEN</code> → <strong>Edit</strong> → pega la nueva → <strong>Deploy</strong>.</li>
            </ol>
          </div>
          <p className="font-medium text-slate-800">3. Vuelve aquí y pulsa «Comprobar».</p>
          {estado && !estado.ok && estado !== "probando" && <p className="text-sm text-rose-700">{estado.text}</p>}
        </div>
      )}
    </Modal>
  );
}
