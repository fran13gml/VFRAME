/**
 * Paso de entradas a una página abierta como objeto (OBJETOS-Y-VENTANAS.md). Quien abre la página manda sus
 * entradas al servidor y recibe un token; la página se pide con `?_o=<token>` y el servidor pone esas entradas en
 * sus variables antes de pintar (así sirven en sus fuentes y condiciones). Nada de datos en la URL ni en el historial.
 *
 *   · Solo variables declaradas como ENTRADA (convertidas a su tipo) y parámetros de la ruta.
 *   · El token es de un usuario y una página; caduca a los 30 minutos. Máximo 500 en memoria.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { convertirA, evaluarValor, segmentosRuta, valorPorDefecto, type ContextoValores, type Pagina, type ValorFormula } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";

interface Paso {
  usuario: string;
  pagina: string;
  variables: Record<string, unknown>;
  creado: number;
}
const CADUCIDAD = 30 * 60 * 1000;
const MAXIMO = 500;
const g = globalThis as { __vfPasos?: Map<string, Paso> };
const pasos: Map<string, Paso> = (g.__vfPasos ??= new Map<string, Paso>());

/** Separa las entradas en parámetros de la ruta y variables de entrada (convertidas a su tipo). */
export function entradasDePagina(pagina: Pagina, entradas: Record<string, unknown>): { parametros: Record<string, string>; variables: Record<string, unknown>; ignoradas: string[] } {
  const params = new Set(segmentosRuta(pagina.ruta).flatMap((s) => (s.parametro ? [s.parametro] : [])));
  const decls = Object.entries(pagina.variables ?? {}).filter(([, d]) => d.entrada);
  const parametros: Record<string, string> = {};
  const variables: Record<string, unknown> = {};
  const ignoradas: string[] = [];
  for (const [k, v] of Object.entries(entradas)) {
    if (params.has(k)) parametros[k] = v === null || v === undefined ? "" : String(v);
    else if (k === "$ficha" || k === "$lista") {
      // «Añadir ficha / lista al objeto»: a su variable de entrada de tipo registro / lista de registros.
      const d = decls.find(([, x]) => x.tipo === (k === "$ficha" ? "registro" : "listaRegistros"));
      if (d) variables[d[0]] = convertirA(d[1], v as ValorFormula);
      else ignoradas.push(k);
    } else {
      const d = decls.find(([n]) => n === k);
      if (d) variables[k] = convertirA(d[1], v as ValorFormula);
      else ignoradas.push(k);
    }
  }
  return { parametros, variables, ignoradas };
}

export function guardarPaso(usuario: string, pagina: string, variables: Record<string, unknown>): string {
  const ahora = Date.now();
  for (const [k, p] of pasos) if (ahora - p.creado > CADUCIDAD) pasos.delete(k);
  while (pasos.size >= MAXIMO) pasos.delete(pasos.keys().next().value!);
  const token = randomBytes(16).toString("hex");
  pasos.set(token, { usuario, pagina, variables, creado: ahora });
  return token;
}

/** Las entradas de un token, si es de este usuario y esta página y no ha caducado. */
export function leerPaso(token: string, usuario: string, pagina: string): Record<string, unknown> | null {
  const p = /^[a-f0-9]{32}$/.test(token) ? pasos.get(token) : undefined;
  if (!p || p.usuario !== usuario || p.pagina !== pagina || Date.now() - p.creado > CADUCIDAD) return null;
  return p.variables;
}

/** Una vista o un panel abiertos reciben un cambio de entrada (Set variable de objeto sobre una vista viva). */
export function cambiarEnPaso(token: string, usuario: string, pagina: Pagina, variable: string, valor: unknown): boolean {
  const p = /^[a-f0-9]{32}$/.test(token) ? pasos.get(token) : undefined;
  const d = pagina.variables?.[variable];
  if (!p || p.usuario !== usuario || p.pagina !== pagina.id || !d?.entrada) return false;
  p.variables[variable] = convertirA(d, valor as ValorFormula);
  p.creado = Date.now();
  return true;
}

/** Variables de ENTRADA para las fórmulas del servidor: lo que dio quien la abrió o, si no, su valor inicial. */
export function variablesDeEntrada(pagina: Pagina, valores: ContextoValores, entradas: Record<string, unknown> | null): Record<string, unknown> | undefined {
  const deEntrada = Object.entries(pagina.variables ?? {}).filter(([, d]) => d.entrada);
  if (deEntrada.length === 0) return undefined;
  return Object.fromEntries(
    deEntrada.map(([k, d]) => [k, entradas && k in entradas ? entradas[k] : d.inicial === undefined ? valorPorDefecto(d) : convertirA(d, evaluarValor(d.inicial, valores) as ValorFormula)]),
  );
}

/**
 * Variables de entrada de los formularios reutilizables usados en la página: el valor que da cada uso (una
 * fórmula con los valores de la página), o su valor inicial. Se ven en las fórmulas del servidor como las de
 * entrada, y el navegador empieza con ellas.
 */
export function variablesIncluidas(app: AppEnEjecucion, pagina: Pagina, valores: ContextoValores): Record<string, unknown> {
  const incl = app.entradasIncluidas.get(pagina.id);
  if (!incl) return {};
  const out: Record<string, unknown> = {};
  for (const [k, e] of Object.entries(incl)) {
    const d = pagina.variables[k];
    if (!d) continue;
    let v: unknown;
    try {
      v = e.formula !== null ? evaluarValor(e.formula, { ...valores, variables: { ...(valores.variables ?? {}), ...out } }) : e.inicial !== undefined ? evaluarValor(e.inicial, valores) : valorPorDefecto(d);
    } catch {
      v = valorPorDefecto(d);
    }
    out[k] = convertirA(d, v as ValorFormula);
  }
  return out;
}
