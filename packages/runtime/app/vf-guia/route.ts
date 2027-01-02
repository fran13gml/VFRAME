/**
 * La guía completa del usuario (D3): GET /vf-guia. Con la sesión (su rol) o, para el impresor, con un pase de un solo
 * uso (?_vf_impresion=…) atado a esta sesión. Solo estructura y textos revisados; las capturas llevan datos de muestra.
 */
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual } from "@/lib/sesion";
import { usarPase } from "@/lib/impresion";
import { htmlGuia, PASE_GUIA } from "@/lib/guia";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return new Response("La app no está disponible", { status: 404 });
  const app = carga.app;
  const pase = new URL(req.url).searchParams.get("_vf_impresion");
  const sesion = pase ? usarPase(pase, app.dir, PASE_GUIA, "") : await sesionActual(app);
  if (!sesion) {
    if (pase) return new Response("El pase de impresión no vale (caducado, gastado o para otra cosa).", { status: 403 });
    return Response.redirect(new URL(`/entrar?volver=${encodeURIComponent("/vf-guia")}`, req.url), 303);
  }
  return new Response(htmlGuia(app, sesion.usuario.rol, req.headers.get("x-nonce")), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
