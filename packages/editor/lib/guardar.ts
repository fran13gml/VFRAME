/**
 * Guardar la app principal (no es una acción de servidor: lo usan las acciones). Escribe solo lo que cambia y anota el
 * diario y el historial. Lo usan «Guardar» (si la app no está protegida) y «Fusionar una propuesta».
 */
import "server-only";
import { documentosCambiados, ficheroDe, resumirCambios, validarEstructura } from "@velneo-builder/modelo";
import { almacen } from "./almacen";
import { autorEditor } from "./autor";
import { anotarDiario, diarioActivo } from "./diario";
import { anotarHistorial } from "./historial";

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

export async function guardarPrincipal(
  id: string,
  app: Record<string, unknown>,
  paginas: Record<string, unknown>[],
  info: InfoGuardado = {},
): Promise<{ ok: true; momento: string } | { ok: false; mensaje: string }> {
  const rota = estructuraRota(app, paginas);
  if (rota) return { ok: false, mensaje: rota };
  // El almacén escribe solo lo que cambia y devuelve cómo estaba (para el diario y el historial).
  let antes: { app: Record<string, unknown>; paginas: Record<string, unknown>[] } | null;
  try {
    antes = (await almacen(id).guardar(app, paginas)).antes;
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
  if (!diarioActivo()) antes = null;
  const momento = new Date().toISOString();
  if (antes)
    try {
      const cambios = resumirCambios(antes, { app, paginas });
      const docs = documentosCambiados(antes, { app, paginas });
      if (docs.length) await anotarHistorial(id, { v: 1, cuando: momento, autor: autorEditor(), docs });
      if (cambios.length) await anotarDiario(id, { v: 1, cuando: momento, autor: autorEditor(), cambios, ...limpiarInfo(info) });
    } catch {
      /* el diario es informativo: nunca impide guardar */
    }
  return { ok: true, momento };
}
