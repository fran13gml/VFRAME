/**
 * Interpretar códigos GS1 (LECTORES.md §3): GS1-128, GS1 DataMatrix, GS1 QR y QR con GS1 Digital Link (Sunrise 2027).
 * De la cadena de elementos (AI + dato) saca GTIN, lote, caducidad, peso… en un objeto con nombres en español.
 *
 * Entradas que acepta:
 *   - cadena «en bruto» con el separador GS (ASCII 29) entre campos variables, con o sin identificador de
 *     simbología delante (]C1 GS1-128, ]d2 DataMatrix, ]Q3 QR, ]e0 DataBar, ]J1 DotCode);
 *   - texto legible con paréntesis: (01)09506000134352(17)271231(10)ABC;
 *   - dirección GS1 Digital Link: https://dominio/01/09506000134352/10/ABC?17=271231
 *   - un separador propio (p. ej. «~» o «|» que pone la pistola en lugar del GS).
 */

export const GS = "\u001d";

interface DefAI {
  /** Longitud fija del dato (sin el AI) o máxima si es variable. */
  largo: number;
  fijo: boolean;
  nombre?: string;
  tipo?: "fecha" | "medida" | "numero" | "texto" | "clave";
  /** Medidas: unidad. */
  unidad?: string;
}

const fijo = (largo: number, nombre?: string, tipo: DefAI["tipo"] = "texto"): DefAI => ({ largo, fijo: true, ...(nombre ? { nombre } : {}), tipo });
const variable = (largo: number, nombre?: string, tipo: DefAI["tipo"] = "texto"): DefAI => ({ largo, fijo: false, ...(nombre ? { nombre } : {}), tipo });

/** AI de 2 y 3 cifras más usados (GS1 General Specifications). Los de 4 cifras (medidas, 7xxx, 8xxx) abajo. */
const AIS: Record<string, DefAI> = {
  "00": fijo(18, "sscc", "clave"),
  "01": fijo(14, "gtin", "clave"),
  "02": fijo(14, "gtinContenido", "clave"),
  "10": variable(20, "lote"),
  "11": fijo(6, "fechaProduccion", "fecha"),
  "12": fijo(6, "fechaPago", "fecha"),
  "13": fijo(6, "fechaEnvasado", "fecha"),
  "15": fijo(6, "consumoPreferente", "fecha"),
  "16": fijo(6, "fechaVenta", "fecha"),
  "17": fijo(6, "caducidad", "fecha"),
  "20": fijo(2, "variante"),
  "21": variable(20, "serie"),
  "22": variable(20, "consumidor"),
  "235": variable(28, "serieTerceros"),
  "240": variable(30, "idAdicional"),
  "241": variable(30, "referenciaCliente"),
  "242": variable(6, "pedidoVariable"),
  "243": variable(20, "componente"),
  "250": variable(30, "serieSecundaria"),
  "251": variable(30, "referenciaOrigen"),
  "253": variable(30, "gdti"),
  "254": variable(20, "extensionGln"),
  "255": variable(25, "gcn"),
  "30": variable(8, "cantidad", "numero"),
  "37": variable(8, "unidades", "numero"),
  "400": variable(30, "pedido"),
  "401": variable(30, "ginc"),
  "402": fijo(17, "gsin"),
  "403": variable(30, "ruta"),
  "410": fijo(13, "glnEnviarA", "clave"),
  "411": fijo(13, "glnFacturarA", "clave"),
  "412": fijo(13, "glnProveedor", "clave"),
  "413": fijo(13, "glnDestinoFinal", "clave"),
  "414": fijo(13, "gln", "clave"),
  "415": fijo(13, "glnFacturador", "clave"),
  "416": fijo(13, "glnProduccion", "clave"),
  "417": fijo(13, "glnParte", "clave"),
  "420": variable(20, "codigoPostalEnvio"),
  "421": variable(12, "codigoPostalEnvioPais"),
  "422": fijo(3, "paisOrigen"),
  "423": variable(15, "paisProcesado"),
  "424": fijo(3, "paisProcesado"),
  "425": variable(15, "paisDespiece"),
  "426": fijo(3, "paisCompleto"),
  "427": variable(3, "regionOrigen"),
};

