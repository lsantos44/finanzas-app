import React from "react";
import { recoverBackupFromStore } from "../core.js";

/* Si una pantalla falla al dibujarse: tus datos siguen ahí; se ofrece descargarlos y recargar. */
export class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { try { console.error("Fallo de render capturado:", error, info); } catch { /* noop */ } }
  downloadBackup = () => {
    try {
      const blob = new Blob([JSON.stringify(recoverBackupFromStore(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `finanzas-copia-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { /* si ni esto funciona, quedan los snapshots */ }
  };
  render() {
    if (!this.state.error) return this.props.children;
    const wrap = { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px", background: "#0f172a", color: "#e2e8f0", fontFamily: "system-ui, sans-serif" };
    const card = { maxWidth: "440px", width: "100%", background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "24px" };
    const btn = { display: "block", width: "100%", padding: "12px 16px", borderRadius: "10px", border: "none", fontSize: "15px", fontWeight: 600, cursor: "pointer", marginTop: "10px" };
    return (
      <div style={wrap}>
        <div style={card}>
          <h1 style={{ fontSize: "18px", fontWeight: 700, margin: "0 0 8px" }}>Algo ha fallado al mostrar la app</h1>
          <p style={{ fontSize: "14px", lineHeight: 1.5, color: "#94a3b8", margin: "0 0 4px" }}>
            Tranquilo: <strong style={{ color: "#e2e8f0" }}>tus datos siguen guardados</strong>, solo ha fallado la pantalla.
            Descarga una copia por seguridad y recarga.
          </p>
          <button style={{ ...btn, background: "#22c55e", color: "#052e16" }} onClick={this.downloadBackup}>Descargar copia de seguridad</button>
          <button style={{ ...btn, background: "#334155", color: "#e2e8f0" }} onClick={() => window.location.reload()}>Recargar la app</button>
          <p style={{ fontSize: "11px", color: "#64748b", margin: "14px 0 0", wordBreak: "break-word" }}>{String(this.state.error?.message || this.state.error)}</p>
        </div>
      </div>
    );
  }
}

