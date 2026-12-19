/** «Tema con IA» (ESTILOS.md §6): POST { descripcion } → { tema }. Misma clave, límites y origen que /api/ia. */
import { proveedorConfigurado } from "@/lib/ia/proveedor";
import { temaConIA } from "@/lib/ia/tema";
import { iaPermitida, mismoOrigen } from "@/lib/ia/acceso";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  const proveedor = proveedorConfigurado();
  if (!proveedor) return Response.json({ error: "Sin IA configurada: pon ANTHROPIC_API_KEY en el .env del editor" }, { status: 503 });
  if (!iaPermitida()) return Response.json({ error: "Demasiadas peticiones a la IA en un minuto. Espera un poco" }, { status: 429 });
  let descripcion = "";
  try {
    const c = (await req.json()) as { descripcion?: unknown };
    descripcion = typeof c.descripcion === "string" ? c.descripcion.trim().slice(0, 300) : "";
  } catch {
    /* vacío */
  }
  if (!descripcion) return Response.json({ error: "Describe el tema que quieres" }, { status: 400 });
  try {
    const r = await temaConIA(proveedor, descripcion, req.signal);
    return r.ok ? Response.json({ tema: r.tema }) : Response.json({ error: r.error }, { status: 422 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Fallo de la IA" }, { status: 502 });
  }
}
