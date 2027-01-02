/**
 * Fórmulas con sintaxis de Velneo (claude/FORMULAS.md).
 *
 *   compilarFormula("choose(#PVP > 100, 'Caro', 'Normal')")  → árbol + dependencias, o errores con columna
 *   evaluarFormula(compilada, { registro: { PVP: 150 } })      → "Caro"
 *
 * Un único evaluador para el servidor y el navegador: puro, sin acceso a red ni disco.
 */
import { aNumero, aTexto, buscarFuncion, esVerdadero, type ContextoFunciones, type ValorFormula } from "./funciones.js";
import { ErrorFormula } from "./lexico.js";
import { analizarSintaxis, type NodoFormula } from "./sintaxis.js";
import "./colecciones.js";

export { ErrorFormula } from "./lexico.js";
export type { NodoFormula, OperadorBinario } from "./sintaxis.js";
export {
  aNumero,
  aTexto,
  buscarFuncion,
  definirFuncion,
  esLista,
  esObjeto,
  esVerdadero,
  funcionesRegistradas,
  type ContextoFunciones,
  type DeclaracionFuncion,
  type TipoParametro,
  type ValorFormula,
} from "./funciones.js";

export interface Dependencias {
  /** Campos del registro en curso: "PVP", "FAM.NAME". */
  campos: string[];
  /** Variables de sesión: "EMPRESA". */
  variables: string[];
  /** Resto del contexto: "usuario.rol", "estado.filtro". */
  contexto: string[];
}

export type FormulaCompilada =
  | { ok: true; texto: string; arbol: NodoFormula; dependencias: Dependencias }
  | { ok: false; texto: string; error: ErrorFormula };

export function compilarFormula(texto: string): FormulaCompilada {
  try {
    const arbol = analizarSintaxis(texto, (nombre) => {
      const f = buscarFuncion(nombre);
      if (!f) return undefined;
      const minimo = f.parametros.filter((x) => !x.opcional).length;
      return { nombre: f.nombre, firma: { minimo, maximo: f.variadica ? Infinity : f.parametros.length } };
    });
    return { ok: true, texto, arbol, dependencias: dependencias(arbol) };
  } catch (e) {
    if (e instanceof ErrorFormula) return { ok: false, texto, error: e };
    throw e;
  }
}

export function dependencias(arbol: NodoFormula): Dependencias {
  const campos = new Set<string>();
  const variables = new Set<string>();
  const contexto = new Set<string>();
  const visitar = (n: NodoFormula): void => {
    switch (n.tipo) {
      case "campo":
        campos.add(n.ruta.join("."));
        break;
      case "variable":
        variables.add(n.ruta.join("."));
        break;
      case "contexto":
        contexto.add(n.ruta.join("."));
        break;
      case "unario":
        visitar(n.arg);
        break;
      case "binario":
        visitar(n.izq);
        visitar(n.der);
        break;
      case "llamada":
        n.args.forEach(visitar);
        break;
    }
  };
  visitar(arbol);
  return { campos: [...campos], variables: [...variables], contexto: [...contexto] };
}

export interface ContextoFormula {
  /** Registro en curso (fila de la rejilla o ficha): para #CAMPO. Admite "FAM.NAME" plano o anidado. */
  registro?: Record<string, unknown> | undefined;
  /** Variables de sesión: para $VARIABLE. */
  sesion?: Record<string, unknown> | undefined;
  /** Resto del contexto: { usuario: {...}, estado: {...}, param: {...}, fuentes: {...}, resultado: {...}, error: {...} }. */
  contexto?: Record<string, unknown> | undefined;
  /** Momento actual (pruebas). Por defecto, ahora. */
  ahora?: (() => Date) | undefined;
  /** Zona horaria de la instancia. Por defecto Europe/Madrid. */
  zonaHoraria?: string | undefined;
}

/** Cualquier dato (JSON de la API, variables) → valor de fórmula; listas y objetos se conservan. */
export function comoValor(v: unknown): ValorFormula {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.map(comoValor);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, comoValor(x)]));
  return String(v);
}

