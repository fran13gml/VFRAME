/** El runtime de la vista cambia el testigo del iframe por la vista y su paquete (lib/vistas.ts). */
import { exigirInterna } from "@/lib/interna";
import { canjear, paqueteDe } from "@/lib/vistas";

export const dynamic = "force-dynamic";

export const POST = (req: Request) =>
  exigirInterna(req, async (c) => {
    const vistaId = typeof c.testigo === "string" ? canjear(c.testigo) : null;
    if (!vistaId) return new Response(null, { status: 410 });
    const p = await paqueteDe(vistaId, null);
    if (!p || p === "igual") return new Response(null, { status: 410 });
    return Response.json({ vistaId, paquete: p }, { headers: { "cache-control": "no-store" } });
  });
