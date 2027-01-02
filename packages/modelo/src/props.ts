/**
 * `prop.*`: cada propiedad de un componente se declara UNA vez y sirve para dos cosas (MODELO-APLICACION §7.1):
 *   - validar (es un esquema Zod normal), y
 *   - editar: lleva una descripción para el editor (etiqueta, ayuda y qué control pintar), guardada con `.meta()`.
 *
 * El editor recorre las propiedades de la declaración y pinta el control adecuado; un componente nuevo
 * (de serie o de un tercero) aparece en el editor sin tocar el editor. También lo usarán los conceptos y la IA.
 */
import { z } from "zod";
import { AGREGACIONES, IDS_TIPO_GRAFICO } from "./graficos.js";
import { ValorExpresion } from "./esquemas.js";
import { idMayusculas } from "./eventos/tipos.js";

const idVelneo = z.string().regex(/^[A-Za-z0-9_]+$/);
const idNodo = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/);

/**
 * Dónde se evalúa una fórmula o de qué tabla son los campos:
 *   pagina → sin registro (#CAMPO no existe) · fila → el registro de la fila de la rejilla ·
 *   ficha → el registro del formulario que contiene el nodo ·
 *   evento → el registro de la señal que dispara el manejador (ficha o fila, según la conexión).
 */
export type ContextoDatos = "pagina" | "fila" | "ficha" | "evento";

export type Control =
  | { control: "texto"; multilinea?: boolean; placeholder?: string }
  | { control: "numero"; min?: number; max?: number; entero?: boolean }
  | { control: "booleano" }
  | { control: "opciones"; opciones: readonly { valor: string; etiqueta: string }[] }
  | { control: "formula"; contexto: ContextoDatos }
  /** Campo de una tabla: la del formulario que lo contiene (`ficha`) o la de la fuente indicada en la prop hermana. */
  | { control: "campo"; de: "ficha" | { propFuente: string } | { propTabla: string } }
  | { control: "fuente"; tipos?: readonly ("lista" | "registro" | "busqueda")[] }
  | { control: "pagina" }
  /** Un formulario reutilizable de la app. */
  | { control: "formularioApp" }
  /** Entradas de un formulario reutilizable: su variable de entrada → fórmula (de quien lo usa). */
  | { control: "entradasFormulario"; propFormulario: string }
  /** Nombre de un icono del catálogo (el editor ofrece un buscador con todos). */
  | { control: "icono" }
  | { control: "roles" }
  /** Parámetros de comandos (manejadores de evento). */
  /** Un control de la página; `tipos` limita a esos componentes y `propPadre`, a los hijos del control de esa prop hermana. */
  | { control: "control"; tipos?: readonly string[]; propPadre?: string }
  | { control: "variable"; ambito: "local" | "sesion" }
  | { control: "proceso" }
  /** Destino de ficheros de app.json › documentos (vacío = el de por defecto). */
  | { control: "destinoFicheros"; solo?: "disco" }
  /** Carpeta compartida del destino de disco de la prop hermana `propDestino` (app.json › documentos). */
  | { control: "carpetaDisco"; propDestino: string }
  | { control: "busqueda" }
  /** Una tabla de Velneo (del esquema). */
  | { control: "tabla" }
  /** Una tabla estática de Velneo (del esquema, con sus elementos). */
  | { control: "tablaEstatica" }
  /** Entradas de un objeto (página, proceso o búsqueda de las props hermanas): nombre → fórmula. */
  | { control: "entradasObjeto" }
  /** Salidas de un objeto: variable del objeto → variable local donde se guarda. */
  | { control: "salidasObjeto" }
  /** Un manejador de objeto creado antes en el mismo manejador («Crear manejador de objeto»). */
  | { control: "manejadorObjeto" }
  /** Una variable del objeto del manejador de la prop hermana `manejador`: sus entradas (Set) o sus salidas (Get). */
  | { control: "variableObjeto"; sentido: "entrada" | "salida" }
  /** Variables del proceso de la prop hermana → fórmula. */
  | { control: "argumentos"; propProceso: string; de?: "proceso" | "busqueda" }
  /** Parámetros de la ruta de la página de la prop hermana → fórmula. */
  | { control: "parametrosRuta"; propPagina: string }
  | { control: "fuentesPagina" }
  /** Un componente propio de la app (app.json › componentes). */
  | { control: "componentePropio" }
  | { control: "listaReutilizable" }
  | { control: "entradasLista"; propLista: string }
  | { control: "informe" }
  | { control: "parametrosInforme"; propInforme: string }
  | { control: "plantillaCorreo" }
  | { control: "datosCorreo"; propPlantilla: string }
  /** Valores de las propiedades del componente propio de la prop hermana. */
  | { control: "valoresPropio"; propComponente: string }
  /** Un comando propio de la app (app.json › comandos). */
  | { control: "comandoPropio" }
  /** Parámetros del comando propio de la prop hermana → fórmula. */
  | { control: "argumentosComando"; propComando: string }
  | { control: "manejador" }
  /** Lista de campos de la fuente de la prop hermana (búsqueda rápida, orden). `solo` limita los tipos que se ofrecen. */
  /** `deTabla`: `propFuente` nombra una prop con una TABLA (no una fuente). */
  | { control: "campos"; propFuente: string; solo?: "texto" | "filtrables"; deTabla?: boolean }
  /** Tipo de gráfico: galería con su forma de datos. */
  | { control: "tipoGrafico" }
  /** Series de un gráfico: campo de la fuente de `propFuente`, agregación, nombre, tipo y eje. */
  | { control: "seriesGrafico"; propFuente: string }
  /** JSON (datos de un gráfico, opciones extra): editor con comprobación. `forma` = tipo de gráfico de la hermana. */
  | { control: "json"; propTipo?: string }
  /** Columnas de unas líneas (subrejilla): campo, título, ancho, editable, total y dónde se busca un puntero. */
  | { control: "columnasLinea"; propTabla: string }
  /** Filtros de un panel (componente `filtros`): a qué fuentes y campos afecta cada uno. */
  | { control: "filtrosPanel" }
  /** Columnas de una rejilla: campos de la fuente de la prop hermana, con título y ancho. */
  | { control: "columnas"; propFuente: string }
  /** Mapa campo → fórmula (p. ej. valoresAlta): claves = campos de la tabla del formulario. */
  | { control: "valoresCampos"; de: "ficha" | "procesar" | { propTabla: string } | { propControl: string } }
  /** Lista de objetos con sus propias propiedades (p. ej. acciones de fila). `titulo` = prop que da nombre a cada uno. */
  | { control: "lista"; elemento: Record<string, z.ZodType>; titulo: string; nuevo: () => Record<string, unknown> };