/**
 * Lee una ruta. En cada nivel, lo que queda de ella puede ser una clave con puntos: así «CLT.NAME» (el maestro ya
 * resuelto, como lo guarda el runtime) se encuentra en la fila (#CLT.NAME) y dentro de otra fuente
 * (datos.cabecera.CLT.NAME).
 */
function leerRuta(origen: Record<string, unknown> | undefined, ruta: string[]): ValorFormula {
  if (!origen) return null;
  let actual: unknown = origen;
  for (let i = 0; i < ruta.length; i++) {
    if (actual === null || typeof actual !== "object") return null;
    const resto = ruta.slice(i).join(".");
    if (i < ruta.length - 1 && resto in (actual as Record<string, unknown>)) return comoValor((actual as Record<string, unknown>)[resto]);
    actual = (actual as Record<string, unknown>)[ruta[i]!];
  }
  return comoValor(actual);
}

export function comparar(a: ValorFormula, b: ValorFormula): number {
  if (typeof a === "object" || typeof b === "object") {
    // Listas y objetos: iguales si su JSON es igual.
    const x = aTexto(a);
    const y = aTexto(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (typeof a === "number" || typeof b === "number" || typeof a === "boolean" || typeof b === "boolean") {
    return aNumero(a) - aNumero(b);
  }
  const x = aTexto(a);
  const y = aTexto(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Evalúa una fórmula compilada (o su texto). Lanza ErrorFormula si no compila. */
export function evaluarFormula(formula: FormulaCompilada | string, ctx: ContextoFormula = {}): ValorFormula {
  const f = typeof formula === "string" ? compilarFormula(formula) : formula;
  if (!f.ok) throw f.error;
  const fctx: ContextoFunciones = { ahora: ctx.ahora ?? (() => new Date()), zonaHoraria: ctx.zonaHoraria ?? "Europe/Madrid" };

  const ev = (n: NodoFormula): ValorFormula => {
    switch (n.tipo) {
      case "literal":
        return n.valor;
      case "campo":
        return leerRuta(ctx.registro, n.ruta);
      case "variable":
        return leerRuta(ctx.sesion, n.ruta);
      case "contexto":
        return leerRuta(ctx.contexto, n.ruta);
      case "unario": {
        const v = ev(n.arg);
        return n.op === "-" ? -aNumero(v) : !esVerdadero(v);
      }
      case "binario": {
        const a = ev(n.izq);
        const b = ev(n.der);
        switch (n.op) {
          case "+":
            // Como Velneo: decide el primer operando (texto → concatena; si no → suma).
            return typeof a === "string" ? a + aTexto(b) : aNumero(a) + aNumero(b);
          case "-":
            return aNumero(a) - aNumero(b);
          case "*":
            return aNumero(a) * aNumero(b);
          case "/": {
            const d = aNumero(b);
            return d === 0 ? 0 : aNumero(a) / d; // [VALIDAR] comportamiento de Velneo al dividir por cero
          }
          case "%": {
            const d = aNumero(b);
            return d === 0 ? 0 : aNumero(a) % d;
          }
          case "=":
            return comparar(a, b) === 0;
          case "!=":
            return comparar(a, b) !== 0;
          case ">":
            return comparar(a, b) > 0;
          case ">=":
            return comparar(a, b) >= 0;
          case "<":
            return comparar(a, b) < 0;
          case "<=":
            return comparar(a, b) <= 0;
          case "&":
            return esVerdadero(a) && esVerdadero(b);
          case "|":
            return esVerdadero(a) || esVerdadero(b);
        }
        break;
      }
      case "llamada": {
        const decl = buscarFuncion(n.nombre);
        if (!decl) throw new ErrorFormula(`Función desconocida: ${n.nombre}`, n.columna, n.longitud);
        // Como Velneo, se evalúan todos los parámetros (también en choose).
        return decl.implementar(n.args.map(ev), fctx);
      }
    }
    return null;
  };
  return ev(f.arbol);
}
