/**
 * Capturas de pantalla de la documentación (D3, DOCUMENTACION-DISENO.md §4). Las hace el propio lienzo con sus datos
 * de muestra; aquí solo se comprueba lo que llega (tipo, tamaño, firma del fichero) y se guarda en
 * recursos/capturas/. Nunca se capturan datos reales: el lienzo pinta el borrador con datos inventados del esquema.
 */
import { almacenes } from "./almacenes";

export const MAXIMO_CAPTURA = 2 * 1024 * 1024;
const ID = /^[a-z][a-zA-Z0-9_]*$/;
const RE_DATOS = /^data:image\/(webp|png);base64,([A-Za-z0-9+/]+={0,2})$/;

/** ¿Es de verdad un WebP o un PNG? (la cabecera data: la pone el navegador; lo que manda es la firma). */
export function tipoDeImagen(b: Buffer): "webp" | "png" | null {
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  return null;
}

/** Nombre fijo por página (y componente resaltado): capturar otra vez la misma pantalla la sustituye. */
export function rutaCaptura(pagina: string, nodo: string | null, tipo: "webp" | "png"): string {
  return `capturas/${pagina}${nodo ? `-${nodo}` : ""}.${tipo}`;
}

export async function guardarCaptura(appId: string, pagina: string, nodo: string | null, datos: string): Promise<{ ok: true; ruta: string } | { ok: false; error: string }> {
  if (!ID.test(pagina) || (nodo !== null && !ID.test(nodo))) return { ok: false, error: "Página o componente no válidos" };
  if (typeof datos !== "string" || datos.length > MAXIMO_CAPTURA * 1.4 + 64) return { ok: false, error: "La captura pasa de 2 MB: prueba con una pantalla más estrecha" };
  const m = RE_DATOS.exec(datos);
  if (!m) return { ok: false, error: "La captura no es una imagen WebP o PNG" };
  const b = Buffer.from(m[2]!, "base64");
  if (b.length > MAXIMO_CAPTURA) return { ok: false, error: "La captura pasa de 2 MB: prueba con una pantalla más estrecha" };
  const tipo = tipoDeImagen(b);
  if (!tipo || tipo !== m[1]) return { ok: false, error: "La captura no es una imagen WebP o PNG" };
  const ruta = rutaCaptura(pagina, nodo, tipo);
  await almacenes().app(appId).recursos.guardar(ruta, b);
  return { ok: true, ruta };
}

/** Las capturas ya hechas (para elegir la de cada paso de una guía). */
export async function listarCapturas(appId: string): Promise<string[]> {
  return (await almacenes().app(appId).recursos.listar()).map((x) => x.ruta).filter((r) => /^capturas\/[A-Za-z0-9_-]+\.(webp|png)$/.test(r)).sort();
}
