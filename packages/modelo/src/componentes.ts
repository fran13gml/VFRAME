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
import { AGREGACIONES, AGRUPAR_FECHA, FAMILIAS, TIPOS_GRAFICO } from "./graficos.js";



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
  /** Componentes compuestos: solo admite hijos de estos tipos (p. ej. pestañas → pestaña). */
  hijosPermitidos?: readonly string[];
  /** Solo puede ir directamente dentro de estos tipos (p. ej. pestaña → pestañas). */
  padresPermitidos?: readonly string[];
  /** Hijos con los que nace al añadirlo desde el catálogo (p. ej. unas pestañas, con dos pestañas). */
  hijosIniciales?: () => { tipo: string; props?: Record<string, unknown> }[];
}

/**
 * ¿Puede ir un `hijo` directamente dentro de un `padre`? null si sí; si no, el motivo (para el editor y el
 * validador). Solo mira los tipos: lo demás (campo dentro de ficha…) lo comprueba quien llama.
 */
export function motivoNoContiene(padre: string, hijo: string): string | null {
  const dp = registro.get(padre);
  const dh = registro.get(hijo);
  if (!dp || !dh) return null;
  if (!dp.hijos) return `«${dp.nombre}» no admite componentes dentro`;
  if (dp.hijosPermitidos && !dp.hijosPermitidos.includes(hijo)) {
    return `Dentro de «${dp.nombre}» solo va: ${dp.hijosPermitidos.map((t) => registro.get(t)?.nombre ?? t).join(", ")}`;
  }
  if (dh.padresPermitidos && !dh.padresPermitidos.includes(padre)) {
    return `«${dh.nombre}» solo va dentro de: ${dh.padresPermitidos.map((t) => registro.get(t)?.nombre ?? t).join(", ")}`;
  }
  return null;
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

/** Campo de una columna: «NAME» o de un maestro, «FAM.NAME» (hasta 3 maestros encadenados; maestros.ts). */
const campoColumna = z.string().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+){0,3}$/);
export const ColumnaRejilla = z.union([
  campoColumna,
  z.object({ campo: campoColumna, titulo: z.string().optional(), ancho: z.number().optional() }),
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
  mostrando: prop.texto({ etiqueta: "Qué muestra", ayuda: "«Mostrando: …» sobre la rejilla con esta vista. Lo pone la lista reutilizable.", avanzada: true }),
};
export interface VistaRejilla {
  id: string;
  texto: string;
  fuente: string;
  roles?: string[];
  mostrando?: string;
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
    etiquetas: prop.opciones({ etiqueta: "Etiquetas de los campos", ayuda: "Dónde van las etiquetas de los campos de dentro. En el móvil, siempre arriba.", opciones: ["arriba", "izquierda"], etiquetas: { arriba: "Arriba", izquierda: "A la izquierda" }, defecto: "arriba", grupo: "Layout", avanzada: true }),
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

// ---------------------------------------------------------------- lote v1, tanda A (COMPONENTES-LOTE-V1.md §2)

const VARIANTES_COLOR = ["normal", "destacado", "exito", "aviso", "error", "apagado"] as const;
const ETIQUETAS_COLOR = { normal: "Normal", destacado: "Destacado", exito: "Éxito", aviso: "Aviso", error: "Error", apagado: "Apagado" } as const;

/**
 * Pestañas (control de pestañas de Velneo). La pestaña abierta va en la URL (`?<id>.t=<pestaña>`): se puede
 * enlazar y «atrás» funciona. Con carga diferida, los datos que solo usa una pestaña no se piden hasta abrirla.
 */
export const Pestanas = definirComponente({
  tipo: "pestanas",
  nombre: "Pestañas",
  categoria: "estructura",
  descripcion: "Reparte el contenido en pestañas. La abierta va en la dirección (se puede enlazar). Con carga diferida, cada pestaña pide sus datos al abrirla.",
  icono: "pestanas",
  hijos: true,
  hijosPermitidos: ["pestana"],
  senales: [{ id: "alCambiar", nombre: "Al cambiar de pestaña", descripcion: "Al abrir otra pestaña (por el usuario o con «Abrir pestaña»).", registro: "ninguno" }],
  propiedades: z.object({
    estilo: prop.opciones({ etiqueta: "Estilo", opciones: ["subrayado", "caja", "pildora"], etiquetas: { subrayado: "Subrayado", caja: "Caja", pildora: "Píldora" }, defecto: "subrayado" }),
    cargaDiferida: prop.booleano({
      etiqueta: "Carga diferida",
      ayuda: "Las fuentes de datos que solo usa una pestaña no se piden hasta abrirla (la página carga antes). Sin ella, cambiar de pestaña es instantáneo. Dentro de una ficha no se aplica: todas las pestañas son el mismo registro y se guardan juntas.",
      defecto: true,
      grupo: "Comportamiento",
    }),
    ocupaAlto: prop.booleano({ etiqueta: "Mismo alto en todas", ayuda: "El alto no salta al cambiar de pestaña (el de la más alta que se ha visto).", defecto: false, grupo: "Comportamiento", avanzada: true }),
  }),
  plantilla: () => ({}),
  hijosIniciales: () => [
    { tipo: "pestana", props: { titulo: "General" } },
    { tipo: "pestana", props: { titulo: "Detalle" } },
  ],
});

/** Una pestaña: su título (con contador y punto de aviso opcionales) y su contenido. */
/**
 * Uso de un formulario reutilizable (subvista, pestaña, elemento de pila, sección de acordeón): cuál, sus entradas y,
 * si tiene tabla y no está dentro de una ficha de esa tabla, la clave del registro (LOTE-V1 §2 septies).
 */
const usoFormulario = (grupo = "Formulario") => ({
  formulario: prop.formularioApp({ etiqueta: "Formulario reutilizable", ayuda: "Vacío: lo que pongas dentro. Con formulario, se pinta el formulario (y se actualiza en todas partes al cambiarlo).", grupo }),
  entradas: prop.entradasFormulario({ etiqueta: "Entradas", ayuda: "Valor de cada variable de entrada del formulario (param, sesión, filtros, entradas de la página).", propFormulario: "formulario", grupo, soloSi: { prop: "formulario", no: [""] } }),
  clave: prop.formula({ etiqueta: "Clave del registro", ayuda: "Si el formulario tiene tabla y no está dentro de una ficha de esa tabla: qué registro (p. ej. param.clave).", contexto: "pagina", grupo, soloSi: { prop: "formulario", no: [""] } }),
});

export const Pestana = definirComponente({
  tipo: "pestana",
  nombre: "Pestaña",
  categoria: "estructura",
  descripcion: "Una pestaña de unas Pestañas: título, icono, contador y punto de aviso; dentro, lo que se ve al abrirla.",
  icono: "pestana",
  hijos: true,
  padresPermitidos: ["pestanas"],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título", requerida: true, min: 1 }),
    tituloDatos: prop.formula({ etiqueta: "Título con datos", ayuda: "Fórmula; si se indica, sustituye al título fijo.", contexto: "ficha", avanzada: true }),
    icono: prop.icono({ etiqueta: "Icono" }),
    contador: prop.formula({ etiqueta: "Contador", ayuda: "Número junto al título. Ej.: fuentes.lineas.total (solo se pide el total, no las filas).", contexto: "ficha" }),
    avisoSi: prop.formula({ etiqueta: "Punto de aviso si", ayuda: "Condición: muestra un punto en la pestaña (p. ej. hay vencidas). Además, sale solo si dentro hay campos con errores.", contexto: "ficha" }),
    ...usoFormulario(),
  }),
  plantilla: () => ({ titulo: "Pestaña" }),
});

/** Subvista: incrusta un formulario reutilizable en la página (en el servidor, con sus datos y sus señales). */
export const Subvista = definirComponente({
  tipo: "subvista",
  nombre: "Subvista",
  categoria: "estructura",
  descripcion: "Incrusta un formulario reutilizable: dentro de una ficha de su tabla es el mismo registro y el mismo «Guardar»; fuera, su propia ficha.",
  icono: "subvista",
  hijos: false,
  senales: [],
  propiedades: z.object({ ...usoFormulario("Datos") }),
  plantilla: () => ({ formulario: "" }),
});

/** Pila de formularios: enseña uno de sus elementos según una fórmula (o el comando «Interfaz: activar subcontrol»). */
export const Pila = definirComponente({
  tipo: "pila",
  nombre: "Pila",
  categoria: "estructura",
  descripcion: "Pila de formularios: enseña un elemento según una fórmula (p. ej. #TIPO) o el que active un manejador.",
  icono: "pila",
  hijos: true,
  hijosPermitidos: ["elementoPila"],
  hijosIniciales: () => [{ tipo: "elementoPila", props: { valor: "'A'", titulo: "A" } }, { tipo: "elementoPila", props: { valor: "'B'", titulo: "B" } }],
  senales: [{ id: "alCambiar", nombre: "Al cambiar de elemento", descripcion: "Cuando pasa a verse otro elemento.", registro: "ninguno" }],
  propiedades: z.object({
    mostrarSegun: prop.formula({ etiqueta: "Mostrar según", ayuda: "Fórmula cuyo valor elige el elemento (p. ej. #TIPO). Vacío: el primero, o el que active un manejador.", contexto: "ficha" }),
    cargaDiferida: prop.booleano({ etiqueta: "Pedir solo los datos del visible", ayuda: "Fuera de una ficha. Dentro, todos van con el mismo registro y se cambia al momento.", defecto: true }),
  }),
  plantilla: () => ({}),
});

