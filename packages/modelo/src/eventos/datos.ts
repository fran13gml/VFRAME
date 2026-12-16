/**
 * Comandos de datos de Velneo en los manejadores (CATALOGO-COMANDOS.md §3.3, tanda 2): Cargar lista (de una tabla
 * o de una búsqueda), Leer, Alta, Modificar y Eliminar registro, y ¿Ya existe?
 *
 * Seguridad (como «Ejecutar proceso», CODIGO-HIBRIDO.md §4): el navegador ejecuta el manejador y, al llegar a uno de
 * estos comandos, pide al servidor ESA instrucción (lista blanca). Del navegador solo llegan los VALORES ya calculados
 * (de los filtros, las variables de la búsqueda, la clave y los campos que se graban). Tabla, campos, operadores,
 * orden, límite y búsqueda salen de la definición. Además el servidor aplica el perfil del rol (clave de la API),
 * las reglas de datos de la app y el registro de auditoría.
 */
import type { Nodo } from "../esquemas.js";
import { buscarNodo } from "../operaciones.js";
import type { Instruccion } from "./tipos.js";

export const COMANDOS_DATOS = ["cargarLista", "leerRegistro", "crearRegistro", "modificarRegistro", "eliminarRegistro", "existeRegistro"] as const;
export type ComandoDatos = (typeof COMANDOS_DATOS)[number];
export const esComandoDatos = (cmd: string): cmd is ComandoDatos => (COMANDOS_DATOS as readonly string[]).includes(cmd);

export const OPERADORES_DATOS = ["eq", "ne", "gt", "gte", "lt", "lte", "between", "contains", "notContains", "empty", "notEmpty"] as const;
export type OperadorDatos = (typeof OPERADORES_DATOS)[number];
export const ETIQUETAS_OPERADOR: Record<OperadorDatos, string> = {
  eq: "igual a",
  ne: "distinto de",
  gt: "mayor que",
  gte: "mayor o igual que",
  lt: "menor que",
  lte: "menor o igual que",
  between: "entre (dos valores)",
  contains: "contiene",
  notContains: "no contiene",
  empty: "está vacío",
  notEmpty: "no está vacío",
};
export const sinValor = (op: string) => op === "empty" || op === "notEmpty";

/** Máximo de registros que «Cargar lista» trae a un manejador (lo demás, con un proceso de Velneo en el servidor). */
export const LIMITE_CARGAR_LISTA = 5000;

type Primitivo = string | number | boolean | null;

/** Lo que el navegador manda con la instrucción: solo valores. */
export interface ValoresDatos {
  /** Un valor por filtro de la definición, en su orden (between: [desde, hasta]). */
  filtros?: unknown[];
  /** Variables de la búsqueda (solo las de la definición). */
  variables?: Record<string, unknown>;
  clave?: unknown;
  /** Campos que se graban (solo los de la definición). */
  valores?: Record<string, unknown>;
}

/** La petición que el servidor ejecuta: lo estructural de la definición; los valores, saneados. */
export type PeticionDatos =
  | {
      op: "lista";
      tabla: string;
      filtros: { campo: string; op: OperadorDatos; valor: Primitivo | [Primitivo, Primitivo] }[];
      orden: string[];
      campos: string[];
      limite: number;
    }
  | { op: "busqueda"; busqueda: string; tabla: string | null; variables: Record<string, Exclude<Primitivo, null>>; limite: number }
  | { op: "leer"; tabla: string; clave: string | number; campos: string[] }
  | { op: "crear"; tabla: string; valores: Record<string, Primitivo> }
  | { op: "modificar"; tabla: string; clave: string | number; valores: Record<string, Primitivo> }
  | { op: "eliminar"; tabla: string; clave: string | number }
  | { op: "existe"; tabla: string; filtros: { campo: string; op: OperadorDatos; valor: Primitivo | [Primitivo, Primitivo] }[] };

