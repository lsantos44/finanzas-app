/* Trusted Types: el navegador solo deja cargar código de esta misma web y no deja convertir texto
   en HTML. Si algún día un texto ajeno (un concepto bancario, un nombre de un archivo, una
   respuesta de la IA) acabara metido en un sitio peligroso, el navegador lo bloquea en vez de
   ejecutarlo: así no podría leer tu contraseña del servidor ni tus datos.
   Esta política «default» solo permite direcciones de scripts de la propia app (el lector de Excel
   y la copia sin conexión). No define HTML ni scripts: cualquier intento se rechaza. */
if (typeof window !== "undefined" && window.trustedTypes && !window.trustedTypes.defaultPolicy) {
  try {
    window.trustedTypes.createPolicy("default", {
      createScriptURL: (u) => {
        const x = new URL(u, window.location.href);
        if (x.origin !== window.location.origin) throw new TypeError("Solo se cargan scripts de esta web");
        return x.href;
      },
    });
  } catch { /* ya existe o el navegador no deja: la CSP sigue protegiendo */ }
}
