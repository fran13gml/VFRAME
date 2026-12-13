/**
 * Declaraciones de los componentes de serie (sin React). De aquí salen:
 *   - la validación de sus propiedades (validador),
 *   - el panel de propiedades y el catálogo del editor (prop.*, descripción, icono, plantilla),
 *   - lo que sabrán los conceptos y la IA.
 * El runtime asocia cada `tipo` a su componente visual. Un componente propio se declara igual (extensibilidad uniforme).
 */
import { z } from "zod";
import type { DeclaracionSenal } from "./eventos/senales.js";
import { prop } from "./props.js";



export type CategoriaComponente = "estructura" | "campos" | "relaciones" | "datos" | "acciones" | "presentacion" | "personalizados";

export interface DeclaracionComponente {
  tipo: string;
  nombre: string;
  categoria: CategoriaComponente;
  /** Una línea para el catálogo del editor (y para la IA: cuándo usarlo). */
  descripcion?: string;
  /** Nombre de icono (conjunto del editor). */
  icono?: string;
  hijos: boolean;
  /** Si el componente edita datos: solo entonces tienen efecto rolesEdicion, soloLecturaSi y obligatorioSi. */
  editable?: boolean;
  /** Señales que emite (conexiones de evento): el editor las ofrece para conectarles un manejador. */
  senales?: readonly DeclaracionSenal[];
  /** Objeto Zod con las propiedades (declaradas con prop.* para que el editor sepa editarlas). */
  propiedades: z.ZodType;
  /** Propiedades iniciales al añadirlo desde el catálogo. */
  plantilla?: () => Record<string, unknown>;
}

const registro = new Map<string, DeclaracionComponente>();

export function definirComponente(d: DeclaracionComponente): DeclaracionComponente {
  if (registro.has(d.tipo)) throw new Error(`Componente duplicado: ${d.tipo}`);
  registro.set(d.tipo, d);
  return d;
}

export function declaracion(tipo: string): DeclaracionComponente | undefined {
  return registro.get(tipo);
}

export function componentesRegistrados(): DeclaracionComponente[] {
  return [...registro.values()];
}

// ---------------------------------------------------------------- elementos compartidos

export const ColumnaRejilla = z.union([
  z.string().regex(/^[A-Za-z0-9_]+$/),
  z.object({ campo: z.string().regex(/^[A-Za-z0-9_]+$/), titulo: z.string().optional(), ancho: z.number().optional() }),
]);

/** Campos de una acción de fila (botón en cada fila). `roles` es seguridad; `visibleSi`/`activoSi` se evalúan fila a fila. */
const camposAccionFila = {
  id: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/).meta({ vframe: { etiqueta: "Identificador", requerida: true, editor: { control: "texto" } } }),
  texto: prop.texto({ etiqueta: "Texto del botón", requerida: true, min: 1 }),
  roles: prop.roles({ etiqueta: "Roles que lo ven", ayuda: "Seguridad: el servidor lo vuelve a comprobar.", grupo: "Seguridad" }),
  visibleSi: prop.formula({ etiqueta: "Visible si", contexto: "fila", grupo: "Condiciones" }),
  activoSi: prop.formula({ etiqueta: "Activo si", contexto: "fila", grupo: "Condiciones" }),
};
const camposVista = {
  id: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/).meta({ vframe: { etiqueta: "Identificador", ayuda: "Va en la URL (?fuente.v=id).", requerida: true, editor: { control: "texto" } } }),
  texto: prop.texto({ etiqueta: "Texto de la pestaña", requerida: true, min: 1 }),
  fuente: prop.fuente({ etiqueta: "Fuente de datos", ayuda: "Lista o búsqueda de la MISMA tabla que la fuente principal (las columnas son las mismas).", tipos: ["lista", "busqueda"], requerida: true }),
  roles: prop.roles({ etiqueta: "Roles que la ven", ayuda: "Seguridad: sin el rol no sale la pestaña ni se cargan sus datos.", grupo: "Seguridad" }),
};
export interface VistaRejilla {
  id: string;
  texto: string;
  fuente: string;
  roles?: string[];
}
export interface AccionFila {
  id: string;
  texto: string;
  roles?: string[];
  visibleSi?: string;
  activoSi?: string;
}
export const AccionFila = z.object(camposAccionFila) as unknown as z.ZodType<AccionFila>;

// ---------------------------------------------------------------- estructura y presentación

export const Seccion = definirComponente({
  tipo: "seccion",
  nombre: "Sección",
  categoria: "estructura",
  descripcion: "Agrupa componentes con un título opcional.",
  icono: "seccion",
  hijos: true,
  propiedades: z.object({ titulo: prop.texto({ etiqueta: "Título" }) }),
  plantilla: () => ({ titulo: "Nueva sección" }),
});

