/** Construcción de rutas y parámetros de consulta para la API de instancia. */
import { ErrorUsoConector } from "./errores.js";
import type { ClaveRegistro, Filtro, ListaVelneo, OpcionesLista, Pagina } from "./tipos.js";

export const LIMITE_MAXIMO = 500;
export const LIMITE_POR_DEFECTO = 50;

/**
 * Valor de relleno de {code} cuando el registro se identifica con key[...]:
 * Velneo usa las partes de la clave e ignora {code} (sondeo 2, con un código inexistente).
 */
const CODIGO_RELLENO = "0";

const IDENTIFICADOR = /^[A-Za-z0-9_]+$/;

/** Valida un identificador Velneo (tabla, campo, proceso, búsqueda, índice) antes de meterlo en una URL. */
export function id(valor: string, que: string): string {
  if (!IDENTIFICADOR.test(valor)) {
    throw new ErrorUsoConector(`${que} no válido: "${valor}" (solo letras, números y _)`);
  }
  return valor;
}

/** Campo de orden: identificador con "-" opcional delante. */
function campoOrden(c: string): string {
  return c.startsWith("-") ? `-${id(c.slice(1), "Campo de orden")}` : id(c, "Campo de orden");
}

export function normalizarLimite(limite: number | undefined): number {
  if (limite === undefined) return LIMITE_POR_DEFECTO;
  if (!Number.isInteger(limite) || limite < 1) {
    throw new ErrorUsoConector(`Límite no válido: ${limite} (entero de 1 a ${LIMITE_MAXIMO})`);
  }
  return Math.min(limite, LIMITE_MAXIMO);
}

export function valorQuery(v: string | number | boolean): string {
  return typeof v === "boolean" ? (v ? "true" : "false") : String(v);
}

export function aplicarFiltros(q: URLSearchParams, filtros: readonly Filtro[] | undefined): void {
  for (const f of filtros ?? []) {
    const campo = f.campo === "_dir" ? "_dir" : id(f.campo, "Campo de filtro");
    const clave = `filter[${campo}][${f.op}]`;
    switch (f.op) {
      case "empty":
      case "notEmpty":
        q.append(clave, "");
        break;
      case "between":
        q.append(clave, `${valorQuery(f.valor[0])},${valorQuery(f.valor[1])}`);
        break;
      default:
        q.append(clave, valorQuery(f.valor));
    }
  }
}

export function queryLista(op: OpcionesLista & { sinceDir?: number | undefined }): URLSearchParams {
  const q = new URLSearchParams();
  q.set("limit", String(normalizarLimite(op.limite)));
  if (op.offset !== undefined) {
    if (!Number.isInteger(op.offset) || op.offset < 0) throw new ErrorUsoConector(`Offset no válido: ${op.offset}`);
    if (op.offset > 0) q.set("offset", String(op.offset));
  }
  if (op.campos && op.campos.length > 0) q.set("fields", op.campos.map((c) => id(c, "Campo")).join(","));
  if (op.orden && op.orden.length > 0) q.set("sort", op.orden.map(campoOrden).join(","));
  aplicarFiltros(q, op.filtros);
  if (op.sinceDir !== undefined) q.set("since_dir", String(op.sinceDir));
  return q;
}

/** Traduce una ClaveRegistro al segmento {code} y a los parámetros de consulta. */
export function resolverClave(clave: ClaveRegistro, q: URLSearchParams = new URLSearchParams()): { codigo: string; query: URLSearchParams } {
  if ("dir" in clave) {
    if (!Number.isInteger(clave.dir) || clave.dir < 0) throw new ErrorUsoConector(`_dir no válido: ${clave.dir}`);
    return { codigo: String(clave.dir), query: q };
  }
  if ("campo" in clave) {
    q.set("keyField", id(clave.campo, "Campo clave"));
    return { codigo: encodeURIComponent(String(clave.valor)), query: q };
  }
  const partes = Object.entries(clave.partes);
  if (partes.length === 0) throw new ErrorUsoConector("La clave no tiene partes");
  for (const [campo, valor] of partes) q.set(`key[${id(campo, "Parte de clave")}]`, String(valor));
  if (clave.indice) q.set("index", id(clave.indice, "Índice"));
  return { codigo: CODIGO_RELLENO, query: q };
}

export function rutaTabla(tabla: string): string {
  return `data/tables/${id(tabla, "Tabla")}`;
}

/** Convierte el sobre de lista de Velneo en Pagina. */
export function aPagina<R>(l: ListaVelneo<R>): Pagina<R> {
  return {
    registros: l.records ?? [],
    total: l.totalRecords ?? l.count ?? 0,
    offset: l.offset ?? 0,
    limite: l.limit ?? 0,
    hayMas: Boolean(l.hasMore),
    totalExacto: l.totalIsExact !== false,
    siguienteDir: l.next_since_dir,
  };
}
