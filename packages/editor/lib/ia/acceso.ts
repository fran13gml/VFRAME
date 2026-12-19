/** Acceso a la IA desde el navegador del editor (GENERADOR-IA.md §7): mismo origen y límite por minuto. */
import "server-only";

/** Mismo origen que el editor: otra web abierta en el navegador no puede gastar la IA del desarrollador. */
export function mismoOrigen(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return false;
  try {
    return new URL(origen).host === req.headers.get("host");
  } catch {
    return false;
  }
}

// Límite sencillo por proceso: el editor es de un desarrollador; esto frena un bucle por error.
const recientes: number[] = [];
export function iaPermitida(): boolean {
  const ahora = Date.now();
  while (recientes.length && ahora - recientes[0]! > 60_000) recientes.shift();
  if (recientes.length >= Number(process.env.VFRAME_IA_LIMITE_MINUTO ?? 20)) return false;
  recientes.push(ahora);
  return true;
}

