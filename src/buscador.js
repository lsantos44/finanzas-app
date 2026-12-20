import { INTERNAL_SET, expandParts, isRefund, stripAccents } from "./core.js";

/* Buscador de toda la app: la lupa de la cabecera (y Ctrl K / «/» en el ordenador).
   Busca en todo el historial, no solo en el periodo elegido, y agrupa lo que encuentra:
   comercios, categorías, activos, movimientos, pestañas y ajustes. Aquí solo hay datos y
   cuentas (sin React), para poder probarlo. */

export const norm = (s) => stripAccents(String(s || "").toUpperCase()).replace(/\s+/g, " ").trim();

// «39,90», «39.90», «1.234,50» → número; null si la consulta no es un importe.
export function importeDe(q) {
  const t = String(q || "").trim().replace(/€/g, "").trim();
  if (!/^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+([.,]\d{1,2})?$/.test(t)) return null;
  const v = t.includes(",") ? parseFloat(t.replace(/\./g, "").replace(",", ".")) : parseFloat(t);
  return isFinite(v) && v !== 0 ? Math.abs(v) : null;
}

/* Índice de búsqueda, una vez por cambio de datos. `hoy` decide qué es «este año». */
export function construirIndice(movs, assets = [], hoy = new Date()) {
  const anio = hoy.getFullYear();
  const comercios = new Map();
  const categorias = new Map();
  const lista = [];
  for (const m of movs) {
    if (m.omit) continue;
    const esteAnio = m.date.getFullYear() === anio;
    const p = m.pattern || m.concept || "";
    let c = comercios.get(p);
    if (!c) { c = { pattern: p, n: 0, nAnio: 0, gastoAnio: 0, ingresoAnio: 0, ultima: null, cats: new Map(), meses: Array(12).fill(0), key: norm(p) }; comercios.set(p, c); }
    c.n++;
    if (!c.ultima || m.date > c.ultima) c.ultima = m.date;
    for (const part of expandParts(m, assets)) {
      const interno = INTERNAL_SET.has(part.cat);
      const gasto = part.amount < 0 || isRefund(m);
      c.cats.set(part.cat, (c.cats.get(part.cat) || 0) + Math.abs(part.amount));
      let k = categorias.get(part.cat);
      if (!k) { k = { cat: part.cat, n: 0, nAnio: 0, gastoAnio: 0, ingresoAnio: 0, interno, key: norm(part.cat) }; categorias.set(part.cat, k); }
      k.n++;
      if (!esteAnio) continue;
      k.nAnio++;
      if (interno) continue;
      if (gasto) { c.gastoAnio -= part.amount; k.gastoAnio -= part.amount; c.meses[m.date.getMonth()] -= part.amount; }
      else { c.ingresoAnio += part.amount; k.ingresoAnio += part.amount; }
    }
    if (esteAnio) c.nAnio++;
    lista.push({ m, key: norm(`${m.concept} ${m.pattern} ${m.note || ""}`) });
  }
  for (const c of comercios.values()) c.cat = [...c.cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "Otros";
  return { anio, comercios: [...comercios.values()], categorias: [...categorias.values()], lista, assets };
}

/* Pestañas y ajustes, con las palabras por las que alguien los buscaría. */
export const DESTINOS = [
  { tipo: "tab", id: "resumen", t: "Resumen", d: "Pestaña", k: "resumen inicio mes avisos" },
  { tipo: "tab", id: "inversiones", t: "Inversiones", d: "Pestaña", k: "inversiones fondos acciones broker cartera plan pensiones" },
  { tipo: "tab", id: "analisis", t: "Análisis", d: "Pestaña", k: "analisis graficos calendario desglose rosco" },
  { tipo: "tab", id: "clasificar", t: "Clasificación", d: "Pestaña", k: "clasificacion clasificar reglas categorias pendientes" },
  { tipo: "tab", id: "activos", t: "Activos", d: "Pestaña", k: "activos coche casa piso inmueble vehiculo mascota etiquetas" },
  { tipo: "tab", id: "ideas", t: "Ideas", d: "Pestaña", k: "ideas ahorro suscripciones recibos presupuesto plan recap" },
  { tipo: "tab", id: "renta", t: "Tu Renta (IRPF)", d: "Ideas · estimación", k: "renta irpf hacienda impuestos declaracion devolver pagar retenciones" },
  { tipo: "tab", id: "asistente", t: "Asistente", d: "Pestaña", k: "asistente chat ia preguntar" },
  { tipo: "ajuste", id: "sync", t: "Tus datos y sincronización", d: "Ajustes", k: "ajustes sincronizacion copia seguridad backup exportar importar dispositivos accesos bloqueo contrasena servidor" },
  { tipo: "ajuste", id: "banco", t: "Banco", d: "Ajustes", k: "ajustes banco conectar enable banking actualizar permiso cuentas" },
  { tipo: "ajuste", id: "ia", t: "Inteligencia artificial", d: "Ajustes", k: "ajustes ia inteligencia artificial openrouter modelo clave api" },
  { tipo: "ajuste", id: true, t: "Ajustes y datos", d: "Ajustes", k: "ajustes configuracion opciones calendario cargos previstos ics borrar datos" },
].map((x) => ({ ...x, key: norm(`${x.t} ${x.k}`) }));

const empieza = (key, q) => key.startsWith(q) || key.includes(` ${q}`);

/* Resultados agrupados para la consulta `q`. Orden dentro de cada grupo: lo que empieza por
   la consulta antes, y luego lo que más pesa (gasto del año, o fecha en movimientos). */
export function buscar(q, indice, { maxMovs = 50 } = {}) {
  const t = norm(q);
  const vacio = { q: t, importe: null, comercios: [], categorias: [], activos: [], movimientos: [], nMovimientos: 0, destinos: [] };
  if (!indice || t.length < 2) return vacio;
  const importe = importeDe(q);
  const ordenar = (arr, peso) => arr.sort((a, b) => (empieza(b.key, t) - empieza(a.key, t)) || peso(b) - peso(a));

  const movs = indice.lista.filter(({ m, key }) => (importe != null ? Math.abs(Math.abs(m.amount) - importe) < 0.005 : key.includes(t)))
    .map((x) => x.m).sort((a, b) => b.date - a.date);
  if (importe != null) return { ...vacio, importe, movimientos: movs.slice(0, maxMovs), nMovimientos: movs.length, ids: movs.map((m) => m.id) };

  const comercios = ordenar(indice.comercios.filter((c) => c.key.includes(t)), (c) => c.gastoAnio + c.ingresoAnio + c.n / 1000);
  const categorias = ordenar(indice.categorias.filter((c) => c.key.includes(t)), (c) => c.gastoAnio + c.ingresoAnio);
  const activos = indice.assets.filter((a) => norm(`${a.name} ${a.detalle || ""}`).includes(t) || (a.categories || []).some((c) => norm(c).includes(t)));
  // Pestañas y ajustes: cada palabra con sustancia por separado («copia de seguridad»).
  const palabras = t.split(" ").filter((w) => w.length > 2);
  const destinos = DESTINOS.filter((d) => (palabras.length ? palabras.every((w) => d.key.includes(w)) : d.key.includes(t))).slice(0, 4);
  return { q: t, importe: null, comercios: comercios.slice(0, 6), nComercios: comercios.length, categorias: categorias.slice(0, 4), activos: activos.slice(0, 4),
    movimientos: movs.slice(0, maxMovs), nMovimientos: movs.length, ids: movs.map((m) => m.id), destinos };
}