export const ElementoPila = definirComponente({
  tipo: "elementoPila",
  nombre: "Elemento de pila",
  categoria: "estructura",
  descripcion: "Un elemento de una pila: se ve cuando «Mostrar según» da su valor.",
  icono: "elementoPila",
  hijos: true,
  padresPermitidos: ["pila"],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Nombre", ayuda: "Para el editor." }),
    valor: prop.formula({ etiqueta: "Se ve cuando vale", ayuda: "Valor con el que se ve (p. ej. 'C').", contexto: "ficha" }),
    porDefecto: prop.booleano({ etiqueta: "Se ve si no coincide ninguno", defecto: false }),
    ...usoFormulario(),
  }),
  plantilla: () => ({ titulo: "Elemento", valor: "''" }),
});

/** Caja de formularios de Velneo: secciones plegables, con carga diferida y estado recordado. */
export const Acordeon = definirComponente({
  tipo: "acordeon",
  nombre: "Acordeón",
  categoria: "estructura",
  descripcion: "Caja de formularios: secciones plegables (varias o una abierta), con contador y aviso; las cerradas no piden datos.",
  icono: "acordeon",
  hijos: true,
  hijosPermitidos: ["seccionAcordeon"],
  hijosIniciales: () => [{ tipo: "seccionAcordeon", props: { titulo: "Sección 1", abierta: true } }, { tipo: "seccionAcordeon", props: { titulo: "Sección 2" } }],
  senales: [{ id: "alCambiar", nombre: "Al abrir o cerrar una sección", descripcion: "Cuando se abre o se cierra una sección.", registro: "ninguno" }],
  propiedades: z.object({
    soloUna: prop.booleano({ etiqueta: "Solo una abierta", defecto: false }),
    cargaDiferida: prop.booleano({ etiqueta: "Las cerradas no piden datos", ayuda: "Fuera de una ficha. Dentro, todo va con el mismo registro.", defecto: true }),
    recordar: prop.booleano({ etiqueta: "Recordar por usuario", ayuda: "Cada usuario lo encuentra como lo dejó.", defecto: false }),
    estilo: prop.opciones({ etiqueta: "Estilo", opciones: ["tarjetas", "lineas"], etiquetas: { tarjetas: "Tarjetas separadas", lineas: "Líneas" }, defecto: "tarjetas" }),
  }),
  plantilla: () => ({}),
});

export const SeccionAcordeon = definirComponente({
  tipo: "seccionAcordeon",
  nombre: "Sección de acordeón",
  categoria: "estructura",
  descripcion: "Una sección plegable: título, icono, contador y aviso; dentro, contenido o un formulario reutilizable.",
  icono: "seccionAcordeon",
  hijos: true,
  padresPermitidos: ["acordeon"],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título", requerida: true, min: 1 }),
    tituloDatos: prop.formula({ etiqueta: "Título con datos", contexto: "ficha", avanzada: true }),
    icono: prop.icono({ etiqueta: "Icono" }),
    abierta: prop.booleano({ etiqueta: "Abierta al inicio", defecto: false }),
    contador: prop.formula({ etiqueta: "Contador", ayuda: "Ej.: fuentes.lineas.total (solo se pide el total).", contexto: "ficha" }),
    avisoSi: prop.formula({ etiqueta: "Punto de aviso si", contexto: "ficha" }),
    ...usoFormulario(),
  }),
  plantilla: () => ({ titulo: "Sección" }),
});

/**
 * Formulario por pasos (asistente para el usuario, ASISTENTE-FORMULARIOS.md §3). Dentro de una ficha es UN
 * registro y UN «Guardar»: «Finalizar» lo graba (solo al finalizar). Todos los pasos están pintados (lo escrito no
 * se pierde); se ve uno. El paso va en la URL (`?<id>.t=`) y, con validación, no se salta a un paso posterior.
 */
export const Pasos = definirComponente({
  tipo: "pasos",
  nombre: "Pasos",
  categoria: "estructura",
  descripcion: "Formulario por pasos (asistente): Anterior, Siguiente y Finalizar. En una ficha, valida cada paso y graba al finalizar.",
  icono: "pasos",
  hijos: true,
  hijosPermitidos: ["paso"],
  hijosIniciales: () => [{ tipo: "paso", props: { titulo: "Paso 1" } }, { tipo: "paso", props: { titulo: "Paso 2" } }],
  senales: [
    { id: "antesDeAvanzar", nombre: "Antes de avanzar", descripcion: "Al pulsar «Siguiente», con el paso ya validado. «Cancelar» lo deja en el paso (p. ej. comprobar con un proceso).", registro: "ficha", cancelable: true },
    { id: "alCambiar", nombre: "Al cambiar de paso", descripcion: "Cuando pasa a verse otro paso.", registro: "ninguno" },
    { id: "alFinalizar", nombre: "Al finalizar", descripcion: "Al pulsar «Finalizar» fuera de una ficha. Dentro de una ficha, «Finalizar» guarda: usa «Al guardar» de la ficha.", registro: "ninguno" },
  ],
  propiedades: z.object({
    indicador: prop.opciones({ etiqueta: "Indicador", opciones: ["numeros", "barra", "lateral"], etiquetas: { numeros: "Números con títulos (arriba)", barra: "Barra de progreso", lateral: "Lista lateral" }, defecto: "numeros" }),
    validarAlAvanzar: prop.booleano({ etiqueta: "Validar al avanzar", ayuda: "No deja pasar con campos del paso mal (obligatorios, formatos).", defecto: true, grupo: "Comportamiento" }),
    permitirSaltar: prop.booleano({ etiqueta: "Volver pulsando el indicador", ayuda: "Ir a un paso ya hecho pulsando en él.", defecto: true, grupo: "Comportamiento" }),
    textoAnterior: prop.texto({ etiqueta: "Texto de Anterior", defecto: "Anterior", min: 1, grupo: "Botones" }),
    textoSiguiente: prop.texto({ etiqueta: "Texto de Siguiente", defecto: "Siguiente", min: 1, grupo: "Botones" }),
    textoFinalizar: prop.texto({ etiqueta: "Texto de Finalizar", defecto: "Finalizar", min: 1, grupo: "Botones" }),
  }),
  plantilla: () => ({}),
});

export const Paso = definirComponente({
  tipo: "paso",
  nombre: "Paso",
  categoria: "estructura",
  descripcion: "Un paso de unos Pasos: título, descripción e icono; dentro, sus campos (o un formulario reutilizable). Puede ser el resumen final.",
  icono: "paso",
  hijos: true,
  padresPermitidos: ["pasos"],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título", requerida: true, min: 1 }),
    descripcion: prop.texto({ etiqueta: "Descripción", ayuda: "Texto pequeño bajo el título." }),
    icono: prop.icono({ etiqueta: "Icono" }),
    incluirSi: prop.formula({ etiqueta: "Incluir si", ayuda: "Paso condicional (p. ej. #EMPRESA): se recalcula mientras se escribe. Vacío: siempre. Para seguridad usa los roles.", contexto: "ficha" }),
    resumen: prop.booleano({ etiqueta: "Resumen de lo anterior", ayuda: "Enseña lo escrito en los pasos anteriores, con «Cambiar» para volver a cada uno.", defecto: false }),
    ...usoFormulario(),
  }),
  plantilla: () => ({ titulo: "Paso" }),
});

/** Caja de grupo de Velneo: agrupa controles con un título; tarjeta, marco o plano; plegable y recordado por usuario. */
export const Grupo = definirComponente({
  tipo: "grupo",
  nombre: "Grupo",
  categoria: "estructura",
  descripcion: "Caja de grupo: agrupa componentes bajo un título (tarjeta, marco o plano). Puede plegarse y cada usuario conserva cómo la dejó.",
  icono: "grupo",
  hijos: true,
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título" }),
    tituloDatos: prop.formula({ etiqueta: "Título con datos", ayuda: "Fórmula; si se indica, sustituye al título fijo. Ej.: 'Pedidos (' + fuentes.ped.total + ')'", contexto: "ficha", avanzada: true }),
    descripcion: prop.texto({ etiqueta: "Descripción", ayuda: "Texto pequeño bajo el título." }),
    icono: prop.icono({ etiqueta: "Icono" }),
    estilo: prop.opciones({ etiqueta: "Estilo", opciones: ["tarjeta", "marco", "plano"], etiquetas: { tarjeta: "Tarjeta", marco: "Marco", plano: "Plano" }, defecto: "tarjeta" }),
    botonesEnCabecera: prop.booleano({ etiqueta: "Botones en la cabecera", ayuda: "Los botones puestos directamente dentro del grupo van a la derecha del título.", defecto: false }),
    plegable: prop.booleano({ etiqueta: "Plegable", defecto: false, grupo: "Comportamiento" }),
    abiertoAlInicio: prop.booleano({ etiqueta: "Abierto al inicio", defecto: true, grupo: "Comportamiento" }),
    recordar: prop.booleano({ etiqueta: "Recordar por usuario", ayuda: "Cada usuario vuelve a encontrarlo plegado o abierto como lo dejó.", defecto: true, grupo: "Comportamiento" }),
  }),
  plantilla: () => ({ titulo: "Grupo" }),
});

/** Espaciador de Velneo: hueco fijo o que se estira para empujar lo demás (en layouts horizontales y verticales). */
export const Espaciador = definirComponente({
  tipo: "espaciador",
  nombre: "Espaciador",
  categoria: "estructura",
  descripcion: "Hueco fijo, o expandible para empujar lo que viene detrás (p. ej. botones a la derecha). En layouts horizontales o verticales.",
  icono: "espaciador",
  hijos: false,
  propiedades: z.object({
    tipo: prop.opciones({ etiqueta: "Tipo", opciones: ["expandible", "fijo"], etiquetas: { expandible: "Expandible", fijo: "Fijo" }, defecto: "expandible" }),
    tamano: prop.numero({ etiqueta: "Tamaño (px)", ayuda: "Solo si es fijo.", min: 1, max: 2000, entero: true, defecto: 16 }),
  }),
  plantilla: () => ({ tipo: "expandible" }),
});

