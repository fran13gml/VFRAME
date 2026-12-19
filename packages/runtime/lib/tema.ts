/**
 * Tema de la app en el runtime (ESTILOS.md §3): sistema de diseño + retoques, resuelto una vez por definición.
 * Los sistemas de diseño de la carpeta de trabajo están en `temas/<id>.json` junto a las apps (VFRAME_TEMAS para
 * otra carpeta). En producción el tema ya viene resuelto dentro de la versión publicada.
 */
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { cssTema, resolverTema, SistemaDiseno, type TemaApp, type TemaResuelto } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";

export const COOKIE_ASPECTO = "vframe_aspecto";
export type Aspecto = "claro" | "oscuro" | "automatico";

/** Carpeta de los sistemas de diseño: VFRAME_TEMAS o `temas/` al lado de la carpeta de la app. */
export function carpetaTemas(identidad: string): string {
  return process.env.VFRAME_TEMAS ? resolve(process.env.VFRAME_TEMAS) : join(dirname(identidad), "temas");
}

export function buscarSistema(carpeta: string, id: string): SistemaDiseno | null {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return null;
  const f = join(carpeta, `${id}.json`);
  if (!existsSync(f)) return null;
  try {
    const r = SistemaDiseno.safeParse(JSON.parse(readFileSync(f, "utf8")));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

const cache = new WeakMap<object, TemaResuelto>();

/** El tema resuelto de una app (cacheado por definición cargada). */
export function temaDe(app: Pick<AppEnEjecucion, "app" | "dir">): TemaResuelto {
  const previo = cache.get(app.app);
  if (previo) return previo;
  const { tema, aviso } = resolverTema(app.app.tema as TemaApp | undefined, (id) => buscarSistema(carpetaTemas(app.dir), id));
  if (aviso) console.warn(`[vframe] ${aviso}`);
  cache.set(app.app, tema);
  return tema;
}

export const aspectoValido = (v: string | undefined): Aspecto | null => (v === "claro" || v === "oscuro" || v === "automatico" ? v : null);

/** CSS del tema (todas las variables, claro, oscuro y automático). */
export const cssDe = (t: TemaResuelto) => cssTema(t);
