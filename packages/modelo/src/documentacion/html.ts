/**
 * La documentación en HTML: se lee en el editor y se imprime o guarda en PDF (A4, con índice y saltos limpios).
 * Todo el texto va escapado; no lleva scripts ni nada de fuera.
 */
import { escaparHtml as e } from "../informes/formato.js";
import type { BloqueDoc, DocumentoApp } from "./tecnica.js";
import { trozosNegrita } from "./textos.js";

/** Texto escapado con las **negritas** de los textos de ayuda. */
const conNegrita = (t: string) => trozosNegrita(t).map((x) => (x.negrita ? `<strong>${e(x.texto)}</strong>` : e(x.texto))).join("");

const CSS = `
@page{size:A4;margin:16mm 14mm 18mm}
*{box-sizing:border-box}
body{font:10.5pt/1.45 Inter,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1f2937;margin:0;padding:24px;max-width:960px;margin:auto;background:#fff}
h1{font-size:22pt;margin:0 0 2px}
.sub{color:#5b6472;margin:0 0 18px}
h2{font-size:15pt;border-bottom:2px solid #2563eb;padding-bottom:3px;margin:28px 0 10px;break-after:avoid}
h3{font-size:11.5pt;margin:16px 0 6px;break-after:avoid}
table{border-collapse:collapse;width:100%;margin:6px 0 10px;font-size:9pt;break-inside:auto}
th,td{border:1px solid #d6dbe1;padding:3px 6px;text-align:left;vertical-align:top}
th{background:#eef2f7}
tr{break-inside:avoid}
pre{background:#f6f8fa;border:1px solid #e2e8f0;border-radius:4px;padding:8px 10px;font:8.5pt/1.4 "JetBrains Mono",Consolas,monospace;white-space:pre-wrap;break-inside:avoid}
.aviso{background:#fff7e6;border-left:3px solid #f59e0b;padding:4px 8px;margin:6px 0;font-size:9.5pt}
nav.indice{border:1px solid #d6dbe1;border-radius:6px;padding:8px 14px;margin-bottom:10px}
nav.indice ol{margin:4px 0;padding-left:18px}
nav.indice a{color:#1d4ed8;text-decoration:none}
figure.captura{margin:8px 0 12px;break-inside:avoid}figure.captura img{max-width:100%;border:1px solid #d6dbe1;border-radius:6px;box-shadow:0 1px 3px #0001}
.pie{color:#5b6472;font-size:8.5pt;margin-top:28px;border-top:1px solid #d6dbe1;padding-top:6px}
@media print{body{padding:0;max-width:none}nav.indice{break-after:page}h2{break-before:auto}a{color:inherit}}
`;

/** De dónde sale la imagen de un recurso (por defecto, la ruta del runtime). */
export type FuenteRecurso = (recurso: string) => string;
const RECURSO_RUNTIME: FuenteRecurso = (r) => `/api/recurso/${r.split("/").map(encodeURIComponent).join("/")}`;

function bloque(b: BloqueDoc, src: FuenteRecurso): string {
  switch (b.tipo) {
    case "parrafo":
      return `<p>${conNegrita(b.texto)}</p>`;
    case "subtitulo":
      return `<h3${b.id ? ` id="${e(b.id)}"` : ""}>${e(b.texto)}</h3>`;
    case "lista":
      return `<ul>${b.items.map((i) => `<li>${conNegrita(i)}</li>`).join("")}</ul>`;
    case "codigo":
      return `<pre>${e(b.texto)}</pre>`;
    case "aviso":
      return `<div class="aviso">${e(b.texto)}</div>`;
    case "imagen":
      return `<figure class="captura"><img src="${e(src(b.recurso))}" alt="${e(b.alt)}"></figure>`;
    case "tabla": {
      const cab = b.columnas.some((c) => c) ? `<thead><tr>${b.columnas.map((c) => `<th>${e(c)}</th>`).join("")}</tr></thead>` : "";
      return `<table>${cab}<tbody>${b.filas.map((f) => `<tr>${f.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    }
  }
}

/** Documento HTML completo (para ver, imprimir o descargar). */
export function documentoHtmlApp(d: DocumentoApp, o: { src?: FuenteRecurso } = {}): string {
  const src = o.src ?? RECURSO_RUNTIME;
  const indice = `<nav class="indice" aria-label="Índice"><strong>Índice</strong><ol>${d.secciones.map((s) => `<li><a href="#${e(s.id)}">${e(s.titulo)}</a></li>`).join("")}</ol></nav>`;
  const cuerpo = d.secciones.map((s) => `<section id="${e(s.id)}"><h2>${e(s.titulo)}</h2>${s.bloques.map((b) => bloque(b, src)).join("\n")}</section>`).join("\n");
  const generado = new Date(d.generado);
  const cuando = Number.isNaN(generado.getTime()) ? d.generado : generado.toISOString().slice(0, 16).replace("T", " ");
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${e(d.titulo)}</title><style>${CSS}</style></head><body><h1>${e(d.titulo)}</h1><p class="sub">${e(d.subtitulo)} · generada el ${e(cuando)} (UTC)</p>${indice}${cuerpo}<p class="pie">Generada por Velella a partir de la definición de la app y del esquema de Velneo. Solo estructura: no contiene datos de negocio ni claves.</p></body></html>`;
}
