// Copia del programa en el dispositivo (service worker). La compilación rellena la versión y la
// lista real de archivos (ver vite.config.js).
// Para qué: si Cloudflare no responde (los bloqueos de LaLiga en jornada de fútbol, sin
// cobertura, en el avión), la app abre igualmente con los datos que ya hay en el dispositivo.
// Solo guarda el PROGRAMA. Tus datos siguen donde estaban; las peticiones a tu servidor, al banco
// o a la IA no pasan por aquí.
const VERSION = "__VERSION__";
const ARCHIVOS = __ARCHIVOS__;
const CACHE = "finz-app-" + VERSION;
const ESPERA_RED = 3500; // ms antes de abrir la copia guardada si la red no contesta

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

// Se guardan la copia nueva y la anterior: una app que sigue abierta con la versión de antes aún
// puede cargar sus pantallas (sus archivos ya no existen en la web tras publicar).
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => {
        const nuestras = ks.filter((k) => k.startsWith("finz-app-") && k !== CACHE);
        return Promise.all(nuestras.slice(0, -1).map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim())
  );
});

// Copia primero: la app abre al instante con lo guardado, sin esperar a la red (en el móvil, con
// poca cobertura, eso eran segundos). Mientras, se pide la página a la red y se guarda para la
// próxima vez; si hay versión nueva, la app lo avisa («Hay una versión nueva · Actualizar»).
async function copiaPrimero(e, clave) {
  const cache = await caches.open(CACHE);
  const guardada = (await cache.match(clave)) || (await caches.match(clave));
  const red = fetch(e.request).then((res) => {
    if (res.ok && !res.redirected) cache.put(clave, res.clone());
    return res;
  });
  if (guardada) { e.waitUntil(red.catch(() => {})); return guardada; }
  return red;
}

// Red primero, con plazo (para «Actualizar» y páginas sueltas): lo último publicado; si la red
// no contesta a tiempo (o falla), la copia guardada. Si no hay copia, se espera a la red.
async function redConPlazo(req, clave) {
  const cache = await caches.open(CACHE);
  const red = fetch(req).then((res) => {
    if (res.ok && !res.redirected) cache.put(clave, res.clone());
    return res;
  });
  const guardada = await cache.match(clave);
  if (!guardada) return red;
  return Promise.race([
    red.then((res) => (res.ok ? res : guardada), () => guardada),
    new Promise((ok) => setTimeout(() => ok(guardada), ESPERA_RED)),
  ]);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Tu servidor, el banco, la IA: siempre directo a la red.
  if (url.origin !== self.location.origin) return;
  // ¿Hay una versión nueva publicada? Se pregunta siempre a la red, nunca a la copia.
  if (url.pathname === "/version.txt") return;

  if (req.mode === "navigate") {
    // La app es una sola página: cualquier dirección (con ?bank_session=…, ?v=…) es la misma.
    // «Actualizar» (?actualizar=…) y la página de privacidad van a la red primero.
    if (url.pathname === "/privacidad.html") { e.respondWith(redConPlazo(req, "/privacidad.html")); return; }
    if (url.searchParams.has("actualizar")) { e.respondWith(redConPlazo(req, "/")); return; }
    e.respondWith(copiaPrimero(e, "/"));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    // Llevan su huella en el nombre: si está guardado (en esta copia o en la anterior), es
    // exactamente ese archivo. ignoreVary: un servidor que responde con «Vary: Origin» haría que
    // la copia guardada al instalar (sin Origin) no sirviera para los módulos (que lo llevan).
    e.respondWith(caches.open(CACHE).then((c) => caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      // Un archivo que ya no existe llega como la página (text/html): eso no se guarda.
      if (res.ok && !(res.headers.get("content-type") || "").includes("text/html")) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  e.respondWith(redConPlazo(req, url.pathname));
});
