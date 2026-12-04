import { C } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { Check, ChevronLeft, ClipboardPaste, Loader2, Lock, Search } from "lucide-react";
import { parseInvitacion } from "../enlaces.js";
import { useEffect, useMemo, useState } from "react";

/* Conectar un banco cuando el servidor ya está listo (lo normal: quien lo instaló ya lo hizo, o
   te han invitado). Tres pasos y nada técnico: cuál es tu banco → qué va a pasar → ir. Al volver,
   «BancoConectado» elige las cuentas y baja los movimientos. El asistente largo queda para montar
   el servidor. */

// Los más habituales en España, para no tener que buscar (se enseñan solo si están en la lista).
const HABITUALES = ["Santander", "BBVA", "CaixaBank", "ING", "Banco Sabadell", "Bankinter", "Openbank", "Unicaja", "Kutxabank", "ABANCA", "Ibercaja", "Cajamar", "Revolut", "N26", "Imagin"];
// Algunos bancos «españoles» están dados de alta en su país de origen (Revolut en Lituania).
const PAISES = [["ES", "España"], ["LT", "Lituania (Revolut)"], ["PT", "Portugal"], ["FR", "Francia"], ["DE", "Alemania (N26…)"], ["IT", "Italia"], ["NL", "Países Bajos"], ["BE", "Bélgica"], ["IE", "Irlanda"], ["LU", "Luxemburgo (PayPal)"], ["AT", "Austria"], ["FI", "Finlandia"]];
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function ConectarBanco({ pedir, onIr, onClose, invitada, yaConectados = [] }) {
  const [bancos, setBancos] = useState(null); // null = cargando
  const [error, setError] = useState(null);
  const [q, setQ] = useState("");
  const [banco, setBanco] = useState(null);
  const [ficha, setFicha] = useState(null);
  const [psu, setPsu] = useState("personal");
  const [pais, setPais] = useState("ES");
  useEffect(() => {
    let vivo = true;
    setBancos(null); setError(null);
    pedir(`/bank/aspsps?country=${pais}`).then((d) => {
      const list = Array.isArray(d) ? d : d.aspsps || [];
      if (vivo) setBancos([...new Set(list.map((a) => a.name).filter(Boolean))].sort((x, y) => x.localeCompare(y, "es")));
    }).catch((e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [pedir, pais]);
  const elegir = (b) => {
    setBanco(b); setFicha(null); setPsu("personal");
    pedir(`/bank/aspsp?name=${encodeURIComponent(b)}&country=${pais}`).then((f) => {
      setFicha(f);
      const tipos = Array.isArray(f?.psu_types) ? f.psu_types : [];
      if (tipos.length === 1) setPsu(tipos[0]);
    }).catch(() => setFicha({}));
  };
  const habituales = useMemo(() => (bancos || []).filter((b) => HABITUALES.some((h) => norm(b) === norm(h) || norm(b).startsWith(norm(h) + " "))).slice(0, 12), [bancos]);
  const filtrados = useMemo(() => (q.trim() ? (bancos || []).filter((b) => norm(b).includes(norm(q.trim()))).slice(0, 30) : []), [bancos, q]);
  const ambos = Array.isArray(ficha?.psu_types) && ficha.psu_types.includes("personal") && ficha.psu_types.includes("business");
  const chip = "rounded-full border px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

  if (banco) {
    return (
      <Modal title={`Conectar ${banco}`} onClose={onClose}
        footer={<div className="flex w-full items-center justify-between gap-2">
          <Btn onClick={() => setBanco(null)}><ChevronLeft size={14} /> Otro banco</Btn>
          <Btn kind="primary" onClick={() => onIr(banco, pais, psu)} disabled={!ficha}>{ficha ? `Ir a ${banco}` : "Un momento…"}</Btn>
        </div>}>
        <div className="space-y-4 text-sm text-slate-600">
          <ol className="space-y-3">
            {[
              [`Te llevamos a ${banco}`, "Su web o su app, la de siempre."],
              ["Entra como siempre y acepta", "Das permiso para leer tus movimientos y tu saldo. Solo leer: nadie puede mover tu dinero. Dura hasta 6 meses, según el banco; antes de que caduque, la app te avisa."],
              ["Vuelves a la app", "Eliges qué cuentas seguir y tus movimientos empiezan a llegar. A partir de ahí entran solos cada pocas horas."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: C.accent }}>{i + 1}</span>
                <span><span className="block font-medium text-slate-800">{t}</span><span className="text-xs text-slate-500">{d}</span></span>
              </li>
            ))}
          </ol>
          {ambos && (
            <div>
              <p className="text-xs font-medium text-slate-600">¿De quién son las cuentas?</p>
              <div className="mt-1.5 flex gap-2" role="group" aria-label="Tipo de cuenta">
                {[["personal", "Mías (particular)"], ["business", "De una empresa"]].map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={psu === v} onClick={() => setPsu(v)} className={chip}
                    style={psu === v ? { borderColor: C.accent, background: C.accentSoft, color: C.accent } : { borderColor: C.line }}>{l}</button>
                ))}
              </div>
            </div>
          )}
          <p className="flex items-start gap-2 rounded-xl p-3 text-xs" style={{ background: C.surfaceAlt }}>
            <Lock size={14} className="mt-0.5 shrink-0" style={{ color: C.accent }} />
            <span>Tus claves del banco no pasan por la app: las escribes en {banco}. La conexión la hace Enable Banking, un proveedor autorizado en la UE para leer cuentas (PSD2).</span>
          </p>
          <p className="text-xs text-slate-500">En el iPhone, si el banco te abre su app para confirmar, al terminar vuelve a esta app (no a Safari).</p>
          {invitada && (
            <p className="rounded-xl p-3 text-xs" style={{ background: C.warnSoft, color: C.warn }}>
              Si al volver no llegan movimientos, pide a quien te invitó que vincule tus cuentas una vez en su panel de Enable Banking (es un permiso que su cuenta exige para cada persona).
            </p>
          )}
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Conectar tu banco" subtitle="¿Cuál es tu banco?" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex gap-2">
        <label className="relative block min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca tu banco" aria-label="Buscar banco" autoCapitalize="off" autoCorrect="off"
            className="w-full rounded-xl border py-2.5 pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ borderColor: C.line }} />
        </label>
        <select value={pais} onChange={(e) => { setPais(e.target.value); setQ(""); }} aria-label="País del banco"
          className="w-24 shrink-0 rounded-xl border bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ borderColor: C.line }}>
          {PAISES.map(([v, l]) => <option key={v} value={v}>{v === "ES" ? "🇪🇸 España" : l}</option>)}
        </select>
        </div>
        {error && <p className="text-sm text-rose-700">No he podido traer la lista de bancos: {error}. Inténtalo en un rato.</p>}
        {!bancos && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" /> Cargando bancos…</p>}
        {q.trim() ? (
          <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border" style={{ borderColor: C.line }}>
            {filtrados.length === 0 && bancos && <li className="px-3 py-3 text-sm text-slate-500">No encuentro «{q}». Prueba con otro nombre (por ejemplo, el de su grupo).</li>}
            {filtrados.map((b) => (
              <li key={b}><button type="button" onClick={() => elegir(b)} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                {b}{yaConectados.includes(b) && <span className="text-[11px] text-emerald-700"><Check size={12} className="inline" /> ya conectado</span>}
              </button></li>
            ))}
          </ul>
        ) : habituales.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs text-slate-500">Los más habituales</p>
            <div className="flex flex-wrap gap-2">
              {habituales.map((b) => (
                <button key={b} type="button" onClick={() => elegir(b)} className={chip} style={{ borderColor: C.line }}>
                  {b}{yaConectados.includes(b) && <Check size={12} className="ml-1 inline text-emerald-600" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* Al volver del banco: qué cuentas seguir (si hay varias) y cómo va la descarga. El botón para
   salir solo aparece cuando ha terminado, y si no ha llegado nada lo dice y deja reintentar: antes
   «Ver mis movimientos» se podía pulsar mientras aún se comprobaban las cuentas, o con un error,
   y te dejaba en la portada vacía sin saber por qué. */
export function BancoConectado({ banco, cuentas, eligiendo, ocupado, msg, hayMovimientos = true, onElegir, onReintentar, onClose }) {
  const [sel, setSel] = useState("");
  const fallo = !ocupado && !eligiendo && msg?.kind === "err";
  const footer = eligiendo
    ? <Btn kind="primary" onClick={() => onElegir(sel)}>Seguir {sel ? "esta cuenta" : "todas"}</Btn>
    : ocupado
      ? <Btn kind="primary" disabled><Loader2 size={14} className="animate-spin" /> Un momento…</Btn>
      : fallo
        ? <div className="flex gap-2">{onReintentar && <Btn kind="primary" onClick={onReintentar}>Reintentar</Btn>}<Btn onClick={onClose}>Cerrar</Btn></div>
        : <Btn kind="primary" onClick={onClose}>{hayMovimientos ? "Ver mis movimientos" : "Cerrar"}</Btn>;
  return (
    <Modal title={`${banco || "Tu banco"} conectado`} onClose={ocupado ? undefined : onClose} footer={footer}>
      <div className="space-y-3 text-sm text-slate-600">
        <p className="flex items-center gap-2 font-medium text-emerald-700"><Check size={16} /> Permiso dado. Ya no tienes que volver al banco.</p>
        {eligiendo ? (
          <>
            <p>Tienes {cuentas.length} cuentas. ¿Cuáles quieres seguir?</p>
            <div className="space-y-1.5" role="radiogroup" aria-label="Cuentas">
              {[{ uid: "", name: "Todas las cuentas" }, ...cuentas].map((a) => (
                <label key={a.uid || "todas"} className="flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: sel === a.uid ? C.accent : C.line, background: sel === a.uid ? C.accentSoft : undefined }}>
                  <input type="radio" name="cuenta" className="accent-blue-600" checked={sel === a.uid} onChange={() => setSel(a.uid)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-800">{a.name || a.iban || "Cuenta"}</span>
                    {a.iban && <span className="block text-[11px] text-slate-500">…{a.iban.replace(/\s/g, "").slice(-8)}{a.type ? ` · ${a.type}` : ""}</span>}
                  </span>
                </label>
              ))}
            </div>
          </>
        ) : fallo ? (
          <p className="rounded-xl p-3 text-sm" style={{ background: C.warnSoft, color: C.warn }}>{msg.text}</p>
        ) : (
          <p className="flex items-center gap-2">{ocupado && <Loader2 size={15} className="animate-spin" />}{msg?.text || (ocupado ? "Comprobando tus cuentas…" : "Listo.")}</p>
        )}
        {ocupado && <p className="text-xs text-slate-500">La primera vez se bajan hasta dos años de movimientos: puede tardar un minuto. No cierres la app.</p>}
      </div>
    </Modal>
  );
}

/* «Conectar tu banco» sin servidor. Casi siempre es alguien de casa a quien han invitado y cuya
   app instalada (iPhone) no pudo abrir el enlace: antes le salía el asistente de Cloudflare, que
   no le toca. Ahora lo primero es pegar la invitación; montar un servidor propio queda aparte. */
export function SinServidor({ onInvitacion, onMontar, onClose }) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState(null);
  const probar = (v) => {
    setTexto(v); setError(null);
    const inv = parseInvitacion(v);
    if (inv) onInvitacion(inv);
    else if (v.trim().length > 20) setError("Eso no parece una invitación. Pide a quien te invitó que te mande una nueva (Ajustes → Personas de casa).");
  };
  const pegar = async () => {
    try { probar(await navigator.clipboard.readText()); }
    catch { setError("No he podido leer lo copiado. Mantén pulsado el recuadro y elige «Pegar»."); }
  };
  return (
    <Modal title="Conectar tu banco" onClose={onClose}>
      <div className="space-y-4 text-sm text-slate-600">
        <div className="rounded-xl border p-3" style={{ borderColor: C.accent, background: C.accentSoft }}>
          <p className="font-medium text-slate-800">¿Te ha invitado alguien de casa?</p>
          <p className="mt-0.5 text-xs">Copia el mensaje de la invitación (en WhatsApp: mantén pulsado → Copiar) y pégalo aquí.</p>
          <Btn kind="primary" className="mt-2 w-full justify-center" onClick={pegar}><ClipboardPaste size={15} /> Pegar la invitación</Btn>
          <textarea value={texto} onChange={(e) => probar(e.target.value)} rows={2} aria-label="Invitación"
            placeholder="…o pégala aquí a mano" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            className="mt-2 w-full rounded-lg border bg-white px-2.5 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ borderColor: C.line }} />
          {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
        </div>
        <button type="button" onClick={onMontar} className="text-xs text-slate-500 underline">No, quiero montar mi propio servidor (avanzado, con Cloudflare)</button>
      </div>
    </Modal>
  );
}