export interface MetaProp {
  etiqueta: string;
  ayuda?: string;
  /** Agrupa en el panel: "Datos", "Aspecto", "Comportamiento"… */
  grupo?: string;
  /** Si es avanzada, el panel la muestra plegada. */
  avanzada?: boolean;
  /** Solo cuenta (se pinta y se valida) si la prop hermana `prop` vale uno de `en` (p. ej. el origen de un combo). */
  soloSi?: CondicionProp | readonly CondicionProp[];
  defecto?: unknown;
  requerida: boolean;
  editor: Control;
}

const CLAVE = "vframe";

/** Una propiedad solo cuenta si la hermana `prop` vale uno de `en` (o, con `no`, ninguno de esos). */
export interface CondicionProp {
  prop: string;
  en?: readonly string[];
  no?: readonly string[];
}

export const TOTALES_COLUMNA = ["suma", "media", "cuenta", "minimo", "maximo", "formula"] as const;
export type TotalColumna = (typeof TOTALES_COLUMNA)[number];
/** Una columna de unas líneas (COMPONENTES-LOTE-V1.md §2 quater). */
export const ColumnaLinea = z.object({
  campo: z.string().regex(/^[A-Za-z0-9_]+$/),
  titulo: z.string().optional(),
  ancho: z.number().int().min(40).max(800).optional(),
  /** Se escribe en la propia fila. */
  editable: z.boolean().optional(),
  /** Pie de la columna: suma, media, cuenta, mínimo, máximo o una fórmula (p. ej. #TOTAL de la cabecera). */
  total: z.enum(TOTALES_COLUMNA).optional(),
  totalFormula: z.string().optional(),
  /** Puntero a un maestro: se ve su texto y se elige con el buscador (código o nombre). */
  buscarEn: z
    .object({
      tabla: z.string().regex(/^[A-Za-z0-9_]+$/),
      campoValor: z.string().optional(),
      campoCodigo: z.string().optional(),
      campoTexto: z.string().optional(),
    })
    .optional(),
});
export type ColumnaLinea = z.infer<typeof ColumnaLinea>;