/** Aviso: mensaje destacado (info, éxito, aviso, error), con datos, cerrable y con una acción opcional. */
export const Aviso = definirComponente({
  tipo: "aviso",
  nombre: "Aviso",
  categoria: "presentacion",
  descripcion: "Mensaje destacado (información, éxito, aviso o error). Con «visible si» sirve para alertas como «facturas vencidas».",
  icono: "aviso",
  hijos: false,
  senales: [{ id: "alPulsarAccion", nombre: "Al pulsar la acción", descripcion: "Al pulsar el botón del aviso (si tiene «Texto de la acción»).", registro: "ficha" }],
  propiedades: z.object({
    variante: prop.opciones({ etiqueta: "Tipo", opciones: ["info", "exito", "aviso", "error"], etiquetas: { info: "Información", exito: "Éxito", aviso: "Aviso", error: "Error" }, defecto: "info" }),
    titulo: prop.texto({ etiqueta: "Título" }),
    texto: prop.texto({ etiqueta: "Texto", multilinea: true }),
    textoDatos: prop.formula({ etiqueta: "Texto con datos", ayuda: "Fórmula; si se indica, sustituye al texto fijo. Ej.: 'Tiene ' + fuentes.vencidas.total + ' facturas vencidas'", contexto: "ficha", avanzada: true }),
    icono: prop.icono({ etiqueta: "Icono", ayuda: "Por defecto, el del tipo." }),
    cerrable: prop.booleano({ etiqueta: "Se puede cerrar", ayuda: "Cerrado, no vuelve a salir en la sesión.", defecto: false }),
    textoAccion: prop.texto({ etiqueta: "Texto de la acción", ayuda: "Si se indica, el aviso lleva un botón que dispara «Al pulsar la acción»." }),
  }),
  plantilla: () => ({ variante: "info", texto: "Escribe aquí el aviso" }),
});

/** Etiqueta + valor: un dato de solo lectura con formato, que se puede copiar o enlazar a la ficha de su maestro. */
export const EtiquetaValor = definirComponente({
  tipo: "etiquetaValor",
  nombre: "Etiqueta y valor",
  categoria: "presentacion",
  descripcion: "Un dato de solo lectura con su etiqueta y formato (moneda, %, fecha…). Puede copiarse o enlazar a otra página.",
  icono: "etiquetaValor",
  hijos: false,
  propiedades: z.object({
    etiqueta: prop.texto({ etiqueta: "Etiqueta", ayuda: "Si el valor es #CAMPO, por defecto el nombre del campo en Velneo." }),
    valor: prop.formula({ etiqueta: "Valor", ayuda: "Fórmula: #PVP, #CLT.NAME, fuentes.ped.total, 'Hola, ' + usuario.nombre…", contexto: "ficha", requerida: true }),
    formato: prop.opciones({
      etiqueta: "Formato",
      opciones: ["auto", "texto", "numero", "moneda", "porcentaje", "fecha", "fechaLarga", "fechaHora", "siNo"],
      etiquetas: { auto: "Automático", texto: "Texto", numero: "Número", moneda: "Moneda (€)", porcentaje: "Porcentaje", fecha: "Fecha", fechaLarga: "Fecha larga", fechaHora: "Fecha y hora", siNo: "Sí / No" },
      defecto: "auto",
    }),
    decimales: prop.numero({ etiqueta: "Decimales", min: 0, max: 6, entero: true, avanzada: true }),
    disposicion: prop.opciones({ etiqueta: "Etiqueta", opciones: ["arriba", "izquierda"], etiquetas: { arriba: "Arriba", izquierda: "A la izquierda" }, defecto: "arriba" }),
    destacado: prop.booleano({ etiqueta: "Valor grande", defecto: false }),
    copiable: prop.booleano({ etiqueta: "Botón de copiar", defecto: false }),
    enlacePagina: prop.pagina({ etiqueta: "Enlace a la página", ayuda: "El valor enlaza a esta página (p. ej. la ficha del maestro).", grupo: "Enlace" }),
    enlaceParametros: prop.parametrosRuta({ etiqueta: "Parámetros del enlace", propPagina: "enlacePagina", grupo: "Enlace" }),
  }),
  plantilla: () => ({ valor: "#NAME" }),
});

/** Icono del catálogo, con color del tema (y semáforo con «estilo si»). */
export const Icono = definirComponente({
  tipo: "icono",
  nombre: "Icono",
  categoria: "presentacion",
  descripcion: "Un icono. Con «estilo si» hace de semáforo (verde, ámbar, rojo según un campo).",
  icono: "icono",
  hijos: false,
  propiedades: z.object({
    nombre: prop.icono({ etiqueta: "Icono", requerida: true }),
    tamano: prop.numero({ etiqueta: "Tamaño (px)", min: 8, max: 256, entero: true, defecto: 20 }),
    color: prop.opciones({ etiqueta: "Color", opciones: VARIANTES_COLOR, etiquetas: ETIQUETAS_COLOR, defecto: "normal" }),
    ayuda: prop.texto({ etiqueta: "Texto al pasar el ratón", ayuda: "También lo lee el lector de pantalla." }),
  }),
  plantilla: () => ({ nombre: "star" }),
});

/** Imagen: de un campo imagen de la ficha (por el servidor, con permisos) o un fichero de la app (carpeta recursos/). */
export const Imagen = definirComponente({
  tipo: "imagen",
  nombre: "Imagen",
  categoria: "presentacion",
  descripcion: "Imagen de un campo de la ficha (foto, logo) o un fichero de la app (carpeta recursos/). Se puede ampliar al pulsar.",
  icono: "imagen",
  hijos: false,
  propiedades: z.object({
    origen: prop.opciones({ etiqueta: "Origen", opciones: ["campo", "recurso"], etiquetas: { campo: "Campo de la ficha", recurso: "Fichero de la app" }, defecto: "campo" }),
    campo: prop.campo({ etiqueta: "Campo", de: "ficha", ayuda: "Campo imagen u objeto de la tabla de la ficha." }),
    recurso: prop.texto({ etiqueta: "Fichero", ayuda: "Ruta dentro de la carpeta recursos/ de la app: logo.png, img/portada.webp" }),
    alternativo: prop.texto({ etiqueta: "Texto alternativo", ayuda: "Lo lee el lector de pantalla." }),
    ajuste: prop.opciones({ etiqueta: "Ajuste", opciones: ["contener", "cubrir"], etiquetas: { contener: "Entera", cubrir: "Llenar el hueco" }, defecto: "contener" }),
    alto: prop.numero({ etiqueta: "Alto (px)", min: 16, max: 2000, entero: true, defecto: 160 }),
    redondeo: prop.opciones({ etiqueta: "Esquinas", opciones: ["ninguno", "suave", "circulo"], etiquetas: { ninguno: "Rectas", suave: "Redondeadas", circulo: "Círculo" }, defecto: "suave" }),
    ampliar: prop.booleano({ etiqueta: "Ampliar al pulsar", defecto: true }),
    vacio: prop.texto({ etiqueta: "Si no hay imagen", ayuda: "Texto en su lugar. Por defecto, «Sin imagen»." }),
  }),
  plantilla: () => ({ origen: "campo", campo: "IMG" }),
});

// ---------------------------------------------------------------- datos

