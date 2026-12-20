/* Bloqueo con Face ID, huella o el PIN del dispositivo: lo que la app guarda en el navegador queda
   CIFRADO mientras está cerrada.

   Cómo funciona:
   - Al activarlo se crea una passkey de este dispositivo. Con la extensión PRF de WebAuthn, el
     propio dispositivo (su chip seguro, tras tu cara o tu huella) devuelve siempre el mismo
     secreto de 32 bytes para esa passkey. Ese secreto no se guarda en ningún sitio.
   - De él sale la llave que envuelve la llave de los datos (AES-GCM 256). En el navegador solo
     quedan bytes cifrados: quien copie el navegador o use el ordenador sin ti no lee nada.
   - Al abrir la app se pide la cara o la huella, se descifra todo a memoria y la app trabaja
     como siempre: se sustituye `localStorage` por uno en memoria que se vuelve a cifrar y guardar
     a cada cambio. Ningún dato vuelve a escribirse en claro.
   - Tras 5 minutos en segundo plano la app se vuelve a bloquear.

   Si la passkey se pierde (móvil nuevo, se borró), los datos de ESTE dispositivo no se pueden
   abrir: se borran y se vuelve a entrar con el enlace de acceso, que trae la copia del servidor.
   Por eso solo se ofrece de entrada a quien tiene copia en su servidor. */

const CONFIG_KEY = "finz:bloqueo:v1";
const BOVEDA_KEY = "finz:boveda:v1";
export const RECHAZO_KEY = "finz:bloqueo-no"; // «Ahora no» (fecha), para no insistir
const SIN_PRF_KEY = "finz:bloqueo-sin-prf"; // este dispositivo no da el secreto: no se ofrece más
// Lo único que queda en claro: lo que hace falta ANTES de desbloquear y no dice nada de ti.
const PLANOS = new Set([CONFIG_KEY, BOVEDA_KEY, RECHAZO_KEY, SIN_PRF_KEY, "finz:theme:v1"]);
// El navegador deja unos 5 millones de caracteres. Se imita su límite sobre los datos sin cifrar
// para que la app siga podando sus copias de seguridad igual que ahora (la bóveda, comprimida,
// ocupa bastante menos).
const LIMITE = 4900000;
export const INACTIVO_MS = 5 * 60000;

const real = (() => { try { return window.localStorage; } catch { return null; } })();
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (bytes) => {
  const u = new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(t).length + 3) % 4)), (c) => c.charCodeAt(0));

async function porStream(bytes, stream) {
  const r = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(r).arrayBuffer());
}
const hayGzip = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

