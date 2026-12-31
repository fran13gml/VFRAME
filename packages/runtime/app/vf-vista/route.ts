/**
 * Entrada de la vista previa de la nube (lib/vista-remota.ts): canjea el testigo de un solo uso que da el editor,
 * pone la cookie de esta vista y lleva a `ir` (una ruta de la app; por defecto, /vf-vista/listo).
 */
import { NextResponse, type NextRequest } from "next/server";
import { canjearTestigo, COOKIE_VISTA, FalloVista, vistaRemota } from "@/lib/vista-remota";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!vistaRemota()) return new NextResponse(null, { status: 404 });
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const ir = req.nextUrl.searchParams.get("ir") ?? "/vf-vista/listo";
  // Solo rutas de esta misma app (nada de //otro-sitio ni URLs completas).
  const destino = /^\/(?![/\\])[^\s]*$/.test(ir) ? ir : "/vf-vista/listo";
  try {
    const cookie = await canjearTestigo(t);
    const https = req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
    const r = new NextResponse(null, { status: 303, headers: { location: destino, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    // Lax: el editor y la vista van en subdominios del mismo dominio (mismo sitio), así la cookie viaja en el iframe.
    r.cookies.set(COOKIE_VISTA, cookie, { httpOnly: true, sameSite: "lax", secure: https && process.env.VFRAME_COOKIE_SEGURA !== "0", path: "/", maxAge: 12 * 60 * 60 });
    return r;
  } catch (e) {
    const status = e instanceof FalloVista ? e.status : 500;
    return new NextResponse(e instanceof FalloVista ? e.message : "No se puede preparar la vista previa", { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
}
