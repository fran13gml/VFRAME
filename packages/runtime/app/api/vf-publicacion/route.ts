/**
 * Publicación (PUBLICAR-Y-DESPLEGAR.md). GET: versión en marcha y guardadas. POST: recibir una versión firmada y
 * ponerla en marcha. Solo en producción y con el token del servidor.
 */
import { MAX_PAQUETE } from "@velneo-builder/modelo";
import { estadoPublicadas, recibirVersion } from "@/lib/publicadas";
import { comprobarPublicar as comprobar } from "@/lib/token-publicar";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return comprobar(req) ?? Response.json(estadoPublicadas(), { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const no = comprobar(req);
  if (no) return no;
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > MAX_PAQUETE * 1.4) return Response.json({ error: "La versión es demasiado grande" }, { status: 413 });
  const texto = await req.text();
  if (texto.length > MAX_PAQUETE * 1.4) return Response.json({ error: "La versión es demasiado grande" }, { status: 413 });
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return Response.json({ error: "No es JSON" }, { status: 400 });
  }
  const r = recibirVersion(crudo);
  return r.ok ? Response.json(r) : Response.json({ error: r.mensaje, problemas: r.problemas }, { status: r.estado });
}
