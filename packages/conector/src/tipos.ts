/** Tipos de datos tal como los devuelve la API de instancia de Velneo 38. */

/** Valor escalar de un campo. Las fechas llegan como texto en hora local de la instancia, sin zona. */
export type ValorVelneo = string | number | boolean | null;

/** Puntero a clave compuesta: un objeto con una propiedad por parte de la clave (schema.pointerKey). */
export type ClaveCompuesta = Record<string, string | number>;

export type ValorCampo = ValorVelneo | ClaveCompuesta;

/** Registro de una tabla. `_dir` es la posición física: válida solo dentro de la sesión. */
export interface Registro {
  _dir: number;
  [campo: string]: ValorCampo;
}

/** Cómo identificar un registro. */
export type ClaveRegistro =
  /** Posición física. NO es estable (cambia al regenerar la tabla): solo para la sesión en curso. */
  | { dir: number }
  /** Valor de un campo clave (`?keyField=`). */
  | { campo: string; valor: string | number }
  /** Clave única completa (`?key[CAMPO]=…`), durable. `indice` obligatorio en tablas históricas. */
  | { partes: Record<string, string | number>; indice?: string };

export type OperadorComparacion = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "contains" | "notContains";

export type Filtro =
  | { campo: string; op: OperadorComparacion; valor: string | number | boolean }
  | { campo: string; op: "between"; valor: readonly [string | number, string | number] }
  | { campo: string; op: "empty" | "notEmpty" };

export interface OpcionesLista {
  /** Campos a devolver. `_dir` llega siempre. Sin campos → todos. */
  campos?: readonly string[];
  /** Se combinan con AND (la API no tiene OR). */
  filtros?: readonly Filtro[];
  /** Campos de orden; prefijo "-" = descendente. */
  orden?: readonly string[];
  /** 1..500 (Velneo recorta por encima de 500 sin avisar). Por defecto 50. */
  limite?: number;
  offset?: number;
}

export interface Pagina<R> {
  registros: R[];
  /** Total de registros que cumplen los filtros. */
  total: number;
  offset: number;
  limite: number;
  hayMas: boolean;
  /** false en tablas sin índice de recorrido utilizable (Velneo da totalIsExact: false). */
  totalExacto: boolean;
  /** Solo en tablas sin índice de recorrido: valor para pedir la página siguiente (since_dir). */
  siguienteDir?: number | undefined;
}

/** Sobre de lista crudo de Velneo (tablas, búsquedas, ítems de tablas estáticas). */
export interface ListaVelneo<R> {
  count: number;
  hasMore: boolean;
  limit: number;
  offset: number;
  records: R[];
  totalRecords?: number;
  totalIsExact?: boolean;
  next_since_dir?: number;
  queryId?: string;
  queryName?: string;
}

/** Elemento de `data/tables` y `data/static-tables`. */
export interface ElementoCatalogo {
  id: string;
  nombre: string;
}

/** `data/tables/{T}/schema` tal cual (sondeo 1). */
export interface EsquemaTablaVelneo {
  id: string;
  name: string;
  numFields: number;
  numIndices: number;
  hasIdIndex: boolean;
  listIndex: string;
  fields: CampoEsquemaVelneo[];
  indices: IndiceEsquemaVelneo[];
}

export interface CampoEsquemaVelneo {
  id: string;
  name: string;
  /** Posición del campo en la tabla. */
  index: number;
  /** Tipo crudo de Velneo (VTableInfo.fieldType): 0–5 alfa, 6 numérico, 7 fecha, 8 hora, 9 fecha-hora, 10 booleano, 11 objeto, 12–15 fórmula, 18 puntero virtual. */
  type: number;
  length: number;
  decimals: number;
  pointerKey?: { format: string; components: { id: string; type: number; length: number; decimals: number }[] };
}

export interface IndiceEsquemaVelneo {
  id: string;
  name: string;
  /** 0 clave única, 1 palabras, 2 múltiples claves, 3 acepta repetidas, 4 trozos de palabras. */
  type: number;
}

export interface ResultadoProceso {
  idProceso: string;
  nombreProceso: string;
  /** "success" en los sondeos; otros valores sin documentar. */
  estado: string;
  valorRetorno: unknown;
  /** Valor final de las variables no privadas del proceso. */
  variables: Record<string, unknown>;
  /** Instancia en que se ejecutó: "data" o "app". */
  ambito: string | undefined;
}
