"use client";
/**
 * «Documentación» (INFORMES-Y-DOCUMENTACION.md §4): la técnica (D1) y la guía de usuario de cada rol (D2), generadas
 * ahora mismo de la definición y del esquema. Se leen aquí, se imprimen o guardan en PDF con el navegador y se
 * descargan en HTML. Debajo, las guías de usuario: se escriben a mano o con un borrador de la IA (solo estructura).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, Download, Loader2, Plus, Printer, Sparkles, Trash2 } from "lucide-react";
import { documentacionTecnica, documentacionUsuario, documentoHtmlApp, estaRevisado, ficheroDe, validarEstructura, type GuiaApp, type VersionDoc } from "@velneo-builder/modelo";
import { accionImagenRecurso, accionVersionesApp } from "@/app/acciones";
import { useCapturas } from "./capturas";
import { useEditor } from "./estado";
import { useIADisponible } from "./pedir-ia";

export function VistaDocumentacion() {
  const ed = useEditor();
  const [versiones, setVersiones] = useState<VersionDoc[] | null>(null);
  const [doc, setDoc] = useState<string>("tecnica");
  const marco = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let vivo = true;
    accionVersionesApp(ed.appId)
      .then((v) => vivo && setVersiones(v))
      .catch(() => vivo && setVersiones([]));
    return () => {
      vivo = false;
    };
  }, [ed.appId]);
  // Como la revisión y los roles: con la app cargada (valores por defecto incluidos), no con la definición tal cual.
  const cargada = useMemo(() => validarEstructura(ed.app.app, ed.app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada, [ed.app]);
  // Capturas que usa la guía elegida (D3), leídas del almacén de recursos.
  const [imagenes, setImagenes] = useState<Record<string, string>>({});
  const rutasCapturas = useMemo(() => {
    if (!cargada || !doc.startsWith("rol:")) return [];
    const r = new Set<string>();
    for (const s of documentacionUsuario(cargada, doc.slice(4)).secciones) for (const b of s.bloques) if (b.tipo === "imagen") r.add(b.recurso);
    return [...r].sort();
  }, [cargada, doc]);
  const claveCapturas = rutasCapturas.join("|");
  useEffect(() => {
    let vivo = true;
    Promise.all(rutasCapturas.map(async (r) => [r, (await accionImagenRecurso(ed.appId, r).catch(() => null)) ?? ""] as const)).then((l) => vivo && setImagenes(Object.fromEntries(l)));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed.appId, claveCapturas]);
  const html = useMemo(() => {
    if (!cargada) return documentoHtmlApp({ titulo: `${ed.app.app.nombre} — Documentación`, subtitulo: "La definición tiene errores de estructura", generado: new Date().toISOString(), secciones: [{ id: "errores", titulo: "No se puede generar", bloques: [{ tipo: "aviso", texto: "Corrige los errores del panel de problemas y vuelve aquí." }] }] });
    // Las capturas van dentro (data:): se ven en el marco aislado y el HTML descargado las lleva consigo.
    if (doc.startsWith("rol:")) return documentoHtmlApp(documentacionUsuario(cargada, doc.slice(4)), { src: (r) => imagenes[r] ?? "" });
    return documentoHtmlApp(documentacionTecnica(cargada, ed.esquema, { versiones: versiones ?? [] }));
  }, [cargada, ed.app, ed.esquema, versiones, doc, imagenes]);
  const descargar = () => {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ed.app.app.id}-${doc === "tecnica" ? "documentacion-tecnica" : `guia-${doc.slice(4)}`}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="vista-documentacion" aria-label="Documentación">
      <div className="vista-documentacion-barra">
        <h2>Documentación</h2>
        <select className="entrada" aria-label="Documento" value={doc} onChange={(e) => setDoc(e.target.value)}>
          <option value="tecnica">Técnica (desarrolladores)</option>
          {ed.app.app.roles.map((r) => (
            <option key={r.id} value={`rol:${r.id}`}>
              Guía de usuario · {r.nombre}
            </option>
          ))}
        </select>
        <span className="prop-ayuda">Se genera ahora de la definición: siempre al día. Solo estructura y tus textos, sin datos ni claves.</span>
        <button type="button" className="boton" onClick={() => marco.current?.contentWindow?.print()}>
          <Printer size={13} /> Imprimir o guardar en PDF
        </button>
        <button type="button" className="boton-texto" onClick={descargar}>
          <Download size={13} /> Descargar HTML
        </button>
      </div>
      <GuiasDeUsuario />
      {/* Sin scripts (sandbox sin allow-scripts); same-origin solo para poder imprimirla desde aquí. */}
      <iframe ref={marco} title="Documento de la app" className="vista-documentacion-marco" sandbox="allow-same-origin allow-modals" srcDoc={html} />
    </section>
  );
}

