/**
 * Entrada de los runtimes de producción a la nube (E4): cada runtime se autentica con el token de soporte de su
 * app × destino (se lo entrega el editor al publicar). No hay sesión de navegador: el navegador nunca habla con la
 * nube, siempre el servidor de la app.
 */
import "server-only";
import { enNube } from "../sesion";
import { canalDeToken, type Canal } from "./almacen";

export async function exigirSoporte(req: Request, fn: (canal: Canal, cuerpo: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  if (!enNube()) return new Response(null, { status: 404 });
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const canal = await canalDeToken(token);
  if (!canal) return Response.json({ ok: false, error: "Canal de soporte no válido o apagado" }, { status: 401 });
  const texto = await req.text();
  if (texto.length > 64_000) return new Response(null, { status: 413 });
  let cuerpo: unknown;
  try {
    cuerpo = texto ? JSON.parse(texto) : {};
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return new Response(null, { status: 400 });
  return fn(canal, cuerpo as Record<string, unknown>);
}

/** El usuario de la app que informa, tal como lo manda su runtime. */
export function usuarioDe(c: Record<string, unknown>): { id: string; nombre: string } | null {
  const u = c.usuario as { id?: unknown; nombre?: unknown } | undefined;
  if (!u || typeof u.id !== "string" || !u.id || u.id.length > 200) return null;
  return { id: u.id, nombre: typeof u.nombre === "string" ? u.nombre.slice(0, 80) : "" };
}
