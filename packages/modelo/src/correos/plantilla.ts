/**
 * Rellenar una plantilla de correo: {{ fórmula }} dentro del texto, con un formato opcional al final
 * ({{ #TOTAL | moneda }}, {{ #FEC | fecha }}, {{ #CANT | numero:2 }}). El cuerpo se escribe como la ayuda
 * (párrafos, «- », «## », **negrita**) y sale en HTML sencillo y en texto plano. Lo que viene de los datos se
 * pinta siempre escapado: un valor no puede meter HTML ni cabeceras en el correo.
 * Puro: lo usan el cartero (servidor del cliente) y la vista previa del editor.
 */
import { compilarFormula, evaluarFormula, type FormulaCompilada } from "../formulas/index.js";
import { bloquesDeTexto, trozosNegrita } from "../documentacion/textos.js";
import { escaparHtml, formatearValor } from "../informes/formato.js";
import type { FormatoInforme } from "../informes/esquema.js";
import type { BloqueDoc } from "../documentacion/tecnica.js";
import { MAXIMO_DESTINATARIOS, type PlantillaCorreo } from "./esquema.js";

/** Un error del correo. `permanente`: reintentar no lo arregla (plantilla, fórmula, direcciones). */
export class ErrorCorreo extends Error {
  constructor(
    mensaje: string,
    readonly permanente: boolean,
  ) {
    super(mensaje);
    this.name = "ErrorCorreo";
  }
}

export type TrozoPlantilla = { tipo: "texto"; texto: string } | { tipo: "formula"; formula: string; formato?: FormatoInforme };

const FORMATOS = /\|\s*(texto|numero|moneda|porcentaje|fecha|fechaHora|hora|sino)(?::(\d))?\s*$/;

/** Texto → trozos fijos y fórmulas. Lanza ErrorCorreo si hay un «{{» sin cerrar o vacío. */
export function trozosPlantilla(texto: string): TrozoPlantilla[] {
  const out: TrozoPlantilla[] = [];
  let i = 0;
  while (i < texto.length) {
    const a = texto.indexOf("{{", i);
    if (a < 0) {
      out.push({ tipo: "texto", texto: texto.slice(i) });
      break;
    }
    if (a > i) out.push({ tipo: "texto", texto: texto.slice(i, a) });
    const b = texto.indexOf("}}", a + 2);
    if (b < 0) throw new ErrorCorreo(`«{{» sin cerrar en «${texto.slice(a, a + 30)}»`, true);
    let dentro = texto.slice(a + 2, b).trim();
    if (!dentro) throw new ErrorCorreo("«{{ }}» vacío", true);
    let formato: FormatoInforme | undefined;
    const f = FORMATOS.exec(dentro);
    if (f) {
      formato = { tipo: f[1] as FormatoInforme["tipo"], ...(f[2] !== undefined ? { decimales: Number(f[2]) } : {}) };
      dentro = dentro.slice(0, f.index).trim();
    }
    out.push({ tipo: "formula", formula: dentro, ...(formato ? { formato } : {}) });
    i = b + 2;
  }
  return out;
}

/** Las fórmulas de un texto (para el validador): cada una compilada. */
export function formulasDeTexto(texto: string | undefined): FormulaCompilada[] {
  if (!texto) return [];
  return trozosPlantilla(texto).flatMap((t) => (t.tipo === "formula" ? [compilarFormula(t.formula)] : []));
}

/** Lo que usa una plantilla (asunto, cuerpo, responder a, adjunto): campos del registro (#CAMPO) y datos.X. */
export function usosDePlantilla(p: PlantillaCorreo): { campos: string[]; datos: string[] } {
  const campos = new Set<string>();
  const datos = new Set<string>();
  const textos = [p.asunto, p.cuerpo, p.responderA, p.adjunto?.nombre, ...Object.values(p.adjunto?.parametros ?? {}).map((f) => `{{ ${f} }}`)];
  for (const t of textos) {
    let fs: FormulaCompilada[] = [];
    try {
      fs = formulasDeTexto(t);
    } catch {
      continue;
    }
    for (const f of fs) {
      if (!f.ok) continue;
      for (const c of f.dependencias.campos) campos.add(c);
      for (const c of f.dependencias.contexto) if (c.startsWith("datos.") && c.split(".")[1]) datos.add(c.split(".")[1]!);
    }
  }
  return { campos: [...campos], datos: [...datos] };
}

