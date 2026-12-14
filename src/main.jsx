import "./tipos-confiables.js";
import { createRoot } from "react-dom/client";
// Inter servida desde la propia web: cargarla de Google le enviaba la IP de cada visita.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./index.css";
import { bloqueoActivo, vigilarSinBloqueo } from "./boveda.js";

// Sin StrictMode a propósito: en desarrollo monta y desmonta cada efecto dos veces,
// y useBackClose empuja/consume entradas del historial dentro de un efecto. El doble
// montaje produce saltos de "atrás" que no ocurren en producción y despistan al mirar.
// Tras «Actualizar» (/?actualizar=…), la dirección vuelve a quedar limpia.
try {
  const u = new URL(window.location.href);
  if (u.searchParams.has("actualizar")) { u.searchParams.delete("actualizar"); window.history.replaceState(null, "", u.pathname + (u.search || "") + u.hash); }
} catch { /* sin URL: nada que limpiar */ }

/* La app se carga DESPUÉS de desbloquear: al cargarse ya lee el almacenamiento (el tema, por
   ejemplo), y con el bloqueo puesto eso solo existe descifrado, en memoria. */
const raiz = createRoot(document.getElementById("root"));
const arrancar = () => import("./App.jsx").then(({ default: App }) => raiz.render(<App />));
if (bloqueoActivo()) {
  import("./ui/pantalla-bloqueo.jsx").then(({ default: PantallaBloqueo }) => raiz.render(<PantallaBloqueo onAbierta={arrancar} />));
} else {
  vigilarSinBloqueo();
  arrancar();
}

// Copia del programa en el dispositivo: la app abre aunque Cloudflare no responda (ver build/sw.js).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* sin copia: la app funciona igual online */ }); });
}
