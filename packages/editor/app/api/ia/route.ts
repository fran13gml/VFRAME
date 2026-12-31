/**
 * Generador por intención (GENERADOR-IA.md): POST con la petición y el borrador → líneas JSON (NDJSON) con el
 * progreso y, al final, la propuesta. La clave de la IA solo vive aquí (servidor del editor). GET dice si hay IA.
 */
import { AmbitoIA, ambitoValido, euros, ficheroDe, leerLimites, leerSustitucionesModelos, modeloPara, validarEstructura } from "@velneo-builder/modelo";
import { almacenes, type EntradaRegistroIA } from "@/lib/almacenes";
import type { UsoIA } from "@/lib/ia/proveedor";
import { generar, type TurnoChat } from "@/lib/ia/bucle";
import { proveedorConfigurado } from "@/lib/ia/proveedor";
import { iaPermitida as permitido, mismoOrigen } from "@/lib/ia/acceso";
import { gastoDeHoyApp, gastoDeHoyDe } from "@/lib/ia/gasto";
import { autorEditor } from "@/lib/autor";
import { exigirRuta } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** En la nube: mirar si hay IA pide sesión; usarla, permiso de editor (lib/sesion.ts). */
export const GET = () => exigirRuta("lectura", disponible);
export const POST = (req: Request) => exigirRuta("editor", () => pedir(req));

async function disponible() {
  const p = proveedorConfigurado();
  return Response.json(p ? { disponible: true, nombre: p.nombre } : { disponible: false, motivo: "Sin IA configurada: pon ANTHROPIC_API_KEY en el .env del editor" });
}