/** Los datos.X que usa una plantilla, en orden y sin repetir. */
export const datosDePlantilla = (p: PlantillaCorreo): string[] => usosDePlantilla(p).datos;

export interface DatosCorreo {
  /** El registro (TABLA/CLAVE de la fila), con los campos de los maestros que pidan las fórmulas (CLT.NAME). */
  registro?: Record<string, unknown> | null;
  /** DATOS de la fila (JSON). */
  datos?: Record<string, unknown> | null;
  zonaHoraria?: string;
  ahora?: () => Date;
}

/** Un valor para el texto: sin formato, los números tal cual (con coma decimal) y los sí/no como «Sí»/«No». */
function textoDe(v: unknown, f: FormatoInforme | undefined): string {
  if (f) return formatearValor(v, f);
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v).replace(".", ",");
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Rellena un texto: cada {{ fórmula }} con su valor. Una fórmula que no compila o falla → ErrorCorreo permanente. */
export function rellenarTexto(texto: string, d: DatosCorreo): string {
  return trozosPlantilla(texto)
    .map((t) => {
      if (t.tipo === "texto") return t.texto;
      const f = compilarFormula(t.formula);
      if (!f.ok) throw new ErrorCorreo(`Fórmula con error en «${t.formula}»: ${f.error.message}`, true);
      try {
        const v = evaluarFormula(f, {
          registro: d.registro ?? undefined,
          contexto: { datos: d.datos ?? {} },
          ...(d.zonaHoraria ? { zonaHoraria: d.zonaHoraria } : {}),
          ...(d.ahora ? { ahora: d.ahora } : {}),
        });
        return textoDe(v, t.formato);
      } catch (e) {
        throw new ErrorCorreo(`No se pudo calcular «${t.formula}»: ${e instanceof Error ? e.message : String(e)}`, true);
      }
    })
    .join("");
}

/** Una línea (asunto, nombre): sin saltos ni caracteres de control (no se pueden colar cabeceras). */
const unaLinea = (t: string, max: number) =>
  t
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

export interface CorreoCompuesto {
  asunto: string;
  texto: string;
  html: string;
  responderA: string[];
  /** Nombre del PDF adjunto (sin ruta) y los parámetros ya calculados del informe. */
  adjunto?: { informe: string; nombre: string; parametros: Record<string, unknown>; siFalla: "error" | "sinAdjunto" };
}

