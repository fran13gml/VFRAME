/** Respuestas comunes de las rutas de ficheros (disco y documentos). */
import "server-only";
import { VelneoError } from "@velneo-builder/conector";
import { ErrorFicheros, type FicheroBajado } from "@/lib/disco";
import { codigoError, mensajeError } from "@/lib/errores";
import { json } from "@/lib/origen";

export const no = (mensaje: string, codigo: string | number, status = 400) => json({ ok: false, mensaje, codigo }, status);

/** Error → respuesta (el navegador distingue «noExiste» para la rama «Si no existe»). */
export function respuestaError(e: unknown, defecto: string): Response {
  if (e instanceof ErrorFicheros) {
    const status = { noExiste: 404, existe: 409, permiso: 403, tamano: 413, valor: 400, definicion: 503, error: 502 }[e.codigo];
    return no(e.message, e.codigo, status);
  }
  if (e instanceof VelneoError && !e.deConexion && e.status === 404) return no(mensajeError(e, defecto), "noExiste", 404);
  return no(mensajeError(e, defecto), codigoError(e) ?? "error", 502);
}

/** Cabeceras para servir un fichero bajado: nunca se interpreta como página de la app. */
export function cabecerasFichero(f: FicheroBajado, enLinea: boolean): Headers {
  const h = new Headers({
    "content-type": f.tipo,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    "content-disposition": `${enLinea ? "inline" : "attachment"}; filename="${f.nombre.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.nombre)}`,
    "x-vframe-nombre": encodeURIComponent(f.nombre),
  });
  if (f.longitud !== undefined) h.set("content-length", String(f.longitud));
  return h;
}

