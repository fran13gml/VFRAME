/**
 * Motores de lectura y escritura de códigos (ZXing-C++ en WebAssembly) servidos desde la propia app: no se cargan
 * de un CDN (la app funciona en la red del cliente sin internet y la CSP solo permite 'self'). LECTORES.md §2.
 * Solo estos dos ficheros; caché larga (cambian con la versión de zxing-wasm, que va en la dirección).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { carpetaDist } from "@/lib/zxing";

export const dynamic = "force-dynamic";
const PERMITIDOS: Record<string, string> = {
  "zxing_reader.wasm": "reader/zxing_reader.wasm",
  "zxing_writer.wasm": "writer/zxing_writer.wasm",
};
const memoria = new Map<string, Uint8Array>();

export async function GET(_req: Request, { params }: { params: Promise<{ archivo: string }> }) {
  const { archivo } = await params;
  const modulo = PERMITIDOS[archivo];
  if (!modulo) return new Response("No encontrado", { status: 404 });
  let datos = memoria.get(archivo);
  if (!datos) {
    datos = new Uint8Array(await readFile(join(carpetaDist(), modulo)));
    memoria.set(archivo, datos);
  }
  return new Response(datos as BodyInit, {
    headers: { "content-type": "application/wasm", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
