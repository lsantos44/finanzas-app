import { C } from "../core.js";
import { Btn, Modal } from "../ui/comunes.jsx";
import { COMO_DESCARGAR } from "./inversiones-extra.jsx";
import { esExtranjera } from "../fiscal-inversiones.js";
import { Bot, Building2, Camera, ChevronLeft, ChevronRight, FileSpreadsheet, Globe2, LineChart, PiggyBank, Plus } from "lucide-react";
import { useState } from "react";

/* «Añadir inversiones»: una sola puerta. Pregunta dónde las tienes y te lleva al método que mejor
   funciona allí (el archivo del bróker, capturas de la ficha del banco o a mano), con los pasos
   concretos. Quien ya sabe lo que quiere tiene los tres métodos abajo, a un toque. */

const DONDE = [
  { id: "broker", icon: LineChart, t: "En un bróker o app de inversión", d: "DEGIRO, Revolut, Interactive Brokers, Trade Republic, MyInvestor…" },
  { id: "banco", icon: Building2, t: "En mi banco o una gestora", d: "Fondos o acciones en Santander, BBVA, CaixaBank, ING, Bankinter, Andbank…" },
  { id: "robo", icon: Bot, t: "En una cartera automatizada", d: "Indexa, Finizens, MyInvestor, Inbestme… (robo-advisor)" },
  { id: "fuera", icon: Globe2, t: "En una entidad de otro país", d: "Un banco o bróker con sede fuera de España" },
];

