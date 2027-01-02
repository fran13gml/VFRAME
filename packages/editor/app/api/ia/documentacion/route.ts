/**
 * IA de la documentación (D2): POST { appId, tipo: "pagina", pagina } | { appId, tipo: "guia", rol, peticion }
 * → { ayuda? | guia?, avisos }. Misma clave, límites, origen y registro que /api/ia. Solo estructura, nunca datos;
 * el registro solo cifras. Sale como borrador sin revisar.
 */
import { euros, ficheroDe, leerLimites, leerSustitucionesModelos, modeloPara, validarEstructura } from "@velneo-builder/modelo";
import { almacenes, type EntradaRegistroIA } from "@/lib/almacenes";
import { documentacionConIA } from "@/lib/ia/documentacion";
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
  let cuerpo: { appId?: unknown; tipo?: unknown; pagina?: unknown; rol?: unknown; peticion?: unknown; definicionPagina?: unknown };
  try {
    cuerpo = (await req.json()) as typeof cuerpo;
  } catch {
    return Response.json({ error: "Petición no válida" }, { status: 400 });
  }
  const peticion = typeof cuerpo.peticion === "string" ? cuerpo.peticion.trim().slice(0, 2000) : "";
  const tipo = cuerpo.tipo === "guia" ? "guia" : cuerpo.tipo === "pagina" ? "pagina" : null;
  if (!tipo || typeof cuerpo.appId !== "string") return Response.json({ error: "Falta el tipo o la app" }, { status: 400 });
  if (tipo === "pagina" && typeof cuerpo.pagina !== "string") return Response.json({ error: "Falta la página" }, { status: 400 });
  if (tipo === "guia" && (typeof cuerpo.rol !== "string" || !peticion)) return Response.json({ error: "Falta el rol o la tarea" }, { status: 400 });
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

  // La página tal como está en el editor (puede no estar guardada): es estructura, y sustituye a la guardada.
  const actual = tipo === "pagina" && cuerpo.definicionPagina && typeof cuerpo.definicionPagina === "object" && (cuerpo.definicionPagina as { id?: unknown }).id === cuerpo.pagina ? (cuerpo.definicionPagina as Record<string, unknown>) : null;
  const paginas = actual ? [...def.paginas.filter((p) => p.id !== actual.id), actual] : def.paginas;
  const cargada = validarEstructura(def.app, paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada;
  if (!cargada) return Response.json({ error: "La app tiene errores de estructura: corrígelos antes" }, { status: 422 });
  const modelo = process.env.VFRAME_IA_MODELO || modeloPara("pagina", leerSustitucionesModelos(process.env.VFRAME_IA_MODELOS));
  const t0 = Date.now();
  let resultado: EntradaRegistroIA["resultado"] = "error";
  try {
    const r = await documentacionConIA(
      proveedor,
      tipo === "pagina" ? { app: cargada, tipo, pagina: cuerpo.pagina as string, ...(peticion ? { peticion } : {}), modelo, senal: req.signal } : { app: cargada, tipo, rol: cuerpo.rol as string, peticion, modelo, senal: req.signal },
    );
    resultado = r.ok ? "propuesta" : "error";
    await almacenes()
      .app(appId)
      .ia.anotar({
        cuando: new Date(t0).toISOString(),
        agente: "documentacion",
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
    return Response.json({ ayuda: r.ayuda ?? null, guia: r.guia ?? null, avisos: r.avisos, intentos: r.intentos });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Fallo de la IA" }, { status: 502 });
  }
}
