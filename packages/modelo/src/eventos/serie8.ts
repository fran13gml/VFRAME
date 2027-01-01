/**
 * Disco del servidor (DISCO-VIRTUAL.md), con los nombres de los comandos SDV de Velneo. Corren en el servidor de
 * Velella, que llama al proceso FWK_DISCO (o a los procesos del gestor documental, destino «proceso»):
 *   · destino y carpeta salen de la definición; del navegador solo llega la ruta dentro de la carpeta (ya calculada);
 *   · el servidor comprueba que la carpeta está en app.json › documentos y que el rol puede leer, escribir o borrar;
 *   · el fichero viaja entero por la tabla temporal (FWK_DISCO_TMP), sin trocear.
 * Las rutas son RELATIVAS a la carpeta: «ART_M/4/plano.pdf». Lo que devuelven, también.
 */
import { z } from "zod";
import { prop } from "../props.js";
import { definirComando } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
const DISCO = ["Velneo", "Disco del servidor"] as const;

/** Comando de disco → operación de FWK_DISCO y permiso que pide (app.json › documentos). */
export const OPERACIONES_DISCO = {
  subirAlDisco: { op: "subir", permiso: "escribir" },
  bajarDelDisco: { op: "bajar", permiso: "leer" },
  listarDisco: { op: "listar", permiso: "leer" },
  atributosDisco: { op: "atributos", permiso: "leer" },
  moverEnDisco: { op: "mover", permiso: "escribir" },
  eliminarDelDisco: { op: "borrar", permiso: "borrar" },
  crearDirectorioDisco: { op: "crearDirectorio", permiso: "escribir" },
} as const;
export type ComandoDisco = keyof typeof OPERACIONES_DISCO;
export const COMANDOS_DISCO = Object.keys(OPERACIONES_DISCO) as ComandoDisco[];
export const esComandoDisco = (cmd: string): cmd is ComandoDisco => Object.prototype.hasOwnProperty.call(OPERACIONES_DISCO, cmd);
/** Comandos que también valen con el gestor documental (destino «proceso»): los demás solo con carpetas del disco. */
export const COMANDOS_CON_GESTOR: readonly ComandoDisco[] = ["subirAlDisco", "bajarDelDisco", "eliminarDelDisco"];

export const ACCIONES_BAJAR = ["variable", "ver", "descargar"] as const;

const destino = (solo?: "disco") =>
  prop.destinoFicheros({ etiqueta: "Destino", ayuda: "De app.json › documentos. Vacío = el de por defecto.", ...(solo ? { solo } : {}), avanzada: true });
const carpeta = prop.carpetaDisco({ etiqueta: "Carpeta", propDestino: "destino", ayuda: "Carpeta compartida del disco (app.json › documentos). Con el gestor documental, vacía." });
const ruta = (etiqueta: string, ayuda: string, requerida = true) => prop.formula({ etiqueta, contexto: "evento", requerida, ayuda });
const AYUDA_RUTA = "Dentro de la carpeta, con el nombre del fichero: 'ART_M/' + #ID + '/plano.pdf'. Sin «..» ni rutas absolutas.";