export const CONTROLES_PANEL = ["auto", "texto", "rango", "fechas", "sino", "opciones"] as const;
export const ATAJOS_PANEL = ["hoy", "ayer", "semana", "mes", "mesAnterior", "trimestre", "anio", "anioAnterior", "30d", "90d"] as const;
export type AtajoPanel = (typeof ATAJOS_PANEL)[number];
export const COMPARACIONES_PANEL = ["ninguna", "anterior", "anioAnterior"] as const;
/** Un filtro de un panel de filtros (COMPONENTES-LOTE-V1.md §2 sexies). */
export const FiltroPanel = z.object({
  /** En la URL (`<panel>.<id>`) y en las fórmulas (`filtros.<id>.desde`). */
  id: z.string().regex(/^[a-z][a-zA-Z0-9]*$/, "Empieza por minúscula; solo letras y cifras"),
  titulo: z.string().min(1),
  /** auto = según el tipo del campo; opciones = una lista para elegir (estática, lista, maestro o búsqueda). */
  control: z.enum(CONTROLES_PANEL).optional(),
  /** Fuente → campo al que afecta. El campo puede llamarse distinto en cada fuente. */
  aplicaA: z.record(z.string(), idVelneo),
  /** Valor inicial: un atajo de fecha (mes, anio…), un texto, si/no o el valor de una opción. */
  defecto: z.string().optional(),
  /** Fechas: periodo con el que comparan los indicadores («Periodo anterior del panel»). */
  comparacion: z.enum(COMPARACIONES_PANEL).optional(),
  /** Fechas: atajos que se ofrecen (por defecto, todos). */
  atajos: z.array(z.enum(ATAJOS_PANEL)).optional(),
  /** Opciones: de dónde salen (como el combo). */
  origen: z.enum(["estatica", "lista", "maestro", "busqueda"]).optional(),
  estatica: z.string().optional(),
  opciones: z.array(z.object({ valor: z.string(), texto: z.string() })).optional(),
  tabla: z.string().optional(),
  campoValor: z.string().optional(),
  campoTexto: z.string().optional(),
  campoDetalle: z.string().optional(),
  filtros: z.record(idVelneo, ValorExpresion).optional(),
  busqueda: z.string().optional(),
  variables: z.record(z.string(), ValorExpresion).optional(),
});
export type FiltroPanel = z.infer<typeof FiltroPanel>;

/** ¿Cuenta esta propiedad con estas hermanas? (`soloSi`: p. ej. «Tabla estática» solo si el origen es estático). */
export function propVisible(m: MetaProp, hermanas: Record<string, unknown>, metas?: ReadonlyMap<string, MetaProp>): boolean {
  if (!m.soloSi) return true;
  const conds = Array.isArray(m.soloSi) ? m.soloSi : [m.soloSi as CondicionProp];
  return conds.every((c) => {
    const v = String(hermanas[c.prop] ?? metas?.get(c.prop)?.defecto ?? "");
    return (!c.en || c.en.includes(v)) && (!c.no || !c.no.includes(v));
  });
}

function conMeta<T extends z.ZodType>(s: T, m: MetaProp): T {
  return s.meta({ [CLAVE]: m }) as T;
}

/** Descripción para el editor de una propiedad (o undefined si no se declaró con prop.*). */
export function metaDe(s: z.ZodType): MetaProp | undefined {
  return (z.globalRegistry.get(s) as Record<string, unknown> | undefined)?.[CLAVE] as MetaProp | undefined;
}

/** Propiedades de un objeto declarado con prop.* en orden: [nombre, esquema, meta]. */
export function propiedadesDe(objeto: z.ZodType): [string, z.ZodType, MetaProp][] {
  const forma = (objeto as unknown as { shape?: Record<string, z.ZodType> }).shape ?? {};
  return Object.entries(forma).flatMap(([k, s]) => {
    const m = metaDe(s);
    return m ? [[k, s, m] as [string, z.ZodType, MetaProp]] : [];
  });
}

interface Base {
  etiqueta: string;
  ayuda?: string;
  grupo?: string;
  avanzada?: boolean;
  soloSi?: CondicionProp | readonly CondicionProp[];
}

