/**
 * Producción (PUBLICAR-Y-DESPLEGAR.md): con VFRAME_PUBLICADAS, el runtime sirve la versión publicada en marcha.
 *
 *   VFRAME_PUBLICADAS/
 *   ├─ .env                    VELNEO_URL y claves de producción (solo aquí; nunca viajan en una versión)
 *   ├─ ACTUAL                  número de la versión en marcha («7»)
 *   └─ versiones/
 *      ├─ 0007.vframe.json     paquete firmado tal como llegó
 *      └─ 0007/                su definición desplegada (app.json, paginas/, formularios/, recursos/, esquema.lock.json)
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { nombreVersion } from "@velneo-builder/modelo";

export const basePublicadas = (): string | null => (process.env.VFRAME_PUBLICADAS ? resolve(process.env.VFRAME_PUBLICADAS) : null);

export function versionActual(base: string): number | null {
  const f = join(base, "ACTUAL");
  if (!existsSync(f)) return null;
  const n = Number(readFileSync(f, "utf8").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const carpetaVersion = (base: string, n: number) => join(base, "versiones", nombreVersion(n));

/** La carpeta de la versión en marcha (o el motivo), si el runtime está en modo producción; null si no. */
export function carpetaPublicada(): { dir: string; identidad: string; env: string } | { problema: string } | null {
  const base = basePublicadas();
  if (!base) return null;
  const n = versionActual(base);
  if (!n) return { problema: "Todavía no hay ninguna versión publicada en este servidor: publícala desde el editor" };
  return { dir: carpetaVersion(base, n), identidad: base, env: join(base, ".env") };
}
