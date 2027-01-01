/**
 * Versionado del formato y migraciones (claude/VERSIONADO.md).
 *
 * - Una migración convierte una app de la versión `desde` a `hasta`, trabajando sobre el JSON crudo
 *   (antes de validar con Zod), y devuelve avisos para el desarrollador.
 * - Se encadenan: de 0.1 a 0.3 se pasa por 0.1→0.2→0.3.
 * - Nunca se modifican versiones publicadas: el editor migra al abrir y el runtime migra en memoria.
 */
import { MIGRACION_0_2 } from "./migracion-0.2.js";
import { MIGRACION_0_3 } from "./migracion-0.3.js";
import { MIGRACION_0_4 } from "./migracion-0.4.js";
import { MIGRACION_0_5 } from "./migracion-0.5.js";

/** Versión actual del formato. En 0.x mientras no haya usuarios externos (VERSIONADO.md §9). */
export const VERSION_MODELO = "0.5";

/** App sin validar, tal como llega de los ficheros o del almacén. */
export interface AppCruda {
  app: Record<string, unknown>;
  paginas: { fichero: string; datos: unknown }[];
}

export interface Migracion {
  desde: string;
  hasta: string;
  descripcion: string;
  migrar(app: AppCruda): { app: AppCruda; avisos: string[] };
}

export interface ResultadoMigracion {
  app: AppCruda;
  versionOriginal: string | null;
  /** Migraciones aplicadas, en orden ("0.1 → 0.2"). Vacío si ya estaba al día. */
  aplicadas: string[];
  avisos: string[];
  /** Error si no se puede migrar (versión desconocida o más nueva que este paquete). */
  error: string | null;
}

/** Migraciones registradas, en orden. */
export const MIGRACIONES: readonly Migracion[] = [MIGRACION_0_2, MIGRACION_0_3, MIGRACION_0_4, MIGRACION_0_5];

/** Versiones que este paquete sabe leer: la actual y todas las que tienen migración hasta ella. */
export function versionesConocidas(migraciones: readonly Migracion[] = MIGRACIONES): string[] {
  return [...new Set([...migraciones.map((m) => m.desde), VERSION_MODELO])];
}

function compararVersiones(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Lleva una app a la versión actual. No modifica el objeto recibido.
 * `actual` y `migraciones` se pueden cambiar para probar el mecanismo.
 */
export function migrarApp(
  entrada: AppCruda,
  opciones: { migraciones?: readonly Migracion[]; actual?: string } = {},
): ResultadoMigracion {
  const migraciones = opciones.migraciones ?? MIGRACIONES;
  const actual = opciones.actual ?? VERSION_MODELO;
  let app: AppCruda = structuredClone(entrada);
  const version = typeof app.app.modelo === "string" ? app.app.modelo : null;
  const resultado: ResultadoMigracion = { app, versionOriginal: version, aplicadas: [], avisos: [], error: null };

  if (version === null) {
    resultado.error = 'app.json no indica la versión del formato ("modelo")';
    return resultado;
  }
  if (compararVersiones(version, actual) > 0) {
    resultado.error = `La app usa el formato ${version}, más nuevo que el que entiende esta versión de Velella (${actual}). Actualiza Velella.`;
    return resultado;
  }

  let v = version;
  while (v !== actual) {
    const m = migraciones.find((x) => x.desde === v);
    if (!m) {
      resultado.error = `No hay migración desde el formato ${v} (versiones conocidas: ${versionesConocidas(migraciones).join(", ")})`;
      return resultado;
    }
    const r = m.migrar(app);
    app = r.app;
    app.app.modelo = m.hasta;
    resultado.aplicadas.push(`${m.desde} → ${m.hasta}`);
    resultado.avisos.push(...r.avisos.map((a) => `[${m.desde} → ${m.hasta}] ${a}`));
    v = m.hasta;
  }
  resultado.app = app;
  return resultado;
}
