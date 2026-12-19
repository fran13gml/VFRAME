/** Volver atrás (o adelante) a una versión que ya está en el servidor. */
import { activarVersion } from "@/lib/publicadas";
import { comprobarPublicar as comprobar } from "@/lib/token-publicar";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const no = comprobar(req);
  if (no) return no;
  const d = (await req.json().catch(() => null)) as { version?: unknown } | null;
  const n = Number(d?.version);
  if (!Number.isInteger(n) || n < 1) return Response.json({ error: "Indica la versión" }, { status: 400 });
  const r = activarVersion(n);
  return r.ok ? Response.json(r) : Response.json({ error: r.mensaje, problemas: r.problemas }, { status: r.estado });
}