/**
 * Layout (LIENZO.md): reparte sus hijos en vertical, horizontal, rejilla, flujo o libre (X/Y), como los
 * layouts de Velneo. Cada hijo dice su «ancho/alto en layout» con la propiedad común `tamano`.
 */
export const Layout = definirComponente({
  tipo: "layout",
  nombre: "Layout",
  categoria: "estructura",
  descripcion: "Reparte su contenido en vertical, horizontal, rejilla, flujo o posición libre, como los layouts de Velneo.",
  icono: "layout",
  hijos: true,
  propiedades: z.object({
    tipo: prop.opciones({
      etiqueta: "Tipo",
      opciones: ["vertical", "horizontal", "rejilla", "flujo", "libre"],
      etiquetas: { vertical: "Vertical", horizontal: "Horizontal", rejilla: "Rejilla (grid)", flujo: "Flujo (pasa a la línea siguiente)", libre: "Libre (posición X/Y)" },
      defecto: "vertical",
      grupo: "Layout",
    }),
    columnas: prop.numero({ etiqueta: "Columnas", ayuda: "Solo en rejilla.", min: 1, max: 12, entero: true, defecto: 2, grupo: "Layout" }),
    alineacionH: prop.opciones({ etiqueta: "Alineación horizontal", opciones: ["inicio", "centro", "fin", "justificado"], etiquetas: { inicio: "Izquierda", centro: "Centrado", fin: "Derecha", justificado: "Justificado" }, defecto: "inicio", grupo: "Layout" }),
    alineacionV: prop.opciones({ etiqueta: "Alineación vertical", opciones: ["inicio", "centro", "fin", "estirar"], etiquetas: { inicio: "Arriba", centro: "Centrado", fin: "Abajo", estirar: "Estirar" }, defecto: "inicio", grupo: "Layout" }),
    espaciado: prop.numero({ etiqueta: "Espaciado (px)", min: 0, max: 96, entero: true, defecto: 12, grupo: "Layout" }),
    margen: prop.numero({ etiqueta: "Margen (px)", min: 0, max: 96, entero: true, defecto: 0, grupo: "Layout" }),
    apilarEnMovil: prop.booleano({ etiqueta: "Una columna en el móvil", ayuda: "Horizontal, rejilla y libre pasan a una sola columna en pantallas estrechas.", defecto: true, grupo: "Layout" }),
    alto: prop.numero({ etiqueta: "Alto (px)", ayuda: "Solo en libre.", min: 40, max: 4000, entero: true, grupo: "Layout" }),
  }),
  plantilla: () => ({ tipo: "horizontal" }),
});

export const Texto = definirComponente({
  tipo: "texto",
  nombre: "Texto",
  categoria: "presentacion",
  descripcion: "Texto fijo: títulos, explicaciones, notas.",
  icono: "texto",
  hijos: false,
  propiedades: z.object({
    texto: prop.texto({ etiqueta: "Texto", requerida: true, multilinea: true }),
    estilo: prop.opciones({
      etiqueta: "Estilo",
      opciones: ["titulo", "subtitulo", "normal", "nota"],
      etiquetas: { titulo: "Título", subtitulo: "Subtítulo", normal: "Normal", nota: "Nota" },
      defecto: "normal",
    }),
  }),
  plantilla: () => ({ texto: "Escribe aquí el texto" }),
});

// ---------------------------------------------------------------- datos

