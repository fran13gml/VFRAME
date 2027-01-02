/**
 * La guía completa en PDF (D3): GET /api/vf-guia?formato=pdf[&descargar=1]. La hace el impresor abriendo /vf-guia con
 * un pase de un solo uso, como los informes. Sin impresor, 503: se abre la guía y se imprime desde el navegador.
 */
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual } from "@/lib/sesion";
import { crearPase } from "@/lib/impresion";
import { ErrorImpresor, impresorConfigurado, pdfDeUrl, urlImpresion } from "@/lib/impresor";
import { sanearNombreFichero } from "@velneo-builder/modelo";
import { PASE_GUIA } from "@/lib/guia";

export const dynamic = "force-dynamic";

const error = (mensaje: string, estado: number) => Response.json({ error: mensaje }, { status: estado, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const url = new URL(req.url);
  if ((url.searchParams.get("formato") ?? "pdf") !== "pdf") return error("Formato: pdf", 400);
  const carga = await appDeLaPeticion();
  if (!carga.ok) return error("La app no está disponible", 404);
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return error("Inicia sesión para descargar la guía", 401);
  if (!impresorConfigurado()) return error("Este servidor no tiene impresor: abre la guía e imprímela desde el navegador («Guardar como PDF»)", 503);
  const pase = crearPase(app.dir, PASE_GUIA, "", sesion);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const nombre = sanearNombreFichero(`Guía de ${app.app.nombre ?? "la app"}`) || "guia";
  try {
    const pdf = await pdfDeUrl(`${urlImpresion()}/vf-guia?_vf_impresion=${pase}`, host ? { "X-Forwarded-Host": host } : {}, 45_000);
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${url.searchParams.get("descargar") === "1" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(`${nombre}.pdf`)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return error(e instanceof ErrorImpresor ? e.message : "No se pudo hacer el PDF", 502);
  }
}
