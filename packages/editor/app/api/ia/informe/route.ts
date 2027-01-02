/**
 * IA de informes (INFORMES-DISENO.md §7, I3b): POST { appId, peticion, informe? } → { informe?, explicacion, avisos }.
 * Misma clave, límites (por minuto, tope diario por app y por persona), origen y registro que /api/ia. La IA solo ve
 * estructura (el informe y las tablas de Velneo), nunca datos; el registro solo cifras.
 */
import { euros, leerLimites, leerSustitucionesModelos, modeloPara } from "@velneo-builder/modelo";
import { almacenes, type EntradaRegistroIA } from "@/lib/almacenes";
import { informeConIA } from "@/lib/ia/informe";
import { proveedorConfigurado } from "@/lib/ia/proveedor";
import { iaPermitida, mismoOrigen } from "@/lib/ia/acceso";
import { gastoDeHoyApp, gastoDeHoyDe } from "@/lib/ia/gasto";
import { autorEditor } from "@/lib/autor";
import { exigirRuta } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** En la nube, permiso de editor (lib/sesion.ts). */
export const POST = (req: Request) => exigirRuta("editor", () => pedir(req));

async function pedir(req: Request) {
  if (!mismoOrigen(req)) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  const proveedor = proveedorConfigurado();
  if (!proveedor) return Response.json({ error: "Sin IA configurada: pon ANTHROPIC_API_KEY en el .env del editor" }, { status: 503 });
  if (!iaPermitida()) return Response.json({ error: "Demasiadas peticiones a la IA en un minuto. Espera un poco" }, { status: 429 });
  let cuerpo: { appId?: unknown; peticion?: unknown; informe?: unknown };
  try {
    cuerpo = (await req.json()) as typeof cuerpo;
  } catch {
    return Response.json({ error: "Petición no válida" }, { status: 400 });
  }
  const peticion = typeof cuerpo.peticion === "string" ? cuerpo.peticion.trim().slice(0, 4000) : "";
  if (!peticion || typeof cuerpo.appId !== "string") return Response.json({ error: "Falta la petición o la app" }, { status: 400 });
  const appId = cuerpo.appId;
  let def;
  try {
    def = await almacenes().app(appId).definicion.cargar();
  } catch {
    return Response.json({ error: "No se encuentra la app" }, { status: 404 });
  }
  const limites = leerLimites(process.env);
  const hoy = await gastoDeHoyApp(appId).catch(() => 0);
  if (hoy * limites.cambio >= limites.diarioEUR) return Response.json({ error: `Tope diario de la IA alcanzado en esta app: ${euros(hoy, limites.cambio)}. Sube VFRAME_IA_DIARIO_EUR o espera a mañana.` }, { status: 429 });
  const autor = autorEditor();
  const deLaPersona = await gastoDeHoyDe(autor).catch(() => 0);
  if (deLaPersona * limites.cambio >= limites.personaEUR) return Response.json({ error: `Has llegado a tu tope diario de IA (${autor}): ${euros(deLaPersona, limites.cambio)} hoy.` }, { status: 429 });

  const app = def.app as { roles?: { id: string }[]; contextos?: Record<string, unknown> };
  const modelo = process.env.VFRAME_IA_MODELO || modeloPara("pagina", leerSustitucionesModelos(process.env.VFRAME_IA_MODELOS));
  const t0 = Date.now();
  let resultado: EntradaRegistroIA["resultado"] = "error";
  try {
    const r = await informeConIA(proveedor, {
      peticion,
      actual: cuerpo.informe,
      esquema: def.esquema,
      roles: (app.roles ?? []).map((x) => x.id),
      contextos: Object.keys(app.contextos ?? {}),
      modelo,
      senal: req.signal,
    });
    resultado = r.ok ? (r.informe ? "propuesta" : "texto") : "error";
    await almacenes()
      .app(appId)
      .ia.anotar({
        cuando: new Date(t0).toISOString(),
        agente: "informe",
        modelo,
        llamadas: r.uso.llamadas ?? 0,
        entrada: r.uso.entrada,
        salida: r.uso.salida,
        cache: r.uso.cache,
        cacheEscrita: r.uso.cacheEscrita ?? 0,
        costeUSD: r.uso.sinPrecio && !r.uso.costeUSD ? null : (r.uso.costeUSD ?? 0),
        ms: Date.now() - t0,
        resultado,
      })
      .catch(() => undefined);
    if (!r.ok) return Response.json({ error: r.error }, { status: 422 });
    return Response.json({ informe: r.informe ?? null, explicacion: r.explicacion, avisos: r.avisos, intentos: r.intentos });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Fallo de la IA" }, { status: 502 });
  }
}
