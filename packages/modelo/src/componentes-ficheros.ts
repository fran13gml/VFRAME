/**
 * Componentes de ficheros (DISCO-VIRTUAL.md §4 y §7):
 *   · «Explorador de disco»: una carpeta del disco del servidor, como el explorador de vClient sobre el SDV;
 *   · «Documentos»: los documentos de la ficha en curso, guardados en una tabla de documentos (DOC_W en vERP) con la
 *     ruta del fichero. Subir, ver, reemplazar y quitar, según los roles de app.json › documentos.
 * Todo pasa por el servidor de Velella: tabla, campos, destino y carpeta salen de la definición; del navegador solo
 * llegan la ruta dentro de la base del componente y el fichero.
 */
import { z } from "zod";
import { definirComponente } from "./componentes.js";
import { PLANTILLA_RUTA_DEFECTO } from "./documentos.js";
import { prop } from "./props.js";

const tablaFichero = (campos: [string, string, string][]) =>
  ({
    id: "",
    nombre: "",
    indiceLista: "",
    tieneIndiceId: false,
    indices: [],
    campos: campos.map(([id, nombre, tipo]) => ({ id, nombre, tipo, velneo: { tipo: tipo === "numero" ? 6 : 0, longitud: 0, decimales: 0 }, calculado: true, punteroCompuesto: null, enlace: null })),
  }) as unknown as import("@velneo-builder/conector").TablaEsquema;

/** Lo que trae una señal del explorador como registro: #RUTA, #NOMBRE, #BYTES, #MODIFICADO y #DIRECTORIO. */
export const TABLA_ENTRADA_DISCO = {
  ...tablaFichero([
    ["RUTA", "Ruta (dentro de la carpeta)", "texto"],
    ["NOMBRE", "Nombre", "texto"],
    ["BYTES", "Bytes", "numero"],
    ["MODIFICADO", "Modificado", "texto"],
    ["DIRECTORIO", "Es una carpeta", "booleano"],
  ]),
  id: "ENTRADA_DISCO",
  nombre: "Entrada del disco",
} as import("@velneo-builder/conector").TablaEsquema;

export const ComponenteExploradorDisco = definirComponente({
  tipo: "exploradorDisco",
  nombre: "Explorador de disco",
  categoria: "datos",
  descripcion:
    "Una carpeta del disco del servidor de Velneo: navegar, subir arrastrando, ver o descargar, crear carpetas, renombrar y borrar, según los roles de app.json › documentos. Para los documentos de una ficha, mejor «Documentos».",
  icono: "folder-open",
  hijos: false,
  senales: [
    { id: "alElegirFichero", nombre: "Al elegir un fichero", descripcion: "Al pulsar un fichero (en vez de verlo). #RUTA (dentro de la carpeta), #NOMBRE, #BYTES y #MODIFICADO.", registro: "fila" },
    { id: "alSubir", nombre: "Al subir", descripcion: "Tras subir un fichero. #RUTA, #NOMBRE y #BYTES del fichero subido.", registro: "fila" },
  ],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título" }),
    destino: prop.destinoFicheros({ etiqueta: "Destino", solo: "disco", ayuda: "Vacío = el de por defecto (tiene que ser de disco).", grupo: "Datos", avanzada: true }),
    carpeta: prop.carpetaDisco({ etiqueta: "Carpeta", propDestino: "destino", grupo: "Datos", ayuda: "Carpeta compartida del disco (app.json › documentos)." }),
    subcarpeta: prop.formula({ etiqueta: "Subcarpeta", contexto: "pagina", ayuda: "La base que se enseña, dentro de la carpeta (p. ej. 'CLIENTES/' + $EMPRESA). No se puede subir más arriba.", grupo: "Datos" }),
    navegar: prop.booleano({ etiqueta: "Entrar en subcarpetas", defecto: true, grupo: "Comportamiento" }),
    permitirSubir: prop.booleano({ etiqueta: "Subir ficheros", defecto: true, grupo: "Comportamiento" }),
    permitirCrearCarpetas: prop.booleano({ etiqueta: "Crear carpetas", defecto: true, grupo: "Comportamiento" }),
    permitirRenombrar: prop.booleano({ etiqueta: "Renombrar", defecto: true, grupo: "Comportamiento" }),
    permitirEliminar: prop.booleano({ etiqueta: "Eliminar", defecto: false, grupo: "Comportamiento" }),
    tipos: prop.texto({ etiqueta: "Tipos al subir", placeholder: "image/*,.pdf", ayuda: "Vacío = cualquiera.", grupo: "Comportamiento", avanzada: true }),
    maximo: prop.numero({ etiqueta: "Máximo de entradas", min: 10, max: 5000, entero: true, defecto: 500, grupo: "Comportamiento", avanzada: true }),
  }),
  plantilla: () => ({ titulo: "Ficheros" }),
});

