"use client";
/**
 * Visor de informes: mide los textos que crecen con el DOM (las fuentes reales), pagina con el paginador del modelo
 * y pinta las páginas. Imprimir usa el diálogo del navegador («Guardar como PDF» incluido); con `imprimir`, lo abre
 * solo en cuanto están las páginas. El mismo paginador pinta la vista previa del editor y, en I2, el PDF.
 */
import { useEffect, useRef, useState } from "react";
import { cssInforme, cssTexto, htmlPaginas, paginar, type DocumentoLogico, type FuentesInforme, type MedirTexto } from "@velneo-builder/modelo";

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

export function VisorInforme({ titulo, documento, imprimir, volver }: { titulo: string; documento: DocumentoLogico; imprimir: boolean; volver: string | null }) {
  const [html, setHtml] = useState<string | null>(null);
  const [paginas, setPaginas] = useState(0);
  const [avisos, setAvisos] = useState<string[]>(documento.avisos);
  const impreso = useRef(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      await document.fonts?.ready;
      const m = medidorDom();
      try {
        const r = paginar(documento, m.medir);
        if (!vivo) return;
        setHtml(htmlPaginas(r.paginas, documento.pagina, FUENTES));
        setPaginas(r.paginas.length);
        setAvisos([...documento.avisos, ...r.avisos]);
      } finally {
        m.quitar();
      }
    })();
    return () => {
      vivo = false;
    };
  }, [documento]);

  useEffect(() => {
    if (html && imprimir && !impreso.current) {
      impreso.current = true;
      setTimeout(() => window.print(), 50);
    }
  }, [html, imprimir]);

  return (
    <div className="vf-informe" data-paginas={html ? paginas : undefined}>
      <style>{`${cssInforme(documento.pagina.ancho, documento.pagina.alto)}
.vf-informe{background:#e8ebef;min-height:100vh;padding-bottom:2rem}
.vf-informe-barra{position:sticky;top:0;z-index:5;display:flex;gap:.75rem;align-items:center;padding:.6rem 1rem;background:var(--superficie,#fff);border-bottom:1px solid var(--borde,#d6dbe1);font-size:.9rem}
.vf-informe-barra h1{font-size:1rem;margin:0;flex:1}
.vf-informe-paginas{display:flex;flex-direction:column;align-items:center;gap:1rem;padding-top:1rem}
.vf-informe-paginas .vf-inf-pagina{box-shadow:0 1px 4px rgba(0,0,0,.18)}
.vf-informe-avisos{max-width:60rem;margin:.75rem auto 0;padding:0 1rem}
@media print{.vf-informe-barra,.vf-informe-avisos,.vf-ayuda,.vf-ayuda-boton{display:none!important}.vf-informe{background:none;padding:0}.vf-informe-paginas{display:block;padding:0}body{margin:0}}`}</style>
      <div className="vf-informe-barra" role="toolbar" aria-label="Informe">
        {volver && (
          <a className="boton" href={volver}>
            ← Volver
          </a>
        )}
        <h1>{titulo}</h1>
        <span aria-live="polite">{html ? (paginas === 1 ? "1 página" : `${paginas} páginas`) : "Preparando…"}</span>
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
