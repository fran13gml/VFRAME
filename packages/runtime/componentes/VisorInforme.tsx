"use client";
/**
 * Visor de informes: mide los textos que crecen con el DOM (las fuentes reales), pagina con el paginador del modelo
 * y pinta las páginas. Imprimir usa el diálogo del navegador («Guardar como PDF» incluido); con `imprimir`, lo abre
 * solo en cuanto están las páginas. El mismo paginador pinta la vista previa del editor y, en I2, el PDF.
 */
import { useEffect, useRef, useState } from "react";
import { cssInforme, cssTexto, htmlPaginas, paginar, type DocumentoLogico, type FuentesInforme, type MedirTexto } from "@velneo-builder/modelo";
import type { PanelPersonalizar } from "@/lib/informes-personalizar";
import { PersonalizarInforme } from "./PersonalizarInforme";

const FUENTES: FuentesInforme = { cuerpo: "var(--fuente, system-ui, sans-serif)", titulos: "var(--fuente-titulos, var(--fuente, system-ui, sans-serif))", mono: "ui-monospace, Consolas, monospace" };
const PX_A_MM = 25.4 / 96;

function medidorDom(): { medir: MedirTexto; quitar: () => void } {
  const caja = document.createElement("div");
  caja.setAttribute("aria-hidden", "true");
  caja.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden;";
  document.body.appendChild(caja);
  const medidas = new Map<string, number>();
  const medir: MedirTexto = (texto, ancho, estilo) => {
    const clave = `${ancho}|${JSON.stringify(estilo)}|${texto}`;
    const guardada = medidas.get(clave);
    if (guardada !== undefined) return guardada;
    const d = document.createElement("div");
    d.style.cssText = `${cssTexto(estilo, FUENTES)};width:${ancho}mm;height:auto;display:block`;
    d.textContent = texto;
    caja.appendChild(d);
    const mm = d.getBoundingClientRect().height * PX_A_MM;
    caja.removeChild(d);
    medidas.set(clave, mm);
    return mm;
  };
  return { medir, quitar: () => caja.remove() };
}

declare global {
  interface Window {
    /** El impresor (Chromium) espera a esto para imprimir. */
    vfInformeListo?: boolean;
  }
}

export interface DescargasInforme {
  /** Sin impresor en el servidor, null: se imprime desde el navegador. */
  pdf: string | null;
  excel: string;
  csv: string;
}