/** Botón «Nuevo» de la barra de una lista (UX-EDITOR-Y-APP.md §2.2): a la derecha de la búsqueda y en la lista vacía. */
export const SENAL_NUEVO = {
  id: "alNuevo",
  nombre: "Al pulsar «Nuevo»",
  descripcion: "El botón «Nuevo» de la barra de la lista (o de la lista vacía). Lo típico: abrir la ficha vacía.",
  registro: "ninguno",
} as const;
export const PROP_TEXTO_NUEVO = prop.texto({ etiqueta: "Botón «Nuevo»", ayuda: "Texto del botón principal de la barra (p. ej. «+ Nuevo artículo»). Vacío: sin botón. Conecta «Al pulsar «Nuevo»».", grupo: "Barra" });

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
    {
      id: "alCambiarFila",
      nombre: "Al cambiar de fila",
      velneo: "Cambio de ficha en curso",
      descripcion: "Al pasar a otra fila (clic, flechas o «Seleccionar ficha por posición»). #CAMPO es la fila nueva (los campos que lleva la rejilla).",
      registro: "fila",
    },
    {
      id: "alDobleClic",
      nombre: "Al hacer doble clic (o Intro)",
      velneo: "Doble clic en un ítem",
      descripcion: "Doble clic en una fila, o Intro sobre la fila en curso. #CAMPO es esa fila. Lo típico: abrir su ficha.",
      registro: "fila",
    },
    SENAL_NUEVO,
  ],
  propiedades: z.object({
    fuente: prop.fuente({ etiqueta: "Fuente de datos", tipos: ["lista", "busqueda"], requerida: true, grupo: "Datos" }),
    textoNuevo: PROP_TEXTO_NUEVO,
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
    quitarSeleccionadas: prop.booleano({
      etiqueta: "«Quitar de la lista» las seleccionadas",
      ayuda: "Como en Velneo: el usuario las aparta de la vista hasta refrescar (no se borra nada).",
      defecto: false,
      grupo: "Selección",
    }),
    soloSeleccionadas: prop.booleano({
      etiqueta: "«Ver solo las seleccionadas»",
      ayuda: "El usuario puede quedarse viendo solo las filas marcadas de la página (Generar vista con los seleccionados).",
      defecto: false,
      grupo: "Selección",
    }),
    modificarEnBloque: prop.campos({
      etiqueta: "«Modificar campo…» en bloque",
      ayuda: "Campos que el usuario puede cambiar a la vez en las seleccionadas (Modificar campo de vClient). Vacío = no se ofrece. El servidor comprueba campo, rol y permisos.",
      propFuente: "fuente",
      grupo: "Selección",
    }),
    rolesModificanEnBloque: prop.roles({ etiqueta: "Roles que modifican en bloque", ayuda: "Vacío = todos los que ven la rejilla.", grupo: "Selección" }),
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
    mostrando: prop.texto({ etiqueta: "Qué muestra al abrir", ayuda: "Se ve sobre la rejilla: «Mostrando: últimos 30 días». Lo pone la lista reutilizable.", grupo: "Datos", avanzada: true }),
    listaOrigen: prop.texto({ etiqueta: "Lista reutilizable de origen", ayuda: "La pone la expansión de un nodo «lista».", grupo: "Datos", avanzada: true }),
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
    disposicion: prop.opciones({
      etiqueta: "Disposición",
      opciones: ["simple", "erp"],
      etiquetas: { simple: "Simple (una columna)", erp: "Ficha ERP (cabecera fija, secciones y pestañas)" },
      defecto: "simple",
      grupo: "Aspecto",
      ayuda: "ERP: título con el registro, Guardar siempre a la vista (Ctrl+S), identificación arriba, «Más datos» plegado y las líneas en pestañas.",
    }),
    campoTitulo: prop.campo({ etiqueta: "Campo del título", de: "ficha", grupo: "Aspecto", ayuda: "En la ficha ERP, el título es este campo del registro (p. ej. NAME)." }),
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

// ---------------------------------------------------------------- lote v1, tanda C: controles de ficha

export const ORIGENES_OPCIONES = ["estatica", "lista", "maestro", "busqueda"] as const;
export type OrigenOpciones = (typeof ORIGENES_OPCIONES)[number];
const ETIQUETAS_ORIGEN = { estatica: "Tabla estática de Velneo", lista: "Lista fija", maestro: "Tabla maestra", busqueda: "Búsqueda de Velneo" } as const;

/**
 * De dónde salen las opciones de un combo o de unas opciones (COMPONENTES-LOTE-V1.md §2 ter). El valor que se
 * graba es el de la opción (id del elemento estático, valor de la lista o `campoValor` del registro); se ve su
 * texto. Los filtros y variables son fórmulas: con #CAMPO dependen de la ficha (combos encadenados).
 */
const origenOpciones = (sinBusqueda = false) => ({
  origen: prop.opciones({
    etiqueta: "Opciones de",
    opciones: sinBusqueda ? (["estatica", "lista", "maestro"] as const) : ORIGENES_OPCIONES,
    etiquetas: ETIQUETAS_ORIGEN,
    defecto: "estatica",
    grupo: "Opciones",
  }),
  estatica: prop.tablaEstatica({ etiqueta: "Tabla estática", grupo: "Opciones", soloSi: { prop: "origen", en: ["estatica"] } }),
  opciones: prop.lista({
    etiqueta: "Opciones",
    grupo: "Opciones",
    soloSi: { prop: "origen", en: ["lista"] },
    titulo: "texto",
    elemento: {
      valor: prop.texto({ etiqueta: "Valor (se graba)", requerida: true, min: 1 }),
      texto: prop.texto({ etiqueta: "Texto (se ve)", requerida: true, min: 1 }),
    },
    nuevo: () => ({ valor: "", texto: "" }),
  }),
  busqueda: prop.busqueda({ etiqueta: "Búsqueda", grupo: "Opciones", soloSi: { prop: "origen", en: ["busqueda"] } }),
  variables: prop.argumentos({ etiqueta: "Variables de la búsqueda", propProceso: "busqueda", de: "busqueda", grupo: "Opciones", soloSi: { prop: "origen", en: ["busqueda"] } }),
  tabla: prop.tabla({ etiqueta: "Tabla", ayuda: "La de los registros que se ofrecen.", grupo: "Opciones", soloSi: { prop: "origen", en: ["maestro", "busqueda"] } }),
  campoValor: prop.campo({ etiqueta: "Campo que se graba", ayuda: "Por defecto, la clave (ID).", de: { propTabla: "tabla" }, grupo: "Opciones", soloSi: { prop: "origen", en: ["maestro", "busqueda"] } }),
  campoTexto: prop.campo({ etiqueta: "Campo que se ve", ayuda: "Por defecto, el nombre (NAME). Al escribir se busca en él.", de: { propTabla: "tabla" }, grupo: "Opciones", soloSi: { prop: "origen", en: ["maestro", "busqueda"] } }),
  campoDetalle: prop.campo({ etiqueta: "Campo de detalle", ayuda: "Texto pequeño a la derecha (p. ej. el código).", de: { propTabla: "tabla" }, grupo: "Opciones", soloSi: { prop: "origen", en: ["maestro", "busqueda"] } }),
  filtros: prop.valoresTabla({ etiqueta: "Filtros fijos", ayuda: "Campo = fórmula. Con #CAMPO depende de la ficha (p. ej. PROVINCIA de #PAIS): al cambiar, se vuelven a pedir.", propTabla: "tabla", grupo: "Opciones", soloSi: { prop: "origen", en: ["maestro"] } }),
});

/** Combo (Velneo: combobox / lista desplegable): elegir UNA opción. Con muchas, se busca escribiendo. */
export const Combo = definirComponente({
  tipo: "combo",
  nombre: "Combo",
  categoria: "campos",
  descripcion: "Elegir una opción de una tabla estática, una lista fija, una tabla maestra o una búsqueda. Se escribe para buscar; los maestros grandes buscan en Velneo.",
  icono: "combo",
  hijos: false,
  editable: true,
  senales: [{ id: "alCambiar", nombre: "Al cambiar", velneo: "Cambio de valor", descripcion: "Al elegir otra opción. #CAMPO es lo que hay en la ficha (ya con el valor nuevo).", registro: "ficha" }],
  propiedades: z.object({
    campo: prop.campo({ etiqueta: "Campo", ayuda: "El de la ficha donde se graba lo elegido.", de: "ficha" }),
    etiqueta: prop.texto({ etiqueta: "Etiqueta", ayuda: "Por defecto, el nombre del campo en Velneo." }),
    ayuda: prop.texto({ etiqueta: "Ayuda" }),
    marcador: prop.texto({ etiqueta: "Texto si está vacío", defecto: "Elige…" }),
    permitirVacio: prop.booleano({ etiqueta: "Se puede dejar vacío", ayuda: "Ofrece «(ninguno)». Si es obligatorio, no.", defecto: true }),
    ...origenOpciones(),
  }),
  plantilla: () => ({ origen: "lista", opciones: [{ valor: "1", texto: "Opción 1" }, { valor: "2", texto: "Opción 2" }] }),
});

/** Opciones (botones de radio): pocas opciones, todas a la vista. */
export const Opciones = definirComponente({
  tipo: "opciones",
  nombre: "Opciones",
  categoria: "campos",
  descripcion: "Elegir una opción entre pocas, todas a la vista (botones de opción o segmentos).",
  icono: "opciones",
  hijos: false,
  editable: true,
  senales: [{ id: "alCambiar", nombre: "Al cambiar", velneo: "Cambio de valor", descripcion: "Al elegir otra opción.", registro: "ficha" }],
  propiedades: z.object({
    campo: prop.campo({ etiqueta: "Campo", ayuda: "El de la ficha donde se graba lo elegido.", de: "ficha" }),
    etiqueta: prop.texto({ etiqueta: "Etiqueta" }),
    ayuda: prop.texto({ etiqueta: "Ayuda" }),
    estilo: prop.opciones({ etiqueta: "Estilo", opciones: ["radio", "segmentos"], etiquetas: { radio: "Botones de opción", segmentos: "Segmentos" }, defecto: "radio" }),
    disposicion: prop.opciones({ etiqueta: "Disposición", opciones: ["vertical", "horizontal"], etiquetas: { vertical: "Vertical", horizontal: "Horizontal" }, defecto: "vertical" }),
    ...origenOpciones(true),
  }),
  plantilla: () => ({ origen: "lista", opciones: [{ valor: "1", texto: "Sí" }, { valor: "0", texto: "No" }] }),
});

/** Interruptor o casilla (Velneo: casilla de verificación) de un campo booleano. */
export const Interruptor = definirComponente({
  tipo: "interruptor",
  nombre: "Interruptor",
  categoria: "campos",
  descripcion: "Sí / no de un campo booleano: interruptor o casilla.",
  icono: "interruptor",
  hijos: false,
  editable: true,
  senales: [{ id: "alCambiar", nombre: "Al cambiar", velneo: "Cambio de valor", descripcion: "Al marcarlo o desmarcarlo.", registro: "ficha" }],
  propiedades: z.object({
    campo: prop.campo({ etiqueta: "Campo", ayuda: "El de la ficha donde se graba lo elegido.", de: "ficha" }),
    etiqueta: prop.texto({ etiqueta: "Etiqueta" }),
    ayuda: prop.texto({ etiqueta: "Ayuda" }),
    estilo: prop.opciones({ etiqueta: "Estilo", opciones: ["interruptor", "casilla"], etiquetas: { interruptor: "Interruptor", casilla: "Casilla" }, defecto: "interruptor" }),
    textoSi: prop.texto({ etiqueta: "Texto si está activo", ayuda: "Opcional, al lado (p. ej. «Visible en la web»)." }),
    textoNo: prop.texto({ etiqueta: "Texto si no" }),
  }),
  plantilla: () => ({}),
});

// ---------------------------------------------------------------- lote v1, tanda D: relaciones

/**
 * Buscador de maestro (localizador de Velneo): para un puntero a otra tabla. Se escribe el código o el nombre
 * y se elige de una lista con columnas. Sin altas desde él (decisión de Frankie).
 */
export const BuscadorMaestro = definirComponente({
  tipo: "buscadorMaestro",
  nombre: "Buscador de maestro",
  categoria: "relaciones",
  descripcion: "Elegir un registro de otra tabla (cliente, artículo…) escribiendo su código o su nombre; los resultados salen en columnas.",
  icono: "buscadorMaestro",
  hijos: false,
  editable: true,
  senales: [{ id: "alCambiar", nombre: "Al cambiar", velneo: "Cambio de valor", descripcion: "Al elegir otro registro. #CAMPO es lo que hay en la ficha (ya con el nuevo).", registro: "ficha" }],
  propiedades: z.object({
    campo: prop.campo({ etiqueta: "Campo", ayuda: "El puntero de la ficha donde se graba lo elegido.", de: "ficha" }),
    etiqueta: prop.texto({ etiqueta: "Etiqueta" }),
    ayuda: prop.texto({ etiqueta: "Ayuda" }),
    marcador: prop.texto({ etiqueta: "Texto si está vacío", defecto: "Código o nombre…" }),
    tabla: prop.tabla({ etiqueta: "Tabla maestra", grupo: "Búsqueda" }),
    campoValor: prop.campo({ etiqueta: "Campo que se graba", ayuda: "Por defecto, la clave (ID).", de: { propTabla: "tabla" }, grupo: "Búsqueda" }),
    campoCodigo: prop.campo({ etiqueta: "Campo de código", ayuda: "Se busca por él (igual, o «empieza» si es texto). Por defecto, el que se graba.", de: { propTabla: "tabla" }, grupo: "Búsqueda" }),
    campoTexto: prop.campo({ etiqueta: "Campo de nombre", ayuda: "Se busca por él («contiene», sin tildes). Por defecto, NAME.", de: { propTabla: "tabla" }, grupo: "Búsqueda" }),
    columnas: prop.camposTabla({ etiqueta: "Columnas de los resultados", ayuda: "Por defecto, código y nombre.", propTabla: "tabla", grupo: "Búsqueda" }),
    filtros: prop.valoresTabla({ etiqueta: "Filtros fijos", ayuda: "Campo = fórmula (p. ej. EMP = $EMPRESA, o #FAM de la ficha).", propTabla: "tabla", grupo: "Búsqueda" }),
  }),
  plantilla: () => ({}),
});

/**
 * Plural de la ficha (líneas de un pedido…): registros de otra tabla enlazados con la cabecera. Columnas
 * editables en la propia fila, botones para editar y borrar cada línea sin entrar en su ficha, alta de línea y
 * totales por columna. Cada cambio se graba en Velneo al momento (no espera al «Guardar» de la cabecera).
 */
export const Subrejilla = definirComponente({
  tipo: "subrejilla",
  nombre: "Líneas (plural)",
  categoria: "relaciones",
  descripcion: "Las líneas de la ficha (plural): se editan en la propia rejilla, con totales. Cada cambio se graba al momento.",
  icono: "subrejilla",
  hijos: false,
  senales: [{ id: "alCambiarLineas", nombre: "Al cambiar las líneas", descripcion: "Tras añadir, modificar o eliminar una línea (p. ej. para refrescar totales calculados por Velneo).", registro: "ficha" }],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título" }),
    tabla: prop.tabla({ etiqueta: "Tabla de las líneas", grupo: "Datos" }),
    campoEnlace: prop.campo({ etiqueta: "Campo de enlace", ayuda: "El de la línea que apunta a la cabecera (p. ej. PED).", de: { propTabla: "tabla" }, grupo: "Datos" }),
    valorEnlace: prop.formula({ etiqueta: "Valor de la cabecera", ayuda: "Lo que vale el enlace en las líneas de esta ficha. Por defecto, #ID.", contexto: "ficha", defecto: "#ID", grupo: "Datos" }),
    columnas: prop.columnasLinea({ etiqueta: "Columnas", propTabla: "tabla", grupo: "Datos" }),
    orden: prop.camposTabla({ etiqueta: "Orden", ayuda: "Campos por los que se ordenan (de menor a mayor).", propTabla: "tabla", grupo: "Datos" }),
    maximo: prop.numero({ etiqueta: "Máximo de líneas", min: 1, max: 1000, entero: true, defecto: 300, grupo: "Datos", avanzada: true }),
    permitirAlta: prop.booleano({ etiqueta: "Añadir líneas", defecto: true, grupo: "Edición" }),
    permitirEditar: prop.booleano({ etiqueta: "Editar líneas", defecto: true, grupo: "Edición" }),
    permitirEliminar: prop.booleano({ etiqueta: "Eliminar líneas", defecto: true, grupo: "Edición" }),
    confirmarEliminar: prop.texto({ etiqueta: "Pregunta al eliminar", defecto: "¿Eliminar esta línea?", grupo: "Edición" }),
    valoresAlta: prop.valoresTabla({ etiqueta: "Valores al añadir", ayuda: "Campo de la línea = fórmula (con #CAMPO de la cabecera). El enlace lo pone solo.", propTabla: "tabla", grupo: "Edición", avanzada: true }),
  }),
  plantilla: () => ({ valorEnlace: "#ID" }),
});