/** Aplica obligatoriedad / valor por defecto y la meta (siempre en la capa exterior). */
function cerrar<T extends z.ZodType>(s: T, o: Base & { requerida?: boolean; defecto?: unknown }, editor: Control): z.ZodType {
  const requerida = o.requerida ?? false;
  const capa: z.ZodType = o.defecto !== undefined ? (s.default(o.defecto as never) as unknown as z.ZodType) : requerida ? s : s.optional();
  const meta: MetaProp = { etiqueta: o.etiqueta, requerida, editor };
  if (o.ayuda !== undefined) meta.ayuda = o.ayuda;
  if (o.grupo !== undefined) meta.grupo = o.grupo;
  if (o.avanzada !== undefined) meta.avanzada = o.avanzada;
  if (o.soloSi !== undefined) meta.soloSi = o.soloSi;
  if (o.defecto !== undefined) meta.defecto = o.defecto;
  return conMeta(capa, meta);
}

export const prop = {
  texto(o: Base & { requerida?: boolean; defecto?: string; multilinea?: boolean; placeholder?: string; min?: number }) {
    let s = z.string();
    if (o.min) s = s.min(o.min);
    const ed: Control = { control: "texto" };
    if (o.multilinea) ed.multilinea = true;
    if (o.placeholder) ed.placeholder = o.placeholder;
    return cerrar(s, o, ed);
  },
  numero(o: Base & { requerida?: boolean; defecto?: number; min?: number; max?: number; entero?: boolean }) {
    let s = z.number();
    if (o.entero) s = s.int();
    if (o.min !== undefined) s = s.min(o.min);
    if (o.max !== undefined) s = s.max(o.max);
    const ed: Control = { control: "numero" };
    if (o.min !== undefined) ed.min = o.min;
    if (o.max !== undefined) ed.max = o.max;
    if (o.entero) ed.entero = true;
    return cerrar(s, o, ed);
  },
  booleano(o: Base & { defecto?: boolean }) {
    return cerrar(z.boolean(), o, { control: "booleano" });
  },
  opciones<const T extends readonly [string, ...string[]]>(o: Base & { opciones: T; etiquetas?: Partial<Record<T[number], string>>; requerida?: boolean; defecto?: T[number] }) {
    const opciones = o.opciones.map((v) => ({ valor: v, etiqueta: o.etiquetas?.[v as T[number]] ?? v }));
    return cerrar(z.enum(o.opciones), o, { control: "opciones", opciones });
  },
  formula(o: Base & { contexto: ContextoDatos; requerida?: boolean; defecto?: string }) {
    return cerrar(z.string().min(1), o, { control: "formula", contexto: o.contexto });
  },
  /** Constante (número / sí-no / nulo) o fórmula (texto): los valores de argumentos, filtros, parámetros. */
  valor(o: Base & { contexto: ContextoDatos; requerida?: boolean }) {
    return cerrar(ValorExpresion, o, { control: "formula", contexto: o.contexto });
  },
  campo(o: Base & { de: "ficha" | { propFuente: string } | { propTabla: string }; requerida?: boolean }) {
    return cerrar(idVelneo, o, { control: "campo", de: o.de });
  },
  fuente(o: Base & { tipos?: readonly ("lista" | "registro" | "busqueda")[]; requerida?: boolean }) {
    const ed: Control = { control: "fuente" };
    if (o.tipos) ed.tipos = o.tipos;
    return cerrar(z.string(), o, ed);
  },
  /** Nombre de icono (catálogo Lucide, en kebab-case: "package", "triangle-alert"). */
  icono(o: Base & { requerida?: boolean; defecto?: string }) {
    return cerrar(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "nombre de icono en minúsculas con guiones"), o, { control: "icono" });
  },
  pagina(o: Base & { requerida?: boolean }) {
    // "" = todavía sin elegir: borrador válido; el validador lo señala.
    return cerrar(z.union([idNodo, z.literal("")]), o, { control: "pagina" });
  },
  roles(o: Base) {
    return cerrar(z.array(idNodo), o, { control: "roles" });
  },
  formularioApp(o: Base & { requerida?: boolean }) {
    return cerrar(z.union([idNodo, z.literal("")]), o, { control: "formularioApp" });
  },
  entradasFormulario(o: Base & { propFormulario: string }) {
    return cerrar(z.record(z.string().regex(/^[A-Z][A-Z0-9_]*$/), ValorExpresion), { ...o, defecto: {} }, { control: "entradasFormulario", propFormulario: o.propFormulario });
  },
  /** Id de un componente de la página (Mostrar, Ocultar, Foco…). */
  control(o: Base & { requerida?: boolean; tipos?: readonly string[]; propPadre?: string }) {
    return cerrar(idNodo, o, { control: "control", ...(o.tipos ? { tipos: o.tipos } : {}), ...(o.propPadre ? { propPadre: o.propPadre } : {}) });
  },
  /** Nombre de una variable: local (MAYÚSCULAS, se crea al usarla) o de sesión (declarada en la app). */
  variable(o: Base & { requerida?: boolean; ambito: "local" | "sesion" }) {
    return cerrar(o.ambito === "local" ? idMayusculas : idVelneo, o, { control: "variable", ambito: o.ambito });
  },
  proceso(o: Base & { requerida?: boolean }) {
    return cerrar(z.union([idVelneo, z.literal("")]), o, { control: "proceso" });
  },
  /** Destino de ficheros de app.json › documentos; vacío = el de por defecto. `solo: "disco"` = solo carpetas del disco. */
  destinoFicheros(o: Base & { solo?: "disco" }) {
    return cerrar(z.union([idNodo, z.literal("")]), o, { control: "destinoFicheros", ...(o.solo ? { solo: o.solo } : {}) });
  },
  /** Carpeta compartida del destino de la prop hermana (solo destinos de disco). */
  carpetaDisco(o: Base & { requerida?: boolean; propDestino: string }) {
    return cerrar(z.union([z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/), z.literal("")]), o, { control: "carpetaDisco", propDestino: o.propDestino });
  },
  /** Búsqueda de Velneo (id del esquema). */
  busqueda(o: Base & { requerida?: boolean }) {
    return cerrar(z.union([idVelneo, z.literal("")]), o, { control: "busqueda" });
  },
  /** Entradas de un objeto: parámetros de la ruta (minúsculas) y variables de entrada (MAYÚSCULAS) → fórmula. */
  entradasObjeto(o: Base) {
    return cerrar(z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), ValorExpresion), { ...o, defecto: {} }, { control: "entradasObjeto" });
  },
  /** Salidas de un objeto: su variable (o RETORNO, REGISTROS, TOTAL) → variable local (MAYÚSCULAS). */
  salidasObjeto(o: Base) {
    return cerrar(z.record(z.string().regex(/^[A-Z][A-Z0-9_]*$/), idMayusculas), { ...o, defecto: {} }, { control: "salidasObjeto" });
  },
  /** Manejador de objeto ya creado en el mismo manejador de evento. */
  manejadorObjeto(o: Base & { requerida?: boolean }) {
    return cerrar(idMayusculas, o, { control: "manejadorObjeto" });
  },
  /** Variable del objeto (entrada o salida) del manejador de objeto de la prop hermana. */
  variableObjeto(o: Base & { requerida?: boolean; sentido: "entrada" | "salida" }) {
    return cerrar(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/, "Nombre de variable no válido"), o, { control: "variableObjeto", sentido: o.sentido });
  },
  argumentos(o: Base & { propProceso: string; de?: "proceso" | "busqueda" }) {
    return cerrar(z.record(idVelneo, ValorExpresion), { ...o, defecto: {} }, { control: "argumentos", propProceso: o.propProceso, ...(o.de ? { de: o.de } : {}) });
  },
  /** Tabla de Velneo. */
  tabla(o: Base & { requerida?: boolean }) {
    return cerrar(z.union([idVelneo, z.literal("")]), o, { control: "tabla" });
  },
  /** Tabla estática de Velneo. */
  tablaEstatica(o: Base & { requerida?: boolean }) {
    return cerrar(z.union([idVelneo, z.literal("")]), o, { control: "tablaEstatica" });
  },
  /** Campo de la tabla de la prop hermana → fórmula (filtros fijos de un maestro: igual a). */
  valoresTabla(o: Base & { propTabla: string }) {
    return cerrar(z.record(idVelneo, ValorExpresion), { ...o, defecto: {} }, { control: "valoresCampos", de: { propTabla: o.propTabla } });
  },
  parametrosRuta(o: Base & { propPagina: string }) {
    return cerrar(z.record(z.string(), ValorExpresion), { ...o, defecto: {} }, { control: "parametrosRuta", propPagina: o.propPagina });
  },
  listaReutilizable(o: Base & { requerida?: boolean }) {
    return cerrar(z.string().regex(/^([a-z][a-zA-Z0-9_]*)?$/), o, { control: "listaReutilizable" });
  },
  informe(o: Base & { requerida?: boolean }) {
    return cerrar(z.string().regex(/^([a-z][a-zA-Z0-9_]*)?$/), o, { control: "informe" });
  },
  parametrosInforme(o: Base & { propInforme: string }) {
    return cerrar(z.record(z.string(), ValorExpresion), { ...o, defecto: {} }, { control: "parametrosInforme", propInforme: o.propInforme });
  },
  plantillaCorreo(o: Base & { requerida?: boolean }) {
    return cerrar(z.string().regex(/^([a-z][a-zA-Z0-9_]*)?$/), o, { control: "plantillaCorreo" });
  },
  /** Los datos.X que usa la plantilla elegida, cada uno con su fórmula. */
  datosCorreo(o: Base & { propPlantilla: string }) {
    return cerrar(z.record(z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/), ValorExpresion), { ...o, defecto: {} }, { control: "datosCorreo", propPlantilla: o.propPlantilla });
  },
  entradasLista(o: Base & { propLista: string }) {
    return cerrar(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), { ...o, defecto: {} }, { control: "entradasLista", propLista: o.propLista });
  },
  componentePropio(o: Base & { requerida?: boolean }) {
    return cerrar(z.string().regex(/^([a-z][a-zA-Z0-9_]*)?$/), o, { control: "componentePropio" });
  },
  valoresPropio(o: Base & { propComponente: string }) {
    return cerrar(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), { ...o, defecto: {} }, { control: "valoresPropio", propComponente: o.propComponente });
  },
  comandoPropio(o: Base & { requerida?: boolean }) {
    return cerrar(z.union([idMayusculas, z.literal("")]), o, { control: "comandoPropio" });
  },
  argumentosComando(o: Base & { propComando: string }) {
    return cerrar(z.record(idMayusculas, ValorExpresion), { ...o, defecto: {} }, { control: "argumentosComando", propComando: o.propComando });
  },
  fuentesPagina(o: Base) {
    return cerrar(z.array(idNodo), o, { control: "fuentesPagina" });
  },
  manejador(o: Base & { requerida?: boolean }) {
    return cerrar(idMayusculas, o, { control: "manejador" });
  },
  columnas(o: Base & { propFuente: string }) {
    // «NAME» o un campo de maestro, «FAM.NAME» (maestros.ts).
    const campo = z.string().regex(/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+){0,3}$/);
    const Columna = z.union([campo, z.object({ campo, titulo: z.string().optional(), ancho: z.number().optional() })]);
    return cerrar(z.array(Columna).min(1), { ...o, requerida: true }, { control: "columnas", propFuente: o.propFuente });
  },
  campos(o: Base & { propFuente: string; solo?: "texto" | "filtrables" }) {
    const ed: Control = { control: "campos", propFuente: o.propFuente };
    if (o.solo) ed.solo = o.solo;
    return cerrar(z.array(idVelneo), o, ed);
  },
  /** Campos de la tabla de la prop hermana `propTabla`. */
  camposTabla(o: Base & { propTabla: string; defecto?: string[] }) {
    return cerrar(z.array(idVelneo), o, { control: "campos", propFuente: o.propTabla, deTabla: true });
  },
  /** Tipo de gráfico. */
  tipoGrafico(o: Base & { defecto: string }) {
    return cerrar(z.enum(IDS_TIPO_GRAFICO), o, { control: "tipoGrafico" });
  },
  /** Series de un gráfico (de la fuente de `propFuente`). */
  seriesGrafico(o: Base & { propFuente: string }) {
    const S = z.object({
      campo: idVelneo.optional(),
      agregacion: z.enum(AGREGACIONES).optional(),
      nombre: z.string().optional(),
      tipo: z.enum(["barras", "lineas", "area"]).optional(),
      eje: z.union([z.literal(0), z.literal(1)]).optional(),
    });
    return cerrar(z.array(S), { ...o, defecto: [] }, { control: "seriesGrafico", propFuente: o.propFuente });
  },
  /** Texto JSON (se comprueba que se lee; con `propTipo`, que tiene la forma de ese tipo de gráfico). */
  json(o: Base & { propTipo?: string }) {
    return cerrar(z.string(), o, { control: "json", ...(o.propTipo ? { propTipo: o.propTipo } : {}) });
  },
  /** Columnas de unas líneas (subrejilla), de la tabla de `propTabla`. */
  columnasLinea(o: Base & { propTabla: string }) {
    return cerrar(z.array(ColumnaLinea), { ...o, defecto: [] }, { control: "columnasLinea", propTabla: o.propTabla });
  },
  /** Filtros de un panel de filtros. */
  filtrosPanel(o: Base) {
    return cerrar(z.array(FiltroPanel), { ...o, defecto: [] }, { control: "filtrosPanel" });
  },
  /** Como `columnas` (campo o {campo, titulo}), sin mínimo: los filtros que el usuario puede usar. */
  filtrosCampos(o: Base & { propFuente: string }) {
    const F = z.union([idVelneo, z.object({ campo: idVelneo, titulo: z.string().optional(), control: z.enum(["texto", "rango", "fechas", "sino"]).optional() })]);
    return cerrar(z.array(F), o, { control: "columnas", propFuente: o.propFuente });
  },
  /** Campo de la tabla de la rejilla del «Interfaz: Procesar» que contiene la instrucción → fórmula. */
  valoresProcesar(o: Base) {
    return cerrar(z.record(idVelneo, ValorExpresion), { ...o, defecto: {} }, { control: "valoresCampos", de: "procesar" });
  },
  /** Campo de la tabla de la rejilla del prop hermano `propControl` → fórmula. */
  valoresRejilla(o: Base & { propControl: string }) {
    return cerrar(z.record(idVelneo, ValorExpresion), { ...o, defecto: {} }, { control: "valoresCampos", de: { propControl: o.propControl } });
  },
  valoresCampos(o: Base) {
    return cerrar(z.record(idVelneo, ValorExpresion), { ...o, defecto: {} }, { control: "valoresCampos", de: "ficha" });
  },
  lista<E extends Record<string, z.ZodType>>(o: Base & { elemento: E; titulo: keyof E & string; nuevo: () => Record<string, unknown>; defecto?: unknown[] }) {
    return cerrar(z.array(z.object(o.elemento)), { ...o, defecto: o.defecto ?? [] }, { control: "lista", elemento: o.elemento, titulo: o.titulo, nuevo: o.nuevo });
  },
};