function Opcion({ icon: I, t, d, onClick, destacada, etiqueta }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${destacada ? "border-2" : "border"}`}
      style={{ borderColor: destacada ? C.accent : C.line }}>
      <I size={20} className="shrink-0" style={{ color: destacada ? C.accent : C.muted }} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{t}{etiqueta && <span className="ml-1.5 rounded px-1.5 py-0.5 align-middle text-[10px] font-semibold text-white" style={{ background: C.accent }}>{etiqueta}</span>}</span>
        {d && <span className="block text-xs text-slate-500">{d}</span>}
      </span>
      <ChevronRight size={16} className="shrink-0 text-slate-400" />
    </button>
  );
}

export function AnadirInversiones({ aiOn, extranjeras = [], onArchivo, onCapturas, onMano, onPlan, onExtranjera, onClose }) {
  const [donde, setDonde] = useState(null);
  const [broker, setBroker] = useState(null);
  const [nombre, setNombre] = useState("");
  const capturas = { icon: Camera, t: "Desde capturas", d: aiOn ? "Haz una captura de cada producto en tu app y la IA lee nombre, participaciones y lo invertido." : "Necesita la IA activada (Ajustes → IA).", onClick: onCapturas };
  const mano = { icon: Plus, t: "Añadir a mano", d: "Busca el producto por nombre o ISIN y di cuántas participaciones tienes y lo que te costaron.", onClick: onMano };
  const archivo = { icon: FileSpreadsheet, t: "Importar el archivo de operaciones", d: "Cada compra y venta exacta, sin teclear: lo más fiable para la Renta.", onClick: onArchivo };

  let cuerpo;
  if (!donde) {
    cuerpo = (
      <div className="space-y-2">
        <p className="text-sm text-slate-600">Cada sitio funciona distinto. Dime dónde están y te digo la forma más rápida y fiable de traerlas.</p>
        {DONDE.map((x) => <Opcion key={x.id} icon={x.icon} t={x.t} d={x.d} onClick={() => setDonde(x.id)} />)}
        {onPlan && <Opcion icon={PiggyBank} t="Un plan de pensiones" d="Solo para ver cómo evoluciona, con su valor de cada día. Va aparte y no entra en el cierre del día." onClick={onPlan} />}
        <p className="pt-1 text-[11px] text-slate-400">¿En varios sitios? Empieza por uno; luego vuelves aquí con el siguiente.</p>
        <div className="border-t pt-3" style={{ borderColor: C.line }}>
          <p className="text-xs font-medium text-slate-500">Ya sé cómo:</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Btn size="sm" onClick={onArchivo}><FileSpreadsheet size={13} /> Archivo</Btn>
            <Btn size="sm" onClick={onCapturas}><Camera size={13} /> Capturas</Btn>
            <Btn size="sm" onClick={onMano}><Plus size={13} /> A mano</Btn>
          </div>
        </div>
      </div>
    );
  } else if (donde === "broker") {
    const sel = COMO_DESCARGAR.find((x) => x.b === broker);
    cuerpo = (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Lo mejor es <strong>el archivo de operaciones</strong> de tu bróker: trae cada compra y venta con su precio y fecha, que es lo que hace falta para que las ganancias y la Renta salgan exactas. ¿Cuál es?</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tu bróker">
          {COMO_DESCARGAR.map((x) => (
            <button key={x.b} type="button" onClick={() => setBroker(x.b)} aria-pressed={broker === x.b}
              className="rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              style={broker === x.b ? { borderColor: C.accent, background: C.accentSoft, color: C.accent } : { borderColor: C.line }}>
              {x.b === COMO_DESCARGAR.at(-1).b ? "Otro" : x.b}
            </button>
          ))}
        </div>
        {sel && (
          <div className="rounded-xl p-3 text-sm" style={{ background: C.surfaceAlt }}>
            <p className="font-medium">Cómo descargarlo</p>
            <p className="mt-0.5 text-slate-600">{sel.t}</p>
            <p className="mt-1.5 text-xs text-slate-500">Desde tu primera compra, aunque ya hayas vendido cosas: así cuadra lo que te costó cada una. Si lo vuelves a importar más adelante, se actualiza sin duplicar.</p>
          </div>
        )}
        <Opcion {...archivo} destacada etiqueta="RECOMENDADO" t={sel ? "Ya lo tengo: importar el archivo" : archivo.t} />
        <p className="text-xs font-medium text-slate-500">Si tu bróker no deja descargarlo:</p>
        <Opcion {...capturas} />
        <Opcion {...mano} />
      </div>
    );
  } else if (donde === "banco") {
    cuerpo = (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Los bancos casi nunca dan un archivo con tus compras. Lo más rápido: abre en su app <strong>la ficha de cada fondo o valor</strong>, donde salen las participaciones y lo que llevas invertido, y haz una captura.</p>
        <Opcion {...capturas} destacada={aiOn} etiqueta={aiOn ? "RECOMENDADO" : null} />
        <Opcion {...mano} destacada={!aiOn} etiqueta={!aiOn ? "RECOMENDADO" : null} />
        <Opcion {...archivo} t="Mi banco sí deja descargar las operaciones" d="Algunos permiten exportarlas en Excel desde el histórico de órdenes." />
        <p className="text-[11px] text-slate-500">Para que «lo que ganas» coincida con tu banco, usa su misma cifra de <em>importe invertido</em> (o coste medio). Un traspaso entre fondos conserva el coste del fondo de origen.</p>
      </div>
    );
  } else if (donde === "robo") {
    cuerpo = (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Una cartera automatizada son <strong>varios fondos</strong> que la gestora compra por ti. Añade cada uno con sus participaciones (en su app, en «Cartera» o «Posiciones») y márcalo como <em>cartera automatizada</em>.</p>
        <Opcion {...capturas} destacada={aiOn} etiqueta={aiOn ? "RECOMENDADO" : null} d={aiOn ? "Una captura de la composición de la cartera y la IA saca cada fondo." : capturas.d} />
        <Opcion {...mano} destacada={!aiOn} etiqueta={!aiOn ? "RECOMENDADO" : null} />
        <p className="rounded-xl p-3 text-xs text-slate-600" style={{ background: C.surfaceAlt }}>Después, si aportas cada mes, pulsa <strong>Aportación mensual</strong> (al final de la pestaña) y elige esa transferencia de tu banco: las participaciones se actualizan solas con cada aportación y lo que ganas descuenta lo que vas metiendo.</p>
      </div>
    );
  } else {
    const n = nombre.trim();
    const yaLo = n && esExtranjera(n, extranjeras);
    cuerpo = (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Se traen igual que las de aquí, pero para Hacienda cambian dos cosas, y la app las vigila por ti si sabe que la entidad es de fuera:</p>
        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
          <li>Sus ventas <strong>no salen en tu borrador</strong> de la Renta: hay que añadirlas.</li>
          <li>Si entre todas las de fuera superas <strong>50.000 €</strong> a 31 de diciembre, toca el <strong>Modelo 720</strong> (informativo, no se paga).</li>
        </ul>
        <label className="block text-xs font-medium text-slate-600">¿Cómo se llama la entidad? <span className="font-normal text-slate-400">(como la vas a llamar en la app)</span>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Por ejemplo: Banco de Lisboa" maxLength={40}
            className="mt-1 w-full rounded-lg border px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" style={{ borderColor: C.line }} />
        </label>
        {n && (yaLo
          ? <p className="text-xs text-emerald-700">✓ La tengo como extranjera: sus ventas y su saldo cuentan para el aviso del 720.</p>
          : <Btn size="sm" kind="primary" onClick={() => onExtranjera(n)}>Marcar «{n}» como extranjera</Btn>)}
        <p className="text-xs font-medium text-slate-500">Y ahora, tráelas:</p>
        <Opcion {...archivo} d="Si es un bróker, casi siempre deja descargar las operaciones." />
        <Opcion {...capturas} />
        <Opcion {...mano} />
        <p className="text-[11px] text-slate-500">Usa ese mismo nombre de entidad al importar o añadir. Los precios en otra moneda se pasan a euros solos.</p>
      </div>
    );
  }
  const titulo = { broker: "En un bróker", banco: "En tu banco o gestora", robo: "Cartera automatizada", fuera: "En una entidad de otro país" }[donde] || "¿Dónde tienes tus inversiones?";
  return (
    <Modal title={donde ? titulo : "Añadir inversiones"} subtitle={donde ? null : "¿Dónde las tienes?"} onClose={onClose}
      footer={donde ? <Btn onClick={() => { setDonde(null); setBroker(null); }}><ChevronLeft size={14} /> Otro sitio</Btn> : null}>
      {cuerpo}
    </Modal>
  );
}
