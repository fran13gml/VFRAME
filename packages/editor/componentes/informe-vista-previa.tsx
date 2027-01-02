"use client";
/** Vista previa de un informe con datos de muestra: el mismo motor y el mismo paginador que la app. */
import { useEffect, useState } from "react";
import { completarDocumentos, construirDocumento, informesDeApp, svgDeGrafico, type ModuloECharts, cssInforme, cssTexto, datosDeMuestra, evaluarFormula, htmlPaginas, paginar, type Informe, type MedirTexto } from "@velneo-builder/modelo";
import { svgDeCodigoNavegador } from "@/lib/codigos-navegador";
import { useEditor } from "./estado";

let echartsNavegador: Promise<ModuloECharts> | null = null;
/** Gráficos en el navegador del editor: el mismo ECharts y la misma opción que en el servidor. */
async function svgDeGraficoNavegador(espec: Parameters<typeof svgDeGrafico>[1]) {
  echartsNavegador ??= import("echarts").then((m) => m as unknown as ModuloECharts);
  return svgDeGrafico(await echartsNavegador, espec);
}

const PX_A_MM = 25.4 / 96;

/** Vista previa con datos de muestra: el mismo motor y paginador que la app. */
export function VistaPreviaInforme(p: { inf: Informe }) {
  const { esquema, app } = useEditor();
  const informesApp = app.app.informes;
  const [res, setRes] = useState<{ html: string; paginas: number; avisos: string[]; medidas: { ancho: number; alto: number } } | null>(null);
  useEffect(() => {
    let vigente = true;
    const caja = document.createElement("div");
    caja.setAttribute("aria-hidden", "true");
    caja.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden";
    document.body.appendChild(caja);
    const medir: MedirTexto = (t, ancho, estilo) => {
      const d = document.createElement("div");
      d.style.cssText = `${cssTexto(estilo)};width:${ancho}mm;height:auto;display:block`;
      d.textContent = t;
      caja.appendChild(d);
      const mm = d.getBoundingClientRect().height * PX_A_MM;
      caja.removeChild(d);
      return mm;
    };
    void (async () => {
      try {
        const parametros: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(p.inf.parametros)) {
          try {
            parametros[k] = x.inicial ? evaluarFormula(x.inicial) : x.tipo === "numero" ? 1 : x.tipo === "booleano" ? true : x.tipo === "fecha" ? "2026-01-01" : "muestra";
          } catch {
            parametros[k] = null;
          }
        }
        // Subinformes con sus propios datos de muestra (pocas filas).
        const todos = informesDeApp({ informes: informesApp as Record<string, unknown> | undefined });
        const subinformes = (id: string) => (todos[id] ? { informe: todos[id]!, datos: datosDeMuestra(todos[id]!, esquema, 3) } : null);
        const doc = construirDocumento(p.inf, datosDeMuestra(p.inf, esquema), { parametros, usuario: { rol: "muestra", nombre: "Usuario de muestra" }, logo: null, subinformes });
        // Códigos y gráficos se dibujan de verdad (con los datos de muestra); las imágenes de campo quedan como recuadro.
        await completarDocumentos([doc], { codigo: svgDeCodigoNavegador, grafico: svgDeGraficoNavegador }).catch(() => undefined);
        if (!vigente) return;
        const r = paginar(doc, medir);
        setRes({ html: htmlPaginas(r.paginas, doc.pagina), paginas: r.paginas.length, avisos: [...doc.avisos, ...r.avisos], medidas: doc.pagina });
      } finally {
        caja.remove();
      }
    })();
    return () => {
      vigente = false;
    };
  }, [p.inf, esquema, informesApp]);
  if (!res) return <p className="prop-ayuda">Preparando la vista previa…</p>;
  return (
    <div className="informe-vista" data-paginas={res.paginas}>
      <style>{`${cssInforme(res.medidas.ancho, res.medidas.alto)}
.informe-vista-paginas{display:flex;flex-direction:column;align-items:center;gap:12px;background:#e8ebef;padding:12px;max-height:70vh;overflow:auto}
.informe-vista-paginas .vf-inf-pagina{box-shadow:0 1px 4px rgba(0,0,0,.18);flex:none}`}</style>
      <p className="prop-ayuda">
        Con datos de muestra inventados (no se leen datos de Velneo). {res.paginas === 1 ? "1 página" : `${res.paginas} páginas`}.
      </p>
      {res.avisos.length > 0 && (
        <ul className="lista-problemas">
          {res.avisos.map((a) => (
            <li key={a} className="aviso">
              {a}
            </li>
          ))}
        </ul>
      )}
      <div className="informe-vista-paginas" dangerouslySetInnerHTML={{ __html: res.html }} />
    </div>
  );
}
