/**
 * Entrada de los agentes a la nube (N2): cada agente se autentica con su credencial (Bearer). La única operación sin
 * credencial es «emparejar», que canjea un código de un solo uso; va limitada por IP.
 */
import "server-only";
import { enNube } from "../sesion";
import { agenteDeCredencial } from "./almacen";

export type QuienAgente = { espacio: string; agente: string } | null;

const intentos = new Map<string, number[]>();
/** Como mucho 10 intentos de emparejar por IP y minuto (los códigos son largos, pero no se regalan intentos). */
export function demasiadosEmparejar(ip: string): boolean {
  const ahora = Date.now();
  const l = (intentos.get(ip) ?? []).filter((t) => ahora - t < 60_000);
  l.push(ahora);
  intentos.set(ip, l);
  if (intentos.size > 10_000) intentos.clear();
  return l.length > 10;
}

export async function exigirAgente(req: Request, fn: (quien: QuienAgente, cuerpo: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  if (!enNube()) return new Response(null, { status: 404 });
  const texto = await req.text();
  if (texto.length > 256_000) return new Response(null, { status: 413 });
  let cuerpo: unknown;
  try {
    cuerpo = texto ? JSON.parse(texto) : {};
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return new Response(null, { status: 400 });
  const c = cuerpo as Record<string, unknown>;
  if (c.op === "emparejar") return fn(null, c);
  const auth = req.headers.get("authorization") ?? "";
  const quien = await agenteDeCredencial(auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
  if (!quien) return Response.json({ ok: false, error: "Agente no reconocido" }, { status: 401 });
  return fn(quien, c);
}