// ---------------------------------------------------------------- lote v1, tanda E: cuadros de mando

const DE_FUENTE = { prop: "origen", en: ["fuente"] } as const;
const familias = (...f: string[]) => TIPOS_GRAFICO.filter((t) => f.includes(t.familia)).map((t) => t.id);

/**
 * Gráfico (ECharts). Datos con la forma de su tipo, de una fuente de la página (agregada en el servidor), de un
 * proceso de Velneo que entrega el JSON (o la opción completa de ECharts, en «libre») o de un JSON escrito.
 */
export const Grafico = definirComponente({
  tipo: "grafico",
  nombre: "Gráfico",
  categoria: "datos",
  descripcion: "Gráficos de 30 tipos (barras, líneas, tarta, Pareto, Gantt, Sankey, mapa de calor…). Datos de una fuente, de un proceso de Velneo que entrega el JSON o escritos.",
  icono: "grafico",
  hijos: false,
  senales: [{ id: "alPulsarPunto", nombre: "Al pulsar un punto", descripcion: "Al pulsar una barra, porción o punto. #CATEGORIA, #SERIE y #VALOR son lo pulsado (para ir al detalle).", registro: "fila" }],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título" }),
    subtitulo: prop.texto({ etiqueta: "Subtítulo" }),
    tipoGrafico: prop.tipoGrafico({ etiqueta: "Tipo", defecto: "barras" }),
    origen: prop.opciones({ etiqueta: "Datos de", opciones: ["fuente", "proceso", "json", "formula"], etiquetas: { fuente: "Una fuente de la página", proceso: "Un proceso de Velneo", json: "JSON escrito", formula: "Una fórmula" }, defecto: "fuente", grupo: "Datos" }),
    fuente: prop.fuente({ etiqueta: "Fuente", tipos: ["lista", "busqueda"], grupo: "Datos", soloSi: DE_FUENTE }),
    dimension: prop.campo({ etiqueta: "Categoría (eje X / porciones)", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: DE_FUENTE }),
    agruparFecha: prop.opciones({
      etiqueta: "Si es fecha, agrupar por",
      opciones: AGRUPAR_FECHA,
      etiquetas: { ninguno: "No agrupar", dia: "Día", semana: "Semana", mes: "Mes", trimestre: "Trimestre", anio: "Año", diaSemana: "Día de la semana", hora: "Hora" },
      defecto: "mes",
      grupo: "Datos",
      soloSi: DE_FUENTE,
    }),
    series: prop.seriesGrafico({ etiqueta: "Valores (series)", ayuda: "Campo y cómo se agrega (suma, media, cuenta…). Sin ninguna: se cuentan registros.", propFuente: "fuente", grupo: "Datos", soloSi: DE_FUENTE }),
    seriePor: prop.campo({ etiqueta: "Separar en series por", ayuda: "Una serie por cada valor de este campo (p. ej. por familia). En mapas de calor, el eje Y; en Sankey, el destino; en jerarquías, el segundo nivel.", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: DE_FUENTE }),
    campoX: prop.campo({ etiqueta: "Campo X", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: [DE_FUENTE, { prop: "tipoGrafico", en: familias("puntos") }] }),
    campoY: prop.campo({ etiqueta: "Campo Y", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: [DE_FUENTE, { prop: "tipoGrafico", en: familias("puntos") }] }),
    campoTamano: prop.campo({ etiqueta: "Campo del tamaño", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: [DE_FUENTE, { prop: "tipoGrafico", en: ["burbujas"] }] }),
    campoInicio: prop.campo({ etiqueta: "Campo de inicio", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: [DE_FUENTE, { prop: "tipoGrafico", en: ["gantt"] }] }),
    campoFin: prop.campo({ etiqueta: "Campo de fin", de: { propFuente: "fuente" }, grupo: "Datos", soloSi: [DE_FUENTE, { prop: "tipoGrafico", en: ["gantt"] }] }),
    ordenar: prop.opciones({ etiqueta: "Orden", opciones: ["auto", "categoria", "valorDesc", "valorAsc"], etiquetas: { auto: "Automático", categoria: "Por categoría", valorDesc: "De mayor a menor", valorAsc: "De menor a mayor" }, defecto: "auto", grupo: "Datos", soloSi: DE_FUENTE }),
    limite: prop.numero({ etiqueta: "Solo las N mayores", ayuda: "El resto se junta en «Otros».", min: 1, max: 500, entero: true, grupo: "Datos", soloSi: DE_FUENTE }),
    maximoRegistros: prop.numero({ etiqueta: "Máximo de registros a leer", min: 10, max: 50000, entero: true, defecto: 5000, grupo: "Datos", avanzada: true, soloSi: DE_FUENTE }),
    proceso: prop.proceso({ etiqueta: "Proceso", grupo: "Datos", soloSi: { prop: "origen", en: ["proceso"] } }),
    variables: prop.argumentos({ etiqueta: "Variables del proceso", propProceso: "proceso", grupo: "Datos", soloSi: { prop: "origen", en: ["proceso"] } }),
    salida: prop.texto({ etiqueta: "El JSON sale de", ayuda: "RETORNO, o el nombre de la variable del proceso que lo trae.", defecto: "RETORNO", grupo: "Datos", soloSi: { prop: "origen", en: ["proceso"] } }),
    datos: prop.json({ etiqueta: "JSON", propTipo: "tipoGrafico", grupo: "Datos", soloSi: { prop: "origen", en: ["json"] } }),
    formula: prop.formula({ etiqueta: "Fórmula que da el JSON", ayuda: "P. ej. una variable de la página que rellena un manejador.", contexto: "ficha", grupo: "Datos", soloSi: { prop: "origen", en: ["formula"] } }),
    alto: prop.numero({ etiqueta: "Alto (px)", min: 120, max: 1600, entero: true, defecto: 320, grupo: "Aspecto" }),
    paleta: prop.opciones({ etiqueta: "Colores", opciones: ["tema", "vivos", "pastel", "calidos", "frios", "semaforo", "monocromo"], etiquetas: { tema: "Los de la app", vivos: "Vivos", pastel: "Pastel", calidos: "Cálidos", frios: "Fríos", semaforo: "Semáforo", monocromo: "Un solo color" }, defecto: "tema", grupo: "Aspecto" }),
    leyenda: prop.opciones({ etiqueta: "Leyenda", opciones: ["auto", "arriba", "abajo", "derecha", "ninguna"], etiquetas: { auto: "Automática", arriba: "Arriba", abajo: "Abajo", derecha: "Derecha", ninguna: "Sin leyenda" }, defecto: "auto", grupo: "Aspecto" }),
    etiquetas: prop.booleano({ etiqueta: "Ver los valores", defecto: false, grupo: "Aspecto" }),
    formato: prop.opciones({ etiqueta: "Formato de los valores", opciones: ["numero", "entero", "moneda", "porcentaje", "compacto"], etiquetas: { numero: "Número", entero: "Entero", moneda: "Moneda (€)", porcentaje: "Porcentaje", compacto: "Compacto (1,2 mil)" }, defecto: "numero", grupo: "Aspecto" }),
    decimales: prop.numero({ etiqueta: "Decimales", min: 0, max: 6, entero: true, defecto: 2, grupo: "Aspecto" }),
    objetivo: prop.formula({ etiqueta: "Objetivo", ayuda: "Línea de objetivo (o el objetivo del velocímetro). Fórmula: p. ej. 85 o #OBJ.", contexto: "ficha", grupo: "Aspecto" }),
    maximo: prop.numero({ etiqueta: "Máximo de la escala", ayuda: "Velocímetro y progreso.", defecto: 100, grupo: "Aspecto", soloSi: { prop: "tipoGrafico", en: familias("indicador") } }),
    zoom: prop.booleano({ etiqueta: "Zoom y desplazamiento", ayuda: "Barra para acercar un tramo (muchas categorías o fechas).", defecto: false, grupo: "Aspecto" }),
    herramientas: prop.booleano({ etiqueta: "Herramientas", ayuda: "Descargar imagen, ver los datos, cambiar entre barras y líneas.", defecto: true, grupo: "Aspecto" }),
    animacion: prop.booleano({ etiqueta: "Animación", defecto: true, grupo: "Aspecto" }),
    renderizado: prop.opciones({ etiqueta: "Dibujo", opciones: ["canvas", "svg"], etiquetas: { canvas: "Canvas (muchos datos)", svg: "SVG (nítido al imprimir)" }, defecto: "canvas", grupo: "Aspecto", avanzada: true }),
    opcionesExtra: prop.json({ etiqueta: "Opciones de ECharts", ayuda: "JSON que se mezcla con la opción generada (todo lo de ECharts: ejes, tooltip, markLine…).", grupo: "Aspecto", avanzada: true }),
  }),
  plantilla: () => ({ tipoGrafico: "barras", origen: "json", datos: JSON.stringify(FAMILIAS.categorias.ejemplo, null, 2) }),
});

