/**
 * Decodificar EPC de etiquetas RFID UHF (GS1 EPC Tag Data Standard): SGTIN-96, SSCC-96, SGLN-96, GRAI-96 y GIAI-96.
 * Entra el EPC en hexadecimal (24 cifras para 96 bits), como lo da la PDA; sale el identificador GS1 (GTIN + serie,
 * SSCC…), su URI pura (urn:epc:id:…) y el filtro. Así una lectura RFID se busca en Velneo como un código de barras.
 */
import { digitoControl } from "./gs1.js";

export interface EpcDecodificado {
  esquema: "sgtin-96" | "sscc-96" | "sgln-96" | "grai-96" | "giai-96";
  /** urn:epc:id:… (identidad pura, sin filtro). */
  uri: string;
  filtro: number;
  prefijoEmpresa: string;
  gtin?: string;
  serie?: string;
  sscc?: string;
  gln?: string;
  extension?: string;
  grai?: string;
  giai?: string;
  /** El EPC tal cual (hexadecimal en mayúsculas). */
  epc: string;
}

/** Tabla de particiones: bits y cifras del prefijo de empresa y de la segunda parte, por valor de partición 0…6. */
type Particion = readonly (readonly [number, number, number, number])[];
const P_SGTIN: Particion = [
  [40, 12, 4, 1],
  [37, 11, 7, 2],
  [34, 10, 10, 3],
  [30, 9, 14, 4],
  [27, 8, 17, 5],
  [24, 7, 20, 6],
  [20, 6, 24, 7],
];
const P_SSCC: Particion = [
  [40, 12, 18, 5],
  [37, 11, 21, 6],
  [34, 10, 24, 7],
  [30, 9, 28, 8],
  [27, 8, 31, 9],
  [24, 7, 34, 10],
  [20, 6, 38, 11],
];
const P_SGLN: Particion = [
  [40, 12, 1, 0],
  [37, 11, 4, 1],
  [34, 10, 7, 2],
  [30, 9, 11, 3],
  [27, 8, 14, 4],
  [24, 7, 17, 5],
  [20, 6, 21, 6],
];
const P_GRAI: Particion = P_SGLN;
const P_GIAI: Particion = [
  [40, 12, 42, 13],
  [37, 11, 45, 14],
  [34, 10, 48, 15],
  [30, 9, 52, 16],
  [27, 8, 55, 17],
  [24, 7, 58, 18],
  [20, 6, 62, 19],
];

const CABECERAS: Record<number, EpcDecodificado["esquema"]> = { 0x30: "sgtin-96", 0x31: "sscc-96", 0x32: "sgln-96", 0x33: "grai-96", 0x34: "giai-96" };

/** null si no es un EPC de 96 bits de esos esquemas (otros: TID, EPC propios del cliente…). */
export function decodificarEpc(entrada: string): EpcDecodificado | null {
  const hex = String(entrada ?? "").replace(/^urn:epc:raw:96\.x/i, "").replace(/[\s:-]/g, "").toUpperCase();
  if (!/^[0-9A-F]{24}$/.test(hex)) return null;
  const bits = BigInt(`0x${hex}`);
  let pos = 96;
  const leer = (n: number) => {
    pos -= n;
    return (bits >> BigInt(pos)) & ((1n << BigInt(n)) - 1n);
  };
  const esquema = CABECERAS[Number(leer(8))];
  if (!esquema) return null;
  const filtro = Number(leer(3));
  const particion = Number(leer(3));
  if (particion > 6) return null;
  const tabla = { "sgtin-96": P_SGTIN, "sscc-96": P_SSCC, "sgln-96": P_SGLN, "grai-96": P_GRAI, "giai-96": P_GIAI }[esquema];
  const [bEmp, dEmp, bSeg, dSeg] = tabla[particion]!;
  const empresaN = leer(bEmp);
  const segundaN = leer(bSeg);
  const empresa = empresaN.toString().padStart(dEmp, "0");
  if (empresa.length > dEmp) return null;
  // GIAI: la referencia de activo es un número sin ceros a la izquierda.
  const segunda = esquema === "giai-96" ? segundaN.toString() : segundaN.toString().padStart(dSeg, "0");
  if (esquema !== "giai-96" && segunda.length > dSeg) return null;
  const base = { esquema, filtro, prefijoEmpresa: empresa, epc: hex } as const;
  switch (esquema) {
    case "sgtin-96": {
      const serie = leer(38).toString();
      // GTIN-14 = indicador (primera cifra de la referencia) + empresa + resto + control.
      const sin = segunda[0]! + empresa + segunda.slice(1);
      return { ...base, gtin: sin + digitoControl(sin), serie, uri: `urn:epc:id:sgtin:${empresa}.${segunda}.${serie}` };
    }
    case "sscc-96": {
      const sin = segunda[0]! + empresa + segunda.slice(1);
      return { ...base, sscc: sin + digitoControl(sin), uri: `urn:epc:id:sscc:${empresa}.${segunda}` };
    }
    case "sgln-96": {
      const extension = leer(41).toString();
      const sin = empresa + segunda;
      return { ...base, gln: sin + digitoControl(sin), extension, uri: `urn:epc:id:sgln:${empresa}.${segunda}.${extension}` };
    }
    case "grai-96": {
      const serie = leer(38).toString();
      const sin = empresa + segunda;
      return { ...base, grai: `0${sin}${digitoControl(sin)}${serie}`, serie, uri: `urn:epc:id:grai:${empresa}.${segunda}.${serie}` };
    }
    case "giai-96":
      return { ...base, giai: empresa + segunda, uri: `urn:epc:id:giai:${empresa}.${segunda}` };
  }
}

/** Codifica un SGTIN-96 (para pruebas y para quien escriba etiquetas desde un proceso). */
export function codificarSgtin96(o: { prefijoEmpresa: string; referencia: string; serie: string | number; filtro?: number }): string {
  const particion = P_SGTIN.findIndex(([, d]) => d === o.prefijoEmpresa.length);
  if (particion < 0) throw new Error("Prefijo de empresa de 6 a 12 cifras");
  const [bEmp, , bSeg, dSeg] = P_SGTIN[particion]!;
  if (o.referencia.length !== dSeg) throw new Error(`La referencia tiene que tener ${dSeg} cifras (indicador incluido)`);
  let v = 0x30n;
  v = (v << 3n) | BigInt(o.filtro ?? 1);
  v = (v << 3n) | BigInt(particion);
  v = (v << BigInt(bEmp)) | BigInt(o.prefijoEmpresa);
  v = (v << BigInt(bSeg)) | BigInt(o.referencia);
  v = (v << 38n) | BigInt(o.serie);
  return v.toString(16).toUpperCase().padStart(24, "0");
}
