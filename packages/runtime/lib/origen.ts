/**
 * Defensas comunes de las rutas de la API que reciben datos del navegador fuera de las acciones de servidor
 * (ficheros): mismo origen y cuerpo con tope, leído sin fiarse de content-length.
 */
import "server-only";

/** Solo peticiones del mismo origen (o de VFRAME_ORIGENES_PERMITIDOS). */
export function origenValido(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return false;
  let host: string;
  try {
    host = new URL(origen).host;
  } catch {
    return false;
  }
  const propio = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host");
  const extra = (process.env.VFRAME_ORIGENES_PERMITIDOS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return host === propio || extra.includes(host);
}

/** Lee el cuerpo cortando en cuanto pasa de `maximo` bytes. null = demasiado grande. */
export async function leerCuerpoLimitado(req: Request, maximo: number): Promise<Uint8Array | null> {
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > maximo) return null;
  const lector = req.body?.getReader();
  if (!lector) return new Uint8Array(0);
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > maximo) {
      await lector.cancel();
      return null;
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos);
}

/** Respuesta JSON sin caché. */
export const json = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status, headers: { "cache-control": "no-store" } });
