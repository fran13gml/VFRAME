/**
 * Navegación tras una acción: URL de la página destino y avisos que viajan con ella.
 * Los avisos se guardan en memoria del servidor con un id de un solo uso (`?_avisos=…`): así el texto no va en
 * la URL (nadie puede fabricar un aviso con un enlace) y no se repite al recargar.
 */
import { randomBytes } from "node:crypto";
import { construirRuta } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import type { Aviso } from "./motor";

const g = globalThis as unknown as { __vframeAvisos?: Map<string, { avisos: Aviso[]; creado: number }> };
const pendientes = (g.__vframeAvisos ??= new Map());
const VIDA_MS = 60_000;

export function guardarAvisos(avisos: Aviso[]): string | null {
  if (avisos.length === 0) return null;
  const ahora = Date.now();
  for (const [k, v] of pendientes) if (ahora - v.creado > VIDA_MS) pendientes.delete(k);
  const id = randomBytes(12).toString("base64url");
  pendientes.set(id, { avisos, creado: ahora });
  return id;
}

export function tomarAvisos(id: unknown): Aviso[] {
  if (typeof id !== "string") return [];
  const p = pendientes.get(id);
  pendientes.delete(id);
  return p && Date.now() - p.creado <= VIDA_MS ? p.avisos : [];
}

/** URL de `navegar` con los avisos pendientes. */
export function urlNavegar(app: AppEnEjecucion, destino: { pagina: string; parametros: Record<string, string> }, avisos: Aviso[]): string {
  const p = app.paginas.find((x) => x.id === destino.pagina);
  if (!p) throw new Error(`La página "${destino.pagina}" no existe`);
  const url = construirRuta(p.ruta, destino.parametros);
  const id = guardarAvisos(avisos);
  return id ? `${url}${url.includes("?") ? "&" : "?"}_avisos=${id}` : url;
}
