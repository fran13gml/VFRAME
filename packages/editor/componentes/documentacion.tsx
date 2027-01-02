"use client";
/**
 * «Documentación» (INFORMES-Y-DOCUMENTACION.md §4, D1): la documentación técnica de la app, generada ahora mismo de
 * la definición y del esquema. Se lee aquí, se imprime o guarda en PDF con el navegador y se descarga en HTML.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Printer } from "lucide-react";
import { documentacionTecnica, documentoHtmlApp, ficheroDe, validarEstructura, type VersionDoc } from "@velneo-builder/modelo";
import { accionVersionesApp } from "@/app/acciones";
import { useEditor } from "./estado";

export function VistaDocumentacion() {
  const ed = useEditor();
  const [versiones, setVersiones] = useState<VersionDoc[] | null>(null);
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
  const html = useMemo(() => {
    const cargada = validarEstructura(ed.app.app, ed.app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada;
    if (!cargada) return documentoHtmlApp({ titulo: `${ed.app.app.nombre} — Documentación técnica`, subtitulo: "La definición tiene errores de estructura", generado: new Date().toISOString(), secciones: [{ id: "errores", titulo: "No se puede generar", bloques: [{ tipo: "aviso", texto: "Corrige los errores del panel de problemas y vuelve aquí." }] }] });
    return documentoHtmlApp(documentacionTecnica(cargada, ed.esquema, { versiones: versiones ?? [] }));
  }, [ed.app, ed.esquema, versiones]);
  const descargar = () => {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ed.app.app.id}-documentacion-tecnica.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="vista-documentacion" aria-label="Documentación">
      <div className="vista-documentacion-barra">
        <h2>Documentación técnica</h2>
        <span className="prop-ayuda">Se genera ahora de la definición y del esquema: siempre al día. Solo estructura, sin datos ni claves.</span>
        <button type="button" className="boton" onClick={() => marco.current?.contentWindow?.print()}>
          <Printer size={13} /> Imprimir o guardar en PDF
        </button>
        <button type="button" className="boton-texto" onClick={descargar}>
          <Download size={13} /> Descargar HTML
        </button>
      </div>
      {/* Sin scripts (sandbox sin allow-scripts); same-origin solo para poder imprimirla desde aquí. */}
      <iframe ref={marco} title="Documentación técnica de la app" className="vista-documentacion-marco" sandbox="allow-same-origin allow-modals" srcDoc={html} />
    </section>
  );
}