export const Rejilla = definirComponente({
  tipo: "rejilla",
  nombre: "Rejilla",
  categoria: "datos",
  descripcion: "Lista de registros de una fuente en columnas, con acciones por fila.",
  icono: "rejilla",
  hijos: false,
  senales: [
    {
      id: "alPulsar",
      nombre: "Al pulsar la acción de fila",
      velneo: "Acción disparada",
      descripcion: "Al pulsar una acción de fila. #CAMPO es el registro de esa fila.",
      registro: "fila",
      subcontrol: "accionesFila",
    },
    {
      id: "alCambiarSeleccion",
      nombre: "Al cambiar la selección",
      velneo: "Cambio de selección",
      descripcion: "Al marcar o desmarcar filas. La variable de la selección ya tiene las claves elegidas.",
      registro: "ninguno",
    },
  ],
  propiedades: z.object({
    fuente: prop.fuente({ etiqueta: "Fuente de datos", tipos: ["lista", "busqueda"], requerida: true, grupo: "Datos" }),
    textoVistaPrincipal: prop.texto({ etiqueta: "Pestaña de la fuente principal", ayuda: "Solo se ve si hay más vistas.", defecto: "Todos", grupo: "Vistas" }),
    vistas: prop.lista({
      etiqueta: "Más vistas",
      ayuda: "Pestañas sobre la rejilla, cada una con su fuente (como las listas por índice y búsquedas de Velneo). Solo se cargan los datos de la vista elegida.",
      grupo: "Vistas",
      elemento: camposVista,
      titulo: "texto",
      nuevo: () => ({ id: "vista", texto: "Nueva vista", fuente: "" }),
    }),
    seleccion: prop.opciones({
      etiqueta: "Selección de filas",
      opciones: ["ninguna", "una", "varias"],
      etiquetas: { ninguna: "Ninguna", una: "Una fila", varias: "Varias filas (casillas, Mayús+clic)" },
      defecto: "ninguna",
      grupo: "Selección",
    }),
    variableSeleccion: prop.variable({
      etiqueta: "Variable de la selección",
      ayuda: "Variable de la página (Lista) que recibe las claves de las filas elegidas. Úsala en los manejadores: «Ejecutar proceso» con jsonStringify(SELECCION)…",
      ambito: "local",
      grupo: "Selección",
    }),
    columnas: prop.columnas({ etiqueta: "Columnas", propFuente: "fuente", grupo: "Datos" }),
    accionesFila: prop.lista({
      etiqueta: "Acciones de fila",
      ayuda: "Un botón por fila. `#CAMPO` es el registro de esa fila.",
      grupo: "Acciones",
      elemento: camposAccionFila,
      titulo: "texto",
      nuevo: () => ({ id: "accion", texto: "Acción", alPulsar: [{ accion: "aviso", texto: "'Pulsado ' + #ID" }] }),
    }),
    busquedaRapida: prop.campos({
      etiqueta: "Búsqueda rápida en",
      ayuda: "Caja de búsqueda sobre la rejilla: «contiene», sin distinguir mayúsculas ni tildes. Con varios campos, el usuario elige en cuál (la API de Velneo no tiene OR). Para buscar por palabras en varios campos a la vez, usa una búsqueda de Velneo.",
      propFuente: "fuente",
      solo: "texto",
      grupo: "Filtros",
    }),
    filtrosUsuario: prop.filtrosCampos({
      etiqueta: "Filtros del usuario",
      ayuda: "Campos que el usuario puede filtrar. El control sale del tipo: texto, rango, fechas (con atajos) o sí/no. Se suman a los filtros fijos de la fuente.",
      propFuente: "fuente",
      grupo: "Filtros",
    }),
    ordenUsuario: prop.campos({ etiqueta: "Ordenar por la cabecera", ayuda: "Columnas que el usuario puede ordenar con un clic.", propFuente: "fuente", solo: "filtrables", grupo: "Filtros" }),
    personalizacion: prop.opciones({
      etiqueta: "El usuario puede personalizar",
      opciones: ["ninguna", "columnas", "campos"],
      etiquetas: { ninguna: "Nada", columnas: "Columnas (ordenar, ocultar, ancho)", campos: "Columnas y añadir campos de la tabla" },
      defecto: "columnas",
      grupo: "Personalización",
    }),
    rolesPersonalizan: prop.roles({ etiqueta: "Roles que personalizan", ayuda: "Vacío = todos los que ven la rejilla.", grupo: "Personalización" }),
    exportar: prop.booleano({ etiqueta: "Se puede exportar", ayuda: "Exporta a CSV (Excel) lo que el usuario ve, con sus filtros y permisos, hasta 10.000 filas.", defecto: true, grupo: "Personalización" }),
    rolesExportan: prop.roles({ etiqueta: "Roles que exportan", ayuda: "Vacío = todos los que ven la rejilla.", grupo: "Personalización" }),
    rolesCompartenVistas: prop.roles({ etiqueta: "Roles que comparten vistas", ayuda: "Pueden publicar sus vistas para otros roles. Vacío = nadie comparte.", grupo: "Personalización" }),
    camposExcluidos: prop.campos({
      etiqueta: "Campos que nunca se ofrecen",
      ayuda: "Seguridad: aunque el rol pueda leerlos, no se pueden añadir como columna (costes, márgenes…).",
      propFuente: "fuente",
      grupo: "Personalización",
    }),
    miniaturas: prop.booleano({ etiqueta: "Miniaturas de imágenes", ayuda: "Muestra los campos imagen como miniatura.", defecto: true, grupo: "Aspecto" }),
  }),
});

// ---------------------------------------------------------------- fichas

/**
 * Formulario (ficha) ligado a una fuente `registro`. Si la clave de la fuente queda vacía es un ALTA; si no,
 * una MODIFICACIÓN. Equivale al formulario de vDevelop con su registro. Graba solo los `campo` que contiene.
 * En `alGuardar` y `alEliminar`, `#CAMPO` es el registro guardado (o el que se ha eliminado).
 */
