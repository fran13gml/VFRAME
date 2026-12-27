/**
 * Documentos de una ficha (DISCO-VIRTUAL.md §7):
 *   POST /api/documentos/listar       JSON (pagina, nodo, camino) → documentos de la ficha
 *   POST /api/documentos/subir        cuerpo = el fichero; cabecera x-vframe-ficheros = JSON (pagina, nodo, camino, nombre)
 *   POST /api/documentos/reemplazar   ídem + clave del documento
 *   POST /api/documentos/ver          JSON (+ clave, descargar) → el fichero en streaming
 *   POST /api/documentos/eliminar     JSON (+ clave)
 * Qué documentos son de la ficha, qué se graba y dónde va el fichero: lib/documentos.ts.
 */
import { seVeEnNavegador } from "@velneo-builder/modelo";
import { cargarApp } from "@/lib/app";
import * as disco from "@/lib/disco";
import { cabecerasFichero, no, respuestaError } from "@/lib/disco-respuestas";
import { contextoDocumentos, documentoPropio, eliminarDocumento, listarDocumentos, puede, reemplazarDocumento, rutaDeDocumento, subirDocumento } from "@/lib/documentos";
import { esFallo, type OrigenFicheros } from "@/lib/ficheros-peticion";
import { limites, textoEspera } from "@/lib/limites";
import { json, leerCuerpoLimitado, origenValido } from "@/lib/origen";

export const dynamic = "force-dynamic";

const OPERACIONES = new Set(["listar", "subir", "reemplazar", "ver", "eliminar"]);
const CON_FICHERO = new Set(["subir", "reemplazar"]);
const MAX_JSON = 16 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ op: string }> }) {
  const op = (await params).op;
  if (!OPERACIONES.has(op)) return no("Operación desconocida", "valor", 404);
  if (!origenValido(req)) return no("Origen no permitido", "permiso", 403);

  let entrada: OrigenFicheros & { clave?: unknown; nombre?: unknown; descargar?: unknown };
  let bytes: Uint8Array | null = null;
  try {
    if (CON_FICHERO.has(op)) {
      const carga = cargarApp();
      const mb = carga.ok ? (carga.app.app.documentos?.maximoMB ?? 0) : 0;
      entrada = JSON.parse(decodeURIComponent(req.headers.get("x-vframe-ficheros") ?? "{}"));
      bytes = await leerCuerpoLimitado(req, mb * 1024 * 1024);
      if (bytes === null) return no(`El fichero pasa del máximo (${mb} MB)`, "tamano", 413);
      if (!bytes.length) return no("El fichero está vacío", "valor");
    } else {
      if (!(req.headers.get("content-type") ?? "").includes("application/json")) return no("Se espera JSON", "valor", 415);
      const b = await leerCuerpoLimitado(req, MAX_JSON);
      if (b === null) return no("Petición demasiado grande", "valor", 413);
      entrada = JSON.parse(new TextDecoder().decode(b) || "{}");
    }
  } catch {
    return no("Petición no válida", "valor");
  }

  try {
    const x = await contextoDocumentos(entrada);
    if (esFallo(x)) return no(x.mensaje, x.codigo, x.status);
    const permisos = { ver: puede(x, "ver"), subir: puede(x, "subir"), reemplazar: puede(x, "reemplazar"), eliminar: puede(x, "eliminar") };
    if (op !== "listar" && op !== "ver") {
      const p = limites.escrituras.intentar(`${x.app.app.id}|${x.sesion.usuario.id || `rol:${x.rol}`}`);
      if (!p.ok) return no(`Demasiadas grabaciones seguidas. Espera ${textoEspera(p.esperaSegundos)}`, "limite", 429);
    }
    if (op === "subir" || op === "reemplazar" || op === "ver") disco.purgarTemporal(x.velneo, x.sitio.documentos, x.app.app.zonaHoraria);
    switch (op) {
      case "listar": {
        const l = await listarDocumentos(x);
        return json({ ok: true, ...l, permisos, maximoMB: x.sitio.documentos.maximoMB });
      }
      case "subir": {
        if (!permisos.subir) return no("No puedes subir documentos aquí", "permiso", 403);
        const d = await subirDocumento(x, bytes!, String(entrada.nombre ?? "fichero"));
        return json({ ok: true, documento: d });
      }
      case "reemplazar": {
        if (!permisos.reemplazar) return no("No puedes reemplazar documentos aquí", "permiso", 403);
        await reemplazarDocumento(x, entrada.clave, bytes!, String(entrada.nombre ?? "fichero"));
        return json({ ok: true });
      }
      case "eliminar": {
        if (!permisos.eliminar) return no("No puedes quitar documentos aquí", "permiso", 403);
        return json({ ok: true, ...(await eliminarDocumento(x, entrada.clave)) });
      }
      case "ver": {
        if (!permisos.ver) return no("No puedes ver estos documentos", "permiso", 403);
        const r = await documentoPropio(x, entrada.clave);
        const f = await disco.bajar(x.velneo, x.sitio, rutaDeDocumento(x, r));
        return new Response(f.cuerpo, { status: 200, headers: cabecerasFichero(f, entrada.descargar !== true && seVeEnNavegador(f.tipo)) });
      }
    }
    return no("Operación desconocida", "valor", 404);
  } catch (e) {
    return respuestaError(e, op === "listar" ? "No se pudieron cargar los documentos" : op === "ver" ? "No se pudo abrir el documento" : "No se pudo guardar el documento");
  }
}