function textoPlano(bloques: BloqueDoc[]): string {
  const sinNegrita = (t: string) => t.replace(/\*\*(.+?)\*\*/g, "$1");
  return bloques
    .map((b) => {
      if (b.tipo === "subtitulo") return sinNegrita(b.texto).toUpperCase();
      if (b.tipo === "lista") return b.items.map((x) => `- ${sinNegrita(x)}`).join("\n");
      if (b.tipo === "parrafo") return sinNegrita(b.texto);
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

const negritas = (t: string) => trozosNegrita(t).map((x) => (x.negrita ? `<strong>${escaparHtml(x.texto)}</strong>` : escaparHtml(x.texto))).join("");

/** HTML sencillo, con estilos en línea (lo que aguantan los clientes de correo), sin imágenes ni enlaces externos. */
function htmlDe(bloques: BloqueDoc[], remitente: string | undefined): string {
  const cuerpo = bloques
    .map((b) => {
      if (b.tipo === "subtitulo") return `<h2 style="font-size:17px;margin:20px 0 8px;color:#111827">${negritas(b.texto)}</h2>`;
      if (b.tipo === "lista") return `<ul style="margin:0 0 14px;padding-left:22px">${b.items.map((x) => `<li style="margin:3px 0">${negritas(x)}</li>`).join("")}</ul>`;
      if (b.tipo === "parrafo") return `<p style="margin:0 0 14px">${negritas(b.texto)}</p>`;
      return "";
    })
    .join("");
  const pie = remitente ? `<p style="margin:24px 0 0;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280">${escaparHtml(remitente)}</p>` : "";
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0;background:#ffffff"><div style="max-width:640px;margin:0 auto;padding:24px 20px;font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2937">${cuerpo}${pie}</div></body></html>`;
}

/**
 * Compone el correo de una plantilla: asunto, texto, HTML y el adjunto con sus parámetros calculados.
 * Los valores se meten DESPUÉS de partir el cuerpo en bloques: un dato con saltos de línea o «## » no cambia la
 * estructura del correo.
 */
export function componerCorreo(p: PlantillaCorreo, d: DatosCorreo, o: { remitente?: string } = {}): CorreoCompuesto {
  const asunto = unaLinea(rellenarTexto(p.asunto, d), 300);
  if (!asunto) throw new ErrorCorreo("El asunto sale vacío", true);
  const enLinea = (t: string) => unaLinea(rellenarTexto(t, d), 5000);
  const bloques: BloqueDoc[] = bloquesDeTexto(p.cuerpo).map((b) =>
    b.tipo === "lista" ? { ...b, items: b.items.map(enLinea) } : b.tipo === "parrafo" || b.tipo === "subtitulo" ? { ...b, texto: enLinea(b.texto) } : b,
  );
  const responderA = p.responderA ? direcciones(rellenarTexto(p.responderA, d), "Responder a") : [];
  const out: CorreoCompuesto = { asunto, texto: textoPlano(bloques), html: htmlDe(bloques, o.remitente), responderA };
  if (p.adjunto) {
    const parametros: Record<string, unknown> = {};
    for (const [k, f] of Object.entries(p.adjunto.parametros)) {
      const c = compilarFormula(f);
      if (!c.ok) throw new ErrorCorreo(`Parámetro ${k} del informe: ${c.error.message}`, true);
      parametros[k] = evaluarFormula(c, { registro: d.registro ?? undefined, contexto: { datos: d.datos ?? {} }, ...(d.zonaHoraria ? { zonaHoraria: d.zonaHoraria } : {}) });
    }
    const nombre = (p.adjunto.nombre ? unaLinea(rellenarTexto(p.adjunto.nombre, d), 120) : "").replace(/[\\/:*?"<>|]+/g, "-") || p.adjunto.informe;
    out.adjunto = { informe: p.adjunto.informe, nombre: `${nombre}.pdf`, parametros, siFalla: p.adjunto.siFalla };
  }
  return out;
}

const RE_DIRECCION = /^[^\s@,;<>"'()[\]\\]+@[^\s@,;<>"'()[\]\\]+\.[^\s@,;<>"'()[\]\\]{2,}$/;

/**
 * «a@x.es, b@y.com; c@z.org» → lista. Una dirección mal escrita → ErrorCorreo permanente (reintentar no la arregla).
 */
export function direcciones(texto: string | null | undefined, campo = "PARA", maximo = MAXIMO_DESTINATARIOS): string[] {
  const lista = String(texto ?? "")
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  for (const x of lista) if (x.length > 254 || !RE_DIRECCION.test(x)) throw new ErrorCorreo(`${campo}: «${x.slice(0, 80)}» no es una dirección de correo`, true);
  if (lista.length > maximo) throw new ErrorCorreo(`${campo}: más de ${maximo} direcciones`, true);
  const vistas = new Set<string>();
  return lista.filter((x) => !vistas.has(x.toLowerCase()) && vistas.add(x.toLowerCase()));
}