/** Campos de una tabla de documentos y lo que guarda cada uno. Los opcionales se dejan vacíos si la tabla no los tiene. */
export const CAMPOS_DOCUMENTO = ["campoRuta", "campoNombre", "campoTamano", "campoFecha", "campoTitulo", "campoOrigen"] as const;

export const ComponenteDocumentos = definirComponente({
  tipo: "documentos",
  nombre: "Documentos",
  categoria: "relaciones",
  descripcion:
    "Los documentos (ficheros) de la ficha en curso: lista, subir arrastrando, ver, reemplazar y quitar. Guarda en una tabla de documentos (DOC_W en vERP) la tabla y la clave del registro y la ruta del fichero, que va al disco del servidor o al gestor documental.",
  icono: "paperclip",
  hijos: false,
  senales: [{ id: "alCambiarDocumentos", nombre: "Al cambiar los documentos", descripcion: "Tras subir, reemplazar o quitar un documento.", registro: "ficha" }],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título" }),
    tabla: prop.tabla({ etiqueta: "Tabla de documentos", grupo: "Datos", ayuda: "En vERP, DOC_W." }),
    campoTabla: prop.campo({ etiqueta: "Campo de la tabla", de: { propTabla: "tabla" }, grupo: "Datos", ayuda: "El que guarda de qué tabla es el documento (TAB)." }),
    valorTabla: prop.formula({ etiqueta: "Valor de la tabla", contexto: "ficha", grupo: "Datos", avanzada: true, ayuda: "Vacío = la tabla de la ficha como la guarda Velneo (proyecto/ID, p. ej. velneo_verp_2_dat/ART_M)." }),
    campoClave: prop.campo({ etiqueta: "Campo de la clave", de: { propTabla: "tabla" }, grupo: "Datos", ayuda: "El que guarda la clave del registro (CLV)." }),
    valorClave: prop.formula({ etiqueta: "Valor de la clave", contexto: "ficha", defecto: "#ID", grupo: "Datos", avanzada: true }),
    campoRuta: prop.campo({ etiqueta: "Campo de la ruta", de: { propTabla: "tabla" }, grupo: "Campos", ayuda: "Dónde está guardado el fichero (FIC_URL)." }),
    campoNombre: prop.campo({ etiqueta: "Campo del nombre del fichero", de: { propTabla: "tabla" }, grupo: "Campos", ayuda: "FIC_NOM." }),
    campoTamano: prop.campo({ etiqueta: "Campo del tamaño", de: { propTabla: "tabla" }, grupo: "Campos", ayuda: "Bytes (FIC_TAM)." }),
    campoFecha: prop.campo({ etiqueta: "Campo de la fecha", de: { propTabla: "tabla" }, grupo: "Campos", ayuda: "Fecha y hora de subida (FCH_HOR)." }),
    campoTitulo: prop.campo({ etiqueta: "Campo del título", de: { propTabla: "tabla" }, grupo: "Campos", ayuda: "Lo que se enseña (NAME). Al subir, el nombre del fichero sin extensión." }),
    campoOrigen: prop.campo({ etiqueta: "Campo del nombre original", de: { propTabla: "tabla" }, grupo: "Campos", avanzada: true, ayuda: "En vClient, la senda local de la que se subió (FIC_SND). En la web, el nombre del fichero." }),
    valoresAlta: prop.valoresTabla({ etiqueta: "Valores al añadir", propTabla: "tabla", grupo: "Campos", avanzada: true, ayuda: "Campo = fórmula (con #CAMPO de la ficha y $SESION). Tabla, clave y campos del fichero los pone Velella." }),
    destino: prop.destinoFicheros({ etiqueta: "Destino", ayuda: "Vacío = el de por defecto.", grupo: "Almacenamiento" }),
    carpeta: prop.carpetaDisco({ etiqueta: "Carpeta", propDestino: "destino", grupo: "Almacenamiento", ayuda: "Del disco del servidor. Con el gestor documental, vacía." }),
    plantillaRuta: prop.texto({
      etiqueta: "Ruta de cada fichero",
      defecto: PLANTILLA_RUTA_DEFECTO,
      grupo: "Almacenamiento",
      ayuda: "Dentro de la carpeta: {tabla}, {clave}, {nombre}, {base}, {ext}, {fecha}, {hora}, {aleatorio}. Si ya existe, se añade un número.",
    }),
    permitirSubir: prop.booleano({ etiqueta: "Subir", defecto: true, grupo: "Comportamiento" }),
    permitirReemplazar: prop.booleano({ etiqueta: "Reemplazar", defecto: true, grupo: "Comportamiento", ayuda: "Sube una versión nueva sobre el mismo documento (el «Editar» de vClient)." }),
    permitirEliminar: prop.booleano({ etiqueta: "Quitar", defecto: true, grupo: "Comportamiento" }),
    borrarFichero: prop.booleano({ etiqueta: "Al quitar, borrar también el fichero", defecto: true, grupo: "Comportamiento" }),
    confirmarEliminar: prop.texto({ etiqueta: "Pregunta al quitar", defecto: "¿Quitar este documento?", grupo: "Comportamiento", avanzada: true }),
    tipos: prop.texto({ etiqueta: "Tipos", placeholder: "image/*,.pdf", ayuda: "Vacío = cualquiera.", grupo: "Comportamiento", avanzada: true }),
    maximo: prop.numero({ etiqueta: "Máximo de documentos", min: 1, max: 500, entero: true, defecto: 100, grupo: "Comportamiento", avanzada: true }),
  }),
  plantilla: () => ({ titulo: "Documentos", valorClave: "#ID", plantillaRuta: PLANTILLA_RUTA_DEFECTO }),
});

