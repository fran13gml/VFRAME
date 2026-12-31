/**
 * Rutas INTERNAS (/api/interna/…): las llama el runtime de la vista previa por la red interna, no un navegador.
 * No hay sesión de cookie: se exige el secreto compartido (VFRAME_DISENO_SECRETO) y que la vista esté en la nube.
 * Además, Caddy no deja pasar /api/interna desde internet (despliegue/nube/Caddyfile).
 */
import "server-only";
import { timingSafeEqual } from "node:crypto";
import { vistaEnNube } from "./vistas";

export async function exigirInterna(req: Request, fn: (cuerpo: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  const s = process.env.VFRAME_DISENO_SECRETO;
  const c = req.headers.get("x-vframe-diseno");
  if (!vistaEnNube() || !s || !c) return new Response(null, { status: 404 });
  const a = Buffer.from(c);
  const b = Buffer.from(s);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response(null, { status: 404 });
  const texto = await req.text();
  if (texto.length > 10_000) return new Response(null, { status: 413 });
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!cuerpo || typeof cuerpo !== "object") return new Response(null, { status: 400 });
  return fn(cuerpo as Record<string, unknown>);
}
