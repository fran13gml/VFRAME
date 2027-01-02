/**
 * Excel y CSV de un informe (INFORMES-DISENO.md §5.4), a partir del DOCUMENTO LÓGICO: lo mismo que se ve, ya con
 * grupos, totales y listas, pero en filas y columnas. Las columnas salen de la cabecera de columnas (cada texto va
 * a la columna donde empieza); sin cabecera, en el orden de izquierda a derecha.
 * Los números van como números (el Excel suma); lo demás, como el texto que se ve.
 */
import { crearZip } from "../zip.js";
import type { ClaseBanda, DocumentoLogico, ElementoResuelto, InstanciaBanda } from "./motor.js";

export type CeldaExportada = string | number | null;
export interface FilaExportada {
  clase: ClaseBanda | "columnas";
  celdas: CeldaExportada[];
}
export interface TablaExportada {
  columnas: string[];
  filas: FilaExportada[];
}

type Texto = Extract<ElementoResuelto, { tipo: "texto" }>;
const textos = (b: InstanciaBanda): Texto[] => b.elementos.filter((e): e is Texto => e.tipo === "texto" && e.texto.trim() !== "").sort((a, c) => a.x - c.x || a.y - c.y);

/** Lo que va a las celdas: el detalle, grupos, totales y listas (no el título ni la cabecera/pie de página). */
const EXPORTABLES = new Set<ClaseBanda>(["cabeceraGrupo", "detalle", "pieGrupo", "resumen", "tituloLista", "cabeceraLista", "detalleLista", "pieLista", "sinDatos"]);

export function tablaDeDocumento(docs: DocumentoLogico | readonly DocumentoLogico[]): TablaExportada {
  const lista = Array.isArray(docs) ? docs : [docs as DocumentoLogico];
  const cab = lista.find((d) => d.cabeceraColumnas)?.cabeceraColumnas ?? null;
  const rangos = cab ? textos(cab).map((t) => ({ desde: t.x, hasta: t.x + t.ancho, titulo: t.texto })) : [];
  const filas: FilaExportada[] = [];
  let ancho = rangos.length;
  for (const doc of lista)
    for (const b of doc.instancias) {
      if (!EXPORTABLES.has(b.clase)) continue;
      const ts = textos(b);
      if (!ts.length) continue;
      const celdas: CeldaExportada[] = [];
      let siguiente = 0;
      for (const t of ts) {
        // La columna donde empieza el texto (un título de grupo a todo lo ancho va en la primera); si ya está
        // ocupada o no hay columna (una lista con otras columnas), la siguiente libre.
        let i = rangos.findIndex((r) => t.x + 0.5 >= r.desde && t.x + 0.5 < r.hasta);
        if (i < siguiente) i = siguiente;
        while (celdas[i] !== undefined) i++;
        celdas[i] = t.crudo ?? t.texto;
        siguiente = i + 1;
      }
      for (let i = 0; i < celdas.length; i++) celdas[i] ??= null;
      ancho = Math.max(ancho, celdas.length);
      filas.push({ clase: b.clase, celdas });
    }
  const columnas = rangos.map((r) => r.titulo);
  while (columnas.length < ancho) columnas.push("");
  return { columnas, filas };
}

// ---------------------------------------------------------------- CSV

const campoCsv = (v: CeldaExportada) => {
  if (v === null) return "";
  const t = typeof v === "number" ? String(v).replace(".", ",") : v;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** CSV para Excel en español: separado por «;», decimales con coma y BOM (acentos bien al abrirlo). */
export function csvDeTabla(t: TablaExportada): string {
  const lineas = [t.columnas, ...t.filas.map((f) => f.celdas)].map((fila) => fila.map(campoCsv).join(";"));
  return `\ufeff${lineas.join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------- Excel (xlsx mínimo, sin dependencias)

const xml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const columnaExcel = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const NEGRITA = new Set<FilaExportada["clase"]>(["columnas", "cabeceraGrupo", "pieGrupo", "resumen", "tituloLista", "cabeceraLista", "pieLista"]);

/** Un .xlsx con una hoja: títulos de columna en negrita y fijos arriba, números como números. */
export function xlsxDeTabla(t: TablaExportada, nombreHoja = "Informe"): Uint8Array {
  const hoja = nombreHoja.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim() || "Informe";
  const filas = [{ clase: "columnas" as const, celdas: t.columnas as CeldaExportada[] }, ...t.filas];
  const cuerpo = filas
    .map((f, r) => {
      const estilo = NEGRITA.has(f.clase) ? ' s="1"' : "";
      const celdas = f.celdas
        .map((v, c) => {
          if (v === null || v === "") return "";
          const ref = `${columnaExcel(c)}${r + 1}`;
          return typeof v === "number" ? `<c r="${ref}"${estilo}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${celdas}</row>`;
    })
    .join("");
  const anchos = t.columnas.map((_, c) => Math.min(60, Math.max(8, ...filas.map((f) => String(f.celdas[c] ?? "").length + 2))));
  const cols = anchos.length ? `<cols>${anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join("")}</cols>` : "";
  return crearZip([
    {
      nombre: "[Content_Types].xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      nombre: "_rels/.rels",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nombre: "xl/workbook.xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(hoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      nombre: "xl/_rels/workbook.xml.rels",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      nombre: "xl/styles.xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    },
    {
      nombre: "xl/worksheets/sheet1.xml",
      contenido: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${cuerpo}</sheetData></worksheet>`,
    },
  ]);
}
