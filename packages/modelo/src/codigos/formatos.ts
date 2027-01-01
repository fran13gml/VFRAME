/**
 * Formatos de código para leer (cámara) y generar, con su nombre en el lector nativo (BarcodeDetector) y en
 * ZXing-C++ (zxing-wasm). LECTORES.md §2.
 */
export const FORMATOS_LECTURA = ["qr", "microQr", "rmqr", "datamatrix", "pdf417", "aztec", "ean13", "ean8", "upca", "upce", "code128", "code39", "code93", "codabar", "itf", "databar", "databarExpandido", "maxicode"] as const;
export type FormatoLectura = (typeof FORMATOS_LECTURA)[number];

export const ETIQUETAS_FORMATO: Record<FormatoLectura, string> = {
  qr: "QR",
  microQr: "Micro QR",
  rmqr: "rMQR (QR rectangular)",
  datamatrix: "Data Matrix (también GS1)",
  pdf417: "PDF417 (DNI, carnés)",
  aztec: "Aztec (billetes, tarjetas de embarque)",
  ean13: "EAN-13",
  ean8: "EAN-8",
  upca: "UPC-A",
  upce: "UPC-E",
  code128: "Code 128 (también GS1-128)",
  code39: "Code 39",
  code93: "Code 93",
  codabar: "Codabar",
  itf: "ITF / ITF-14 (cajas)",
  databar: "GS1 DataBar",
  databarExpandido: "GS1 DataBar Expanded (frescos al peso)",
  maxicode: "MaxiCode (paquetería)",
};

/** Lo que lee el escáner si no se dice nada: lo habitual en almacén, comercio y logística. */
export const FORMATOS_HABITUALES: readonly FormatoLectura[] = ["qr", "datamatrix", "pdf417", "ean13", "ean8", "upca", "upce", "code128", "code39", "itf", "databar", "databarExpandido"];

/** Nombre en BarcodeDetector (null: el nativo no lo lee; se usa ZXing). */
export const NATIVO: Record<FormatoLectura, string | null> = {
  qr: "qr_code",
  microQr: null,
  rmqr: null,
  datamatrix: "data_matrix",
  pdf417: "pdf417",
  aztec: "aztec",
  ean13: "ean_13",
  ean8: "ean_8",
  upca: "upc_a",
  upce: "upc_e",
  code128: "code_128",
  code39: "code_39",
  code93: "code_93",
  codabar: "codabar",
  itf: "itf",
  databar: null,
  databarExpandido: null,
  maxicode: null,
};

/** Nombre en ZXing-C++. */
export const ZXING: Record<FormatoLectura, string> = {
  qr: "QRCode",
  microQr: "MicroQRCode",
  rmqr: "RMQRCode",
  datamatrix: "DataMatrix",
  pdf417: "PDF417",
  aztec: "Aztec",
  ean13: "EAN13",
  ean8: "EAN8",
  upca: "UPCA",
  upce: "UPCE",
  code128: "Code128",
  code39: "Code39",
  code93: "Code93",
  codabar: "Codabar",
  itf: "ITF",
  databar: "DataBar",
  databarExpandido: "DataBarExp",
  maxicode: "MaxiCode",
};

/** De lo que devuelve un lector (nativo o ZXing) al nombre de Velella. */
export function formatoLeido(nombre: string): FormatoLectura | string {
  const n = nombre.replace(/[\s_-]/g, "").toLowerCase();
  const tabla: Record<string, FormatoLectura> = {
    qrcode: "qr",
    qrcodemodel2: "qr",
    microqrcode: "microQr",
    rmqrcode: "rmqr",
    datamatrix: "datamatrix",
    pdf417: "pdf417",
    compactpdf417: "pdf417",
    aztec: "aztec",
    azteccode: "aztec",
    ean13: "ean13",
    ean8: "ean8",
    upca: "upca",
    upce: "upce",
    code128: "code128",
    code39: "code39",
    code93: "code93",
    codabar: "codabar",
    itf: "itf",
    itf14: "itf",
    databar: "databar",
    databaromni: "databar",
    databarexp: "databarExpandido",
    databarexpanded: "databarExpandido",
    databarltd: "databar",
    maxicode: "maxicode",
  };
  return tabla[n] ?? nombre;
}

/** Formatos para «Generar código» y su nombre/opciones en ZXing (los GS1 llevan la cadena con paréntesis). */
export const FORMATOS_GENERAR = ["qr", "datamatrix", "gs1Qr", "gs1Datamatrix", "gs1_128", "ean13", "ean8", "code128", "code39", "pdf417", "aztec"] as const;
export type FormatoGenerar = (typeof FORMATOS_GENERAR)[number];
export const ETIQUETAS_GENERAR: Record<FormatoGenerar, string> = {
  qr: "QR",
  datamatrix: "Data Matrix",
  gs1Qr: "QR con datos GS1",
  gs1Datamatrix: "GS1 Data Matrix",
  gs1_128: "GS1-128",
  ean13: "EAN-13",
  ean8: "EAN-8",
  code128: "Code 128",
  code39: "Code 39",
  pdf417: "PDF417",
  aztec: "Aztec",
};
export const GENERAR_ZXING: Record<FormatoGenerar, { formato: string; gs1?: boolean }> = {
  qr: { formato: "QRCode" },
  datamatrix: { formato: "DataMatrix" },
  gs1Qr: { formato: "QRCode", gs1: true },
  gs1Datamatrix: { formato: "DataMatrix", gs1: true },
  gs1_128: { formato: "Code128", gs1: true },
  ean13: { formato: "EAN13" },
  ean8: { formato: "EAN8" },
  code128: { formato: "Code128" },
  code39: { formato: "Code39" },
  pdf417: { formato: "PDF417" },
  aztec: { formato: "Aztec" },
};

/** Lo que trae «Al escanear» de la página como registro: #CODIGO y #ORIGEN (para el validador y el editor). */
export const TABLA_LECTURA = {
  id: "LECTURA",
  nombre: "Lectura de la pistola",
  indiceLista: "",
  tieneIndiceId: false,
  indices: [],
  campos: (
    [
      ["CODIGO", "Código leído"],
      ["ORIGEN", "Origen (teclado)"],
    ] as const
  ).map(([id, nombre]) => ({ id, nombre, tipo: "texto", velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado: true, punteroCompuesto: null, enlace: null })),
} as unknown as import("@velneo-builder/conector").TablaEsquema;