/** Medidas (31nn–36nn): 4 cifras; la última es el número de decimales. */
const MEDIDAS: Record<string, { nombre: string; unidad: string }> = {
  "310": { nombre: "pesoNeto", unidad: "kg" },
  "311": { nombre: "longitud", unidad: "m" },
  "312": { nombre: "anchura", unidad: "m" },
  "313": { nombre: "altura", unidad: "m" },
  "314": { nombre: "superficie", unidad: "m2" },
  "315": { nombre: "volumenNeto", unidad: "l" },
  "316": { nombre: "volumenNetoM3", unidad: "m3" },
  "330": { nombre: "pesoBruto", unidad: "kg" },
  "331": { nombre: "longitudLogistica", unidad: "m" },
  "332": { nombre: "anchuraLogistica", unidad: "m" },
  "333": { nombre: "alturaLogistica", unidad: "m" },
  "334": { nombre: "superficieLogistica", unidad: "m2" },
  "335": { nombre: "volumenBruto", unidad: "l" },
  "336": { nombre: "volumenBrutoM3", unidad: "m3" },
};

/** AI de 4 cifras con longitud y nombre (los de medida se calculan). */
const AIS4: Record<string, DefAI> = {
  "7001": fijo(13, "nsn"),
  "7002": variable(30, "canal"),
  "7003": fijo(10, "caducidadHora"),
  "7004": variable(4, "maduracion"),
  "7005": variable(12, "zonaCaptura"),
  "7006": fijo(6, "primerCongelado", "fecha"),
  "7007": variable(12, "fechaCaptura"),
  "7008": variable(3, "especieAcuicola"),
  "7009": variable(10, "artePesca"),
  "7010": variable(2, "metodoProduccion"),
  "7011": variable(10, "fechaRevision"),
  "7020": variable(20, "lotePreparacion"),
  "7021": variable(20, "estadoFuncional"),
  "7022": variable(20, "estadoRevision"),
  "7023": variable(30, "giaiConjunto"),
  "7240": variable(20, "protocolo"),
  "8001": fijo(14, "dimensionesRollo"),
  "8002": variable(20, "cmtNo"),
  "8003": variable(30, "grai", "clave"),
  "8004": variable(30, "giai", "clave"),
  "8005": fijo(6, "precioUnidad"),
  "8006": fijo(18, "itip"),
  "8007": variable(34, "iban"),
  "8008": variable(12, "fechaHoraProduccion"),
  "8009": variable(50, "sensor"),
  "8010": variable(30, "cpid"),
  "8011": variable(12, "cpidSerie"),
  "8012": variable(20, "versionSoftware"),
  "8013": variable(25, "gmn"),
  "8017": fijo(18, "gsrnProveedor"),
  "8018": fijo(18, "gsrn"),
  "8019": variable(10, "srin"),
  "8020": variable(25, "referenciaPago"),
  "8026": fijo(18, "itipContenido"),
  "8110": variable(70, "cuponNA"),
  "8111": fijo(4, "puntosFidelidad"),
  "8112": variable(70, "cuponPapel"),
  "8200": variable(70, "urlProducto"),
};

/** Definición de un AI y cuántas cifras ocupa, a partir del principio del texto. */
function aiDe(t: string): { ai: string; def: DefAI } | null {
  const a2 = t.slice(0, 2);
  const a3 = t.slice(0, 3);
  const a4 = t.slice(0, 4);
  if (!/^\d{2}/.test(t)) return null;
  // Medidas 31nn-36nn y 39nn (importes)
  if (/^3[1-6]\d\d/.test(a4)) {
    const m = MEDIDAS[a3];
    return { ai: a4, def: { largo: 6, fijo: true, tipo: "medida", ...(m ? { nombre: m.nombre, unidad: m.unidad } : {}) } };
  }
  if (/^39[0-3]\d/.test(a4)) {
    const nombre = { "390": "importe", "391": "importeDivisa", "392": "precio", "393": "precioDivisa" }[a3]!;
    return { ai: a4, def: { largo: a3 === "391" || a3 === "393" ? 18 : 15, fijo: false, nombre, tipo: "medida" } };
  }
  if (/^3[2-6]\d\d/.test(a4)) return { ai: a4, def: { largo: 6, fijo: true, tipo: "medida" } };
  if (/^(7\d|8\d)/.test(a2) && AIS4[a4]) return { ai: a4, def: AIS4[a4] };
  if (/^703\d/.test(a4)) return { ai: a4, def: variable(30, `procesador${a4.slice(3)}`) };
  if (/^9\d/.test(a2)) return { ai: a2, def: variable(90, `interno${a2}`) };
  if (AIS[a3] && a3.length === 3) return { ai: a3, def: AIS[a3] };
  if (AIS[a2]) return { ai: a2, def: AIS[a2] };
  return null;
}