export const ORIGENES_VALOR = ["formula", "totalFuente", "agregado", "tabla", "campoRegistro", "proceso"] as const;
const ETQ_ORIGEN_VALOR = {
  formula: "Una fórmula",
  totalFuente: "Total de una fuente",
  agregado: "Suma, media… de una fuente",
  tabla: "Una tabla con filtros",
  campoRegistro: "Un campo de un registro",
  proceso: "Un proceso de Velneo",
  ninguna: "Sin comparación",
  periodoAnterior: "El periodo anterior (panel de filtros)",
} as const;

/**
 * Las propiedades de un valor de indicador, con prefijo (`""` = el valor; `comp` = el de comparación). Un valor
 * sale de una fórmula, del total de una fuente, de un agregado de un campo de una fuente, de una tabla con
 * filtros (sin crear una fuente), de un campo de un registro o de un proceso de Velneo.
 */
function especValor(pre: "" | "comp", grupo: string) {
  const k = (n: string) => (pre ? `${pre}${n[0]!.toUpperCase()}${n.slice(1)}` : n);
  const origen = k("origen");
  const si = (...o: string[]) => ({ prop: origen, en: o });
  return {
    [origen]: prop.opciones({
      etiqueta: pre ? "Comparar con" : "Valor de",
      opciones: pre ? (["ninguna", "periodoAnterior", ...ORIGENES_VALOR] as const) : ORIGENES_VALOR,
      etiquetas: ETQ_ORIGEN_VALOR,
      defecto: pre ? "ninguna" : "formula",
      grupo,
    }),
    [k("formula")]: prop.formula({ etiqueta: "Fórmula", ayuda: "P. ej. fuentes.pedidos.total, #TOTAL, $EMPRESA…", contexto: "ficha", grupo, soloSi: si("formula") }),
    [k("fuente")]: prop.fuente({ etiqueta: "Fuente", tipos: ["lista", "busqueda", "registro"], grupo, soloSi: si("totalFuente", "agregado", "campoRegistro") }),
    [k("tabla")]: prop.tabla({ etiqueta: "Tabla", grupo, soloSi: si("tabla") }),
    [k("filtros")]: prop.valoresTabla({ etiqueta: "Filtros", ayuda: "Campo = fórmula (p. ej. EST = 'P', FCH >= …: usa la fuente para filtros de rango).", propTabla: k("tabla"), grupo, soloSi: si("tabla") }),
    [k("agregacion")]: prop.opciones({ etiqueta: "Cálculo", opciones: AGREGACIONES, etiquetas: { suma: "Suma", media: "Media", cuenta: "Cuenta", minimo: "Mínimo", maximo: "Máximo", distintos: "Valores distintos" }, defecto: "suma", grupo, soloSi: si("agregado", "tabla") }),
    [k("campo")]: prop.texto({ etiqueta: "Campo", ayuda: "El que se suma, se promedia… (o el del registro).", grupo, soloSi: si("agregado", "tabla", "campoRegistro") }),
    [k("proceso")]: prop.proceso({ etiqueta: "Proceso", grupo, soloSi: si("proceso") }),
    [k("variables")]: prop.argumentos({ etiqueta: "Variables del proceso", propProceso: k("proceso"), grupo, soloSi: si("proceso") }),
    [k("salida")]: prop.texto({ etiqueta: "El valor sale de", ayuda: "RETORNO o el nombre de una variable del proceso.", defecto: "RETORNO", grupo, soloSi: si("proceso") }),
  };
}

/**
 * Indicador (KPI): un valor grande con su comparación (variación y tendencia), su objetivo (barra de progreso) y
 * una minigráfica de evolución. Pensado para cuadros de mando: se pulsa para ir al detalle.
 */
