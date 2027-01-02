/**
 * Un informe de la app como fichero (INFORMES-DISENO.md §5.4):
 *   GET /api/vf-informe/<id>?<parámetros>&formato=pdf|xlsx|csv[&descargar=1]
 * Sesión y rol como en la página. Excel y CSV salen del documento lógico aquí mismo. El PDF lo hace el impresor:
 * abre la página del informe con un pase de un solo uso (la misma consulta, la misma sesión) y la imprime; sin
 * impresor configurado, 503 (el informe se imprime desde el navegador).
 */
import { csvDeTabla, informesDeApp, rolPermitido, sanearNombreFichero, tablaDeDocumento, xlsxDeTabla } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual } from "@/lib/sesion";
import { documentosDeInforme, type ConsultaInforme } from "@/lib/informes";
import { informeDelUsuario } from "@/lib/informes-personalizar";
import { consultaDe, crearPase } from "@/lib/impresion";
import { ErrorImpresor, impresorConfigurado, pdfDeUrl, urlImpresion } from "@/lib/impresor";
import { usarPlazoDeInforme } from "@/lib/velneo";

export const dynamic = "force-dynamic";

const TIPOS = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
} as const;

const error = (mensaje: string, estado: number) => Response.json({ error: mensaje }, { status: estado, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  usarPlazoDeInforme();
  const { id } = await params;
  const url = new URL(req.url);
  const formato = url.searchParams.get("formato") ?? "pdf";
  if (!(formato in TIPOS)) return error("Formato: pdf, xlsx o csv", 400);
  const carga = await appDeLaPeticion();
  if (!carga.ok) return error("La app no está disponible", 404);
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return error("Inicia sesión para ver este informe", 401);
  const informe = informesDeApp(app.app)[id];
  if (!informe) return error("El informe no existe", 404);
  if (!rolPermitido(informe.roles, sesion.usuario.rol)) return error("No tienes permiso para ver este informe", 403);
  // Excel y CSV con la versión del usuario, como en pantalla (el PDF la aplica en la página que abre el impresor).
  const delUsuario = informeDelUsuario(app, id, informe, sesion).informe;

  const sp: ConsultaInforme = {};
  for (const k of new Set(url.searchParams.keys())) {
    const v = url.searchParams.getAll(k);
    sp[k] = v.length > 1 ? v : v[0];
  }
  const nombre = sanearNombreFichero(informe.nombre) || id;
  const disposicion = (ext: string) => `${url.searchParams.get("descargar") === "1" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(`${nombre}.${ext}`)}`;
  const cabeceras = (ext: keyof typeof TIPOS) => ({ "Content-Type": TIPOS[ext], "Content-Disposition": disposicion(ext), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });

  if (formato === "pdf") {
    if (!impresorConfigurado()) return error("Este servidor no tiene impresor: abre el informe e imprímelo desde el navegador («Guardar como PDF»)", 503);
    const consulta = consultaDe(sp);
    const pase = crearPase(app.dir, id, consulta, sesion);
    const destino = `${urlImpresion()}/vf-informe/${encodeURIComponent(id)}?${consulta ? `${consulta}&` : ""}_vf_impresion=${pase}`;
    // En el agente, la app se elige por el nombre con el que llega la petición: el impresor lo repite.
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    try {
      const pdf = await pdfDeUrl(destino, host ? { "X-Forwarded-Host": host } : {}, (Number(process.env.VFRAME_PLAZO_INFORME_MS) || 60_000) + 15_000);
      return new Response(Buffer.from(pdf), { headers: cabeceras("pdf") });
    } catch (e) {
      return error(e instanceof ErrorImpresor ? e.message : "No se pudo hacer el PDF", 502);
    }
  }

  const r = await documentosDeInforme(app, delUsuario, sesion, sp);
  if (!r.ok) return error(r.error ?? `Faltan parámetros o no valen: ${[...r.parametros.faltan, ...Object.keys(r.parametros.errores)].join(", ")}`, 400);
  const tabla = tablaDeDocumento(r.documentos);
  if (formato === "csv") return new Response(csvDeTabla(tabla), { headers: cabeceras("csv") });
  return new Response(Buffer.from(xlsxDeTabla(tabla, informe.nombre)), { headers: cabeceras("xlsx") });
}