// ---------------------------------------------------------------- propiedades comunes y acciones (para el editor)

/** Cómo se editan las propiedades comunes de cualquier nodo (CATALOGO-COMPONENTES §2). */
export const EDITOR_COMUNES: Record<"roles" | "rolesEdicion" | "visibleSi" | "activoSi" | "soloLecturaSi" | "obligatorioSi" | "estiloSi", Omit<MetaProp, "requerida"> & { soloEditables?: boolean }> = {
  roles: { etiqueta: "Roles que lo ven", ayuda: "Seguridad: sin el rol, no se envía al navegador ni se piden sus datos. Vacío = lo heredado.", grupo: "Seguridad", editor: { control: "roles" } },
  rolesEdicion: { etiqueta: "Roles que lo editan", ayuda: "Seguridad: el resto lo ve en solo lectura.", grupo: "Seguridad", editor: { control: "roles" }, soloEditables: true },
  visibleSi: { etiqueta: "Visible si", ayuda: "Fórmula. Es aspecto, no seguridad.", grupo: "Condiciones", editor: { control: "formula", contexto: "pagina" } },
  activoSi: { etiqueta: "Activo si", ayuda: "Fórmula. Si es falsa se ve en gris y no responde.", grupo: "Condiciones", editor: { control: "formula", contexto: "pagina" } },
  soloLecturaSi: { etiqueta: "Solo lectura si", grupo: "Condiciones", editor: { control: "formula", contexto: "pagina" }, soloEditables: true },
  obligatorioSi: { etiqueta: "Obligatorio si", grupo: "Condiciones", editor: { control: "formula", contexto: "pagina" }, soloEditables: true },
  estiloSi: { etiqueta: "Estilo si", ayuda: "Gana la primera condición que se cumple, como en Velneo.", grupo: "Condiciones", editor: { control: "texto" } },
};