export const Kpi = definirComponente({
  tipo: "kpi",
  nombre: "Indicador (KPI)",
  categoria: "datos",
  descripcion: "Un valor clave (ventas del mes, pedidos pendientes, OEE…) con comparación, objetivo y tendencia.",
  icono: "kpi",
  hijos: false,
  senales: [{ id: "alPulsar", nombre: "Al pulsar", velneo: "Botón pulsado", descripcion: "Al pulsar el indicador (p. ej. para ir al detalle).", registro: "ninguno" }],
  propiedades: z.object({
    titulo: prop.texto({ etiqueta: "Título", requerida: true, min: 1 }),
    icono: prop.icono({ etiqueta: "Icono" }),
    ...especValor("", "Valor"),
    formato: prop.opciones({ etiqueta: "Formato", opciones: ["numero", "entero", "moneda", "porcentaje", "compacto"], etiquetas: { numero: "Número", entero: "Entero", moneda: "Moneda (€)", porcentaje: "Porcentaje", compacto: "Compacto (1,2 mil)" }, defecto: "numero", grupo: "Aspecto" }),
    decimales: prop.numero({ etiqueta: "Decimales", min: 0, max: 6, entero: true, defecto: 0, grupo: "Aspecto" }),
    sufijo: prop.texto({ etiqueta: "Unidad", ayuda: "Detrás del número (kg, uds., h…).", grupo: "Aspecto" }),
    ...especValor("comp", "Comparación"),
    textoComparacion: prop.texto({ etiqueta: "Texto de la comparación", defecto: "vs periodo anterior", grupo: "Comparación" }),
    variacion: prop.opciones({ etiqueta: "Mostrar la variación", opciones: ["porcentaje", "diferencia", "ambas"], etiquetas: { porcentaje: "En %", diferencia: "Diferencia", ambas: "Las dos" }, defecto: "porcentaje", grupo: "Comparación" }),
    masEsMejor: prop.booleano({ etiqueta: "Más es mejor", ayuda: "Si no (gastos, incidencias), subir se pinta en rojo.", defecto: true, grupo: "Comparación" }),
    objetivo: prop.formula({ etiqueta: "Objetivo", ayuda: "Barra de progreso hacia el objetivo (fórmula: 50000, #OBJ…).", contexto: "ficha", grupo: "Objetivo" }),
    tendenciaFuente: prop.fuente({ etiqueta: "Minigráfica: fuente", tipos: ["lista", "busqueda"], grupo: "Tendencia" }),
    tendenciaFecha: prop.campo({ etiqueta: "Campo de fecha", de: { propFuente: "tendenciaFuente" }, grupo: "Tendencia" }),
    tendenciaAgrupar: prop.opciones({ etiqueta: "Agrupar por", opciones: ["dia", "semana", "mes", "trimestre", "anio"], etiquetas: { dia: "Día", semana: "Semana", mes: "Mes", trimestre: "Trimestre", anio: "Año" }, defecto: "mes", grupo: "Tendencia" }),
    tendenciaCampo: prop.campo({ etiqueta: "Campo (vacío: contar)", de: { propFuente: "tendenciaFuente" }, grupo: "Tendencia" }),
    tendenciaTipo: prop.opciones({ etiqueta: "Dibujo", opciones: ["area", "barras"], etiquetas: { area: "Línea con área", barras: "Barras" }, defecto: "area", grupo: "Tendencia" }),
    enlacePagina: prop.pagina({ etiqueta: "Al pulsar, ir a", grupo: "Al pulsar" }),
    enlaceParametros: prop.parametrosRuta({ etiqueta: "Parámetros", propPagina: "enlacePagina", grupo: "Al pulsar" }),
  }),
  plantilla: () => ({ titulo: "Indicador", origen: "formula", formula: "1234" }),
});

/**
 * Barra de acciones (toolbar de Velneo): botones encima o debajo de una rejilla, unas tarjetas, una ficha o la
 * página. Un espaciador expandible separa lo de la izquierda de lo de la derecha; uno fijo, grupos. Lo que no
 * cabe va al menú «Más». Enlazada a una rejilla, sus botones pueden pedir filas elegidas.
 */
export const BarraAcciones = definirComponente({
  tipo: "barraAcciones",
  nombre: "Barra de acciones",
  categoria: "acciones",
  descripcion: "Fila de botones (toolbar): lo que no cabe va a «Más»; puede ir fija y actuar sobre las filas elegidas de una rejilla.",
  icono: "barraAcciones",
  hijos: true,
  hijosPermitidos: ["boton", "espaciador"],
  hijosIniciales: () => [{ tipo: "boton", props: { texto: "Nuevo", icono: "plus", prioridad: "alta" } }, { tipo: "espaciador", props: { tipo: "expandible" } }, { tipo: "boton", props: { texto: "Exportar", variante: "secundario", icono: "download" } }],
  propiedades: z.object({
    fijar: prop.opciones({ etiqueta: "Fija al hacer scroll", opciones: ["no", "arriba", "abajo"], etiquetas: { no: "No", arriba: "Arriba", abajo: "Abajo" }, defecto: "no" }),
    rejilla: prop.control({ etiqueta: "Rejilla de la selección", ayuda: "Sus filas elegidas: cuenta, «Quitar selección» y botones que necesitan filas.", tipos: ["rejilla"] }),
    titulo: prop.texto({ etiqueta: "Título", ayuda: "A la izquierda de los botones (opcional)." }),
    estilo: prop.opciones({ etiqueta: "Estilo", opciones: ["plana", "caja"], etiquetas: { plana: "Plana", caja: "En una caja" }, defecto: "plana" }),
    tamano: prop.opciones({ etiqueta: "Tamaño", opciones: ["normal", "compacta"], etiquetas: { normal: "Normal", compacta: "Compacta" }, defecto: "normal" }),
  }),
  plantilla: () => ({}),
});

/**
 * Panel de filtros para cuadros de mando: cada filtro mueve a la vez varias fuentes de la página (indicadores,
 * gráficos, tarjetas, rejillas), aunque el campo se llame distinto en cada una. Estado en la URL; los valores
 * también en las fórmulas (`filtros.fecha.desde`) y el periodo anterior para los indicadores.
 */
export const Filtros = definirComponente({
  tipo: "filtros",
  nombre: "Filtros",
  categoria: "datos",
  descripcion: "Panel de filtros que mueve varias fuentes a la vez (fechas con atajos y comparación, rangos, texto, sí/no, opciones o maestro).",
  icono: "filtros",
  hijos: false,
  senales: [{ id: "alCambiarFiltros", nombre: "Al cambiar los filtros", descripcion: "Después de aplicar los filtros (la página ya trae los datos nuevos).", registro: "ninguno" }],
  propiedades: z.object({
    filtros: prop.filtrosPanel({ etiqueta: "Filtros", grupo: "Datos" }),
    disposicion: prop.opciones({ etiqueta: "Disposición", opciones: ["barra", "lateral"], etiquetas: { barra: "Barra horizontal", lateral: "Panel lateral plegable" }, defecto: "barra", grupo: "Aspecto" }),
    aplicar: prop.opciones({ etiqueta: "Se aplican", opciones: ["alMomento", "boton"], etiquetas: { alMomento: "Al momento", boton: "Con el botón «Aplicar»" }, defecto: "alMomento", grupo: "Aspecto" }),
    mostrarPeriodo: prop.booleano({ etiqueta: "Enseñar el periodo de comparación", defecto: true, grupo: "Aspecto" }),
    titulo: prop.texto({ etiqueta: "Título", grupo: "Aspecto" }),
  }),
  plantilla: () => ({ filtros: [] }),
});

/** Huecos de una tarjeta predefinida: qué fórmula (#CAMPO de la fila) va en cada sitio. */
export const RANURAS_TARJETA = ["titulo", "subtitulo", "linea1", "linea2", "valor", "insignia", "varianteInsignia", "fecha", "progreso", "pie"] as const;
export type RanuraTarjeta = (typeof RANURAS_TARJETA)[number] | "imagen" | "icono";

export interface PlantillaTarjeta {
  id: string;
  nombre: string;
  descripcion: string;
  /** Cómo se dispone: lista (texto), imagen arriba, avatar a la izquierda, bloque de fecha, valor grande, galería. */
  disposicion: "lista" | "imagenArriba" | "avatar" | "fecha" | "valor" | "galeria";
  ranuras: readonly RanuraTarjeta[];
  /** Ayuda de cada hueco en esta plantilla (p. ej. «Email»). */
  etiquetas?: Partial<Record<RanuraTarjeta, string>>;
  /** Una fecha pasada se marca en rojo (vencimientos, caducidades). */
  vence?: boolean;
}