export const Formulario = definirComponente({
  tipo: "formulario",
  nombre: "Formulario (ficha)",
  categoria: "campos",
  descripcion: "Ficha de un registro: alta, modificación y baja. Contiene los campos.",
  icono: "formulario",
  hijos: true,
  editable: true,
  senales: [
    {
      id: "antesDeGuardar",
      nombre: "Antes de guardar",
      velneo: "Edición pre-aceptada",
      descripcion: "Antes de grabar, con lo escrito en la ficha. «Cancelar» impide grabar (para validar).",
      registro: "ficha",
      cancelable: true,
    },
    { id: "alGuardar", nombre: "Al guardar", velneo: "Edición aceptada", descripcion: "Después de grabar. #CAMPO es el registro ya guardado (con su clave, también en un alta).", registro: "ficha" },
    {
      id: "antesDeEliminar",
      nombre: "Antes de eliminar",
      descripcion: "Antes de borrar (después de confirmar). «Cancelar» impide borrar.",
      registro: "ficha",
      cancelable: true,
    },
    { id: "alEliminar", nombre: "Al eliminar", descripcion: "Después de borrar. #CAMPO es el registro que se borró.", registro: "ficha" },
  ],
  propiedades: z.object({
    fuente: prop.fuente({ etiqueta: "Registro", tipos: ["registro"], requerida: true, grupo: "Datos", ayuda: "Fuente de tipo registro. Clave vacía = alta." }),
    textoGuardar: prop.texto({ etiqueta: "Texto de Guardar", defecto: "Guardar", min: 1, grupo: "Botones" }),
    permitirEliminar: prop.booleano({ etiqueta: "Permitir eliminar", defecto: false, grupo: "Botones" }),
    textoEliminar: prop.texto({ etiqueta: "Texto de Eliminar", defecto: "Eliminar", min: 1, grupo: "Botones", avanzada: true }),
    confirmarEliminar: prop.texto({ etiqueta: "Confirmación al eliminar", defecto: "¿Seguro que quieres eliminarlo?", min: 1, grupo: "Botones", avanzada: true }),
    /**
     * Valores que pone el SERVIDOR al grabar (como el contenido inicial de Velneo, pero calculado en el servidor
     * y sin que el usuario pueda tocarlos). Fórmulas: `{ "ALT_USR": "usuario.id", "EMP": "$EMPRESA" }`.
     * Un valor vacío no se envía. Ganan a lo que escriba el usuario en un campo del mismo nombre.
     */
    valoresAlta: prop.valoresCampos({ etiqueta: "Valores al dar de alta", ayuda: "Los pone el servidor; el usuario no puede tocarlos. Ej.: ALT_USR = usuario.id", grupo: "Grabación" }),
    valoresModificacion: prop.valoresCampos({ etiqueta: "Valores al modificar", ayuda: "Ej.: MOD_USR = usuario.id", grupo: "Grabación" }),
  }),
});

/** Campo de la tabla del formulario. El tipo de control sale del esquema (texto, número, fecha, sí/no…). */
export const Campo = definirComponente({
  tipo: "campo",
  nombre: "Campo",
  categoria: "campos",
  descripcion: "Un campo de la tabla de la ficha; el control sale de su tipo.",
  icono: "campo",
  hijos: false,
  editable: true,
  propiedades: z.object({
    campo: prop.campo({ etiqueta: "Campo", de: "ficha", requerida: true }),
    etiqueta: prop.texto({ etiqueta: "Etiqueta", ayuda: "Por defecto, el nombre del campo en Velneo." }),
    ayuda: prop.texto({ etiqueta: "Ayuda", ayuda: "Texto pequeño bajo el campo." }),
  }),
  plantilla: () => ({ campo: "NAME" }),
});

// ---------------------------------------------------------------- acciones

/** Botón: al pulsarlo dispara la señal «Al pulsar»; lo que hace es el manejador conectado. */
export const Boton = definirComponente({
  tipo: "boton",
  nombre: "Botón",
  categoria: "acciones",
  descripcion: "Botón: al pulsarlo dispara «Al pulsar»; lo que hace es el manejador conectado.",
  icono: "boton",
  hijos: false,
  senales: [{ id: "alPulsar", nombre: "Al pulsar", velneo: "Botón pulsado", descripcion: "Al pulsar el botón. Dentro de una ficha, #CAMPO es lo que hay escrito en ella.", registro: "ficha" }],
  propiedades: z.object({
    texto: prop.texto({ etiqueta: "Texto", requerida: true, min: 1 }),
    variante: prop.opciones({
      etiqueta: "Variante",
      opciones: ["principal", "secundario", "peligro"],
      etiquetas: { principal: "Principal", secundario: "Secundario", peligro: "Peligro" },
      defecto: "principal",
    }),
    confirmar: prop.texto({ etiqueta: "Pedir confirmación", ayuda: "Si se indica, se pregunta antes de ejecutar.", avanzada: true }),
  }),
  plantilla: () => ({ texto: "Botón" }),
});