async function cifrarBytes(llave, bytes) {
  const iv = rnd(12);
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, llave, bytes);
  return { iv: b64u(iv), c: b64u(c) };
}
async function descifrarBytes(llave, { iv, c }) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv) }, llave, unb64u(c)));
}
async function cifrarTexto(llave, texto) {
  const z = hayGzip();
  const bytes = z ? await porStream(enc.encode(texto), new CompressionStream("gzip")) : enc.encode(texto);
  return JSON.stringify({ v: 1, z: z ? 1 : 0, ...(await cifrarBytes(llave, bytes)) });
}
async function descifrarTexto(llave, blob) {
  const o = JSON.parse(blob);
  const bytes = await descifrarBytes(llave, o);
  return dec.decode(o.z ? await porStream(bytes, new DecompressionStream("gzip")) : bytes);
}
// La llave que envuelve sale del secreto PRF (HKDF), nunca se guarda.
async function llaveDe(secreto) {
  const base = await crypto.subtle.importKey("raw", secreto, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode("finz-bloqueo-v1") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const importarDatos = (crudo) => crypto.subtle.importKey("raw", crudo, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

export function leerConfig() {
  try { const c = JSON.parse(real?.getItem(CONFIG_KEY) || "null"); return c && c.v === 1 && c.cred && c.sal && c.envuelta ? c : null; } catch { return null; }
}
export const bloqueoActivo = () => !!leerConfig();

/* ¿Puede este navegador? Hace falta desbloqueo del propio dispositivo (Face ID, huella, Windows
   Hello…), la extensión PRF y poder sustituir el almacenamiento. Lo último se sabe de verdad al
   activarlo: si el dispositivo no da el secreto, se recuerda y no se vuelve a ofrecer. */
export async function bloqueoDisponible() {
  try {
    if (!real || !window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials?.create) return false;
    if (real.getItem(SIN_PRF_KEY)) return false;
    const d = Object.getOwnPropertyDescriptor(window, "localStorage");
    if (d && !d.configurable) return false;
    if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return false;
    if (typeof PublicKeyCredential.getClientCapabilities === "function") {
      const caps = await PublicKeyCredential.getClientCapabilities();
      if (caps && caps["extension:prf"] === false) return false;
    }
    return true;
  } catch { return false; }
}

class SinPrf extends Error {}
async function secretoDe(credId, sal) {
  const a = await navigator.credentials.get({ publicKey: {
    challenge: rnd(32), allowCredentials: [{ type: "public-key", id: credId }], userVerification: "required", timeout: 120000,
    extensions: { prf: { eval: { first: sal } } },
  } });
  const r = a && a.getClientExtensionResults().prf?.results?.first;
  if (!r) throw new SinPrf("Este dispositivo no da la llave del bloqueo.");
  return new Uint8Array(r);
}

/* ---------- El almacenamiento en memoria que sustituye a localStorage ---------- */
let estado = null; // { mapa, llave, sucio, cadena, temporizador, cedida }

function volcar() {
  const e = estado;
  if (!e) return Promise.resolve();
  clearTimeout(e.temporizador);
  if (!e.sucio || e.cedida) return e.cadena;
  e.sucio = false;
  const foto = JSON.stringify([...e.mapa]);
  e.cadena = e.cadena.then(() => cifrarTexto(e.llave, foto)).then((blob) => {
    if (!e.cedida) real.setItem(BOVEDA_KEY, blob);
  }).catch((err) => {
    e.sucio = true;
    console.warn("No se ha podido guardar la copia cifrada; se reintenta en el próximo cambio:", err);
  });
  return e.cadena;
}
const programar = () => { estado.sucio = true; clearTimeout(estado.temporizador); estado.temporizador = setTimeout(volcar, 250); };

function crearAlmacen(mapa) {
  let total = 0;
  for (const [k, v] of mapa) total += k.length + v.length;
  return {
    getItem(k) { k = String(k); if (PLANOS.has(k)) return real.getItem(k); return mapa.has(k) ? mapa.get(k) : null; },
    setItem(k, v) {
      k = String(k); v = String(v);
      if (PLANOS.has(k)) { real.setItem(k, v); return; }
      const nuevo = total - (mapa.has(k) ? k.length + mapa.get(k).length : 0) + k.length + v.length;
      if (nuevo > LIMITE) throw new DOMException("No queda espacio en este dispositivo", "QuotaExceededError");
      mapa.set(k, v); total = nuevo; programar();
    },
    removeItem(k) {
      k = String(k);
      if (PLANOS.has(k)) { real.removeItem(k); return; }
      if (!mapa.has(k)) return;
      total -= k.length + mapa.get(k).length; mapa.delete(k); programar();
    },
    clear() { mapa.clear(); total = 0; programar(); },
    key(i) { return [...mapa.keys()][i] ?? null; },
    get length() { return mapa.size; },
  };
}

function aviso(texto, boton, accion) {
  if (document.getElementById("finz-bloqueo-aviso")) return;
  const caja = document.createElement("div");
  caja.id = "finz-bloqueo-aviso";
  caja.setAttribute("role", "alertdialog");
  caja.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(15,23,42,.85);font:15px/1.5 system-ui,-apple-system,sans-serif";
  const t = document.createElement("div");
  t.style.cssText = "max-width:380px;width:100%;background:#fff;color:#0f172a;border-radius:16px;padding:20px;text-align:center";
  const p = document.createElement("p");
  p.style.margin = "0 0 14px";
  p.textContent = texto;
  const b = document.createElement("button");
  b.type = "button";
  b.style.cssText = "padding:10px 16px;border:0;border-radius:10px;background:#0f172a;color:#fff;font-weight:600;font-size:15px";
  b.textContent = boton;
  b.onclick = accion;
  t.append(p, b); caja.append(t); document.body.append(caja);
}

function instalar(mapa, llave) {
  const almacen = crearAlmacen(mapa);
  Object.defineProperty(window, "localStorage", { configurable: true, enumerable: true, get: () => almacen });
  if (window.localStorage !== almacen) throw new Error("Este navegador no deja proteger el almacenamiento.");
  estado = { mapa, llave, sucio: false, cadena: Promise.resolve(), temporizador: null, cedida: false };
  // Al irse a segundo plano se guarda; si vuelve tras 5 minutos, se bloquea otra vez.
  let oculto = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { oculto = Date.now(); volcar(); return; }
    if (oculto && Date.now() - oculto > INACTIVO_MS) volcar().then(() => window.location.reload());
  });
  window.addEventListener("pagehide", () => { volcar(); });
  // Dos pestañas con la bóveda abierta se pisarían la una a la otra: manda la última.
  try {
    const canal = new BroadcastChannel("finz-boveda");
    const yo = b64u(rnd(8));
    canal.onmessage = (ev) => {
      if (ev.data?.abierta && ev.data.abierta !== yo && estado) {
        volcar().then(() => {
          estado.cedida = true;
          aviso("Mis Finanzas se ha abierto en otra pestaña o ventana. Esta se ha quedado en pausa para no pisar tus datos.", "Usar aquí", () => window.location.reload());
        });
      }
    };
    canal.postMessage({ abierta: yo });
  } catch { /* sin BroadcastChannel: una sola pestaña */ }
}

/* ---------- Activar, desbloquear, quitar ---------- */

/* Activar con la app ya en marcha: crea la passkey, cifra todo lo que hay, comprueba que se
   descifra y solo entonces borra lo que estaba en claro. Algunos dispositivos no dan el secreto
   al crear la passkey y hay que pedirlo otra vez; si el navegador exige otro toque para eso
   (Safari), se lanza un error con `paso2` y la pantalla pide «Confirmar» (confirmarBloqueo). */
let pendiente = null; // { cred, sal, conServidor } entre los dos toques
export async function activarBloqueo({ conServidor = false } = {}) {
  if (estado || bloqueoActivo()) return;
  pendiente = null;
  const sal = rnd(32);
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      rp: { name: "Mis Finanzas", id: window.location.hostname },
      user: { id: rnd(16), name: "Bloqueo de Mis Finanzas", displayName: "Bloqueo de Mis Finanzas" },
      challenge: rnd(32),
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
      timeout: 120000,
      extensions: { prf: { eval: { first: sal } } },
    } });
  } catch (e) { throw cancelado(e); }
  const ext = cred.getClientExtensionResults();
  if (ext.prf && ext.prf.enabled === false) { marcarSinPrf(cred.rawId); throw new SinPrf("Este dispositivo no permite el bloqueo con passkey."); }
  if (ext.prf?.results?.first) return terminar(new Uint8Array(ext.prf.results.first), cred.rawId, sal, conServidor);
  pendiente = { rawId: cred.rawId, sal, conServidor };
  try { return await confirmarBloqueo(); }
  catch (e) {
    if (e instanceof SinPrf) throw e;
    const otra = new Error("Falta un paso: confirma con Face ID, tu huella o el PIN.");
    otra.paso2 = true;
    throw otra;
  }
}
export async function confirmarBloqueo() {
  if (!pendiente) throw new Error("Vuelve a empezar la activación.");
  const { rawId, sal, conServidor } = pendiente;
  let secreto;
  try { secreto = await secretoDe(rawId, sal); } catch (e) {
    if (e instanceof SinPrf) { pendiente = null; marcarSinPrf(rawId); throw e; }
    throw cancelado(e);
  }
  pendiente = null;
  return terminar(secreto, rawId, sal, conServidor);
}

