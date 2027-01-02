/**
 * Páginas colocadas → HTML para ver e imprimir (y, en I2, para el impresor). Todo en mm; los textos escapados.
 * El mismo CSS de texto sirve para medir (`cssTexto`), así lo medido es lo pintado.
 */
import type { EstiloInforme } from "./esquema.js";
import { escaparHtml } from "./formato.js";
import type { MarcaAguaResuelta } from "./motor.js";
import type { ElementoColocado, PaginaColocada } from "./paginador.js";

export interface FuentesInforme {
  cuerpo: string;
  titulos: string;
  mono: string;
}
export const FUENTES_POR_DEFECTO: FuentesInforme = {
  cuerpo: "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  titulos: "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  mono: "'JetBrains Mono', Consolas, 'Courier New', monospace",
};

const ALINEA = { izquierda: "left", centro: "center", derecha: "right", justificado: "justify" } as const;
const VERTICAL = { arriba: "flex-start", centro: "center", abajo: "flex-end" } as const;
const cssColor = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : "#000000");

/** CSS de un texto (sin posición): fuente, tamaño, color, alineación, relleno. */
export function cssTexto(e: EstiloInforme, fuentes: FuentesInforme = FUENTES_POR_DEFECTO): string {
  const p: string[] = [
    `font-family:${fuentes[e.fuente ?? "cuerpo"]}`,
    `font-size:${e.tamano ?? 9}pt`,
    "line-height:1.2",
    `color:${cssColor(e.color ?? "#1f2937")}`,
    `text-align:${ALINEA[e.alineacion ?? "izquierda"]}`,
    `padding:${e.relleno ?? 0}mm`,
    "white-space:pre-wrap",
    "overflow-wrap:anywhere",
    "box-sizing:border-box",
  ];
  if (e.negrita) p.push("font-weight:700");
  if (e.cursiva) p.push("font-style:italic");
  if (e.subrayado) p.push("text-decoration:underline");
  return p.join(";");
}

function cssBorde(e: EstiloInforme): string {
  if (!e.borde) return "";
  const lados = e.borde.lados ?? ["arriba", "abajo", "izquierda", "derecha"];
  const nombres = { arriba: "top", abajo: "bottom", izquierda: "left", derecha: "right" } as const;
  return lados.map((l) => `border-${nombres[l]}:${e.borde!.grosor}pt solid ${cssColor(e.borde!.color ?? "#1f2937")}`).join(";");
}

const pos = (e: ElementoColocado) => `left:${e.x}mm;top:${e.y}mm;width:${e.ancho}mm;height:${e.alto}mm`;

function elementoHtml(e: ElementoColocado, fuentes: FuentesInforme): string {
  switch (e.tipo) {
    case "texto": {
      const extra = [e.estilo.fondo ? `background:${cssColor(e.estilo.fondo)}` : "", cssBorde(e.estilo), `justify-content:${VERTICAL[e.estilo.vertical ?? "arriba"]}`].filter(Boolean).join(";");
      return `<div class="vf-inf-t" style="${pos(e)};${cssTexto(e.estilo, fuentes)};${extra}">${escaparHtml(e.texto)}</div>`;
    }
    case "linea": {
      const trazo = { continuo: "solid", discontinuo: "dashed", punteado: "dotted" }[e.trazo];
      const vertical = e.ancho <= 0.01 && e.alto > 0;
      const s = vertical ? `left:${e.x}mm;top:${e.y}mm;height:${e.alto}mm;width:0;border-left:${e.grosor}pt ${trazo} ${cssColor(e.color)}` : `left:${e.x}mm;top:${e.y}mm;width:${e.ancho}mm;height:0;border-top:${e.grosor}pt ${trazo} ${cssColor(e.color)}`;
      return `<div class="vf-inf-e" style="${s}"></div>`;
    }
    case "rectangulo":
      return `<div class="vf-inf-e" style="${pos(e)};box-sizing:border-box;${e.grosor > 0 ? `border:${e.grosor}pt solid ${cssColor(e.color)};` : ""}${e.relleno ? `background:${cssColor(e.relleno)};` : ""}border-radius:${e.radio}mm"></div>`;
    case "imagen": {
      // Campo objeto sin descargar (vista previa del editor): un recuadro en su sitio.
      if (!e.src) return e.objeto ? `<div class="vf-inf-e vf-inf-hueco" style="${pos(e)}">Imagen</div>` : "";
      // Solo data: o rutas de la propia app (el impresor no sale a internet).
      if (!/^(data:image\/(png|jpeg|gif|webp|svg\+xml);base64,|\/)/.test(e.src)) return "";
      const ajuste = { encajar: "contain", rellenar: "cover", estirar: "fill" }[e.ajuste];
      return `<img class="vf-inf-e" alt="" src="${escaparHtml(e.src)}" style="${pos(e)};object-fit:${ajuste}">`;
    }
    case "codigo": {
      // Dibujado (SVG de completarDocumento) o, si no hay quien dibuje, un recuadro con lo que lleva.
      if (e.src && /^data:image\/svg\+xml;base64,/.test(e.src)) return `<img class="vf-inf-e" alt="${escaparHtml(e.texto)}" src="${e.src}" style="${pos(e)};object-fit:contain">`;
      return `<div class="vf-inf-e vf-inf-hueco" style="${pos(e)}">${escaparHtml(e.texto)}</div>`;
    }
    case "grafico": {
      const titulo = e.espec.titulo ?? "Gráfico";
      if (e.src && /^data:image\/svg\+xml;base64,/.test(e.src)) return `<img class="vf-inf-e" alt="${escaparHtml(titulo)}" src="${e.src}" style="${pos(e)};object-fit:contain">`;
      return `<div class="vf-inf-e vf-inf-hueco" style="${pos(e)}">${escaparHtml(titulo)}</div>`;
    }
  }
}

