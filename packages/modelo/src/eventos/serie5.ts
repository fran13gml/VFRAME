/**
 * Comandos de serie, tanda 2 (cuarta parte): imprimir informe (PDF de un proceso), localizador, NFC, RFID por
 * puerto serie y leer texto (OCR). Decisiones en LECTORES.md §8-§11 y COMANDOS-TANDA-2.md §9.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const LECTORES = ["Sistema", "Lectores"] as const;
const FICHEROS = ["Sistema", "Ficheros"] as const;
const DIALOGOS = ["Interfaz", "Diálogos"] as const;

export const ACCIONES_INFORME = ["vista", "imprimir", "descargar", "variable"] as const;
export const TIPOS_NFC = ["texto", "url", "json"] as const;
export const IDIOMAS_OCR = ["spa", "eng", "spa+eng"] as const;
/** Máximo de filas que trae el localizador cada vez (se afina escribiendo). */
export const LIMITE_LOCALIZADOR = 50;

// ---------------------------------------------------------------- imprimir informe

definirComando({
  id: "imprimirInforme",
  nombre: "Imprimir informe",
  velneo: "Imprimir informe",
  carpeta: FICHEROS,
  descripcion:
    "Ejecuta un proceso de Velneo que genera el informe (Exportar informe a fichero PDF) y lo devuelve en base64 en una variable (por defecto PDF). Luego lo enseña en vista previa, lo manda a la impresora, lo descarga o lo deja en una variable fichero.",
  parametros: z.object({
    proceso: prop.proceso({ etiqueta: "Proceso del informe", requerida: true }),
    argumentos: prop.argumentos({ etiqueta: "Variables del proceso", propProceso: "proceso" }),
    variablePdf: prop.texto({ etiqueta: "Variable del proceso con el PDF", defecto: "PDF", ayuda: "Variable local (no privada) del proceso donde deja el PDF en base64." }),
    accion: prop.opciones({
      etiqueta: "Después",
      opciones: ACCIONES_INFORME,
      etiquetas: { vista: "Vista previa (imprimir o descargar desde ahí)", imprimir: "Imprimir directamente", descargar: "Descargar", variable: "Solo guardar en una variable" },
      defecto: "vista",
    }),
    nombre: prop.formula({ etiqueta: "Nombre del fichero", contexto: "evento", ayuda: "Sin .pdf. Por defecto, el del proceso." }),
    variable: prop.variable({ etiqueta: "Guardar en (fichero)", ambito: "local", ayuda: "Opcional (obligatoria con «Solo guardar en una variable»)." }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.ficheros.imprimirInforme",
  texto: (i, e) =>
    `Imprimir informe ( ${s(i, "proceso") || "…"}${Object.entries((i.argumentos as Record<string, unknown>) ?? {})
      .map(([k, v]) => `, ${k} = ${e.f(v)}`)
      .join("")}, ${s(i, "accion") || "vista"} )`,
  ts: (i, e) => `await vf.ficheros.imprimirInforme(${e.cadena(s(i, "proceso"))}, { ${Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => `${k}: ${e.f(v)}`).join(", ")} }, ${JSON.stringify(s(i, "accion") || "vista")});`,
});

// ---------------------------------------------------------------- localizador

definirComando({
  id: "localizar",
  nombre: "Localizador",
  velneo: "Localizador / Seleccionar ficha de la lista",
  carpeta: DIALOGOS,
  descripcion:
    "Abre un buscador para elegir un registro: el usuario escribe y la lista se filtra al momento (en un campo de la tabla, o en una búsqueda de Velneo con índice de palabras, trozos…). Flechas e Intro para elegir. Deja el registro en una variable.",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    origen: prop.opciones({ etiqueta: "Buscar con", opciones: ["campo", "busqueda"], etiquetas: { campo: "Un campo de la tabla (contiene)", busqueda: "Una búsqueda de Velneo (índices)" }, defecto: "campo" }),
    campoBusqueda: prop.campo({ etiqueta: "Campo donde buscar", de: { propTabla: "tabla" }, requerida: true, soloSi: { prop: "origen", no: ["busqueda"] } }),
    busqueda: prop.busqueda({ etiqueta: "Búsqueda", requerida: true, soloSi: { prop: "origen", en: ["busqueda"] } }),
    variableTexto: prop.texto({ etiqueta: "Variable de la búsqueda con lo escrito", requerida: true, placeholder: "PALABRAS", soloSi: { prop: "origen", en: ["busqueda"] } }),
    columnas: prop.camposTabla({ propTabla: "tabla", etiqueta: "Columnas", ayuda: "Lo que se ve en la lista. Vacío: el campo donde se busca." }),
    orden: prop.lista({
      etiqueta: "Orden",
      elemento: { campo: prop.campo({ etiqueta: "Campo", de: { propTabla: "tabla" }, requerida: true }), descendente: prop.booleano({ etiqueta: "De mayor a menor", defecto: false }) },
      titulo: "campo",
      nuevo: () => ({ campo: "" }),
      soloSi: { prop: "origen", no: ["busqueda"] },
    }),
    titulo: prop.formula({ etiqueta: "Título", contexto: "evento" }),
    inicial: prop.formula({ etiqueta: "Texto inicial", contexto: "evento", ayuda: "Opcional: p. ej. lo que ya hay escrito en el campo." }),
    variable: prop.variable({ etiqueta: "Guardar el registro en", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si elige" },
    { clave: "siCancela", etiqueta: "Si cancela" }, { clave: "siError", etiqueta: "Si falla" }],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.ui.localizar",
  texto: (i) => `Localizador ( ${s(i, "tabla") || "…"}, ${i.origen === "busqueda" ? `búsqueda ${s(i, "busqueda") || "…"}` : `en ${s(i, "campoBusqueda") || "…"}`} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.ui.localizar(${e.cadena(s(i, "tabla"))}); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siCancela}}`,
});

// ---------------------------------------------------------------- NFC

const avisoNfc = "Solo Chrome en Android (Web NFC), con el NFC del móvil activado. Etiquetas NDEF (13,56 MHz).";

definirComando({
  id: "leerNfc",
  nombre: "Leer etiqueta NFC",
  velneo: null,
  carpeta: LECTORES,
  descripcion: `Espera a que se acerque una etiqueta o tarjeta NFC al móvil y guarda en un objeto: serie (número de la etiqueta), texto, url y registros (todos). ${avisoNfc}`,
  parametros: z.object({
    titulo: prop.formula({ etiqueta: "Texto", contexto: "evento", ayuda: "P. ej. 'Acerca tu tarjeta de operario'." }),
    variable: prop.variable({ etiqueta: "Guardar en (objeto)", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si lee" },
    { clave: "siCancela", etiqueta: "Si cancela" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.lectores.leerNfc",
  texto: (i) => `Leer etiqueta NFC → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.lectores.leerNfc(); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siCancela}}`,
});

definirComando({
  id: "escribirNfc",
  nombre: "Escribir etiqueta NFC",
  velneo: null,
  carpeta: LECTORES,
  descripcion: `Escribe un texto, una dirección o un JSON en una etiqueta NFC (p. ej. el código de un activo o la URL de su ficha). Sustituye lo que tuviera. ${avisoNfc}`,
  parametros: z.object({
    contenido: prop.formula({ etiqueta: "Contenido", contexto: "evento", requerida: true }),
    tipo: prop.opciones({ etiqueta: "Como", opciones: TIPOS_NFC, etiquetas: { texto: "Texto", url: "Dirección (URL)", json: "JSON (application/json)" }, defecto: "texto" }),
    titulo: prop.formula({ etiqueta: "Texto", contexto: "evento" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si la escribe" },
    { clave: "siCancela", etiqueta: "Si cancela" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "navegador",
  espera: true,
  implementacion: "vf.lectores.escribirNfc",
  texto: (i, e) => `Escribir etiqueta NFC ( ${s(i, "tipo") || "texto"}, ${e.f(i.contenido)} )`,
  ts: (i, e) => `await vf.lectores.escribirNfc(${e.f(i.contenido)}, ${JSON.stringify(s(i, "tipo") || "texto")});`,
});

// ---------------------------------------------------------------- OCR

definirComando({
  id: "leerTexto",
  nombre: "Leer texto (OCR)",
  velneo: null,
  carpeta: LECTORES,
  descripcion:
    "Lee el texto impreso de una foto o de la cámara (lote, caducidad, matrícula, número de albarán) en el propio navegador, sin enviar la imagen a nadie. El usuario ve y corrige el texto antes de aceptar. Con un patrón, guarda solo lo que encaja (o su primer grupo). Pesa ~5 MB la primera vez.",
  parametros: z.object({
    idioma: prop.opciones({ etiqueta: "Idioma", opciones: IDIOMAS_OCR, etiquetas: { spa: "Español", eng: "Inglés", "spa+eng": "Español e inglés" }, defecto: "spa" }),
    patron: prop.texto({ etiqueta: "Patrón (expresión regular)", ayuda: "Opcional: p. ej. L[0-9]{6} o CAD\\s*([0-9/]+). Sin patrón, todo el texto.", placeholder: "L[0-9]{6}" }),
    titulo: prop.formula({ etiqueta: "Texto", contexto: "evento" }),
    variable: prop.variable({ etiqueta: "Guardar en (texto)", ambito: "local", requerida: true }),
    textoCompleto: prop.variable({ etiqueta: "Todo el texto en", ambito: "local", ayuda: "Opcional, con patrón." }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si lee" },
    { clave: "siNo", etiqueta: "Si no encaja el patrón" },
    { clave: "siCancela", etiqueta: "Si cancela" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable", "textoCompleto"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.lectores.leerTexto",
  texto: (i) => `Leer texto (OCR) ( ${s(i, "idioma") || "spa"}${s(i, "patron") ? `, /${s(i, "patron")}/` : ""} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.lectores.leerTexto({ idioma: ${JSON.stringify(s(i, "idioma") || "spa")} });`,
});

/** Lo que extrae un patrón del texto leído: el primer grupo si lo hay; si no, lo que encaja. null si no encaja o el patrón no vale. */
export function extraerPatron(texto: string, patron: string): string | null {
  if (!patron) return texto;
  let re: RegExp;
  try {
    re = new RegExp(patron, "iu");
  } catch {
    return null;
  }
  const m = re.exec(texto);
  return m ? (m[1] ?? m[0]).trim() : null;
}