export function VisorInforme(p: { titulo: string; documentos: DocumentoLogico[]; imprimir: boolean; volver: string | null; impresion?: boolean; descargas?: DescargasInforme; personalizar?: PanelPersonalizar | null }) {
  const { titulo, documentos, imprimir, volver, impresion, descargas } = p;
  const documento = documentos[0]!;
  const [html, setHtml] = useState<string | null>(null);
  const [paginas, setPaginas] = useState(0);
  const [avisos, setAvisos] = useState<string[]>(() => [...new Set(documentos.flatMap((d) => d.avisos))]);
  const impreso = useRef(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      await document.fonts?.ready;
      const m = medidorDom();
      try {
        // Un lote: cada documento se pagina por su cuenta («Página 1 de 2» de cada albarán) y van seguidos.
        const rs = documentos.map((d) => paginar(d, m.medir));
        if (!vivo) return;
        setHtml(rs.map((r, i) => htmlPaginas(r.paginas, documentos[i]!.pagina, FUENTES)).join("\n"));
        setPaginas(rs.reduce((n, r) => n + r.paginas.length, 0));
        setAvisos([...new Set([...documentos.flatMap((d) => d.avisos), ...rs.flatMap((r) => r.avisos)])]);
      } finally {
        m.quitar();
      }
    })();
    return () => {
      vivo = false;
    };
  }, [documentos]);

  useEffect(() => {
    if (html) window.vfInformeListo = true;
  }, [html]);

  useEffect(() => {
    if (html && imprimir && !impresion && !impreso.current) {
      impreso.current = true;
      setTimeout(() => window.print(), 50);
    }
  }, [html, imprimir]);

  return (
    <div className={`vf-informe${impresion ? " vf-informe-impresion" : ""}`} data-paginas={html ? paginas : undefined} data-documentos={documentos.length}>
      <style>{`${cssInforme(documento.pagina.ancho, documento.pagina.alto)}
.vf-informe{background:#e8ebef;min-height:100vh;padding-bottom:2rem}
.vf-informe-barra{position:sticky;top:0;z-index:5;display:flex;gap:.75rem;align-items:center;padding:.6rem 1rem;background:var(--superficie,#fff);border-bottom:1px solid var(--borde,#d6dbe1);font-size:.9rem}
.vf-informe-barra h1{font-size:1rem;margin:0;flex:1}
.vf-informe-paginas{display:flex;flex-direction:column;align-items:center;gap:1rem;padding-top:1rem}
.vf-informe-paginas .vf-inf-pagina{box-shadow:0 1px 4px rgba(0,0,0,.18)}
.vf-informe-barra{flex-wrap:wrap}
.vf-personalizar{flex-basis:100%;display:grid;gap:.6rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));padding:.6rem 0 .2rem;border-top:1px solid var(--borde,#d6dbe1)}
.vf-personalizar fieldset{border:1px solid var(--borde,#d6dbe1);border-radius:6px;padding:.4rem .6rem;display:flex;flex-direction:column;gap:.35rem;margin:0}
.vf-personalizar-columnas{margin:0;padding-left:1.2rem}.vf-personalizar-columnas li{display:flex;gap:.3rem;align-items:center}.vf-personalizar-columnas label{flex:1}
.vf-personalizar-filtro{display:flex;gap:.3rem;flex-wrap:wrap}.vf-personalizar-filtro .entrada{min-width:0;flex:1}
.vf-personalizar-texto{display:flex;flex-direction:column;gap:.2rem}.vf-personalizar-botones{display:flex;gap:.5rem;align-items:center}
.vf-personalizar-estado{margin:0;font-size:.82rem;color:var(--texto-suave,#5b6472);grid-column:1/-1}
.vf-informe-avisos{max-width:60rem;margin:.75rem auto 0;padding:0 1rem}
.vf-informe-impresion{background:none;padding:0}.vf-informe-impresion .vf-informe-barra,.vf-informe-impresion .vf-informe-avisos{display:none!important}body:has(.vf-informe-impresion) .vf-ayuda-boton{display:none!important}.vf-informe-impresion .vf-informe-paginas{display:block;padding:0}.vf-informe-impresion .vf-inf-pagina{box-shadow:none}
@media print{.vf-informe-barra,.vf-informe-avisos,.vf-ayuda,.vf-ayuda-boton{display:none!important}.vf-informe{background:none;padding:0}.vf-informe-paginas{display:block;padding:0}body{margin:0}}`}</style>
      <div className="vf-informe-barra" role="toolbar" aria-label="Informe">
        {volver && (
          <a className="boton" href={volver}>
            ← Volver
          </a>
        )}
        <h1>{titulo}</h1>
        <span aria-live="polite">
          {html ? (paginas === 1 ? "1 página" : `${paginas} páginas`) : "Preparando…"}
          {documentos.length > 1 ? ` · ${documentos.length} documentos` : ""}
        </span>
        {descargas?.pdf && (
          <a className="boton" href={descargas.pdf} download>
            PDF
          </a>
        )}
        {descargas && (
          <>
            <a className="boton" href={descargas.excel} download>
              Excel
            </a>
            <a className="boton" href={descargas.csv} download>
              CSV
            </a>
          </>
        )}
        {p.personalizar && <PersonalizarInforme panel={p.personalizar} />}
        <button type="button" className="boton boton-primario" disabled={!html} onClick={() => window.print()}>
          Imprimir
        </button>
      </div>
      {avisos.length > 0 && (
        <div className="vf-informe-avisos">
          {avisos.map((a) => (
            <div key={a} className="aviso aviso-error" role="alert">
              {a}
            </div>
          ))}
        </div>
      )}
      {html ? <div className="vf-informe-paginas" dangerouslySetInnerHTML={{ __html: html }} /> : <div className="vf-informe-paginas">Preparando el informe…</div>}
    </div>
  );
}
