/**
 * Generador de códigos (ZXing-C++ en WebAssembly) para la vista previa de los informes, servido desde el propio
 * editor: sin CDN. Solo el .wasm del escritor; caché larga (cambia con la versión de zxing-wasm).
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { exigirRuta } from "@/lib/sesion";

export const dynamic = "force-dynamic";
const PERMITIDOS: Record<string, string> = { "zxing_writer.wasm": "writer/zxing_writer.wasm" };

/** Carpeta dist del paquete, buscando node_modules hacia arriba (sin require.resolve: el empaquetador metería el .wasm). */
let dist: string | null = null;
function carpetaDist(): string {
  if (dist) return dist;
  for (let d = process.cwd(); ; d = dirname(d)) {
    const c = join(d, "node_modules", "zxing-wasm", "dist");
    if (existsSync(c)) return (dist = c);
    if (dirname(d) === d) throw new Error("No se encuentra zxing-wasm");
  }
}
let memoria: Uint8Array | null = null;

export const GET = (_req: Request, c: { params: Promise<{ archivo: string }> }) => exigirRuta("lectura", () => servir(c));

async function servir(c: { params: Promise<{ archivo: string }> }) {
  const { archivo } = await c.params;
  const modulo = PERMITIDOS[archivo];
  if (!modulo) return new Response("No encontrado", { status: 404 });
  memoria ??= new Uint8Array(await readFile(join(carpetaDist(), modulo)));
  return new Response(memoria as BodyInit, { headers: { "content-type": "application/wasm", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" } });
}
