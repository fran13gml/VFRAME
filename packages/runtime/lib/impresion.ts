/**
 * Pases de impresión (INFORMES-DISENO.md §2.4): el impresor (Chromium) abre la página del informe SIN la cookie del
 * usuario. Para eso, el servidor le da un pase:
 *   · de un solo uso y de vida corta (2 minutos);
 *   · atado a la app, al informe y a los parámetros exactos (no sirve para otro informe ni para otros valores);
 *   · con la sesión del usuario que lo pidió (su rol y sus variables): los datos se leen igual que si lo viera él.
 * Se guarda en memoria del proceso y solo su huella SHA-256 (nunca el pase en claro).
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SesionActual } from "./sesion";

const VIDA_MS = 2 * 60_000;

interface Pase {
  app: string;
  informe: string;
  consulta: string;
  sesion: SesionActual;
  caduca: number;
}

const g = globalThis as unknown as { __vfPasesImpresion?: Map<string, Pase> };
const pases = (g.__vfPasesImpresion ??= new Map());
const huella = (t: string) => createHash("sha256").update(t).digest("hex");

/** Consulta normalizada (sin las claves internas «_…» ni formato/descargar; ordenada). */
export function consultaDe(sp: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const k of Object.keys(sp).sort()) {
    if (k.startsWith("_") || k === "formato" || k === "descargar") continue;
    const v = sp[k];
    for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, x);
  }
  return q.toString();
}

export function crearPase(app: string, informe: string, consulta: string, sesion: SesionActual): string {
  const ahora = Date.now();
  for (const [k, p] of pases) if (p.caduca < ahora) pases.delete(k);
  const t = randomBytes(32).toString("base64url");
  pases.set(huella(t), { app, informe, consulta, sesion, caduca: ahora + VIDA_MS });
  return t;
}

/** La sesión del pase si vale para ESTA app, informe y consulta; el pase se gasta al usarlo. */
export function usarPase(t: string, app: string, informe: string, consulta: string): SesionActual | null {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(t)) return null;
  const h = huella(t);
  const p = pases.get(h);
  if (!p) return null;
  pases.delete(h);
  if (p.caduca < Date.now() || p.app !== app || p.informe !== informe || p.consulta !== consulta) return null;
  return p.sesion;
}