definirComando({
  id: "subirAlDisco",
  nombre: "SDV: subir fichero al servidor",
  alias: ["Subir fichero al disco"],
  velneo: "SDV: subir fichero al servidor",
  carpeta: DISCO,
  descripcion:
    "Sube un fichero (de «Ventana de selección de fichero», «Hacer foto» o «Generar código») a una carpeta del disco del servidor o al gestor documental. Hasta el máximo de app.json › documentos (7 MB por defecto). Guarda la ruta final, la que se apunta en una tabla de documentos.",
  parametros: z.object({
    fichero: prop.formula({ etiqueta: "Fichero", contexto: "evento", requerida: true, ayuda: "Una variable fichero." }),
    destino: destino(),
    carpeta,
    ruta: ruta("Ruta", AYUDA_RUTA),
    sobrescribir: prop.booleano({ etiqueta: "Sobrescribir si existe", defecto: false, ayuda: "Si no, falla cuando ya hay un fichero con esa ruta." }),
    variable: prop.variable({ etiqueta: "Ruta final en", ambito: "local", ayuda: "Opcional: la ruta con la que ha quedado (la del gestor documental puede cambiar)." }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.subir",
  texto: (i, e) => `SDV: subir fichero al servidor ( ${e.f(i.fichero)} → ${s(i, "carpeta") || s(i, "destino") || "por defecto"}/${e.f(i.ruta)} )${s(i, "variable") ? ` → ${s(i, "variable")}` : ""}`,
  ts: (i, e) => `${s(i, "variable") ? `${e.v(s(i, "variable"))} = ` : ""}await vf.disco.subir(${e.cadena(s(i, "carpeta"))}, ${e.f(i.ruta)}, ${e.f(i.fichero)});`,
  ejemplo: "Elegir ficheros ( .pdf ) → F · Si elige: Subir fichero al disco ( F → DOCUMENTOS/'ART_M/' + #ID + '/' + jsonGet(F, 'nombre') )",
});

definirComando({
  id: "bajarDelDisco",
  nombre: "SDV: descargar fichero a local",
  alias: ["Descargar fichero del disco"],
  velneo: "SDV: descargar fichero a local",
  carpeta: DISCO,
  descripcion:
    "Trae un fichero del disco del servidor (o del gestor documental): lo guarda en una variable fichero, lo enseña (PDF e imágenes) o lo descarga en el equipo. En la web no hay caché del cliente: «Ver» sustituye a «Ejecutar documento».",
  parametros: z.object({
    destino: destino(),
    carpeta,
    ruta: ruta("Ruta", AYUDA_RUTA),
    accion: prop.opciones({
      etiqueta: "Después",
      opciones: ACCIONES_BAJAR,
      etiquetas: { variable: "Solo guardar en una variable", ver: "Ver (PDF e imágenes; lo demás se descarga)", descargar: "Descargar en el equipo" },
      defecto: "ver",
    }),
    nombre: prop.formula({ etiqueta: "Nombre", contexto: "evento", ayuda: "Por defecto, el del fichero.", avanzada: true }),
    variable: prop.variable({ etiqueta: "Guardar en (fichero)", ambito: "local" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siNoExiste", etiqueta: "Si no existe" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.bajar",
  texto: (i, e) => `SDV: descargar fichero a local ( ${s(i, "carpeta") || s(i, "destino") || "por defecto"}/${e.f(i.ruta)}, ${s(i, "accion") || "ver"} )${s(i, "variable") ? ` → ${s(i, "variable")}` : ""}`,
  ts: (i, e) => `${s(i, "variable") ? `${e.v(s(i, "variable"))} = ` : ""}await vf.disco.bajar(${e.cadena(s(i, "carpeta"))}, ${e.f(i.ruta)}, ${JSON.stringify(s(i, "accion") || "ver")});`,
});

definirComando({
  id: "listarDisco",
  nombre: "SDV: recorrer directorio del servidor",
  alias: ["Recorrer directorio del disco"],
  velneo: "SDV: recorrer directorio del servidor",
  carpeta: DISCO,
  descripcion:
    "Lista una carpeta del disco del servidor en una variable lista: cada entrada con ruta (relativa a la carpeta), nombre, directorio (sí/no), bytes y modificado. Primero las carpetas, por nombre.",
  parametros: z.object({
    destino: destino("disco"),
    carpeta,
    ruta: ruta("Subcarpeta", "Vacío = la raíz de la carpeta. P. ej. 'ART_M/' + #ID.", false),
    maximo: prop.numero({ etiqueta: "Máximo de entradas", min: 1, max: 5000, entero: true, defecto: 500 }),
    variable: prop.variable({ etiqueta: "Guardar en la lista", ambito: "local", requerida: true }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Con la lista" },
    { clave: "siNoExiste", etiqueta: "Si no existe" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.listar",
  texto: (i, e) => `SDV: recorrer directorio del servidor ( ${s(i, "carpeta") || "…"}/${i.ruta ? e.f(i.ruta) : ""} ) → ${s(i, "variable") || "…"}`,
  ts: (i, e) => `${e.v(s(i, "variable"))} = await vf.disco.listar(${e.cadena(s(i, "carpeta"))}, ${i.ruta ? e.f(i.ruta) : '""'});`,
});

definirComando({
  id: "atributosDisco",
  nombre: "SDV: get atributos de fichero en el servidor",
  alias: ["Atributos de fichero del disco"],
  velneo: "SDV: get atributos de fichero en el servidor",
  carpeta: DISCO,
  descripcion: "Mira si un fichero o carpeta existe en el disco del servidor y guarda sus atributos en una variable: ruta, nombre, directorio, soloLectura, bytes y modificado.",
  parametros: z.object({
    destino: destino("disco"),
    carpeta,
    ruta: ruta("Ruta", AYUDA_RUTA),
    variable: prop.variable({ etiqueta: "Guardar en", ambito: "local" }),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si existe" },
    { clave: "siNoExiste", etiqueta: "Si no existe" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  creaVariables: ["variable"],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.atributos",
  texto: (i, e) => `SDV: get atributos de fichero en el servidor ( ${s(i, "carpeta") || "…"}/${e.f(i.ruta)} )${s(i, "variable") ? ` → ${s(i, "variable")}` : ""}`,
  ts: (i, e) => `${s(i, "variable") ? `${e.v(s(i, "variable"))} = ` : ""}await vf.disco.atributos(${e.cadena(s(i, "carpeta"))}, ${e.f(i.ruta)});`,
});

definirComando({
  id: "moverEnDisco",
  nombre: "SDV: renombrar o mover fichero en el servidor",
  alias: ["Renombrar o mover fichero del disco"],
  velneo: "SDV: renombrar o mover fichero en el servidor",
  carpeta: DISCO,
  descripcion: "Renombra o mueve un fichero dentro de la misma carpeta del disco del servidor. Falla si ya hay un fichero con la ruta nueva.",
  parametros: z.object({
    destino: destino("disco"),
    carpeta,
    ruta: ruta("Ruta", AYUDA_RUTA),
    nueva: ruta("Ruta nueva", "Dentro de la misma carpeta. Las subcarpetas que falten se crean."),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siNoExiste", etiqueta: "Si no existe" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.mover",
  texto: (i, e) => `SDV: renombrar o mover fichero en el servidor ( ${s(i, "carpeta") || "…"}/${e.f(i.ruta)} → ${e.f(i.nueva)} )`,
  ts: (i, e) => `await vf.disco.mover(${e.cadena(s(i, "carpeta"))}, ${e.f(i.ruta)}, ${e.f(i.nueva)});`,
});

definirComando({
  id: "eliminarDelDisco",
  nombre: "SDV: eliminar fichero en el servidor",
  alias: ["Eliminar fichero del disco"],
  velneo: "SDV: eliminar fichero en el servidor",
  carpeta: DISCO,
  descripcion: "Borra un fichero (o una carpeta vacía) del disco del servidor, o del gestor documental si su destino tiene proceso de borrar.",
  parametros: z.object({
    destino: destino(),
    carpeta,
    ruta: ruta("Ruta", AYUDA_RUTA),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siNoExiste", etiqueta: "Si no existe" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.eliminar",
  texto: (i, e) => `SDV: eliminar fichero en el servidor ( ${s(i, "carpeta") || s(i, "destino") || "por defecto"}/${e.f(i.ruta)} )`,
  ts: (i, e) => `await vf.disco.eliminar(${e.cadena(s(i, "carpeta"))}, ${e.f(i.ruta)});`,
});

definirComando({
  id: "crearDirectorioDisco",
  nombre: "Crear directorio en el disco",
  velneo: null,
  carpeta: DISCO,
  descripcion: "Crea una subcarpeta (y las que falten por el camino) en una carpeta del disco del servidor. Si ya existe, no hace nada.",
  parametros: z.object({
    destino: destino("disco"),
    carpeta,
    ruta: ruta("Subcarpeta", "P. ej. 'ART_M/' + #ID."),
  }),
  subramas: [
    { clave: "siOk", etiqueta: "Si va bien" },
    { clave: "siError", etiqueta: "Si falla" },
  ],
  corre: "velneo",
  espera: true,
  implementacion: "vf.disco.crearDirectorio",
  texto: (i, e) => `Crear directorio en el disco ( ${s(i, "carpeta") || "…"}/${e.f(i.ruta)} )`,
  ts: (i, e) => `await vf.disco.crearDirectorio(${e.cadena(s(i, "carpeta"))}, ${e.f(i.ruta)});`,
});