/** Las guías de usuario: tareas paso a paso por rol. */
function GuiasDeUsuario() {
  const ed = useEditor();
  const ia = useIADisponible();
  const guias = Object.entries((ed.app.app.guias ?? {}) as Record<string, GuiaApp>);
  const [capturas] = useCapturas(ed.appId);
  const [rolIA, setRolIA] = useState(ed.app.app.roles[0]?.id ?? "");
  const [tarea, setTarea] = useState("");
  const [pidiendo, setPidiendo] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const paginas = ed.app.paginas.filter((p) => p.tipo !== "formulario");
  const poner = (id: string, g: GuiaApp | undefined, que: string) => ed.hacer({ op: "cambiarApp", ruta: ["guias", id], valor: g }, que);
  const idNuevo = () => {
    let n = guias.length + 1;
    while ((ed.app.app.guias as Record<string, unknown> | undefined)?.[`guia${n}`]) n++;
    return `guia${n}`;
  };
  const pedir = async () => {
    setPidiendo(true);
    setMensaje(null);
    try {
      const r = await fetch("/api/ia/documentacion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appId: ed.appId, tipo: "guia", rol: rolIA, peticion: tarea }) });
      const d = (await r.json()) as { guia?: GuiaApp; avisos?: string[]; error?: string };
      if (!r.ok || !d.guia) return setMensaje(d.error ?? "La IA no ha podido");
      const id = idNuevo();
      poner(id, d.guia, `Borrador de la IA de una guía (${id})`);
      setTarea("");
      setMensaje(`Guía «${d.guia.titulo}» creada como borrador: revísala y márcala como revisada.`);
    } catch {
      setMensaje("No se ha podido hablar con la IA");
    } finally {
      setPidiendo(false);
    }
  };
  return (
    <details className="guias-usuario" open={guias.length > 0}>
      <summary>
        Guías de usuario <span className="proyecto-cuenta">{guias.length}</span>
      </summary>
      {guias.map(([id, g]) => (
        <EditorGuia key={id} id={id} g={g} paginas={paginas} roles={ed.app.app.roles} capturas={capturas} alCambiar={(x, que) => poner(id, x, que)} />
      ))}
      <div className="ayuda-fila">
        <button type="button" className="boton" onClick={() => { const id = idNuevo(); poner(id, { titulo: "Nueva guía", roles: [], pasos: [{ texto: "Primer paso" }] }, `Guía nueva (${id})`); }}>
          <Plus size={13} /> Guía nueva
        </button>
        {ia && (
          <>
            <select className="entrada" aria-label="Rol de la guía de la IA" value={rolIA} onChange={(e) => setRolIA(e.target.value)}>
              {ed.app.app.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
            <input className="entrada" aria-label="Tarea de la guía" placeholder="Qué tarea explicar: «dar de alta un pedido»" value={tarea} onChange={(e) => setTarea(e.target.value)} />
            <button type="button" className="boton" disabled={pidiendo || !tarea.trim()} onClick={pedir} title="La IA solo ve la estructura de las páginas del rol, nunca datos. Usa lo guardado.">
              {pidiendo ? <Loader2 size={13} className="gira" /> : <Sparkles size={13} />} Borrador de la IA
            </button>
          </>
        )}
      </div>
      {mensaje && (
        <p className="prop-ayuda" role="status">
          {mensaje}
        </p>
      )}
    </details>
  );
}

function EditorGuia(p: { id: string; g: GuiaApp; paginas: { id: string; titulo?: string }[]; roles: { id: string; nombre: string }[]; capturas: string[]; alCambiar: (g: GuiaApp | undefined, que: string) => void }) {
  const { g, id } = p;
  const poner = (c: Partial<GuiaApp>, que: string) => p.alCambiar({ ...g, ...c } as GuiaApp, `${que} (${id})`);
  const paso = (i: number, c: Partial<GuiaApp["pasos"][number]>, que: string) =>
    poner({ pasos: g.pasos.map((x, j) => {
      if (j !== i) return x;
      const n = { ...x, ...c } as Record<string, unknown>;
      for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === "") delete n[k];
      return n as GuiaApp["pasos"][number];
    }) }, que);
  return (
    <details className="guia" data-guia={id}>
      <summary>
        {g.titulo} {!estaRevisado(g.origen) && <span className="etiqueta-aviso">borrador de la IA</span>}
      </summary>
      {!estaRevisado(g.origen) && (
        <p className="ayuda-borrador">
          Borrador de la IA sin revisar: los usuarios no la ven hasta que la marques.{" "}
          <button type="button" className="boton" onClick={() => poner({ origen: { tipo: "ia", revisado: true } }, "Marcar la guía como revisada")}>
            <Check size={13} /> Marcar como revisada
          </button>
        </p>
      )}
      <label className="ayuda-campo">
        <span>Título de {id}</span>
        <input className="entrada" defaultValue={g.titulo} onBlur={(e) => e.target.value.trim() && e.target.value !== g.titulo && poner({ titulo: e.target.value.trim() }, "Título de la guía")} />
      </label>
      <label className="ayuda-campo">
        <span>Cuándo sirve ({id})</span>
        <input className="entrada" defaultValue={g.resumen ?? ""} onBlur={(e) => e.target.value !== (g.resumen ?? "") && poner({ resumen: e.target.value || undefined }, "Cuándo sirve la guía")} />
      </label>
      <fieldset className="inf-grupo">
        <legend>Para qué roles (ninguno marcado: todos)</legend>
        {p.roles.map((r) => (
          <label key={r.id}>
            <input type="checkbox" checked={g.roles.includes(r.id)} onChange={(e) => poner({ roles: e.target.checked ? [...g.roles, r.id] : g.roles.filter((x) => x !== r.id) }, `Rol ${r.id} de la guía`)} /> {r.nombre} ({id})
          </label>
        ))}
      </fieldset>
      <ol className="guia-pasos">
        {g.pasos.map((x, i) => (
          <li key={i}>
            <textarea className="entrada" rows={2} aria-label={`Paso ${i + 1} de ${id}`} defaultValue={x.texto} onBlur={(e) => e.target.value.trim() && e.target.value !== x.texto && paso(i, { texto: e.target.value.trim() }, `Paso ${i + 1} de la guía`)} />
            <select className="entrada" aria-label={`Página del paso ${i + 1} de ${id}`} value={x.pagina ?? ""} onChange={(e) => paso(i, { pagina: e.target.value || undefined, componente: undefined }, `Página del paso ${i + 1}`)}>
              <option value="">(sin página)</option>
              {p.paginas.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.titulo ?? pg.id}
                </option>
              ))}
            </select>
            <select className="entrada" aria-label={`Captura del paso ${i + 1} de ${id}`} value={x.captura ?? ""} onChange={(e) => paso(i, { captura: e.target.value || undefined }, `Captura del paso ${i + 1}`)} title="Las capturas se hacen desde la ayuda de cada página (panel de la página)">
              <option value="">(sin captura)</option>
              {[...new Set([...p.capturas, ...(x.captura ? [x.captura] : [])])].map((c) => (
                <option key={c} value={c}>
                  {c.slice("capturas/".length)}
                </option>
              ))}
            </select>
            <button type="button" className="boton-texto" aria-label={`Subir el paso ${i + 1} de ${id}`} disabled={i === 0} onClick={() => { const n = [...g.pasos]; [n[i - 1], n[i]] = [n[i]!, n[i - 1]!]; poner({ pasos: n }, `Subir el paso ${i + 1}`); }}>
              <ArrowUp size={12} />
            </button>
            <button type="button" className="boton-texto" aria-label={`Quitar el paso ${i + 1} de ${id}`} disabled={g.pasos.length === 1} onClick={() => poner({ pasos: g.pasos.filter((_, j) => j !== i) }, `Quitar el paso ${i + 1}`)}>
              <Trash2 size={12} />
            </button>
          </li>
        ))}
      </ol>
      <div className="ayuda-fila">
        <button type="button" className="boton" disabled={g.pasos.length >= 40} onClick={() => poner({ pasos: [...g.pasos, { texto: "Nuevo paso" }] }, "Añadir un paso")}>
          <Plus size={13} /> Paso
        </button>
        <button type="button" className="boton-texto peligro" onClick={() => p.alCambiar(undefined, `Quitar la guía ${id}`)}>
          <Trash2 size={12} /> Quitar la guía
        </button>
      </div>
    </details>
  );
}
