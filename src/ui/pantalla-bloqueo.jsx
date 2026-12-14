/* Pantalla de bloqueo. Se pinta ANTES de cargar la app: no puede usar nada que lea el
   almacenamiento (core.js lo lee al cargarse), así que va con lo mínimo y sus propios colores. */
import { useState } from "react";
import { Fingerprint, Loader2, Lock } from "lucide-react";
import { borrarEsteDispositivo, desbloquear, leerConfig } from "../boveda.js";

const oscuro = (() => {
  try {
    const t = localStorage.getItem("finz:theme:v1");
    if (t === "light" || t === "dark") return t === "dark";
    return !!window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
  } catch { return false; }
})();
const P = oscuro
  ? { fondo: "#0b1220", tarjeta: "#111a2e", texto: "#e2e8f0", suave: "#94a3b8", linea: "#22304d", boton: "#e2e8f0", botonTexto: "#0b1220", aviso: "#fbbf24", peligro: "#f87171" }
  : { fondo: "#f5f6f8", tarjeta: "#ffffff", texto: "#0f172a", suave: "#64748b", linea: "#e2e8f0", boton: "#0f172a", botonTexto: "#ffffff", aviso: "#b45309", peligro: "#b91c1c" };

export default function PantallaBloqueo({ onAbierta }) {
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState("");
  const [ayuda, setAyuda] = useState(false);
  const conServidor = !!leerConfig()?.conServidor;
  const abrir = async () => {
    setAbriendo(true); setError("");
    try { await desbloquear(); onAbierta(); }
    catch (e) { setError(e.message === "Cancelado." ? "No se ha abierto: se canceló o este dispositivo no tiene la passkey. Pulsa «Desbloquear» para intentarlo otra vez." : e.message || "No se ha podido desbloquear."); setAbriendo(false); }
  };
  const borrar = () => {
    const texto = conServidor
      ? "Se borrarán los datos de este dispositivo. Después entra con tu enlace de acceso: tus datos vuelven desde tu servidor.\n\n¿Borrar este dispositivo?"
      : "Este dispositivo no tenía copia en un servidor: lo que hay aquí se perderá para siempre.\n\n¿Borrar este dispositivo?";
    if (window.confirm(texto)) borrarEsteDispositivo();
  };
  return (
    <main style={{ minHeight: "100dvh", background: P.fondo, color: P.texto, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "100%", maxWidth: 380, background: P.tarjeta, border: `1px solid ${P.linea}`, borderRadius: 20, padding: 24, textAlign: "center" }}>
        <div style={{ margin: "0 auto 12px", width: 48, height: 48, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", background: P.fondo }}>
          <Lock size={22} aria-hidden="true" />
        </div>
        <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Mis Finanzas está bloqueada</h1>
        <p style={{ margin: "6px 0 18px", fontSize: 14, color: P.suave }}>Tus datos están cifrados en este dispositivo. Ábrelos con Face ID, tu huella o el PIN del dispositivo.</p>
        <button type="button" onClick={abrir} disabled={abriendo} autoFocus
          style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px 16px", border: 0, borderRadius: 12, background: P.boton, color: P.botonTexto, fontSize: 15, fontWeight: 600, opacity: abriendo ? 0.7 : 1, cursor: "pointer" }}>
          {abriendo ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Fingerprint size={18} aria-hidden="true" />}
          {abriendo ? "Abriendo…" : "Desbloquear"}
        </button>
        {error && <p role="alert" style={{ margin: "12px 0 0", fontSize: 13, color: P.aviso }}>{error}</p>}
        <button type="button" onClick={() => setAyuda((x) => !x)} style={{ marginTop: 16, background: "none", border: 0, color: P.suave, fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>
          ¿No puedes desbloquear?
        </button>
        {ayuda && (
          <div style={{ marginTop: 10, textAlign: "left", fontSize: 13, color: P.suave }}>
            <p style={{ margin: "0 0 8px" }}>La llave está en una passkey llamada «Bloqueo de Mis Finanzas», guardada en tu gestor de contraseñas (iCloud, Google…). Si la has borrado o has cambiado de dispositivo, los datos de aquí no se pueden abrir.</p>
            <p style={{ margin: "0 0 10px" }}>{conServidor
              ? "No pasa nada: borra este dispositivo y vuelve a entrar con tu enlace de acceso. Tus datos vuelven desde tu servidor."
              : "Este dispositivo no tenía copia en un servidor: si lo borras, lo que hay aquí se pierde."}</p>
            <button type="button" onClick={borrar} style={{ background: "none", border: `1px solid ${P.peligro}`, color: P.peligro, borderRadius: 10, padding: "8px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              Borrar este dispositivo
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