/** Dígito de control GS1 (módulo 10) de las cifras sin el último. */
export function digitoControl(cifras: string): number {
  let suma = 0;
  for (let k = 0; k < cifras.length; k++) {
    const d = Number(cifras[cifras.length - 1 - k]);
    suma += k % 2 === 0 ? d * 3 : d;
  }
  return (10 - (suma % 10)) % 10;
}
export const controlValido = (codigo: string) => /^\d+$/.test(codigo) && digitoControl(codigo.slice(0, -1)) === Number(codigo.slice(-1));

/** AAMMDD → AAAA-MM-DD (siglo según GS1: −49…+50 años del actual; día 00 = último del mes). */
export function fechaGs1(v: string, hoy = new Date()): string | null {
  if (!/^\d{6}$/.test(v)) return null;
  const aa = Number(v.slice(0, 2));
  const mm = Number(v.slice(2, 4));
  let dd = Number(v.slice(4, 6));
  if (mm < 1 || mm > 12) return null;
  const actual = hoy.getUTCFullYear();
  const siglo = Math.floor(actual / 100) * 100;
  let anio = siglo + aa;
  const dif = aa - (actual % 100);
  if (dif >= 51) anio -= 100;
  else if (dif <= -50) anio += 100;
  const ultimo = new Date(Date.UTC(anio, mm, 0)).getUTCDate();
  if (dd === 0) dd = ultimo;
  if (dd > ultimo) return null;
  return `${anio}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export interface ResultadoGs1 {
  /** Cada AI con su dato tal cual: { "01": "…", "10": "…" }. */
  ais: Record<string, string>;
  origen: "gs1" | "digitalLink";
  /** Avisos (dígito de control mal, fecha imposible…): el resto se interpreta igual. */
  avisos: string[];
  gtin?: string;
  lote?: string;
  serie?: string;
  sscc?: string;
  caducidad?: string;
  consumoPreferente?: string;
  fechaProduccion?: string;
  fechaEnvasado?: string;
  pesoNeto?: number;
  pesoBruto?: number;
  cantidad?: number;
  unidades?: number;
  [nombre: string]: unknown;
}

/** Pone en el resultado el campo con nombre, ya convertido (fechas ISO, medidas con decimales, números). */
function poner(r: ResultadoGs1, ai: string, dato: string, def: DefAI) {
  r.ais[ai] = dato;
  if (def.tipo === "clave" && /^\d+$/.test(dato) && ["00", "01", "02", "410", "411", "412", "413", "414", "415", "416", "417"].includes(ai) && !controlValido(dato)) {
    r.avisos.push(`El dígito de control de (${ai}) ${dato} no es correcto`);
  }
  let valor: unknown = dato;
  if (def.tipo === "fecha") {
    valor = fechaGs1(dato);
    if (valor === null) r.avisos.push(`Fecha no válida en (${ai}): ${dato}`);
  } else if (def.tipo === "medida") {
    const dec = Number(ai[3]);
    valor = Number(dato) / 10 ** dec;
  } else if (def.tipo === "numero") valor = Number(dato);
  const nombre = def.nombre ?? `ai${ai}`;
  if (valor !== null && !(nombre in r)) r[nombre] = valor;
}

/** Interpreta un código GS1. null si no lo es (texto normal, URL que no es Digital Link…). */
export function interpretarGs1(entrada: string, opciones: { separador?: string } = {}): ResultadoGs1 | null {
  let t = String(entrada ?? "").trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return digitalLink(t);
  if (opciones.separador) t = t.split(opciones.separador).join(GS);
  // Identificador de simbología: ]C1 (GS1-128), ]d2 (DataMatrix), ]Q3 (QR), ]e0 (DataBar), ]J1 (DotCode).
  const sim = /^\](C1|d2|Q3|e0|J1)/.exec(t);
  if (sim) t = t.slice(3);
  else if (/^\][A-Za-z]\d/.test(t)) return null; // otra simbología: no es GS1
  if (t.startsWith(GS)) t = t.slice(1);
  if (t.startsWith("(")) return conParentesis(t);
  const r: ResultadoGs1 = { ais: {}, origen: "gs1", avisos: [] };
  let i = 0;
  while (i < t.length) {
    if (t[i] === GS) {
      i++;
      continue;
    }
    const a = aiDe(t.slice(i));
    if (!a) {
      // Con identificador GS1 lo leído vale; el resto se avisa. Sin él, no se puede saber si es GS1.
      if (!sim || !Object.keys(r.ais).length) return null;
      r.avisos.push(`AI desconocido en «${t.slice(i, i + 4)}…»: no se ha interpretado lo que sigue`);
      break;
    }
    i += a.ai.length;
    let dato: string;
    if (a.def.fijo) {
      dato = t.slice(i, i + a.def.largo);
      if (dato.length < a.def.largo || dato.includes(GS)) return null;
      i += a.def.largo;
    } else {
      const fin = t.indexOf(GS, i);
      dato = t.slice(i, fin < 0 ? t.length : fin);
      if (dato.length > a.def.largo) {
        // Sin separador y demasiado largo: casi siempre es que la pistola no envía el GS.
        // Lo que sigue no se puede separar con seguridad: se guarda el campo recortado y se para.
        r.avisos.push(`(${a.ai}) es más largo de lo permitido: ¿falta el separador GS? Configura la pistola o indica el separador`);
        poner(r, a.ai, dato.slice(0, a.def.largo), a.def);
        break;
      }
      i += dato.length;
    }
    if (!dato) return null;
    poner(r, a.ai, dato, a.def);
  }
  // Sin identificador ni separador, un código que empiece por «10…» o «21…» podría ser cualquier cosa: solo se da por
  // GS1 si lleva una clave (SSCC, GTIN, GLN, GRAI, GIAI).
  if (!sim && !t.includes(GS) && !["00", "01", "02", "414", "8003", "8004"].some((k) => k in r.ais)) return null;
  return r;
}

function conParentesis(t: string): ResultadoGs1 | null {
  const r: ResultadoGs1 = { ais: {}, origen: "gs1", avisos: [] };
  const re = /\((\d{2,4})\)([^(]*)/g;
  let m: RegExpExecArray | null;
  let usado = 0;
  while ((m = re.exec(t))) {
    usado += m[0].length;
    const a = aiDe(m[1]! + "0".repeat(6));
    if (!a || a.ai !== m[1]) {
      r.avisos.push(`AI desconocido (${m[1]})`);
      r.ais[m[1]!] = m[2]!;
      continue;
    }
    poner(r, a.ai, m[2]!.trim(), a.def);
  }
  if (usado !== t.length || !Object.keys(r.ais).length) return null;
  return r;
}

/** Nombres cortos antiguos de Digital Link (gtin, lot, ser, exp…). */
const CORTOS: Record<string, string> = { gtin: "01", lot: "10", ser: "21", exp: "17", sscc: "00", gln: "414", cpv: "22" };

function digitalLink(url: string): ResultadoGs1 | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const partes = u.pathname.split("/").filter(Boolean).map((x) => decodeURIComponent(x));
  // La clave primaria (01, 00, 414, 8003, 8004…) puede ir tras un prefijo de ruta: se busca.
  let k = partes.findIndex((p, n) => n < partes.length - 1 && /^(01|00|414|8003|8004|gtin|sscc)$/.test(p) && (aiDe(CORTOS[p] ?? p) !== null));
  if (k < 0) return null;
  const r: ResultadoGs1 = { ais: {}, origen: "digitalLink", avisos: [] };
  for (; k + 1 < partes.length; k += 2) {
    const ai = CORTOS[partes[k]!] ?? partes[k]!;
    const a = aiDe(ai + "000000");
    if (!a || a.ai !== ai) return null;
    let dato = partes[k + 1]!;
    // En Digital Link el GTIN puede ir con 8, 12 o 13 cifras: se lleva a 14.
    if (ai === "01" && /^\d{8,13}$/.test(dato)) dato = dato.padStart(14, "0");
    poner(r, ai, dato, a.def);
  }
  for (const [k2, v] of u.searchParams) {
    const ai = CORTOS[k2] ?? k2;
    const a = /^\d{2,4}$/.test(ai) ? aiDe(ai + "000000") : null;
    if (a && a.ai === ai) poner(r, ai, v, a.def);
  }
  return Object.keys(r.ais).length ? r : null;
}