/** Tarjetas predefinidas para un ERP (COMPONENTES-LOTE-V1.md §2 sexies). */
export const PLANTILLAS_TARJETA: readonly PlantillaTarjeta[] = [
  { id: "basica", nombre: "Básica", descripcion: "Título, subtítulo y dos líneas.", disposicion: "lista", ranuras: ["icono", "titulo", "subtitulo", "linea1", "linea2", "insignia", "varianteInsignia"] },
  { id: "contacto", nombre: "Contacto (cliente, proveedor)", descripcion: "Foto o iniciales, nombre, empresa, email y teléfono.", disposicion: "avatar", ranuras: ["imagen", "titulo", "subtitulo", "linea1", "linea2", "insignia", "varianteInsignia"], etiquetas: { linea1: "Email", linea2: "Teléfono" } },
  { id: "empleado", nombre: "Empleado", descripcion: "Foto, nombre, puesto, departamento y estado.", disposicion: "avatar", ranuras: ["imagen", "titulo", "subtitulo", "linea1", "insignia", "varianteInsignia"], etiquetas: { subtitulo: "Puesto", linea1: "Departamento" } },
  { id: "producto", nombre: "Producto / artículo", descripcion: "Foto grande, nombre, referencia, precio y stock.", disposicion: "imagenArriba", ranuras: ["imagen", "titulo", "subtitulo", "valor", "insignia", "varianteInsignia"], etiquetas: { subtitulo: "Referencia", valor: "Precio", insignia: "Stock" } },
  { id: "documento", nombre: "Documento (pedido, factura, albarán)", descripcion: "Número, fecha, cliente, importe y estado.", disposicion: "lista", ranuras: ["titulo", "fecha", "subtitulo", "valor", "insignia", "varianteInsignia", "pie"], etiquetas: { titulo: "Número", subtitulo: "Cliente", valor: "Importe", insignia: "Estado" } },
  { id: "tarea", nombre: "Tarea / orden de trabajo", descripcion: "Título, descripción, vencimiento, prioridad, avance y responsable.", disposicion: "lista", ranuras: ["titulo", "subtitulo", "fecha", "insignia", "varianteInsignia", "progreso", "pie"], etiquetas: { fecha: "Vence", insignia: "Prioridad", pie: "Responsable" }, vence: true },
  { id: "incidencia", nombre: "Incidencia / ticket", descripcion: "Asunto, detalle, prioridad, fecha y asignado.", disposicion: "lista", ranuras: ["titulo", "subtitulo", "insignia", "varianteInsignia", "fecha", "pie"], etiquetas: { insignia: "Prioridad", pie: "Asignado a" } },
  { id: "activo", nombre: "Máquina / activo (GMAO)", descripcion: "Nombre, ubicación, estado y próxima revisión.", disposicion: "avatar", ranuras: ["imagen", "icono", "titulo", "subtitulo", "insignia", "varianteInsignia", "fecha", "linea1"], etiquetas: { subtitulo: "Ubicación", insignia: "Estado", fecha: "Próxima revisión" }, vence: true },
  { id: "lote", nombre: "Lote / trazabilidad", descripcion: "Lote, producto, caducidad, consumo y estado.", disposicion: "lista", ranuras: ["titulo", "subtitulo", "fecha", "progreso", "insignia", "varianteInsignia", "linea1"], etiquetas: { titulo: "Lote", subtitulo: "Producto", fecha: "Caduca", progreso: "Consumido (%)" }, vence: true },
  { id: "evento", nombre: "Evento / cita", descripcion: "Fecha destacada, título, hora y lugar.", disposicion: "fecha", ranuras: ["fecha", "titulo", "subtitulo", "linea1", "insignia", "varianteInsignia"], etiquetas: { subtitulo: "Hora", linea1: "Lugar" } },
  { id: "indicador", nombre: "Indicador por registro", descripcion: "Un valor grande por registro (ventas por comercial, OEE por línea).", disposicion: "valor", ranuras: ["icono", "titulo", "valor", "subtitulo", "progreso", "insignia", "varianteInsignia"] },
  { id: "proyecto", nombre: "Proyecto", descripcion: "Nombre, cliente, avance, entrega y presupuesto.", disposicion: "lista", ranuras: ["titulo", "subtitulo", "progreso", "fecha", "valor", "insignia", "varianteInsignia"], etiquetas: { subtitulo: "Cliente", fecha: "Entrega", valor: "Presupuesto" }, vence: true },
  { id: "archivo", nombre: "Archivo / adjunto", descripcion: "Icono, nombre, tipo y tamaño.", disposicion: "avatar", ranuras: ["icono", "titulo", "subtitulo", "linea1", "fecha"] },
  { id: "galeria", nombre: "Galería de imágenes", descripcion: "Imagen a sangre con el título encima.", disposicion: "galeria", ranuras: ["imagen", "titulo", "subtitulo"] },
  { id: "kanban", nombre: "Kanban (compacta)", descripcion: "Para columnas por estado: título, etiqueta, fecha y responsable.", disposicion: "lista", ranuras: ["titulo", "insignia", "varianteInsignia", "fecha", "pie"], vence: true },
];
const conRanura = (r: RanuraTarjeta) => PLANTILLAS_TARJETA.filter((p) => p.ranuras.includes(r)).map((p) => p.id);
const DE_PLANTILLA = { prop: "modo", en: ["plantilla"] } as const;

/**
 * Tarjetas (casillero de Velneo): los registros de una fuente como tarjetas. O con una plantilla predefinida
 * (se rellenan sus huecos con fórmulas), o diseñadas desde cero en el lienzo (los componentes de dentro se
 * repiten en cada tarjeta, con #CAMPO de su registro). Pueden ir en columnas por un campo (kanban).
 */
export const Tarjetas = definirComponente({
  tipo: "tarjetas",
  nombre: "Tarjetas",
  categoria: "datos",
  descripcion: "Los registros como tarjetas: 15 plantillas para ERP (contacto, producto, documento, tarea, lote, máquina…) o una diseñada desde cero. En columnas por estado (kanban).",
  icono: "tarjetas",
  hijos: true,
  senales: [{ id: "alPulsarTarjeta", nombre: "Al pulsar una tarjeta", velneo: "Doble clic en un ítem", descripcion: "Al pulsar una tarjeta. #CAMPO es su registro.", registro: "fila" }],
  propiedades: z.object({
    fuente: prop.fuente({ etiqueta: "Fuente", tipos: ["lista", "busqueda"], grupo: "Datos" }),
    modo: prop.opciones({ etiqueta: "Diseño", opciones: ["plantilla", "libre"], etiquetas: { plantilla: "Predefinida", libre: "Desde cero (en el lienzo)" }, defecto: "plantilla", grupo: "Datos" }),
    plantilla: prop.opciones({ etiqueta: "Plantilla", opciones: PLANTILLAS_TARJETA.map((p) => p.id) as [string, ...string[]], etiquetas: Object.fromEntries(PLANTILLAS_TARJETA.map((p) => [p.id, p.nombre])), defecto: "basica", grupo: "Datos", soloSi: DE_PLANTILLA }),
    imagen: prop.campo({ etiqueta: "Imagen (campo)", de: { propFuente: "fuente" }, grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("imagen") }] }),
    icono: prop.icono({ etiqueta: "Icono", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("icono") }] }),
    titulo: prop.formula({ etiqueta: "Título", ayuda: "#CAMPO del registro (p. ej. #NAME).", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("titulo") }] }),
    subtitulo: prop.formula({ etiqueta: "Subtítulo", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("subtitulo") }] }),
    linea1: prop.formula({ etiqueta: "Línea 1", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("linea1") }] }),
    linea2: prop.formula({ etiqueta: "Línea 2", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("linea2") }] }),
    valor: prop.formula({ etiqueta: "Valor", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("valor") }] }),
    formatoValor: prop.opciones({ etiqueta: "Formato del valor", opciones: ["numero", "entero", "moneda", "porcentaje", "compacto", "texto"], etiquetas: { numero: "Número", entero: "Entero", moneda: "Moneda (€)", porcentaje: "Porcentaje", compacto: "Compacto", texto: "Tal cual" }, defecto: "moneda", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("valor") }] }),
    insignia: prop.formula({ etiqueta: "Etiqueta (estado)", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("insignia") }] }),
    varianteInsignia: prop.formula({ etiqueta: "Color de la etiqueta", ayuda: "Fórmula que da exito, aviso, error, info o neutro. P. ej. choose(#EXS > 0, 'exito', 'error').", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("varianteInsignia") }] }),
    fecha: prop.formula({ etiqueta: "Fecha", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("fecha") }] }),
    progreso: prop.formula({ etiqueta: "Progreso (0–100)", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("progreso") }] }),
    pie: prop.formula({ etiqueta: "Pie", contexto: "fila", grupo: "Huecos", soloSi: [DE_PLANTILLA, { prop: "plantilla", en: conRanura("pie") }] }),
    anchoMinimo: prop.numero({ etiqueta: "Ancho mínimo (px)", ayuda: "Caben tantas por fila como permita la pantalla.", min: 140, max: 800, entero: true, defecto: 240, grupo: "Aspecto" }),
    densidad: prop.opciones({ etiqueta: "Densidad", opciones: ["comoda", "compacta"], etiquetas: { comoda: "Cómoda", compacta: "Compacta" }, defecto: "comoda", grupo: "Aspecto" }),
    agruparPor: prop.campo({ etiqueta: "En columnas por (kanban)", ayuda: "Una columna por cada valor (p. ej. el estado), con su recuento.", de: { propFuente: "fuente" }, grupo: "Aspecto" }),
    ordenColumnas: prop.texto({ etiqueta: "Orden de las columnas", ayuda: "Valores separados por comas (p. ej. P,E,T). Los demás, detrás.", grupo: "Aspecto" }),
    vacio: prop.texto({ etiqueta: "Texto si no hay registros", defecto: "No hay registros", grupo: "Aspecto" }),
    enlacePagina: prop.pagina({ etiqueta: "Al pulsar, ir a", grupo: "Al pulsar" }),
    enlaceParametros: prop.parametrosRuta({ etiqueta: "Parámetros", propPagina: "enlacePagina", grupo: "Al pulsar" }),
  }),
  plantilla: () => ({ modo: "plantilla", plantilla: "basica", titulo: "#NAME" }),
});

/** Componentes que editan un campo de la ficha (se graban con ella). */
export const COMPONENTES_CAMPO = new Set(["campo", "combo", "opciones", "interruptor", "buscadorMaestro"]);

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
    icono: prop.icono({ etiqueta: "Icono" }),
    soloIcono: prop.booleano({ etiqueta: "Solo el icono", ayuda: "El texto queda como ayuda y para el lector de pantalla.", defecto: false, avanzada: true }),
    seleccion: prop.opciones({
      etiqueta: "Necesita filas elegidas",
      ayuda: "En una barra de acciones enlazada a una rejilla: se desactiva si no se cumple. Las claves están en la variable de selección de la rejilla.",
      opciones: ["no", "una", "alMenosUna"],
      etiquetas: { no: "No", una: "Exactamente una", alMenosUna: "Al menos una" },
      defecto: "no",
      grupo: "En una barra",
    }),
    prioridad: prop.opciones({
      etiqueta: "Si no cabe",
      ayuda: "Lo que va antes al menú «Más» cuando la barra no cabe. En el móvil solo se quedan los de «siempre visible».",
      opciones: ["alta", "normal", "baja"],
      etiquetas: { alta: "Siempre visible", normal: "Normal", baja: "Primero al menú «Más»" },
      defecto: "normal",
      grupo: "En una barra",
    }),
    atajo: prop.texto({ etiqueta: "Atajo de teclado", ayuda: "P. ej. Ctrl+S, Supr, F2, Alt+N. Solo mientras el botón se ve.", grupo: "En una barra", avanzada: true }),
  }),
  plantilla: () => ({ texto: "Botón" }),
});

