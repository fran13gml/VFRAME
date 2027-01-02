"use client";
/**
 * «Ayuda para el usuario» de una página (D2): texto general y notas por componente, con borrador de la IA (solo
 * estructura) que queda marcado sin revisar hasta «Marcar como revisada». Sale en la «Ayuda» de la app (solo lo
 * revisado) y en la guía de usuario.
 */
import { useEffect, useState } from "react";
import { Check, Loader2, Sparkles, Trash2 } from "lucide-react";
import { estaRevisado, nodosDePagina, nombreComponente, type AyudaPagina, type Pagina } from "@velneo-builder/modelo";
import { useEditor } from "./estado";
import { useIADisponible } from "./pedir-ia";
import { CapturaDePagina } from "./capturas";

/** Área de texto que guarda al salir (un cambio entero para Ctrl+Z). */
function TextoLargo(p: { etiqueta: string; valor: string; filas?: number; placeholder?: string; alCambiar: (t: string) => void }) {
  const [v, setV] = useState(p.valor);
  useEffect(() => setV(p.valor), [p.valor]);
  return (
    <label className="ayuda-campo">
      <span>{p.etiqueta}</span>
      <textarea className="entrada" rows={p.filas ?? 5} value={v} placeholder={p.placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== p.valor && p.alCambiar(v)} />
    </label>
  );
}

export function AyudaDePagina(p: { pagina: Pagina }) {
  const { hacer, appId } = useEditor();
  const ia = useIADisponible();
  const { pagina } = p;
  const a: AyudaPagina = pagina.ayuda ?? { texto: "" };
  const nodos = [...nodosDePagina(pagina).values()].filter((n) => n.id !== pagina.raiz.id);
  const [nuevoComp, setNuevoComp] = useState("");
  const [pidiendo, setPidiendo] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const poner = (c: Partial<AyudaPagina> | undefined, que: string) => {
    const n = c === undefined ? undefined : ({ ...a, ...c } as Record<string, unknown>);
    if (n) for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    hacer({ op: "cambiarPagina", pagina: pagina.id, ruta: ["ayuda"], valor: n && (String(n.texto ?? "").trim() || Object.keys((n.componentes as object) ?? {}).length || n.captura) ? n : undefined }, `${que} (${pagina.id})`);
  };
  // Retocar un borrador de la IA no lo da por revisado: hay que marcarlo (así nunca sale por descuido).
  const editado = poner;
  const borrador = async () => {
    setPidiendo(true);
    setMensaje(null);
    try {
      const r = await fetch("/api/ia/documentacion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appId, tipo: "pagina", pagina: pagina.id, definicionPagina: pagina }) });
      const d = (await r.json()) as { ayuda?: AyudaPagina; avisos?: string[]; error?: string };
      if (!r.ok || !d.ayuda) return setMensaje(d.error ?? "La IA no ha podido");
      hacer({ op: "cambiarPagina", pagina: pagina.id, ruta: ["ayuda"], valor: d.ayuda }, `Borrador de la IA de la ayuda (${pagina.id})`);
      setMensaje(`Borrador de la IA puesto: revísalo y márcalo como revisado.${d.avisos?.length ? ` ${d.avisos.join(" ")}` : ""}`);
    } catch {
      setMensaje("No se ha podido hablar con la IA");
    } finally {
      setPidiendo(false);
    }
  };
  const notas = Object.entries(a.componentes ?? {});
  const sinRevisar = !estaRevisado(a.origen);
  return (
    <div className="ayuda-pagina" role="group" aria-label="Ayuda para el usuario">
      {sinRevisar && (
        <p className="ayuda-borrador" role="status">
          Borrador de la IA sin revisar: los usuarios no lo ven hasta que lo marques.{" "}
          <button type="button" className="boton" onClick={() => poner({ origen: { tipo: "ia", revisado: true } }, "Marcar la ayuda como revisada")}>
            <Check size={13} /> Marcar como revisada
          </button>
        </p>
      )}
      <TextoLargo etiqueta="Para qué sirve y cómo se usa" valor={a.texto} filas={6} placeholder={"Párrafos; listas con «- »; títulos con «## »; **negrita** para lo que se pulsa"} alCambiar={(t) => editado({ texto: t }, "Texto de la ayuda")} />
      {notas.map(([id, t]) => {
        const n = nodos.find((x) => x.id === id);
        return (
          <div key={id} className="ayuda-nota">
            <TextoLargo etiqueta={`Nota de ${n ? nombreComponente(n) : id} (${id})`} valor={t} filas={2} alCambiar={(v) => editado({ componentes: { ...a.componentes, [id]: v } }, `Nota de ${id}`)} />
            <button type="button" className="boton-texto" aria-label={`Quitar la nota de ${id}`} onClick={() => { const c = { ...a.componentes }; delete c[id]; editado({ componentes: Object.keys(c).length ? c : undefined }, `Quitar la nota de ${id}`); }}>
              <Trash2 size={12} />
            </button>
          </div>
        );
      })}
      <div className="ayuda-fila">
        <select className="entrada" aria-label="Componente de la nota nueva" value={nuevoComp} onChange={(e) => setNuevoComp(e.target.value)}>
          <option value="">Nota para un componente…</option>
          {nodos.filter((n) => !a.componentes?.[n.id]).map((n) => (
            <option key={n.id} value={n.id}>
              {nombreComponente(n)} ({n.id})
            </option>
          ))}
        </select>
        <button type="button" className="boton" disabled={!nuevoComp} onClick={() => { editado({ componentes: { ...a.componentes, [nuevoComp]: "" } }, `Nota de ${nuevoComp}`); setNuevoComp(""); }}>
          Añadir nota
        </button>
      </div>
      <CapturaDePagina
        appId={appId}
        pagina={pagina.id}
        nodos={nodos.map((n) => ({ id: n.id, nombre: nombreComponente(n) }))}
        captura={a.captura}
        alPoner={(r) => poner({ captura: r }, r ? "Captura de la pantalla" : "Quitar la captura")}
      />
      {ia && (
        <button type="button" className="boton" disabled={pidiendo} onClick={borrador} title="La IA solo ve la estructura de la página (componentes, etiquetas, acciones), nunca datos">
          {pidiendo ? <Loader2 size={13} className="gira" /> : <Sparkles size={13} />} Borrador de la IA
        </button>
      )}
      {mensaje && <p className="prop-ayuda">{mensaje}</p>}
    </div>
  );
}
