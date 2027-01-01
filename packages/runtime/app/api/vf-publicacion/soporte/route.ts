/** El editor de la nube entrega aquí (al publicar) la dirección y el token del soporte, y si el botón «Ayuda» está encendido. */
import { guardarSoporte } from "@/lib/soporte";
import { comprobarPublicar as comprobar } from "@/lib/token-publicar";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const no = comprobar(req);
  if (no) return no;
  const mal = guardarSoporte(await req.json().catch(() => null));
  return mal ? Response.json({ error: mal }, { status: 400 }) : Response.json({ ok: true, mensaje: "Soporte listo" });
}