const primitivo = (v: unknown): Primitivo => {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return v.length > 10_000 ? v.slice(0, 10_000) : v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  // Objetos o listas como valor de un campo: su texto JSON (Velneo lo guarda como texto).
  const t = JSON.stringify(v);
  return t.length > 10_000 ? t.slice(0, 10_000) : t;
};
const vacio = (v: Primitivo) => v === null || v === "";
const s = (i: Instruccion, k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");

interface FiltroDef {
  campo?: string;
  op?: string;
  valor?: unknown;
  /** «Entre»: el hasta (el desde va en `valor`). */
  hasta?: unknown;
}
interface OrdenDef {
  campo?: string;
  descendente?: boolean;
}

export const filtrosDe = (i: Instruccion): FiltroDef[] => (Array.isArray(i.filtros) ? (i.filtros as FiltroDef[]) : []);
export const ordenDe = (i: Instruccion): OrdenDef[] => (Array.isArray(i.orden) ? (i.orden as OrdenDef[]) : []);
export const origenDe = (i: Instruccion): "tabla" | "busqueda" => (i.origen === "busqueda" ? "busqueda" : "tabla");

/**
 * Filtros con sus valores. Como en las fuentes de las páginas: un filtro cuyo valor queda vacío NO se aplica (así un
 * filtro opcional se escribe una vez). «Entre» necesita los dos valores; si falta uno, se usa «desde» o «hasta».
 */
function filtrosConValores(i: Instruccion, valores: unknown[] | undefined) {
  const out: { campo: string; op: OperadorDatos; valor: Primitivo | [Primitivo, Primitivo] }[] = [];
  filtrosDe(i).forEach((f, n) => {
    const campo = f.campo ?? "";
    const op = (OPERADORES_DATOS as readonly string[]).includes(f.op ?? "") ? (f.op as OperadorDatos) : "eq";
    if (!campo) return;
    if (sinValor(op)) return void out.push({ campo, op, valor: null });
    const crudo = valores?.[n];
    if (op === "between") {
      const par = Array.isArray(crudo) ? crudo : [crudo, null];
      const a = primitivo(par[0]);
      const b = primitivo(par[1]);
      if (vacio(a) && vacio(b)) return;
      if (vacio(b)) return void out.push({ campo, op: "gte", valor: a });
      if (vacio(a)) return void out.push({ campo, op: "lte", valor: b });
      return void out.push({ campo, op, valor: [a, b] });
    }
    const v = primitivo(crudo);
    if (vacio(v)) return;
    out.push({ campo, op, valor: v });
  });
  return out;
}

const claveDe = (v: unknown): string | number | null => {
  const p = primitivo(v);
  if (p === null || p === "" || typeof p === "boolean") return null;
  return p;
};

/** Construye la petición de servidor de una instrucción de datos con los valores del navegador. */
export function peticionDatos(i: Instruccion, enviado: ValoresDatos): { ok: true; peticion: PeticionDatos } | { ok: false; motivo: string } {
  const no = (motivo: string) => ({ ok: false as const, motivo });
  const tabla = s(i, "tabla");
  const campos = Array.isArray(i.campos) ? (i.campos as unknown[]).filter((c): c is string => typeof c === "string" && !!c) : [];
  const limite = Math.max(1, Math.min(LIMITE_CARGAR_LISTA, Math.trunc(Number(i.limite ?? 500)) || 500));
  const valores = (): Record<string, Primitivo> => {
    const definidos = Object.keys((i.valores as Record<string, unknown> | undefined) ?? {});
    return Object.fromEntries(definidos.map((k) => [k, primitivo(enviado.valores?.[k])]));
  };
  switch (i.cmd) {
    case "cargarLista": {
      if (origenDe(i) === "busqueda") {
        const b = s(i, "busqueda");
        if (!b) return no("Falta la búsqueda");
        const definidas = Object.keys((i.variables as Record<string, unknown> | undefined) ?? {});
        const variables: Record<string, Exclude<Primitivo, null>> = {};
        for (const k of definidas) {
          const v = primitivo(enviado.variables?.[k]);
          // Una variable vacía no se envía: la búsqueda la toma como no indicada (límites abiertos).
          if (!vacio(v)) variables[k] = v as Exclude<Primitivo, null>;
        }
        return { ok: true, peticion: { op: "busqueda", busqueda: b, tabla: s(i, "tablaBusqueda") || null, variables, limite } };
      }
      if (!tabla) return no("Falta la tabla");
      const orden = ordenDe(i)
        .filter((o) => o.campo)
        .map((o) => (o.descendente ? `-${o.campo}` : o.campo!));
      return { ok: true, peticion: { op: "lista", tabla, filtros: filtrosConValores(i, enviado.filtros), orden, campos, limite } };
    }
    case "existeRegistro":
      if (!tabla) return no("Falta la tabla");
      return { ok: true, peticion: { op: "existe", tabla, filtros: filtrosConValores(i, enviado.filtros) } };
    case "leerRegistro":
    case "modificarRegistro":
    case "eliminarRegistro": {
      if (!tabla) return no("Falta la tabla");
      const clave = claveDe(enviado.clave);
      if (clave === null) return no("La clave del registro está vacía");
      if (i.cmd === "leerRegistro") return { ok: true, peticion: { op: "leer", tabla, clave, campos } };
      if (i.cmd === "eliminarRegistro") return { ok: true, peticion: { op: "eliminar", tabla, clave } };
      const v = valores();
      if (!Object.keys(v).length) return no("No hay campos que modificar");
      return { ok: true, peticion: { op: "modificar", tabla, clave, valores: v } };
    }
    case "crearRegistro": {
      if (!tabla) return no("Falta la tabla");
      return { ok: true, peticion: { op: "crear", tabla, valores: valores() } };
    }
    default:
      return no("No es un comando de datos");
  }
}

// ---------------------------------------------------------------- filas de una rejilla

/** Filas que un «Modificar / Eliminar fila de la rejilla» puede tocar de una vez. */
export const LIMITE_FILAS_REJILLA = 500;

export interface PeticionFilas {
  tabla: string;
  claves: (string | number)[];
  /** Sin valores: eliminar. */
  valores: Record<string, Primitivo> | null;
}

/**
 * Modificar o eliminar filas de una rejilla. La tabla sale de la DEFINICIÓN: la rejilla de la instrucción y la fuente
 * que se ve (la principal o la de una de sus vistas; el navegador dice cuál, pero solo puede ser una de esas).
 */
export function peticionFilas(
  pagina: { raiz: Nodo; fuentes: Record<string, { tabla?: string }> },
  i: Instruccion,
  enviado: { fuente?: unknown; claves?: unknown; valores?: Record<string, unknown> },
): { ok: true; peticion: PeticionFilas } | { ok: false; motivo: string } {
  const no = (motivo: string) => ({ ok: false as const, motivo });
  if (i.cmd !== "modificarFilasRejilla" && i.cmd !== "eliminarFilasRejilla") return no("No es un comando de filas");
  const n = buscarNodo(pagina.raiz, s(i, "control"))?.nodo;
  if (!n || n.tipo !== "rejilla") return no("La rejilla no existe en la página");
  const pr = (n.props ?? {}) as { fuente?: string; vistas?: { fuente?: string }[] };
  const permitidas = new Set([pr.fuente, ...(pr.vistas ?? []).map((v) => v.fuente)].filter(Boolean));
  const fuente = typeof enviado.fuente === "string" ? enviado.fuente : "";
  if (!permitidas.has(fuente)) return no("Esa fuente no es de la rejilla");
  const tabla = pagina.fuentes[fuente]?.tabla;
  if (!tabla) return no("La fuente de la rejilla no tiene tabla");
  const vistas = new Map<string, string | number>();
  for (const c of Array.isArray(enviado.claves) ? enviado.claves : []) {
    // Solo textos y números (una clave nunca es un objeto); repetidas, una vez.
    if (typeof c !== "string" && typeof c !== "number") continue;
    const k = claveDe(c);
    if (k !== null && !vistas.has(String(k))) vistas.set(String(k), k);
  }
  const claves = [...vistas.values()];
  if (!claves.length) return no("No hay filas");
  if (claves.length > LIMITE_FILAS_REJILLA) return no(`Demasiadas filas de una vez (máximo ${LIMITE_FILAS_REJILLA}): usa un proceso de Velneo`);
  if (i.cmd === "eliminarFilasRejilla") return { ok: true, peticion: { tabla, claves, valores: null } };
  const definidos = Object.keys((i.valores as Record<string, unknown> | undefined) ?? {});
  if (!definidos.length) return no("No hay campos que modificar");
  return { ok: true, peticion: { tabla, claves, valores: Object.fromEntries(definidos.map((k) => [k, primitivo(enviado.valores?.[k])])) } };
}