async function terminar(secreto, rawId, sal, conServidor) {
  const crudo = rnd(32);
  const envuelta = await cifrarBytes(await llaveDe(secreto), crudo);
  const llave = await importarDatos(crudo);
  crudo.fill(0); secreto.fill(0);

  const leerTodo = () => { const m = new Map(); for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k && !PLANOS.has(k)) m.set(k, real.getItem(k)); } return m; };
  const texto = JSON.stringify([...leerTodo()]);
  const blob = await cifrarTexto(llave, texto);
  if ((await descifrarTexto(llave, blob)) !== texto) throw new Error("La comprobación del cifrado ha fallado; no se ha cambiado nada.");
  try {
    real.setItem(BOVEDA_KEY, blob);
  } catch { real.removeItem(BOVEDA_KEY); throw new Error("No hay espacio en este dispositivo para preparar el cifrado. No se ha cambiado nada."); }
  real.setItem(CONFIG_KEY, JSON.stringify({ v: 1, cred: b64u(rawId), sal: b64u(sal), envuelta, conServidor: !!conServidor, creado: Date.now() }));
  // Sin esperas desde aquí: lo que la app haya escrito mientras se cifraba también entra.
  const mapa = leerTodo();
  try { instalar(mapa, llave); } catch (e) { real.removeItem(BOVEDA_KEY); real.removeItem(CONFIG_KEY); throw e; }
  for (const k of mapa.keys()) real.removeItem(k);
  real.removeItem(RECHAZO_KEY);
  programar();
  await volcar();
}

