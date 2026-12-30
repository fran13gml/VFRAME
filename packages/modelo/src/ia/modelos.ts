/**
 * Enrutamiento de modelos y coste (AGENTES-Y-MCP.md §1.5, §1.3). Puro: sin red ni ficheros.
 * - Cada tarea del generador tiene su modelo por defecto; se puede cambiar con VFRAME_IA_MODELOS (JSON tarea → modelo).
 * - El coste se calcula con los precios públicos de la API (USD por millón de tokens, 2026-12). Un modelo sin
 *   precio conocido da coste null: se registra igual, sin euros.
 */

export type TareaIA = "plan" | "pagina" | "correccion" | "rubrica" | "pequena";

export const MODELOS_POR_DEFECTO: Record<TareaIA, string> = {
  plan: "claude-opus-5-5",
  pagina: "claude-sonnet-5-5",
  correccion: "claude-sonnet-5-5",
  rubrica: "claude-opus-5-5",
  pequena: "claude-haiku-5-5",
};

export interface PrecioModelo {
  entrada: number;
  salida: number;
  /** Lectura de caché. */
  cacheLeida: number;
  /** Escritura de caché de 5 minutos. */
  cacheEscrita: number;
}

/** USD por millón de tokens (precios estándar de la API, comprobados el 2026-12-30). */
export const PRECIOS_USD: Record<string, PrecioModelo> = {
  "claude-opus-5-5": { entrada: 4, salida: 20, cacheLeida: 0.2, cacheEscrita: 5 },
  "claude-sonnet-5-5": { entrada: 2, salida: 10, cacheLeida: 0.1, cacheEscrita: 2.5 },
  // Haiku 5.5: precio para prompts de hasta 100.000 tokens (por encima, 0,50 / 2,50).
  "claude-haiku-5-5": { entrada: 0.1, salida: 0.5, cacheLeida: 0.01, cacheEscrita: 0.125 },
};

export interface UsoTokens {
  entrada: number;
  salida: number;
  cache: number;
  cacheEscrita?: number;
}

/** Coste en USD de un uso con un modelo (null si no se conoce su precio). */
export function costeUSD(modelo: string, uso: UsoTokens, precios: Record<string, PrecioModelo> = PRECIOS_USD): number | null {
  const base = modelo.replace(/-\d{8}$/, "");
  const p = precios[modelo] ?? precios[base];
  if (!p) return null;
  return (uso.entrada * p.entrada + uso.salida * p.salida + uso.cache * p.cacheLeida + (uso.cacheEscrita ?? 0) * p.cacheEscrita) / 1_000_000;
}

/** El modelo de una tarea, con las sustituciones de la configuración (`{"pagina":"claude-opus-5-5"}`). */
export function modeloPara(tarea: TareaIA, sustituciones: Partial<Record<TareaIA, string>> = {}): string {
  return sustituciones[tarea] || MODELOS_POR_DEFECTO[tarea];
}

/** Lee VFRAME_IA_MODELOS (JSON); lo que no se entienda se ignora. */
export function leerSustitucionesModelos(texto: string | undefined): Partial<Record<TareaIA, string>> {
  if (!texto) return {};
  try {
    const o = JSON.parse(texto) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(o).filter(([k, v]) => k in MODELOS_POR_DEFECTO && typeof v === "string" && /^[a-z0-9.-]+$/.test(v))) as Partial<Record<TareaIA, string>>;
  } catch {
    return {};
  }
}

export interface LimitesIA {
  /** Aviso por petición (EUR): se dice lo que lleva y sigue. */
  avisoEUR: number;
  /** Tope por petición (EUR): se para y se entrega lo hecho. */
  topeEUR: number;
  /** Tope diario por app (EUR). */
  diarioEUR: number;
  /** Tope diario por persona (EUR), sumando todas sus apps (EQUIPO-Y-NEGOCIO: presupuesto por persona). */
  personaEUR: number;
  /** Llamadas simultáneas (generador por páginas). */
  paralelo: number;
  /** EUR por USD (aproximado; la API factura en USD). */
  cambio: number;
}

export const LIMITES_POR_DEFECTO: LimitesIA = { avisoEUR: 0.5, topeEUR: 2, diarioEUR: 10, personaEUR: 5, paralelo: 4, cambio: 0.92 };

/** Límites con las variables de entorno (VFRAME_IA_AVISO_EUR, _TOPE_EUR, _DIARIO_EUR, _PERSONA_EUR, _PARALELO, _CAMBIO). */
export function leerLimites(env: Record<string, string | undefined>): LimitesIA {
  const num = (k: string, d: number, min: number, max: number) => {
    const v = Number(env[k]);
    return Number.isFinite(v) && v >= min && v <= max ? v : d;
  };
  const d = LIMITES_POR_DEFECTO;
  return {
    avisoEUR: num("VFRAME_IA_AVISO_EUR", d.avisoEUR, 0, 1000),
    topeEUR: num("VFRAME_IA_TOPE_EUR", d.topeEUR, 0.01, 1000),
    diarioEUR: num("VFRAME_IA_DIARIO_EUR", d.diarioEUR, 0.01, 10000),
    personaEUR: num("VFRAME_IA_PERSONA_EUR", d.personaEUR, 0.01, 10000),
    paralelo: Math.round(num("VFRAME_IA_PARALELO", d.paralelo, 1, 16)),
    cambio: num("VFRAME_IA_CAMBIO", d.cambio, 0.1, 10),
  };
}

/** «0,43 €» (dos decimales; por debajo del céntimo, «< 0,01 €»). */
export function euros(usd: number | null | undefined, cambio = LIMITES_POR_DEFECTO.cambio): string {
  if (usd === null || usd === undefined) return "—";
  const e = usd * cambio;
  return e > 0 && e < 0.01 ? "< 0,01 €" : `${e.toFixed(2).replace(".", ",")} €`;
}
