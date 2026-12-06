/**
 * Formato de esquema.lock.json (versión 1.0).
 * Lo genera el importador a partir de la API de instancia; el inspector de esquema lo enriquecerá
 * (relaciones, plurales, subtipo de objetos, partes de índices) cuando exista.
 */

export const FORMATO_ESQUEMA = "1.0";

export type TipoSemantico =
  | "texto"
  | "numero"
  | "fecha"
  | "hora"
  | "fechaHora"
  | "booleano"
  /** Campo objeto sin inspector: imagen, texto largo o binario (la API no lo distingue). */
  | "objeto"
  | "imagen"
  | "textoLargo"
  | "textoEnriquecido"
  | "binario"
  | "formula"
  | "punteroVirtual"
  | "desconocido";

export type TipoIndice = "clave_unica" | "palabras" | "multiples_claves" | "acepta_repetidas" | "trozos_palabras" | "desconocido";

export type Verbo = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface CampoEsquema {
  id: string;
  nombre: string;
  tipo: TipoSemantico;
  /** Valores crudos de Velneo, para depurar y para el inspector. */
  velneo: { tipo: number; longitud: number; decimales: number };
  /** Solo lectura por naturaleza (fórmulas, punteros virtuales). */
  calculado: boolean;
  /** Puntero a clave compuesta: partes de la clave destino (sin la tabla destino: la da el inspector). */
  punteroCompuesto: { id: string; tipo: TipoSemantico }[] | null;
  /** Tabla destino del enlace. null hasta que el inspector la aporte. */
  enlace: { tipo: string; tabla: string } | null;
}

export interface IndiceEsquema {
  id: string;
  nombre: string;
  tipo: TipoIndice;
  velneo: { tipo: number };
}

export interface TablaEsquema {
  id: string;
  nombre: string;
  /** Índice que usa la lista por defecto (schema.listIndex). */
  indiceLista: string;
  /** Tiene índice ID (clave primaria). Sin él (p. ej. históricas) hay que leer con key[...] + index. */
  tieneIndiceId: boolean;
  campos: CampoEsquema[];
  indices: IndiceEsquema[];
}

export interface ElementoEstatico {
  id: string;
  nombre: string;
}

export interface TablaEstaticaEsquema {
  id: string;
  nombre: string;
  items: ElementoEstatico[];
}

export interface VariableEsquema {
  id: string;
  /** Tipo según el OpenAPI: string, integer, number, boolean… */
  tipo: string;
}

export interface ProcesoEsquema {
  id: string;
  variables: VariableEsquema[];
}

export interface BusquedaEsquema {
  id: string;
  variables: VariableEsquema[];
}

/** Lo que puede usar una credencial (rol), sacado de su openapi.json. */
export interface PermisosRol {
  /** ETag del openapi.json: si no cambia, los permisos tampoco. */
  etag: string | null;
  /** Verbos por tabla: lista (records) y ficha (records/{code}) combinados. */
  tablas: Record<string, Verbo[]>;
  procesos: string[];
  busquedas: string[];
  tablasEstaticas: string[];
}

export interface AvisoEsquema {
  codigo: string;
  objeto: string;
  mensaje: string;
}

export interface EsquemaLock {
  formato: typeof FORMATO_ESQUEMA;
  generado: string;
  /** SHA-256 de la estructura (sin `generado`, `huella` ni ETags). */
  huella: string;
  origen: { url: string; titulo: string | null; version: string | null };
  tablas: TablaEsquema[];
  tablasEstaticas: TablaEstaticaEsquema[];
  procesos: ProcesoEsquema[];
  busquedas: BusquedaEsquema[];
  /** Permisos por rol. "diseno" = la credencial de diseño (acceso completo). */
  roles: Record<string, PermisosRol>;
  avisos: AvisoEsquema[];
}