/* Sin bloqueo: si en otra pestaña se activa (o se abre desbloqueada), esta deja de escribir en
   claro y pide recargar. */
export function vigilarSinBloqueo() {
  try {
    const canal = new BroadcastChannel("finz-boveda");
    canal.onmessage = (ev) => {
      if (!ev.data?.abierta || estado) return;
      inutilizarAlmacen(); // lo que esta pestaña intente guardar ya no va a ningún sitio (la otra manda)
      aviso("Se ha activado el bloqueo de Mis Finanzas en otra pestaña o ventana. Recarga esta para seguir.", "Recargar", () => window.location.reload());
    };
  } catch { /* sin BroadcastChannel */ }
}

function marcarSinPrf(rawId) {
  try { real.setItem(SIN_PRF_KEY, "1"); } catch { /* sigue */ }
  olvidarPasskey(rawId);
}
// Pide al gestor de contraseñas que borre la passkey que ya no sirve (donde se pueda).
function olvidarPasskey(rawId) {
  try { PublicKeyCredential.signalUnknownCredential?.({ rpId: window.location.hostname, credentialId: b64u(rawId) })?.catch?.(() => {}); } catch { /* no se puede: se queda en el gestor */ }
}
function cancelado(e) {
  if (e && (e.name === "NotAllowedError" || e.name === "AbortError")) return new Error("Cancelado.");
  return e instanceof Error ? e : new Error(String(e));
}

/* Al arrancar con el bloqueo puesto. Lanza "Cancelado." si la persona cancela. */
export async function desbloquear() {
  const cfg = leerConfig();
  if (!cfg) return;
  let secreto;
  try { secreto = await secretoDe(unb64u(cfg.cred), unb64u(cfg.sal)); } catch (e) { throw cancelado(e); }
  let crudo;
  try { crudo = await descifrarBytes(await llaveDe(secreto), cfg.envuelta); } catch { throw new Error("Esa passkey no abre los datos de este dispositivo."); }
  const llave = await importarDatos(crudo);
  crudo.fill(0); secreto.fill(0);
  const blob = real.getItem(BOVEDA_KEY);
  const mapa = new Map(blob ? JSON.parse(await descifrarTexto(llave, blob)) : []);
  try {
    instalar(mapa, llave);
  } catch {
    // Este navegador ya no deja sustituir el almacenamiento: se devuelve todo a como estaba antes
    // del bloqueo para no dejar a nadie sin sus datos.
    for (const [k, v] of mapa) real.setItem(k, v);
    real.removeItem(BOVEDA_KEY); real.removeItem(CONFIG_KEY);
  }
}

/* Quitar el bloqueo (con la app desbloqueada): los datos vuelven al navegador sin cifrar. */
export async function quitarBloqueo() {
  if (!estado) return;
  const cfg = leerConfig();
  await volcar();
  estado.cedida = true; // nada más se escribe en la bóveda
  const escribir = () => { for (const [k, v] of estado.mapa) real.setItem(k, v); };
  try { escribir(); } catch {
    // Sin sitio para las dos cosas a la vez: los datos siguen en memoria, se suelta la bóveda.
    real.removeItem(BOVEDA_KEY); escribir();
  }
  real.removeItem(BOVEDA_KEY); real.removeItem(CONFIG_KEY);
  if (cfg) olvidarPasskey(unb64u(cfg.cred));
  window.location.reload();
}

export const bloquearYa = () => volcar().then(() => window.location.reload());

/* Sin la passkey no hay forma de leer los datos de aquí: se borran y se vuelve a entrar con el
   enlace de acceso (trae la copia del servidor). */
export function borrarEsteDispositivo() {
  borrarDatosLocales();
  window.location.reload();
}
// Todo lo de la app en este navegador, con bloqueo o sin él (también si te retiran el dispositivo).
export function borrarDatosLocales() {
  if (estado) estado.cedida = true;
  const cfg = leerConfig();
  try { (real || window.localStorage).clear(); } catch { /* sigue */ }
  try { indexedDB.deleteDatabase("finz-docs"); } catch { /* sin documentos */ } // los de las fichas de activos
  if (cfg) olvidarPasskey(unb64u(cfg.cred));
  // Hasta recargar, lo que la app intente guardar (al cerrarse, por ejemplo) no va a ningún sitio:
  // si no, volvería a escribir los datos que se acaban de borrar.
  inutilizarAlmacen();
}
function inutilizarAlmacen() {
  const inerte = { getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null, length: 0 };
  try { Object.defineProperty(window, "localStorage", { configurable: true, enumerable: true, get: () => inerte }); } catch { /* sigue */ }
}
