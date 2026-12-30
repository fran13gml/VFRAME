/**
 * Comandos de serie, tanda 2 (tercera parte): lectores (cámara, pistola o PDA, RFID UHF en modo teclado), GS1, EPC,
 * generar códigos, y ficheros y fotos. Decisiones en LECTORES.md y COMANDOS-TANDA-2.md §8.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { ETIQUETAS_FORMATO, ETIQUETAS_GENERAR, FORMATOS_GENERAR, FORMATOS_LECTURA } from "../codigos/formatos.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const LECTORES = ["Sistema", "Lectores"] as const;
const FICHEROS = ["Sistema", "Ficheros"] as const;

export const ORIGENES_ESCANER = ["cualquiera", "camara", "teclado"] as const;
export const MODOS_ESCANER = ["uno", "varios", "rafaga"] as const;
export const PATRONES_RFID = ["epc96", "epc", "cualquiera"] as const;
export const SALIDAS_CODIGO = ["png", "svg"] as const;

const leeOCancela = [
  { clave: "siOk", etiqueta: "Si lee" },
  { clave: "siCancela", etiqueta: "Si cancela" },
  { clave: "siError", etiqueta: "Si falla" },
] as const;

// ---------------------------------------------------------------- lectores

definirComando({
  id: "escanear",
  nombre: "Escanear código",
  velneo: null,
  carpeta: LECTORES,
  descripcion:
    "Abre el escáner y espera un código: con la cámara (1D y 2D: QR, Data Matrix, EAN, GS1-128, PDF417…; con linterna y «desde una foto») o con una pistola o PDA que escribe como un teclado. Uno, varios a la vez del mismo encuadre, o en ráfaga (va añadiendo a una lista hasta «Terminar», sin repetidos).",
  parametros: z.object({
    origen: prop.opciones({ etiqueta: "Con", opciones: ORIGENES_ESCANER, etiquetas: { cualquiera: "Cámara o pistola", camara: "Solo cámara", teclado: "Solo pistola o PDA" }, defecto: "cualquiera" }),
    modo: prop.opciones({ etiqueta: "Lectura", opciones: MODOS_ESCANER, etiquetas: { uno: "Un código", varios: "Varios del mismo encuadre", rafaga: "En ráfaga (lista)" }, defecto: "uno" }),
    formatos: prop.lista({
      etiqueta: "Formatos",
      ayuda: "Vacío: los habituales (QR, Data Matrix, PDF417, EAN/UPC, Code 128/39, ITF, DataBar). Menos formatos = lectura más rápida y sin falsos.",
      elemento: { formato: prop.opciones({ etiqueta: "Formato", opciones: FORMATOS_LECTURA, etiquetas: ETIQUETAS_FORMATO, defecto: "qr" }) },
      titulo: "formato",
      nuevo: () => ({ formato: "qr" }),
    }),
    titulo: prop.formula({ etiqueta: "Texto del escáner", contexto: "evento", ayuda: "P. ej. 'Escanea la etiqueta del palé'." }),
    sinRepetidos: prop.booleano({ etiqueta: "Sin repetidos", defecto: true, soloSi: { prop: "modo", en: ["rafaga", "varios"] } }),
    separadorGs: prop.texto({ etiqueta: "Separador GS de la pistola", ayuda: "Si la pistola cambia el separador GS1 (FNC1) por un carácter (p. ej. ~), se vuelve a poner el GS para «Interpretar GS1».", avanzada: true }),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local", requerida: true, ayuda: "Texto (un código) o lista (varios o ráfaga)." }),
    tipo: prop.variable({ etiqueta: "Formato leído en", ambito: "local", ayuda: "Opcional: qr, ean13, code128… ('teclado' si viene de una pistola).", soloSi: { prop: "modo", en: ["uno"] } }),
  }),
  subramas: leeOCancela,
  creaVariables: ["variable", "tipo"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.lectores.escanear",
  texto: (i) => `Escanear código ( ${s(i, "origen") || "cualquiera"}, ${s(i, "modo") || "uno"} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.lectores.escanear({ origen: ${JSON.stringify(s(i, "origen") || "cualquiera")}, modo: ${JSON.stringify(s(i, "modo") || "uno")} }); if (${e.v(s(i, "variable"))} !== null) {{siOk}} else {{siCancela}}`,
});

definirComando({
  id: "inventarioRfid",
  nombre: "Inventario RFID",
  velneo: null,
  carpeta: LECTORES,
  descripcion:
    "Recoge las etiquetas RFID UHF que lee una PDA en modo teclado (Zebra DataWedge, Chainway, Honeywell…; cada EPC + Intro) o un lector de sobremesa por USB o serie que manda texto (Web Serial: busca los EPC en cada línea), mientras se aprieta el gatillo, durante unos segundos o hasta «Terminar». Sin repetidos y con contador. Deja la lista de EPC; «Decodificar EPC» saca GTIN y serie de cada uno.",
  parametros: z.object({
    con: prop.opciones({
      etiqueta: "Lector",
      opciones: ["teclado", "serie"],
      etiquetas: { teclado: "PDA o lector en modo teclado", serie: "Lector USB o serie (Chrome o Edge de escritorio)" },
      defecto: "teclado",
    }),
    baudios: prop.numero({ etiqueta: "Velocidad (baudios)", min: 1200, max: 921600, entero: true, defecto: 115200, soloSi: { prop: "con", en: ["serie"] } }),
    segundos: prop.numero({ etiqueta: "Segundos", min: 0, max: 600, entero: true, defecto: 0, ayuda: "0 = hasta pulsar «Terminar»." }),
    patron: prop.opciones({
      etiqueta: "Qué se acepta",
      opciones: PATRONES_RFID,
      etiquetas: { epc96: "EPC de 96 bits (24 hexadecimales)", epc: "Cualquier EPC (hexadecimal)", cualquiera: "Cualquier lectura" },
      defecto: "epc96",
    }),
    titulo: prop.formula({ etiqueta: "Texto", contexto: "evento", ayuda: "P. ej. 'Pasa la PDA por la ubicación'." }),
    variable: prop.variable({ etiqueta: "Guardar en (lista)", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Al terminar" },
    { clave: "siCancela", etiqueta: "Si cancela" }, { clave: "siError", etiqueta: "Si falla" }],
  creaVariables: ["variable"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.lectores.inventarioRfid",
  texto: (i) => `Inventario RFID ( ${Number(i.segundos ?? 0) ? `${Number(i.segundos)} s` : "hasta terminar"} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.lectores.inventarioRfid({ segundos: ${Number(i.segundos ?? 0)} }); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siCancela}}`,
});

definirComando({
  id: "interpretarGs1",
  nombre: "Interpretar GS1",
  velneo: null,
  carpeta: LECTORES,
  descripcion:
    "Saca los datos de un código GS1 (GS1-128 de las cajas, GS1 Data Matrix, QR con GS1 Digital Link de Sunrise 2027): gtin, lote, serie, sscc, caducidad, consumoPreferente, fechaProduccion (AAAA-MM-DD), pesoNeto, pesoBruto (kg), cantidad… y ais (todos tal cual). «Si no es GS1» si no lo es.",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Código", contexto: "evento", requerida: true }),
    separador: prop.texto({ etiqueta: "Separador en lugar del GS", ayuda: "Si la pistola lo cambia por un carácter (p. ej. ~)." , avanzada: true }),
    variable: prop.variable({ etiqueta: "Guardar en (objeto)", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si es GS1" },
    { clave: "siNo", etiqueta: "Si no es GS1" },
  ],
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.gs1.interpretar",
  texto: (i, e) => `Interpretar GS1 ( ${e.f(i.texto)} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.gs1.interpretar(${e.f(i.texto)}); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siNo}}`,
});

definirComando({
  id: "decodificarEpc",
  nombre: "Decodificar EPC",
  velneo: null,
  carpeta: LECTORES,
  descripcion:
    "Pasa un EPC de RFID (hexadecimal) a su identificador GS1: SGTIN-96 → gtin y serie; SSCC-96 → sscc; SGLN-96 → gln; GRAI-96 → grai; GIAI-96 → giai. También uri (urn:epc:id:…) y filtro. «Si no se reconoce» con EPC propios o de otros esquemas.",
  parametros: z.object({
    epc: prop.formula({ etiqueta: "EPC", contexto: "evento", requerida: true }),
    variable: prop.variable({ etiqueta: "Guardar en (objeto)", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si se reconoce" },
    { clave: "siNo", etiqueta: "Si no se reconoce" },
  ],
  creaVariables: ["variable"],
  corre: "navegador",
  implementacion: "vf.epc.decodificar",
  texto: (i, e) => `Decodificar EPC ( ${e.f(i.epc)} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = vf.epc.decodificar(${e.f(i.epc)}); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siNo}}`,
});

definirComando({
  id: "generarCodigo",
  nombre: "Generar código",
  velneo: null,
  carpeta: LECTORES,
  descripcion:
    "Crea la imagen de un código (QR, Data Matrix, GS1-128, EAN-13…) como fichero (PNG o SVG) en una variable: se guarda en un campo objeto con «Guardar fichero en campo» o se descarga. Los GS1 se escriben con paréntesis: (01)08412345678905(10)L123.",
  parametros: z.object({
    texto: prop.formula({ etiqueta: "Contenido", contexto: "evento", requerida: true }),
    formato: prop.opciones({ etiqueta: "Formato", opciones: FORMATOS_GENERAR, etiquetas: ETIQUETAS_GENERAR, defecto: "qr" }),
    salida: prop.opciones({ etiqueta: "Imagen", opciones: SALIDAS_CODIGO, etiquetas: { png: "PNG (para informes de Velneo)", svg: "SVG (vectorial)" }, defecto: "png" }),
    escala: prop.numero({ etiqueta: "Tamaño del módulo (px)", min: 1, max: 20, entero: true, defecto: 4 }),
    textoLegible: prop.booleano({ etiqueta: "Texto debajo", defecto: false }),
    variable: prop.variable({ etiqueta: "Guardar en (fichero)", ambito: "local", requerida: true }),
  }),
  creaVariables: ["variable"],
  subramas: [{ clave: "siOk", etiqueta: "Si va bien" }, { clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  espera: true,
  implementacion: "vf.codigos.generar",
  texto: (i, e) => `Generar código ( ${s(i, "formato") || "qr"}, ${e.f(i.texto)} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.codigos.generar(${e.f(i.texto)}, ${JSON.stringify(s(i, "formato") || "qr")});`,
});

// ---------------------------------------------------------------- ficheros y fotos

const ficheroAyuda = "Fichero: { nombre, tipo, tamano, datos } (datos en base64, «data:…»).";

definirComando({
  id: "elegirFicheros",
  nombre: "Ventana de selección de fichero",
  alias: ["Elegir ficheros"],
  velneo: "Ventana de selección de fichero",
  carpeta: FICHEROS,
  descripcion: `Abre un diálogo para elegir o arrastrar ficheros del equipo (o del móvil). Comprueba tipo y tamaño; las imágenes se pueden reducir antes de subirlas. ${ficheroAyuda} Con «Varios», una lista.`,
  parametros: z.object({
    tipos: prop.texto({ etiqueta: "Tipos", placeholder: "image/*,.pdf", ayuda: "Vacío = cualquiera. Como en un formulario web: image/*, .pdf, .xlsx…" }),
    varios: prop.booleano({ etiqueta: "Varios", defecto: false }),
    maxMb: prop.numero({ etiqueta: "Tamaño máximo (MB)", min: 0.1, max: 10, defecto: 10, ayuda: "Velneo admite hasta 10 MB por petición." }),
    reducir: prop.numero({ etiqueta: "Reducir imágenes a (px)", min: 0, max: 8000, entero: true, defecto: 0, ayuda: "Lado mayor. 0 = no reducir." }),
    titulo: prop.formula({ etiqueta: "Texto", contexto: "evento" }),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si elige" },
    { clave: "siCancela", etiqueta: "Si cancela" }, { clave: "siError", etiqueta: "Si falla" }],
  creaVariables: ["variable"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ficheros.elegir",
  texto: (i) => `Ventana de selección de fichero ( ${s(i, "tipos") || "cualquiera"}${i.varios ? ", varios" : ""} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.ficheros.elegir({ tipos: ${JSON.stringify(s(i, "tipos"))}, varios: ${i.varios === true} }); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siCancela}}`,
});

definirComando({
  id: "hacerFoto",
  nombre: "Hacer foto",
  velneo: null,
  carpeta: FICHEROS,
  descripcion: `Abre la cámara (trasera en el móvil), hace la foto y la reduce (JPEG) para que pese poco: albaranes, incidencias, entregas. También «desde una foto» si no hay cámara. ${ficheroAyuda}`,
  parametros: z.object({
    maxLado: prop.numero({ etiqueta: "Lado mayor (px)", min: 320, max: 4000, entero: true, defecto: 1600 }),
    calidad: prop.numero({ etiqueta: "Calidad JPEG", min: 0.3, max: 1, defecto: 0.8 }),
    titulo: prop.formula({ etiqueta: "Texto", contexto: "evento" }),
    variable: prop.variable({ etiqueta: "Guardar en (fichero)", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si la hace" },
    { clave: "siCancela", etiqueta: "Si cancela" }, { clave: "siError", etiqueta: "Si falla" }],
  creaVariables: ["variable"],
  corre: "navegador",
  espera: true,
  implementacion: "vf.ficheros.foto",
  texto: (i) => `Hacer foto → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.ficheros.foto({ maxLado: ${Number(i.maxLado ?? 1600)} }); if (${e.v(s(i, "variable"))}) {{siOk}} else {{siCancela}}`,
});

definirComando({
  id: "guardarFichero",
  nombre: "Guardar fichero en campo",
  velneo: "Importar binario / dibujo",
  carpeta: FICHEROS,
  descripcion: "Guarda un fichero (de «Ventana de selección de fichero», «Hacer foto» o «Generar código») en un campo objeto o imagen de un registro, por su clave. Hasta 10 MB. El servidor comprueba el campo, el tamaño, el perfil del rol y las reglas de datos.",
  parametros: z.object({
    tabla: prop.tabla({ etiqueta: "Tabla", requerida: true }),
    clave: prop.formula({ etiqueta: "Clave", contexto: "evento", requerida: true }),
    campo: prop.campo({ etiqueta: "Campo", de: { propTabla: "tabla" }, requerida: true }),
    fichero: prop.formula({ etiqueta: "Fichero", contexto: "evento", requerida: true, ayuda: "Una variable fichero (o un texto «data:…;base64,…»)." }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.ficheros.guardar",
  texto: (i, e) => `Guardar fichero en campo ( ${s(i, "tabla") || "…"}.${s(i, "campo") || "…"}, ${e.f(i.clave)}, ${e.f(i.fichero)} )`,
  ts: (i, e) => `await vf.ficheros.guardar(${e.cadena(s(i, "tabla"))}, ${e.f(i.clave)}, ${e.cadena(s(i, "campo"))}, ${e.f(i.fichero)});`,
});

definirComando({
  id: "descargarFichero",
  nombre: "Descargar fichero",
  velneo: null,
  carpeta: FICHEROS,
  descripcion: "Descarga en el equipo un fichero que está en una variable (una foto, un código generado…).",
  parametros: z.object({
    fichero: prop.formula({ etiqueta: "Fichero", contexto: "evento", requerida: true }),
    nombre: prop.formula({ etiqueta: "Nombre", contexto: "evento", ayuda: "Por defecto, el del fichero." }),
  }),
  subramas: [{ clave: "siError", etiqueta: "Si falla" }],
  corre: "navegador",
  implementacion: "vf.ficheros.descargarFichero",
  texto: (i, e) => `Descargar fichero ( ${e.f(i.fichero)} )`,
  ts: (i, e) => `vf.ficheros.descargarFichero(${e.f(i.fichero)}${i.nombre ? `, ${e.f(i.nombre)}` : ""});`,
});
