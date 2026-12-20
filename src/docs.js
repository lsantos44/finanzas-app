/* Documentos de un activo (contrato, escritura, póliza…), solo en ESTE dispositivo.

   - Se guardan en IndexedDB, cifrados con AES-GCM 256. La llave vive en el almacenamiento de la
     app: con el bloqueo (Face ID, huella) activado, esa llave queda a su vez cifrada mientras la
     app está cerrada, así que nadie abre los documentos sin ti.
   - No se suben a tu servidor ni van en la copia de seguridad: pesan demasiado. Si cambias de
     dispositivo, hay que volver a añadirlos.
   - «Borrar todos mis datos» y el borrado remoto de un dispositivo también los borran. */

const DB = "finz-docs";
const STORE = "docs";
const LLAVE = "finz:docs-llave";
export const MAX_BYTES = 15 * 1024 * 1024;
export const TIPOS = "application/pdf,image/*";

const b64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

export const docsDisponibles = () => typeof indexedDB !== "undefined" && !!globalThis.crypto?.subtle;

function abrir() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: "id" }); s.createIndex("activo", "activo"); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
function tx(db, modo, fn) {
  return new Promise((ok, mal) => {
    const t = db.transaction(STORE, modo);
    const res = fn(t.objectStore(STORE));
    t.oncomplete = () => ok(res?.result ?? res);
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error);
  });
}

async function llave() {
  let crudo = null;
  try { crudo = localStorage.getItem(LLAVE); } catch { /* sin almacenamiento */ }
  if (!crudo) {
    crudo = b64(crypto.getRandomValues(new Uint8Array(32)));
    localStorage.setItem(LLAVE, crudo);
  }
  return crypto.subtle.importKey("raw", unb64(crudo), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/* Lista sin el contenido: { id, nombre, tipo, bytes, fecha }. */
export async function listarDocs(activoId) {
  if (!docsDisponibles()) return [];
  const db = await abrir();
  try {
    const todos = await new Promise((ok, mal) => {
      const r = db.transaction(STORE).objectStore(STORE).index("activo").getAll(activoId);
      r.onsuccess = () => ok(r.result || []);
      r.onerror = () => mal(r.error);
    });
    return todos.map(({ id, nombre, tipo, bytes, fecha }) => ({ id, nombre, tipo, bytes, fecha })).sort((a, b) => b.fecha - a.fecha);
  } finally { db.close(); }
}

export async function guardarDoc(activoId, file) {
  if (file.size > MAX_BYTES) throw new Error(`«${file.name}» pesa más de ${MAX_BYTES / 1024 / 1024} MB.`);
  if (!/^(application\/pdf|image\/)/.test(file.type || "")) throw new Error(`«${file.name}» no es un PDF ni una imagen.`);
  const k = await llave();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, await file.arrayBuffer());
  const doc = { id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, activo: activoId, nombre: file.name.slice(0, 120), tipo: file.type, bytes: file.size, fecha: Date.now(), iv, datos };
  const db = await abrir();
  try { await tx(db, "readwrite", (s) => s.put(doc)); } finally { db.close(); }
  return doc.id;
}

/* Devuelve un Blob descifrado para abrirlo o descargarlo. */
export async function leerDoc(id) {
  const db = await abrir();
  let doc;
  try {
    doc = await new Promise((ok, mal) => { const r = db.transaction(STORE).objectStore(STORE).get(id); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  } finally { db.close(); }
  if (!doc) throw new Error("Ese documento ya no está en este dispositivo.");
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: doc.iv }, await llave(), doc.datos);
  return { blob: new Blob([claro], { type: doc.tipo }), nombre: doc.nombre };
}

export async function borrarDoc(id) {
  const db = await abrir();
  try { await tx(db, "readwrite", (s) => s.delete(id)); } finally { db.close(); }
}

export async function borrarDocsDe(activoId) {
  if (!docsDisponibles()) return;
  for (const d of await listarDocs(activoId)) await borrarDoc(d.id);
}

/* Todo: al borrar los datos del dispositivo. */
export function borrarTodosLosDocs() {
  try { indexedDB.deleteDatabase(DB); } catch { /* sin IndexedDB */ }
}
