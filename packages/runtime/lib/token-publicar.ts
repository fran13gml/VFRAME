/**
 * Token de publicación del servidor (VFRAME_TOKEN_PUBLICAR): lo manda el editor en «Authorization: Bearer …». Se
 * compara en tiempo constante. Sin token configurado, las rutas de publicación no existen (404). Además del token,
 * cada versión tiene que venir firmada (publicadas.ts).
 */
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const h = (s: string) => createHash("sha256").update(s).digest();

export function autorizadoPublicar(req: Request): "si" | "no" | "apagado" {
  const esperado = process.env.VFRAME_TOKEN_PUBLICAR;
  if (!esperado || !process.env.VFRAME_PUBLICADAS) return "apagado";
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return "no";
  return timingSafeEqual(h(m[1]!), h(esperado)) ? "si" : "no";
}

// Freno ante tokens probados a ciegas: 20 intentos fallidos por minuto, en todo el servidor.
const fallos: number[] = [];
export function demasiadosFallos(): boolean {
  const ahora = Date.now();
  while (fallos.length && ahora - fallos[0]! > 60_000) fallos.shift();
  return fallos.length >= 20;
}
export const anotarFallo = () => fallos.push(Date.now());

/** null si puede seguir; si no, la respuesta (404 sin publicación, 401 token malo, 429 demasiados fallos). */
export function comprobarPublicar(req: Request): Response | null {
  if (demasiadosFallos()) return Response.json({ error: "Demasiados intentos. Espera un minuto" }, { status: 429 });
  const a = autorizadoPublicar(req);
  if (a === "apagado") return new Response(null, { status: 404 });
  if (a === "no") {
    anotarFallo();
    return Response.json({ error: "Token de publicación no válido" }, { status: 401 });
  }
  return null;
}
