/**
 * Motor de OCR (Tesseract en WebAssembly) e idiomas, servidos desde la propia app: la imagen se lee en el navegador
 * y nunca sale del equipo; no se carga nada de un CDN. Solo estos ficheros. LECTORES.md §11.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const dynamic = "force-dynamic";

/** Ruta pedida → [paquete, fichero dentro del paquete, tipo]. */
const PERMITIDOS: Record<string, [string, string, string]> = {
  "worker.min.js": ["tesseract.js", "dist/worker.min.js", "text/javascript"],
  "core/tesseract-core-lstm.wasm.js": ["tesseract.js-core", "tesseract-core-lstm.wasm.js", "text/javascript"],
  "core/tesseract-core-simd-lstm.wasm.js": ["tesseract.js-core", "tesseract-core-simd-lstm.wasm.js", "text/javascript"],
  "core/tesseract-core-relaxedsimd-lstm.wasm.js": ["tesseract.js-core", "tesseract-core-relaxedsimd-lstm.wasm.js", "text/javascript"],
  "idiomas/spa.traineddata.gz": ["@tesseract.js-data/spa", "4.0.0_best_int/spa.traineddata.gz", "application/gzip"],
  "idiomas/eng.traineddata.gz": ["@tesseract.js-data/eng", "4.0.0_best_int/eng.traineddata.gz", "application/gzip"],
};

const carpetas = new Map<string, string>();
/** Carpeta del paquete buscando node_modules hacia arriba (sin require.resolve: el empaquetador no debe meterlos). */
function carpeta(paquete: string): string {
  const ya = carpetas.get(paquete);
  if (ya) return ya;
  for (let d = process.cwd(); ; d = dirname(d)) {
    const c = join(d, "node_modules", paquete);
    if (existsSync(join(c, "package.json"))) {
      carpetas.set(paquete, c);
      return c;
    }
    if (dirname(d) === d) throw new Error(`No se encuentra ${paquete}`);
  }
}
const memoria = new Map<string, Uint8Array>();

export async function GET(_req: Request, { params }: { params: Promise<{ ruta: string[] }> }) {
  const { ruta } = await params;
  const clave = ruta.join("/");
  const def = PERMITIDOS[clave];
  if (!def) return new Response("No encontrado", { status: 404 });
  let datos = memoria.get(clave);
  if (!datos) {
    datos = new Uint8Array(await readFile(join(carpeta(def[0]), def[1])));
    memoria.set(clave, datos);
  }
  return new Response(datos as BodyInit, { headers: { "content-type": def[2], "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}