function marcaAguaHtml(m: MarcaAguaResuelta, fuentes: FuentesInforme): string {
  return `<div class="vf-inf-marca" aria-hidden="true" style="font-family:${fuentes.titulos};font-size:${m.tamano}pt;color:${cssColor(m.color)};opacity:${m.opacidad};transform:translate(-50%,-50%) rotate(${m.angulo}deg)">${escaparHtml(m.texto)}</div>`;
}

/** CSS común de las páginas (pantalla e impresión). */
export function cssInforme(ancho: number, alto: number): string {
  return [
    `@page{size:${ancho}mm ${alto}mm;margin:0}`,
    `.vf-inf-pagina{position:relative;width:${ancho}mm;height:${alto}mm;overflow:hidden;background:#fff;color:#1f2937;box-sizing:border-box}`,
    ".vf-inf-t,.vf-inf-e{position:absolute;margin:0}",
    ".vf-inf-t{display:flex;flex-direction:column;overflow:hidden}",
    ".vf-inf-hueco{box-sizing:border-box;border:0.3mm dashed #94a3b8;background:#f1f5f9;color:#475569;font:6pt/1.2 monospace;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden;overflow-wrap:anywhere;padding:0.5mm}",
    ".vf-inf-marca{position:absolute;left:50%;top:50%;white-space:nowrap;font-weight:700;pointer-events:none;user-select:none}",
    "@media print{.vf-inf-pagina{break-after:page;box-shadow:none!important;margin:0!important}.vf-inf-pagina:last-child{break-after:auto}}",
  ].join("\n");
}

/** Las páginas en HTML (sin <html>): un div por página. */
export function htmlPaginas(paginas: readonly PaginaColocada[], medidas: { ancho: number; alto: number }, fuentes: FuentesInforme = FUENTES_POR_DEFECTO): string {
  return paginas
    .map((p) => `<div class="vf-inf-pagina" data-pagina="${p.numero}" style="width:${medidas.ancho}mm;height:${medidas.alto}mm">${p.marcaAgua ? marcaAguaHtml(p.marcaAgua, fuentes) : ""}${p.elementos.map((e) => elementoHtml(e, fuentes)).join("")}</div>`)
    .join("\n");
}

/** Documento completo (para el impresor o para guardar). */
export function documentoHtmlInforme(titulo: string, paginas: readonly PaginaColocada[], medidas: { ancho: number; alto: number }, fuentes: FuentesInforme = FUENTES_POR_DEFECTO): string {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${escaparHtml(titulo)}</title><style>html,body{margin:0;padding:0}${cssInforme(medidas.ancho, medidas.alto)}</style></head><body>${htmlPaginas(paginas, medidas, fuentes)}</body></html>`;
}
