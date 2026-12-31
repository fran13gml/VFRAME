/**
 * Guardar la app principal (no es una acción de servidor: lo usan las acciones). Escribe solo lo que cambia y anota el
 * diario y el historial. Lo usan «Guardar» (si la app no está protegida) y «Fusionar una propuesta».
 */
import "server-only";
import { documentosCambiados, ficheroDe, resumirCambios, validarEstructura } from "@velneo-builder/modelo";
import { almacenes, ConflictoGuardado } from "./almacenes";
import { autorEditor } from "./autor";
import { diarioActivo } from "./diario";

export type InfoGuardado = { etiquetas?: string[]; salud?: number; propuesta?: string };

export function limpiarInfo(info: InfoGuardado) {
  return {
    ...(info.etiquetas?.length ? { etiquetas: info.etiquetas.slice(0, 50).map((x) => String(x).slice(0, 120)) } : {}),
    ...(typeof info.salud === "number" && info.salud >= 0 && info.salud <= 100 ? { salud: Math.round(info.salud) } : {}),
    ...(info.propuesta ? { propuesta: String(info.propuesta).slice(0, 40) } : {}),
  };
}

/** Estructura válida o el mensaje de por qué no se guarda (se guarda aunque haya errores de esquema: es un borrador). */
export function estructuraRota(app: Record<string, unknown>, paginas: Record<string, unknown>[]): string | null {
  const r = validarEstructura(app, paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  return r.cargada ? null : `No se guarda: ${r.problemas.map((p) => `${p.donde}: ${p.mensaje}`).join(" · ")}`;
}

/** Otra persona guardó estos documentos mientras los editabas (y quién). */
export interface Conflicto {
  docs: string[];
  autores: Record<string, string | null>;
}

export type ResultadoPrincipal = { ok: true; momento: string; revisiones?: Record<string, number> } | { ok: false; mensaje: string; conflicto?: Conflicto };

export async function guardarPrincipal(
  id: string,
  app: Record<string, unknown>,
  paginas: Record<string, unknown>[],
  info: InfoGuardado = {},
  /** Las revisiones sobre las que se trabajó (concurrencia optimista). Sin ellas no se comprueba. */
  revisiones?: Record<string, number>,
): Promise<ResultadoPrincipal> {
  const rota = estructuraRota(app, paginas);
  if (rota) return { ok: false, mensaje: rota };
  // El almacén escribe solo lo que cambia y devuelve cómo estaba (para el diario y el historial).
  let antes: { app: Record<string, unknown>; paginas: Record<string, unknown>[] } | null;
  let nuevas: Record<string, number> | undefined;
  try {
    const r = await almacenes().app(id).definicion.guardar(app, paginas, { ...(revisiones ? { revisiones } : {}), autor: autorEditor() });
    antes = r.antes;
    nuevas = r.revisiones;
  } catch (e) {
    if (e instanceof ConflictoGuardado) return { ok: false, mensaje: e.message, conflicto: { docs: e.docs, autores: e.autores } };
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
  if (!diarioActivo()) antes = null;
  const momento = new Date().toISOString();
  if (antes)
    try {
      const cambios = resumirCambios(antes, { app, paginas });
      const docs = documentosCambiados(antes, { app, paginas });
      if (docs.length) await almacenes().app(id).historial.anotar({ v: 1, cuando: momento, autor: autorEditor(), docs });
      if (cambios.length) await almacenes().app(id).diario.anotar({ v: 1, cuando: momento, autor: autorEditor(), cambios, ...limpiarInfo(info) });
    } catch {
      /* el diario es informativo: nunca impide guardar */
    }
  return { ok: true, momento, ...(nuevas ? { revisiones: nuevas } : {}) };
}
