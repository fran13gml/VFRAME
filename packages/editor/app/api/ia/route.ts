/**
 * Generador por intención (GENERADOR-IA.md): POST con la petición y el borrador → líneas JSON (NDJSON) con el
 * progreso y, al final, la propuesta. La clave de la IA solo vive aquí (servidor del editor). GET dice si hay IA.
 */
import { validarEstructura, ficheroDe } from "@velneo-builder/modelo";
import { almacen } from "@/lib/almacen";
import { generar, type TurnoChat } from "@/lib/ia/bucle";
import { proveedorConfigurado } from "@/lib/ia/proveedor";

export const dynamic = "force-dynamic";

/** Mismo origen que el editor: otra web abierta en el navegador no puede gastar la IA del desarrollador. */
function mismoOrigen(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return false;
  try {
    return new URL(origen).host === req.headers.get("host");
  } catch {
    return false;
  }
}

// Límite sencillo por proceso: el editor es de un desarrollador; esto frena un bucle por error.
const recientes: number[] = [];
function permitido(): boolean {
  const ahora = Date.now();
  while (recientes.length && ahora - recientes[0]! > 60_000) recientes.shift();
  if (recientes.length >= Number(process.env.VFRAME_IA_LIMITE_MINUTO ?? 20)) return false;
  recientes.push(ahora);
  return true;
}

export async function GET() {
  const p = proveedorConfigurado();
  return Response.json(p ? { disponible: true, nombre: p.nombre } : { disponible: false, motivo: "Sin IA configurada: pon ANTHROPIC_API_KEY en el .env del editor" });
}

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  const proveedor = proveedorConfigurado();
  if (!proveedor) return Response.json({ error: "Sin IA configurada: pon ANTHROPIC_API_KEY en el .env del editor" }, { status: 503 });
  if (!permitido()) return Response.json({ error: "Demasiadas peticiones a la IA en un minuto. Espera un poco" }, { status: 429 });
  let cuerpo: { appId?: unknown; app?: unknown; paginas?: unknown; paginaAbierta?: unknown; historial?: unknown; peticion?: unknown };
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
  let esquema = null;
  try {
    esquema = (await almacen(cuerpo.appId).cargar()).esquema;
  } catch {
    return Response.json({ error: "No se encuentra la app" }, { status: 404 });
  }
  const historial: TurnoChat[] = Array.isArray(cuerpo.historial)
    ? (cuerpo.historial as unknown[]).flatMap((t) => {
        const o = t as Record<string, unknown>;
        return (o.rol === "usuario" || o.rol === "asistente") && typeof o.texto === "string" ? [{ rol: o.rol, texto: o.texto.slice(0, 60_000) }] : [];
      })
    : [];
  const codificar = new TextEncoder();
  const cuerpoRespuesta = new ReadableStream<Uint8Array>({
    async start(c) {
      try {
        for await (const ev of generar({ proveedor, app: r.cargada!, esquema, ...(typeof cuerpo.paginaAbierta === "string" ? { paginaAbierta: cuerpo.paginaAbierta } : {}), historial, peticion, senal: req.signal })) {
          c.enqueue(codificar.encode(`${JSON.stringify(ev)}\n`));
        }
      } catch (e) {
        c.enqueue(codificar.encode(`${JSON.stringify({ tipo: "error", mensaje: e instanceof Error ? e.message : String(e) })}\n`));
      } finally {
        c.close();
      }
    },
  });
  return new Response(cuerpoRespuesta, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
