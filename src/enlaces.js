/* Lectores de los enlaces que pueden llegar al abrir la app (#invitacion=, #activo=). Van en la
   carga inicial; las ventanas que los enseñan se cargan solo cuando hace falta. */
const INVITA_KEY = "invitacion";
const b64u = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (t) => decodeURIComponent(escape(atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4))));

export const enlaceInvitacion = (u, t, nombre) => `${window.location.origin}/#${INVITA_KEY}=${b64u(JSON.stringify({ v: 1, u, t, n: nombre }))}`;
export function parseInvitacion(text) {
  try {
    const m = String(text || "").match(new RegExp(INVITA_KEY + "=([A-Za-z0-9_-]+)"));
    if (!m) return null;
    const j = JSON.parse(unb64u(m[1]));
    const u = String(j.u || "").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(u) || !j.t) return null;
    return { u, t: String(j.t), n: String(j.n || "").slice(0, 40) };
  } catch { return null; }
}
export const LLEGA_CON_INVITACION = typeof window !== "undefined" && new RegExp(INVITA_KEY + "=").test(window.location.hash);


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

