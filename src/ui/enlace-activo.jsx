import { C, fmtE0, stripAccents, tipoActivo, tnum } from "../core.js";
import { Btn, Modal } from "./comunes.jsx";
import { useState } from "react";

/* Datos de un activo en un enlace (#activo=…): valoración, compra e hipoteca, para rellenar la
   ficha con un toque en vez de teclear (por ejemplo, desde lo que alguien te ha preparado). Nunca
   se aplica solo: se enseña qué va a cambiar y en qué activo, y decides tú. Va en el fragmento
   (#), que el navegador no envía a ningún servidor. */

const CLAVE = "activo";
const num = (v) => (typeof v === "number" && isFinite(v) && v >= 0 ? v : undefined);
const dia = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? s : undefined);
const mes = (s) => (/^\d{4}-\d{2}$/.test(String(s || "")) ? s : undefined);

export function parseEnlaceActivo(texto) {
  try {
    const m = String(texto || "").match(new RegExp(CLAVE + "=([A-Za-z0-9_-]+)"));
    if (!m) return null;
    const t = m[1];
    const j = JSON.parse(decodeURIComponent(escape(atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)))));
    const out = { nombre: String(j.nombre || "").slice(0, 60) };
    if (j.apodo) out.detalle = String(j.apodo).slice(0, 60);
    if (num(j.valor)) { out.value = num(j.valor); out.valorFecha = dia(j.valorFecha) || new Date().toISOString().slice(0, 10); }
    if (j.compra && num(j.compra.precio)) out.compra = { precio: num(j.compra.precio), ...(num(j.compra.gastos) ? { gastos: num(j.compra.gastos) } : {}), ...(mes(j.compra.fecha) ? { fecha: mes(j.compra.fecha) } : {}) };
    const p = j.prestamo;
    if (p && num(p.capital) && num(p.cuota) && num(p.plazo)) {
      out.prestamo = { capital: num(p.capital), cuota: num(p.cuota), plazo: Math.round(num(p.plazo)), pagadas: Math.round(num(p.pagadas) || 0), ref: dia(p.ref) || new Date().toISOString().slice(0, 10),
        ...(num(p.tin) ? { tin: num(p.tin) } : {}), ...(num(p.pendiente) ? { pendiente: num(p.pendiente) } : {}) };
    }
    return out.value || out.compra || out.prestamo ? out : null;
  } catch { return null; }
}
export const LLEGA_CON_ACTIVO = typeof window !== "undefined" && new RegExp(CLAVE + "=").test(window.location.hash);

const norm = (s) => stripAccents(String(s || "").toLowerCase()).trim();
function elegirDestino(assets, nombre) {
  const n = norm(nombre);
  return (n && assets.find((a) => norm(a.name) === n || norm(a.name).includes(n) || n.includes(norm(a.name))))
    || (assets.filter((a) => tipoActivo(a) === "inmueble").length === 1 ? assets.find((a) => tipoActivo(a) === "inmueble") : null);
}

export function ConfirmarDatosActivo({ datos, assets, onAplicar, onClose }) {
  const [destino, setDestino] = useState(() => elegirDestino(assets, datos.nombre)?.id || "nuevo");
  const actual = assets.find((a) => a.id === destino);
  const filas = [];
  if (datos.detalle) filas.push(["Apodo o dirección", datos.detalle, actual ? `se verá como «${actual.name} (${datos.detalle})»` : null]);
  if (datos.value) filas.push(["Valoración", fmtE0(datos.value), actual?.value ? `ahora ${fmtE0(actual.value)}` : null]);
  if (datos.compra) filas.push(["Compra", `${fmtE0(datos.compra.precio)}${datos.compra.gastos ? ` + ${fmtE0(datos.compra.gastos)} de impuestos y gastos` : ""}`, null]);
  if (datos.prestamo) {
    const p = datos.prestamo;
    filas.push(["Hipoteca", `${fmtE0(p.capital)} · ${fmtE0(p.cuota)}/mes · ${p.pagadas} de ${p.plazo} cuotas${p.tin ? ` · ${p.tin.toLocaleString("es-ES")} % fijo` : ""}`, actual?.prestamo ? "sustituye la que hay" : null]);
  }
  return (
    <Modal title="Datos para un activo" onClose={onClose}
      footer={<div className="flex gap-2"><Btn kind="primary" onClick={() => onAplicar(destino === "nuevo" ? null : destino, datos)}>Aplicar</Btn><Btn onClick={onClose}>Cancelar</Btn></div>}>
      <div className="space-y-3 text-sm text-slate-600">
        <p>Este enlace trae datos para {datos.nombre ? <strong>{datos.nombre}</strong> : "un activo"}. Revisa que son los tuyos antes de aplicarlos; lo demás de la ficha no se toca.</p>
        <label className="block text-xs font-medium text-slate-600">¿En qué activo?
          <select value={destino} onChange={(e) => setDestino(e.target.value)} className="mt-1 block w-full rounded-lg border bg-white px-2 py-1.5 text-sm" style={{ borderColor: C.line }}>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
            <option value="nuevo">➕ Crear «{datos.nombre || "Nuevo activo"}»</option>
          </select>
        </label>
        <dl className="divide-y rounded-xl border" style={{ borderColor: C.line }}>
          {filas.map(([k, v, nota]) => (
            <div key={k} className="px-3 py-2" style={tnum}>
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{k}</dt>
              <dd className="text-sm text-slate-800">{v}{nota && <span className="block text-[11px] text-slate-500">{nota}</span>}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
