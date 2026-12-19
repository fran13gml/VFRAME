/**
 * Versión publicada (PUBLICAR-Y-DESPLEGAR.md, ARQUITECTURA-AGENTE-NUBE.md §6): un paquete inmutable con la
 * definición de la app tal como se valida al publicar. Lo crea el editor, lo firma con la clave del espacio de
 * trabajo y lo sirve el runtime de producción. NUNCA lleva el .env: las claves de producción viven en el servidor.
 * Aquí, la parte pura (formato, contenido que se firma, comprobaciones); la firma está en `servidor/firma.ts`.
 */
import { z } from "zod";
import type { Nodo, Pagina } from "./esquemas.js";

export const FORMATO_PAQUETE = "1";
/**
 * Versión del runtime (la del paquete runtime). Un paquete pide `runtimeMinimo`; un runtime más viejo lo rechaza
 * («actualiza el servidor antes de publicar»). Se sube cuando el runtime aprende algo que las apps pueden usar.
 */
export const VERSION_RUNTIME = "0.1.0";
/** Límite de los recursos (logos, imágenes) y del paquete entero. */
export const MAX_RECURSOS = 20 * 1024 * 1024;
export const MAX_PAQUETE = 30 * 1024 * 1024;

const RE_RECURSO = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i;

export const PaqueteVersion = z.object({
  formato: z.literal(FORMATO_PAQUETE),
  app: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  version: z.number().int().min(1),
  nota: z.string().max(500),
  publicada: z.string().datetime(),
  por: z.string().max(100),
  modelo: z.string(),
  runtimeMinimo: z.string().regex(/^\d+\.\d+\.\d+$/),
  componentes: z.array(z.string()),
  esquemaHuella: z.string().nullable(),
  definicion: z.object({
    app: z.record(z.string(), z.unknown()),
    paginas: z.array(z.record(z.string(), z.unknown())),
    formularios: z.array(z.record(z.string(), z.unknown())),
    esquema: z.unknown().nullable(),
    /** Ficheros de recursos/ en base64 (ruta relativa → contenido). */
    recursos: z.record(z.string().regex(RE_RECURSO), z.string()),
  }),
  firma: z.object({
    algoritmo: z.literal("ed25519"),
    /** Huella de la clave pública (para saber cuál firmó, sin enseñar la clave). */
    clave: z.string(),
    valor: z.string(),
  }),
});
export type PaqueteVersion = z.infer<typeof PaqueteVersion>;
export type PaqueteSinFirmar = Omit<PaqueteVersion, "firma">;

/** JSON canónico (claves ordenadas): lo que se firma tiene que dar los mismos bytes en el editor y en el servidor. */
export function jsonCanonico(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : jsonCanonico(x))).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${jsonCanonico(o[k])}`)
    .join(",")}}`;
}

/** Lo que cubre la firma: todo el paquete menos la propia firma. */
export const contenidoFirmado = (p: PaqueteSinFirmar | PaqueteVersion): string => {
  const { firma: _f, ...resto } = p as PaqueteVersion;
  return jsonCanonico(resto);
};

/** Tipos de componente que usa la app (para comprobar que el runtime los conoce). */
export function componentesUsados(paginas: readonly Pagina[]): string[] {
  const s = new Set<string>();
  const ver = (n: Nodo) => {
    s.add(n.tipo);
    for (const h of n.hijos ?? []) ver(h);
  };
  for (const p of paginas) ver(p.raiz);
  return [...s].sort();
}

/** a < b → negativo (versiones x.y.z). */
export function compararVersiones(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** Tamaño real de los recursos (base64 → bytes). */
export const bytesRecursos = (r: Record<string, string>) => Object.values(r).reduce((s, b) => s + Math.floor((b.length * 3) / 4), 0);

/** Número del fichero de una versión: 0007. */
export const nombreVersion = (n: number) => String(n).padStart(4, "0");
