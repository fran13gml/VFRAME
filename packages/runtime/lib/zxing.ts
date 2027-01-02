/**
 * ZXing-C++ (WebAssembly) en el servidor: la carpeta de los .wasm (para servirlos al navegador) y el generador de
 * códigos de los informes (INFORMES-DISENO.md §16). En Node el .wasm se lee del disco y se le pasa al módulo: si no,
 * intentaría descargarlo (y el servidor no sale a internet).
 */
import "server-only";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { GENERAR_ZXING, type FormatoGenerar } from "@velneo-builder/modelo";

/**
 * Carpeta dist del paquete, buscando node_modules hacia arriba desde la carpeta de trabajo (como Node). No se usa
 * require.resolve: el empaquetador intentaría meter el .wasm en el servidor.
 */
let dist: string | null = null;
export function carpetaDist(): string {
  if (dist) return dist;
  for (let d = process.cwd(); ; d = dirname(d)) {
    const c = join(d, "node_modules", "zxing-wasm", "dist");
    if (existsSync(c)) return (dist = c);
    if (dirname(d) === d) throw new Error("No se encuentra zxing-wasm");
  }
}

type Escritor = typeof import("zxing-wasm/writer");
let escritor: Promise<Escritor> | null = null;
function cargar(): Promise<Escritor> {
  escritor ??= (async () => {
    const m = await import("zxing-wasm/writer");
    const bin = await readFile(join(carpetaDist(), "writer", "zxing_writer.wasm"));
    await m.prepareZXingModule({ overrides: { wasmBinary: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer }, fireImmediately: true });
    return m;
  })().catch((e) => {
    escritor = null;
    throw e;
  });
  return escritor;
}

/** Códigos 2D: el texto legible no aplica. */
const DOS_D = new Set(["QRCode", "DataMatrix", "PDF417", "Aztec"]);

/** SVG de un código (lanza con el motivo si el valor no vale para el formato). Tope de 4.000 caracteres. */
export async function svgDeCodigo(texto: string, formato: FormatoGenerar, textoLegible: boolean): Promise<string> {
  if (texto.length > 4000) throw new Error("demasiado largo (más de 4.000 caracteres)");
  const z = await cargar();
  const def = GENERAR_ZXING[formato] ?? GENERAR_ZXING.qr;
  const r = await z.writeBarcode(texto, { format: def.formato as never, options: def.gs1 ? "gs1" : "", scale: 0, addHRT: textoLegible && !DOS_D.has(def.formato) });
  if (r.error || !r.svg) throw new Error(r.error || "sin imagen");
  return r.svg;
}
