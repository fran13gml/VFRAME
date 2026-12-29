/**
 * Valores de la definición (formato 0.2): un texto es una FÓRMULA con sintaxis Velneo; números, booleanos
 * y null son constantes. Sustituye a las expresiones v0 (`$fila`, `{{…}}`), que migran solas (migracion-0.2.ts).
 *
 * Contexto disponible en las fórmulas:
 *   #CAMPO              registro en curso (fila de la rejilla)
 *   $VARIABLE           variables de sesión (app.json › sesion)
 *   param.x             parámetros de la ruta
 *   resultado.p.valor / resultado.p.variables.X   lo devuelto por un proceso con `resultado: "p"`
 *   error.mensaje / error.codigo                   dentro de «Si falla»
 *   NOMBRE              variable local del manejador o de la página (MAYÚSCULAS, sin prefijo, como en Velneo)
 *   usuario.rol / usuario.id / usuario.nombre   usuario conectado
 *   fuentes.x           total y hayMas de una lista; campos de un registro
 *   filtros.x.desde     panel de filtros: valor, desde, hasta, anteriorDesde, anteriorHasta, activo, texto
 */
import type { ValorExpresion } from "./esquemas.js";
import { compilarFormula, evaluarFormula, type FormulaCompilada, type ValorFormula } from "./formulas/index.js";

/** Raíces de contexto que puede usar una fórmula (sin # ni $). */
export const RAICES_CONTEXTO = ["param", "resultado", "error", "fuentes", "usuario", "estado", "filtros"] as const;
/** Lo que da `filtros.<id>.<x>` (panel de filtros). */
export const PROPIEDADES_FILTRO_PANEL = ["valor", "desde", "hasta", "anteriorDesde", "anteriorHasta", "activo", "texto"] as const;

export interface ContextoValores {
  fila?: Record<string, unknown>;
  param?: Record<string, unknown>;
  resultado?: Record<string, { valor: unknown; variables: Record<string, unknown> }>;
  fuentes?: Record<string, unknown>;
  /** Paneles de filtros de la página: `filtros.fecha.desde`. */
  filtros?: Record<string, unknown>;
  /** Los mismos con el periodo anterior (indicadores que comparan con él). No se ve en las fórmulas. */
  filtrosAnteriores?: Record<string, unknown>;
  /** En siError: { mensaje, codigo }. */
  error?: { mensaje: string; codigo: number | string };
  sesion?: Record<string, unknown>;
  /** Usuario conectado: rol activo de la sesión, id y nombre (sin login: solo el rol). */
  usuario?: { rol: string; id?: string; nombre?: string };
  zonaHoraria?: string;
  /** Variables locales del manejador y de la página (MAYÚSCULAS). */
  variables?: Record<string, unknown>;
  /**
   * Contextos de datos de la página que se está sirviendo (CONTEXTOS-DATOS.md). Los pone SOLO el servidor, desde la
   * definición; el cliente de Velneo los aplica como reglas de la petición. No se ve en las fórmulas.
   */
  contextosDatos?: readonly string[];
}

const cache = new Map<string, FormulaCompilada>();

/** Compila con caché (la misma fórmula se evalúa una vez por fila). */
export function formula(texto: string): FormulaCompilada {
  let f = cache.get(texto);
  if (!f) {
    f = compilarFormula(texto);
    if (cache.size > 5000) cache.clear();
    cache.set(texto, f);
  }
  return f;
}

/**
 * Evalúa un valor de la definición. Una fórmula que no compila da null (el validador ya la habrá señalado):
 * un valor roto no tumba la página.
 */
export function evaluarValor(v: ValorExpresion | undefined, ctx: ContextoValores): ValorFormula {
  if (v === undefined) return null;
  if (typeof v !== "string") return v;
  const f = formula(v);
  if (!f.ok) return null;
  return evaluarFormula(f, {
    registro: ctx.fila,
    sesion: ctx.sesion,
    contexto: { ...ctx.variables, param: ctx.param, resultado: ctx.resultado, error: ctx.error, fuentes: ctx.fuentes, filtros: ctx.filtros, usuario: ctx.usuario },
    zonaHoraria: ctx.zonaHoraria,
  });
}
