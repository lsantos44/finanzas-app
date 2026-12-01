/* Copia cifrada de las personas invitadas.

   Quien instala el servidor invita a otra persona de casa a su propio espacio. Esa persona guarda
   allí su copia CIFRADA con una llave que se crea en su dispositivo y no sale de él (ni va al
   servidor ni la conoce quien la invitó). Su servidor solo ve bytes sin sentido, salvo lo mínimo
   que necesita para bajar sus movimientos con la app cerrada: qué sesión bancaria y qué cuenta.

   La llave viaja con ella en su enlace personal de acceso (cifrado a su vez con la clave que ella
   elige) y en el gestor de contraseñas. Si la pierde en todos lados, la copia del servidor no se
   puede leer: nadie tiene una llave de repuesto. Por eso la app insiste en que se mande el enlace.

   AES-GCM 256 con un IV nuevo en cada guardado; antes se comprime (gzip) porque las copias son
   JSON muy repetitivo y el cifrado + base64 las haría crecer un tercio. */

export const LLAVE_KEY = "finz:llave:v1";

const b64u = (bytes) => {
  const u = new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(t).length + 3) % 4)), (c) => c.charCodeAt(0));

export const esLlave = (l) => typeof l === "string" && /^[A-Za-z0-9_-]{43}$/.test(l);
export const nuevaLlave = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
export const leerLlave = () => { try { const l = localStorage.getItem(LLAVE_KEY); return esLlave(l) ? l : null; } catch { return null; } };
export const guardarLlave = (l) => { try { if (l) localStorage.setItem(LLAVE_KEY, l); else localStorage.removeItem(LLAVE_KEY); return true; } catch { return false; } };

/* La «credencial» de una invitada es su contraseña del servidor más su llave, en una sola cadena,
   para que el enlace personal y el gestor de contraseñas (que solo guardan usuario + contraseña)
   lleven las dos cosas. El separador no puede aparecer en una contraseña normal por accidente. */
const SEP = ".llave.";
export const juntarCredencial = (token, llave) => (llave ? `${token}${SEP}${llave}` : token);
export function separarCredencial(t) {
  const s = String(t || "");
  const i = s.lastIndexOf(SEP);
  if (i > 0 && esLlave(s.slice(i + SEP.length))) return { token: s.slice(0, i), llave: s.slice(i + SEP.length) };
  return { token: s, llave: null };
}

const importar = (llave) => crypto.subtle.importKey("raw", unb64u(llave), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

async function porStream(bytes, stream) {
  const r = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(r).arrayBuffer());
}
const comprimir = (b) => (typeof CompressionStream === "function" ? porStream(b, new CompressionStream("gzip")) : null);
const descomprimir = (b) => porStream(b, new DecompressionStream("gzip"));

// Lo mínimo del banco que el servidor necesita en claro para el cron.
export const bancoMinimo = (bank) => ({
  connections: ((bank && bank.connections) || []).filter((c) => c && c.sessionId)
    .map((c) => ({ sessionId: c.sessionId, accountUid: c.accountUid || "", aspsp: c.aspsp || "" })),
});

/* Devuelve el cuerpo listo para subir: todo cifrado salvo la marca de envío, el dispositivo (para
   detectar conflictos sin descifrar) y el banco mínimo. */
export async function envolver(cuerpo, llave) {
  const { envio, dispositivo, ...resto } = cuerpo;
  let datos = new TextEncoder().encode(JSON.stringify(resto));
  const z = await comprimir(datos).catch(() => null);
  if (z) datos = z;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importar(llave), datos);
  return {
    app: "finanzas-personales", cifrado: { v: 1, z: z ? 1 : 0, iv: b64u(iv), datos: b64u(c) },
    bank: bancoMinimo(cuerpo.bank), updatedAt: cuerpo.updatedAt, envio, dispositivo,
  };
}

export class ErrorLlave extends Error {
  constructor(tipo) {
    super(tipo === "falta"
      ? "Tu copia del servidor está cifrada y este dispositivo no tiene tu llave. Entra con tu enlace personal de acceso (el que te mandaste por email) para traerla."
      : "Tu copia del servidor está cifrada con otra llave. Entra con tu enlace personal de acceso más reciente.");
    this.tipo = tipo;
  }
}

// Copia del servidor → copia normal. Si no viene cifrada, se devuelve tal cual.
export async function desenvolver(payload, llave) {
  if (!payload || !payload.cifrado) return payload;
  if (!llave) throw new ErrorLlave("falta");
  const { iv, datos, z } = payload.cifrado;
  let plano;
  try { plano = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv) }, await importar(llave), unb64u(datos))); }
  catch { throw new ErrorLlave("otra"); }
  if (z) plano = await descomprimir(plano);
  return { ...JSON.parse(new TextDecoder().decode(plano)), envio: payload.envio, dispositivo: payload.dispositivo };
}
