/**
 * Formato de esquema.lock.json (versión 1.0).
 * Lo genera el importador a partir de la API de instancia y, si está instalado el proceso FWK_INSPECTOR,
 * lo enriquece con lo que la API no da: tabla destino de los enlaces, plurales, subtipo de los campos
 * objeto, partes de los índices y tipo de tabla (INSPECTOR-ESQUEMA-CONTRATO.md). Los campos que aporta el
 * inspector son opcionales: sin él, el lock es igual que antes.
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
  velneo: { tipo: number; longitud: number; decimales: number; subtipoObjeto?: number | null };
  /** Solo lectura por naturaleza (fórmulas, punteros virtuales). */
  calculado: boolean;
  /** Puntero a clave compuesta: partes de la clave destino (sin la tabla destino: la da el inspector). */
  punteroCompuesto: { id: string; tipo: TipoSemantico }[] | null;
  /**
   * Enlace del campo (inspector). `tabla` es el id de la tabla destino tal como lo usa la API (sin alias);
   * para `estatica`, el id de la tabla estática. null sin inspector o si el campo no enlaza.
   */
  enlace: { tipo: string; tabla: string } | null;
  /**
   * Inspector 1.1: el campo lo escribe Velneo solo (una actualización que lo acumula o lo pone, o un trigger anterior
   * que lo rellena siempre). Se muestra pero no se edita desde la web: se pisaría o descuadraría el acumulado.
   */
  rellenaVelneo?: string;
  /** Inspector 1.1: contenido inicial del campo en Velneo (fórmula), para rellenar la ficha nueva. */
  contenidoInicial?: string;
}

/** Inspector 1.1: un trigger (evento de tabla) de Velneo. */
export interface TriggerEsquema {
  id: string;
  operacion: "alta" | "modificacion" | "baja";
  /** antes = anterior (antes de grabar); interno = grabada, antes de las actualizaciones; despues = posterior. */
  cuando: "antes" | "interno" | "despues";
  /** Los Rem del trigger: lo que dice el programador que hace. */
  intencion: string[];
  /** Instrucciones activas como texto, sangradas por nivel (dos espacios). */
  lineas: string[];
  /** Procesos y funciones que llama (ids sin proyecto). */
  procesos: string[];
}

/** Inspector 1.1: una actualización de Velneo (de esta tabla hacia una tabla enlazada). */
export interface ActualizacionEsquema {
  id: string;
  nombre: string;
  /** Campo de esta tabla que apunta al registro que se actualiza. */
  campoEnlazado: string;
  /** Tabla que se actualiza (destino del campo enlazado); null si no se sabe. */
  tabla: string | null;
  componentes: { campo: string; modo: "acumulado" | "absoluto"; formula: string; condicion: string }[];
}

export interface IndiceEsquema {
  id: string;
  nombre: string;
  tipo: TipoIndice;
  velneo: { tipo: number };
  /** Campos de las partes, en orden (inspector). Sin inspector no se conocen. */
  partes?: string[];
}

/** Plural de una tabla (inspector): p. ej. pedido → líneas por el índice PED de la tabla de líneas. */
export interface PluralEsquema {
  id: string;
  nombre: string;
  /** Tabla de los registros del plural (id de la API). */
  tabla: string;
  /** Índice de `tabla` que resuelve el plural. */
  indice: string;
}

export type TipoTabla = "maestra" | "historica" | "submaestra" | "arbolada" | "extension";

export interface TablaEsquema {
  id: string;
  nombre: string;
  /** Índice que usa la lista por defecto (schema.listIndex). */
  indiceLista: string;
  /** Tiene índice ID (clave primaria). Sin él (p. ej. históricas) hay que leer con key[...] + index. */
  tieneIndiceId: boolean;
  campos: CampoEsquema[];
  indices: IndiceEsquema[];
  /** Inspector: nombre en singular, tipo de tabla y plurales. */
  singular?: string;
  tipoTabla?: TipoTabla;
  /** Inspector: «proyecto/ID» (p. ej. velneo_verp_2_dat/ART_M), como lo guarda Velneo en DOC_W.TAB. */
  idRef?: string;
  plurales?: PluralEsquema[];
  /** Huella de lo que dice el inspector de esta tabla: si no cambia, no se relee su schema (actualización rápida). */
  huellaInspector?: string;
  /** Inspector 1.1: lo que hace Velneo al grabar en esta tabla. */
  triggers?: TriggerEsquema[];
  actualizaciones?: ActualizacionEsquema[];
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
  /** Datos del inspector usado; null o ausente si no estaba instalado. No entra en la huella del lock. */
  inspector?: { contrato: string; huella: string; generado: string } | null;
  /**
   * Disco del servidor (FWK_DISCO «carpetas»): carpetas de la lista blanca del script, si existen y si son de
   * instancias. null o ausente si el proceso no está. No entra en la huella del lock.
   */
  disco?: { proceso: string; carpetas: { nombre: string; existe: boolean; instancias: boolean }[] } | null;
}
