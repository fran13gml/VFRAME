/** El runtime de la vista pregunta si su vista ha cambiado (huella) y recibe el paquete nuevo (lib/vistas.ts). */
import { exigirInterna } from "@/lib/interna";
import { paqueteDe } from "@/lib/vistas";

export const dynamic = "force-dynamic";

export const POST = (req: Request) =>
  exigirInterna(req, async (c) => {
    if (typeof c.vistaId !== "string" || !/^[a-f0-9]{48}$/.test(c.vistaId)) return new Response(null, { status: 404 });
    const p = await paqueteDe(c.vistaId, typeof c.huella === "string" ? c.huella : null);
    if (!p) return new Response(null, { status: 410 });
    if (p === "igual") return new Response(null, { status: 204 });
    return Response.json({ paquete: p }, { headers: { "cache-control": "no-store" } });
  });
