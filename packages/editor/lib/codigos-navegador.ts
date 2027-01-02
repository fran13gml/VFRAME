/** Códigos de barras y QR en el navegador del editor (vista previa de los informes), con el mismo ZXing que el servidor. */
import { GENERAR_ZXING, type FormatoGenerar } from "@velneo-builder/modelo";

type Escritor = typeof import("zxing-wasm/writer");
let escritor: Promise<Escritor> | null = null;
const DOS_D = new Set(["QRCode", "DataMatrix", "PDF417", "Aztec"]);

export async function svgDeCodigoNavegador(texto: string, formato: FormatoGenerar, textoLegible: boolean): Promise<string> {
  escritor ??= import("zxing-wasm/writer")
    .then(async (m) => {
      await m.prepareZXingModule({ overrides: { locateFile: (p: string) => `/api/zxing/${p}` }, fireImmediately: true });
      return m;
    })
    .catch((e) => {
      escritor = null;
      throw e;
    });
  const z = await escritor;
  const def = GENERAR_ZXING[formato] ?? GENERAR_ZXING.qr;
  const r = await z.writeBarcode(texto, { format: def.formato as never, options: def.gs1 ? "gs1" : "", scale: 0, addHRT: textoLegible && !DOS_D.has(def.formato) });
  if (r.error || !r.svg) throw new Error(r.error || "sin imagen");
  return r.svg;
}