async function pedir(req: Request) {
  if (!mismoOrigen(req)) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  const proveedor = proveedorConfigurado();
  if (!proveedor) return Response.json({ error: "Sin IA configurada: pon ANTHROPIC_API_KEY en el .env del editor" }, { status: 503 });
  if (!permitido()) return Response.json({ error: "Demasiadas peticiones a la IA en un minuto. Espera un poco" }, { status: 429 });
  let cuerpo: { appId?: unknown; app?: unknown; paginas?: unknown; paginaAbierta?: unknown; ambito?: unknown; modo?: unknown; historial?: unknown; peticion?: unknown };
  try {
    cuerpo = await req.json();
  } catch {
    return Response.json({ error: "Petición no válida" }, { status: 400 });
  }
  const peticion = typeof cuerpo.peticion === "string" ? cuerpo.peticion.trim().slice(0, 4000) : "";
  if (!peticion || typeof cuerpo.appId !== "string" || !Array.isArray(cuerpo.paginas)) return Response.json({ error: "Falta la petición o la app" }, { status: 400 });
  const r = validarEstructura(
    cuerpo.app,
    (cuerpo.paginas as Record<string, unknown>[]).map((p) => ({ fichero: ficheroDe(p), datos: p })),
  );
  if (!r.cargada) return Response.json({ error: "El borrador tiene la estructura rota: arréglalo antes de pedir nada a la IA" }, { status: 400 });
  // Ámbito (IA-EN-CONTEXTO): lo que no se entienda o no exista en el borrador se rechaza (nunca se ensancha solo).
  let ambito: AmbitoIA | undefined;
  if (cuerpo.ambito !== undefined) {
    const a = AmbitoIA.safeParse(cuerpo.ambito);
    if (!a.success || !ambitoValido(r.cargada, a.data)) return Response.json({ error: "El ámbito de la petición no existe en la app (¿se ha borrado la página o el manejador?)" }, { status: 400 });
    ambito = a.data;
  }
  let esquema = null;
  try {
    esquema = (await almacenes().app(cuerpo.appId).definicion.cargar()).esquema;
  } catch {
    return Response.json({ error: "No se encuentra la app" }, { status: 404 });
  }
  const historial: TurnoChat[] = Array.isArray(cuerpo.historial)
    ? (cuerpo.historial as unknown[]).flatMap((t) => {
        const o = t as Record<string, unknown>;
        return (o.rol === "usuario" || o.rol === "asistente") && typeof o.texto === "string" ? [{ rol: o.rol, texto: o.texto.slice(0, 60_000) }] : [];
      })
    : [];
  const limites = leerLimites(process.env);
  // Tope diario por app (registro): antes de gastar nada.
  const hoy = await gastoDeHoyApp(cuerpo.appId).catch(() => 0);
  if (hoy * limites.cambio >= limites.diarioEUR)
    return Response.json({ error: `Tope diario de la IA alcanzado en esta app: ${euros(hoy, limites.cambio)} (tope ${euros(limites.diarioEUR / limites.cambio, limites.cambio)}). Sube VFRAME_IA_DIARIO_EUR o espera a mañana.` }, { status: 429 });
  // Presupuesto por persona y día, sumando todas sus apps (EQUIPO-Y-NEGOCIO E2).
  const autor = autorEditor();
  const deLaPersona = await gastoDeHoyDe(autor).catch(() => 0);
  if (deLaPersona * limites.cambio >= limites.personaEUR)
    return Response.json({ error: `Has llegado a tu tope diario de IA (${autor}): ${euros(deLaPersona, limites.cambio)} hoy (tope ${euros(limites.personaEUR / limites.cambio, limites.cambio)}). Sube VFRAME_IA_PERSONA_EUR o espera a mañana.` }, { status: 429 });
  // Explicar es barato: modelo pequeño (IA-EN-CONTEXTO §2).
  const explicar = cuerpo.modo === "explicar";
  const modelo = process.env.VFRAME_IA_MODELO || modeloPara(explicar ? "pequena" : "pagina", leerSustitucionesModelos(process.env.VFRAME_IA_MODELOS));
  const appId = cuerpo.appId;
  const codificar = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(c) {
      const uso: UsoIA = { entrada: 0, salida: 0, cache: 0, cacheEscrita: 0, llamadas: 0, costeUSD: 0 };
      const t0 = Date.now();
      const parada = { tope: false };
      let resultado: EntradaRegistroIA["resultado"] = "error";
      let errores: number | undefined;
      try {
        for await (const ev of generar({ proveedor, app: r.cargada!, esquema, ...(typeof cuerpo.paginaAbierta === "string" ? { paginaAbierta: cuerpo.paginaAbierta } : {}), ...(ambito ? { ambito } : {}), explicar, historial, peticion, senal: req.signal, uso, limites, modelo, parada })) {
          if (ev.tipo === "propuesta") ((resultado = "propuesta"), (errores = ev.propuesta.problemas.filter((p) => p.nivel === "error").length));
          else if (ev.tipo === "plan" || ev.tipo === "preguntas" || ev.tipo === "texto" || ev.tipo === "error" || ev.tipo === "formula") resultado = ev.tipo;
          c.enqueue(codificar.encode(`${JSON.stringify(ev)}\n`));
        }
      } catch (e) {
        c.enqueue(codificar.encode(`${JSON.stringify({ tipo: "error", mensaje: e instanceof Error ? e.message : String(e) })}\n`));
      } finally {
        const ms = Date.now() - t0;
        if (parada.tope) resultado = "tope";
        else if (req.signal.aborted) resultado = "cancelada";
        // Registro (sin la petición ni datos): modelo, tokens, coste, tiempo y resultado.
        await almacenes().app(appId).ia.anotar({
          cuando: new Date(t0).toISOString(),
          agente: "generador",
          // Solo el tipo de ámbito: ni la página ni el manejador (son estructura, pero no hacen falta para medir).
          ...(ambito ? { ambito: ambito.tipo } : {}),
          ...(explicar ? { modo: "explicar" } : {}),
          modelo,
          llamadas: uso.llamadas ?? 0,
          entrada: uso.entrada,
          salida: uso.salida,
          cache: uso.cache,
          cacheEscrita: uso.cacheEscrita ?? 0,
          costeUSD: uso.sinPrecio && !uso.costeUSD ? null : (uso.costeUSD ?? 0),
          ms,
          resultado,
          ...(errores !== undefined ? { errores } : {}),
        }).catch(() => undefined);
        // Para medir lo que gasta la IA: una línea por petición en la consola del editor (sin la petición ni datos).
        console.log(`[vframe] IA ${modelo}: ${uso.llamadas} llamadas, entrada ${uso.entrada} (+${uso.cache} de caché leída, +${uso.cacheEscrita} escrita), salida ${uso.salida}, ${euros(uso.costeUSD, limites.cambio)}, ${(ms / 1000).toFixed(1)} s`);
        try {
          c.enqueue(codificar.encode(`${JSON.stringify({ tipo: "uso", uso, ms })}\n`));
        } catch {
          /* el navegador ya cortó */
        }
        c.close();
      }
    },
  });
  return new Response(cuerpoRespuesta, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
