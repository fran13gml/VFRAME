/**
 * Motores de lectura y escritura de códigos (ZXing-C++ en WebAssembly) servidos desde la propia app: no se cargan
 * de un CDN (la app funciona en la red del cliente sin internet y la CSP solo permite 'self'). LECTORES.md §2.
 * Solo estos dos ficheros; caché larga (cambian con la versión de zxing-wasm, que va en la dirección).
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const dynamic = "force-dynamic";
const PERMITIDOS: Record<string, string> = {
  "zxing_reader.wasm": "reader/zxing_reader.wasm",
  "zxing_writer.wasm": "writer/zxing_writer.wasm",
};
/**
 * Carpeta dist del paquete, buscando node_modules hacia arriba desde la carpeta de trabajo (como Node). No se usa
 * require.resolve: el empaquetador intentaría meter el .wasm en el servidor.
 */
let dist: string | null = null;
function carpetaDist(): string {
  if (dist) return dist;
  for (let d = process.cwd(); ; d = dirname(d)) {
    const c = join(d, "node_modules", "zxing-wasm", "dist");
    if (existsSync(c)) return (dist = c);
    if (dirname(d) === d) throw new Error("No se encuentra zxing-wasm");
  }
}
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