/** Campos de DOC_W de vERP para el concepto «Documentos vERP» (inspector, sondeo 8b; documento real del 2026-12-21). */
export const DOCUMENTOS_VERP = {
  tabla: "DOC_W",
  campoTabla: "TAB",
  campoClave: "CLV",
  campoRuta: "FIC_URL",
  campoNombre: "FIC_NOM",
  campoTamano: "FIC_TAM",
  campoFecha: "FCH_HOR",
  campoTitulo: "NAME",
  campoOrigen: "FIC_SND",
} as const;

/**
 * Concepto «Documentos vERP» y valores de partida de los componentes de ficheros al añadirlos: si la instancia tiene
 * una tabla de documentos como la de vERP (DOC_W con TAB, CLV y FIC_URL) se rellenan sus campos; si la app tiene un
 * solo destino de disco con una sola carpeta, se elige esa. Todo es definición normal: se cambia después.
 */
export function propsSugeridasFicheros(
  tipo: string,
  c: { esquema: import("@velneo-builder/conector").EsquemaLock | null; documentos?: import("./documentos.js").Documentos | undefined; variablesSesion?: readonly string[] },
): Record<string, unknown> {
  if (tipo !== "documentos" && tipo !== "exploradorDisco") return {};
  const out: Record<string, unknown> = {};
  const doc = c.documentos;
  const destino = doc?.destinos[doc.porDefecto];
  if (destino?.tipo === "disco") {
    const carpetas = Object.keys(destino.carpetas);
    if (carpetas.length === 1) out.carpeta = carpetas[0];
  }
  if (tipo === "documentos") {
    const t = c.esquema?.tablas.find((x) => x.id === DOCUMENTOS_VERP.tabla);
    const tiene = (k: string) => !!t?.campos.some((x) => x.id === k);
    if (t && tiene("TAB") && tiene("CLV") && tiene("FIC_URL")) {
      for (const [k, v] of Object.entries(DOCUMENTOS_VERP)) if (k === "tabla" || tiene(v)) out[k] = v;
      // vERP: el documento es de la empresa activa (si la app tiene esa variable de sesión).
      if (tiene("EMP") && c.variablesSesion?.includes("EMPRESA")) out.valoresAlta = { EMP: "$EMPRESA" };
    }
  }
  return out;
}
