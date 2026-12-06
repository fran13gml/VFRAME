/**
 * Expresiones — v0: solo referencias y literales.
 *
 *   "$fila.NAME"                         campo de la fila (rejilla)
 *   "$param.clave"                        parámetro de la ruta
 *   "$resultado.prueba.variables.TXT"     variable devuelta por un proceso con `resultado: "prueba"`
 *   "$resultado.prueba.valor"             returnValue del proceso
 *   "$error.mensaje" / "$error.codigo"     dentro de siError
 *   "'texto'" o texto sin $               literal de texto; números y booleanos JSON tal cual
 *   "Pedido {{$fila.NUM}} confirmado"     plantilla de texto
 *
 * El mini-lenguaje completo (operadores, funciones, MODELO-APLICACION §6) llegará con visibleSi y
 * soloLecturaSi; esta v0 es un subconjunto compatible (deuda técnica consciente).
 */
import type { ValorExpresion } from "./esquemas.js";

export interface Referencia {
  origen: "fila" | "param" | "resultado" | "fuentes" | "error";
  /** Ruta tras el origen: ["NAME"], ["prueba", "variables", "TXT"]… */
  ruta: string[];
}

const RE_REF = /^\$(fila|param|resultado|fuentes|error)((?:\.[A-Za-z0-9_]+)+)$/;
const RE_PLANTILLA = /\{\{\s*(\$[A-Za-z0-9_.]+)\s*\}\}/g;

export function leerReferencia(expr: string): Referencia | null {
  const m = RE_REF.exec(expr.trim());
  if (!m) return null;
  return { origen: m[1] as Referencia["origen"], ruta: m[2]!.slice(1).split(".") };
}

export function esReferencia(v: unknown): boolean {
  return typeof v === "string" && v.trim().startsWith("$");
}

/** Todas las referencias de un valor o plantilla (para validar). Las mal escritas salen como `invalidas`. */
export function referencias(v: ValorExpresion | undefined): { validas: Referencia[]; invalidas: string[] } {
  const validas: Referencia[] = [];
  const invalidas: string[] = [];
  if (typeof v !== "string") return { validas, invalidas };
  const candidatas = esReferencia(v) ? [v.trim()] : [...v.matchAll(RE_PLANTILLA)].map((m) => m[1]!);
  for (const c of candidatas) {
    const r = leerReferencia(c);
    if (r) validas.push(r);
    else invalidas.push(c);
  }
  return { validas, invalidas };
}

export interface ContextoExpresion {
  fila?: Record<string, unknown>;
  param?: Record<string, unknown>;
  resultado?: Record<string, { valor: unknown; variables: Record<string, unknown> }>;
  fuentes?: Record<string, unknown>;
  /** En siError: { mensaje, codigo }. */
  error?: { mensaje: string; codigo: number | string };
}

function resolver(r: Referencia, ctx: ContextoExpresion): unknown {
  let actual: unknown = ctx[r.origen];
  for (const parte of r.ruta) {
    if (actual === null || typeof actual !== "object") return undefined;
    actual = (actual as Record<string, unknown>)[parte];
  }
  return actual;
}

/** Evalúa un valor: referencia → su valor; "'texto'" → texto; resto tal cual. */
export function evaluar(v: ValorExpresion | undefined, ctx: ContextoExpresion): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (esReferencia(t)) {
    const r = leerReferencia(t);
    return r ? resolver(r, ctx) : undefined;
  }
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1);
  return plantilla(v, ctx);
}

/** Sustituye {{$...}} en un texto. Valores ausentes → "". */
export function plantilla(texto: string, ctx: ContextoExpresion): string {
  return texto.replace(RE_PLANTILLA, (_, ref: string) => {
    const r = leerReferencia(ref);
    const val = r ? resolver(r, ctx) : undefined;
    return val === undefined || val === null ? "" : String(val);
  });
}
