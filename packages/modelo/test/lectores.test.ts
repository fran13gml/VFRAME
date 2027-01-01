import { extraerPatron } from "../src/index.js";
import { describe, expect, it } from "vitest";
import {
  codificarSgtin96,
  comoFichero,
  controlValido,
  decodificarEpc,
  ejecutarManejador,
  fechaGs1,
  formatoLeido,
  GS,
  interpretarGs1,
  type Anfitrion,
  type Instruccion,
  type Manejador,
} from "../src/index.js";

describe("Interpretar GS1", () => {
  it("GS1-128 en bruto con identificador y separador GS: GTIN, caducidad, lote y peso neto", () => {
    const r = interpretarGs1(`]C10109506000134352172712311` + `0ABC${GS}3103001250`)!;
    expect(r).toMatchObject({ gtin: "09506000134352", caducidad: "2027-12-31", lote: "ABC", pesoNeto: 1.25, origen: "gs1", avisos: [] });
    expect(r.ais).toEqual({ "01": "09506000134352", "17": "271231", "10": "ABC", "3103": "001250" });
  });
  it("con paréntesis, con un separador propio de la pistola y SSCC del palé", () => {
    expect(interpretarGs1("(00)384123450000000016(37)24(15)270200")).toMatchObject({ sscc: "384123450000000016", unidades: 24, consumoPreferente: "2027-02-28" });
    expect(interpretarGs1("010950600013435210L-7~1124063021S1", { separador: "~" })).toMatchObject({ lote: "L-7", fechaProduccion: "2024-06-30", serie: "S1" });
  });
  it("QR con GS1 Digital Link (Sunrise 2027): ruta y parámetros; GTIN corto a 14 cifras", () => {
    expect(interpretarGs1("https://id.gs1.org/01/9506000134352/10/AB%2F1?17=271231&3103=000500&x=1")).toMatchObject({ origen: "digitalLink", gtin: "09506000134352", lote: "AB/1", caducidad: "2027-12-31", pesoNeto: 0.5 });
    expect(interpretarGs1("https://marca.es/producto/01/09506000134352")).toMatchObject({ gtin: "09506000134352" });
    expect(interpretarGs1("https://marca.es/ofertas")).toBeNull();
  });
  it("lo que no es GS1 no se interpreta (EAN, textos que empiezan por 10…, otras simbologías)", () => {
    expect(interpretarGs1("8412345678905")).toBeNull();
    expect(interpretarGs1("10ABC")).toBeNull();
    expect(interpretarGs1("]E08412345678905")).toBeNull();
    expect(interpretarGs1("")).toBeNull();
  });
  it("avisos: dígito de control y lote demasiado largo (pistola sin separador)", () => {
    expect(interpretarGs1("]C10109506000134353")!.avisos[0]).toMatch(/dígito de control/);
    expect(interpretarGs1("]C10109506000134352101234567890123456789012345")!.avisos[0]).toMatch(/falta el separador GS/);
  });
  it("fechas GS1: siglo y día 00 = último del mes", () => {
    const hoy = new Date("2026-12-16T00:00:00Z");
    expect(fechaGs1("280229", hoy)).toBe("2028-02-29");
    expect(fechaGs1("270200", hoy)).toBe("2027-02-28");
    expect(fechaGs1("991231", hoy)).toBe("1999-12-31");
    expect(fechaGs1("271331", hoy)).toBeNull();
    expect(controlValido("8412345678905")).toBe(true);
  });
});

describe("Decodificar EPC", () => {
  it("SGTIN-96 (ejemplo del EPC Tag Data Standard)", () => {
    expect(decodificarEpc("3074257BF7194E4000001A85")).toMatchObject({ esquema: "sgtin-96", filtro: 3, gtin: "80614141123458", serie: "6789", uri: "urn:epc:id:sgtin:0614141.812345.6789" });
    expect(codificarSgtin96({ prefijoEmpresa: "0614141", referencia: "812345", serie: 6789, filtro: 3 })).toBe("3074257BF7194E4000001A85");
  });
  it("ida y vuelta con prefijos de distinto largo; minúsculas y espacios", () => {
    for (const [pref, ref] of [["841234567", "0123"], ["841234", "0123456"], ["841234567890", "0"]] as const) {
      const epc = codificarSgtin96({ prefijoEmpresa: pref, referencia: ref, serie: 274877906943 });
      const d = decodificarEpc(epc.toLowerCase().replace(/(.{4})/g, "$1 "))!;
      expect(d.prefijoEmpresa).toBe(pref);
      expect(d.serie).toBe("274877906943");
      expect(controlValido(d.gtin!)).toBe(true);
    }
  });
  it("SSCC-96, GIAI-96; lo que no es EPC conocido", () => {
    // SSCC-96: cabecera 0x31, filtro 2, partición 5 (empresa de 7 cifras), empresa 0614141, referencia 1234567890.
    let v = 0x31n;
    v = (v << 3n) | 2n;
    v = (v << 3n) | 5n;
    v = (v << 24n) | 614141n;
    v = (v << 34n) | 1234567890n;
    v <<= 24n;
    expect(decodificarEpc(v.toString(16).padStart(24, "0"))).toMatchObject({ esquema: "sscc-96", sscc: "106141412345678908", uri: "urn:epc:id:sscc:0614141.1234567890" });
    let g = 0x34n;
    g = (g << 3n) | 0n;
    g = (g << 3n) | 5n;
    g = (g << 24n) | 614141n;
    g = (g << 58n) | 12345n;
    expect(decodificarEpc(g.toString(16).padStart(24, "0"))).toMatchObject({ esquema: "giai-96", giai: "061414112345" });
    expect(decodificarEpc("E2801160600002054CC2096F")).toBeNull(); // TID, no EPC
    expect(decodificarEpc("3074")).toBeNull();
  });
});

describe("formatos y ficheros", () => {
  it("nombres del lector nativo y de ZXing a Velella", () => {
    expect(formatoLeido("qr_code")).toBe("qr");
    expect(formatoLeido("EAN13")).toBe("ean13");
    expect(formatoLeido("DataBarExp")).toBe("databarExpandido");
    expect(formatoLeido("otro")).toBe("otro");
  });
  it("comoFichero: objeto o data URL; lo demás no", () => {
    expect(comoFichero("data:image/png;base64,AAAA")).toMatchObject({ tipo: "image/png", tamano: 3 });
    expect(comoFichero({ nombre: "a.pdf", datos: "data:application/pdf;base64,QUJD" })).toMatchObject({ nombre: "a.pdf", tipo: "application/pdf" });
    expect(comoFichero({ datos: "https://x" })).toBeNull();
    expect(comoFichero(7)).toBeNull();
  });
});

// ---------------------------------------------------------------- intérprete

function anfitrion() {
  const log: string[] = [];
  const a: Anfitrion = {
    mensaje: async (t) => void log.push(`mensaje: ${t}`),
    notificar: (t) => void log.push(`notificar: ${t}`),
    preguntar: async () => true,
    cargando: async (_t, f) => f(),
    control: () => {},
    soloLectura: () => {},
    refrescar: async () => {},
    navegar: () => {},
    volver: () => {},
    abrirUrl: () => {},
    copiar: async () => {},
    esperar: async () => {},
    ejecutarProceso: async () => ({ valor: null, variables: {} }),
    setSesion: async () => {},
    cerrarSesion: async () => {},
  };
  return { a, log };
}
async function correr(instrucciones: Instruccion[], variables: Manejador["variables"], h = anfitrion()) {
  const r = await ejecutarManejador("M", null, { manejadores: { M: { lenguaje: "velneo", variables, instrucciones } }, variablesPagina: {}, valores: { usuario: { rol: "admin" } }, anfitrion: h.a });
  return { ...r, log: h.log };
}

describe("comandos de lectores en el intérprete", () => {
  it("Escanear: uno (con su formato), ráfaga (lista), separador de la pistola, cancelar", async () => {
    const h = anfitrion();
    const specs: unknown[] = [];
    const respuestas = [[{ texto: "0109506000134352~10L1", formato: "teclado" }], [{ texto: "A", formato: "qr" }, { texto: "B", formato: "qr" }], null];
    h.a.escanear = async (spec) => {
      specs.push(spec);
      return respuestas.shift() as never;
    };
    const r = await correr(
      [
        { cmd: "escanear", origen: "teclado", separadorGs: "~", variable: "C", tipo: "T", siOk: [{ cmd: "interpretarGs1", texto: "C", variable: "G", siOk: [{ cmd: "mensaje", texto: "jsonGet(G, 'lote') + ' ' + T" }] }] },
        { cmd: "escanear", modo: "rafaga", formatos: [{ formato: "qr" }], variable: "L", siOk: [{ cmd: "mensaje", texto: "listCount(L)" }] },
        { cmd: "escanear", variable: "C", siCancela: [{ cmd: "mensaje", texto: "'cancelado'" }] },
      ],
      { C: { tipo: "texto" }, T: { tipo: "texto" }, G: { tipo: "objeto" }, L: { tipo: "lista" } },
      h,
    );
    expect(r.log).toEqual(["mensaje: L1 teclado", "mensaje: 2", "mensaje: cancelado"]);
    expect(specs[1]).toMatchObject({ modo: "rafaga", formatos: ["qr"], sinRepetidos: true, origen: "cualquiera" });
  });
  it("Inventario RFID + Decodificar EPC de cada etiqueta", async () => {
    const h = anfitrion();
    h.a.inventarioRfid = async () => ["3074257BF7194E4000001A85", "E2801160600002054CC2096F"];
    const r = await correr(
      [
        {
          cmd: "inventarioRfid",
          variable: "L",
          siOk: [
            {
              cmd: "paraCada",
              lista: "L",
              variable: "E",
              cuerpo: [{ cmd: "decodificarEpc", epc: "E", variable: "D", siOk: [{ cmd: "mensaje", texto: "jsonGet(D, 'gtin')" }], siNo: [{ cmd: "mensaje", texto: "'desconocido ' + E" }] }],
            },
          ],
        },
      ],
      { L: { tipo: "lista" }, E: { tipo: "texto" }, D: { tipo: "objeto" } },
      h,
    );
    expect(r.log).toEqual(["mensaje: 80614141123458", "mensaje: desconocido E2801160600002054CC2096F"]);
  });
  it("Elegir ficheros, Guardar fichero en campo (clave y fichero al servidor), errores a «Si falla»", async () => {
    const h = anfitrion();
    const f = { nombre: "a.jpg", tipo: "image/jpeg", tamano: 3, datos: "data:image/jpeg;base64,QUJD" };
    h.a.elegirFicheros = async () => [f];
    const enviados: unknown[] = [];
    h.a.guardarFichero = async (_p, v) => void enviados.push(v);
    const r = await correr(
      [
        { cmd: "elegirFicheros", variable: "F", siOk: [{ cmd: "guardarFichero", tabla: "ART_M", clave: "7", campo: "IMG", fichero: "F", siOk: [{ cmd: "mensaje", texto: "'guardado'" }] }] },
        { cmd: "guardarFichero", tabla: "ART_M", clave: "7", campo: "IMG", fichero: "'no es fichero'", siError: [{ cmd: "mensaje", texto: "error.mensaje" }] },
      ],
      { F: { tipo: "objeto" } },
      h,
    );
    expect(enviados).toEqual([{ clave: 7, fichero: f }]);
    expect(r.log).toEqual(["mensaje: guardado", expect.stringMatching(/no es un fichero/)]);
  });
});


describe("cuarta parte: informe, localizador, NFC y OCR en el intérprete", () => {
  it("extraerPatron: primer grupo, todo lo que encaja, sin patrón o patrón roto", () => {
    expect(extraerPatron("LOTE L4821 CAD 12/2027", "L([0-9]{4})")).toBe("4821");
    expect(extraerPatron("lote l4821", "L[0-9]{4}")).toBe("l4821");
    expect(extraerPatron("abc", "")).toBe("abc");
    expect(extraerPatron("abc", "(")).toBeNull();
    expect(extraerPatron("abc", "\\d+")).toBeNull();
  });
  it("Imprimir informe: argumentos calculados, nombre, acción; error a «Si falla»", async () => {
    const h = anfitrion();
    const vistos: string[] = [];
    const pdf = { nombre: "x.pdf", tipo: "application/pdf", tamano: 4, datos: "data:application/pdf;base64,JVBERi0=" };
    let n = 0;
    h.a.informe = async (_p, args) => {
      if (n++) throw new Error("sin PDF");
      vistos.push(JSON.stringify(args));
      return pdf;
    };
    h.a.verPdf = async (f) => void vistos.push(`ver ${f.nombre}`);
    const r = await correr(
      [
        { cmd: "imprimirInforme", proceso: "P", argumentos: { NUM: "3 + 4" }, nombre: "'Pedido 7/2026'", variable: "F", siOk: [{ cmd: "mensaje", texto: "jsonGet(F, 'nombre')" }] },
        { cmd: "imprimirInforme", proceso: "P", siError: [{ cmd: "mensaje", texto: "error.mensaje" }] },
      ],
      { F: { tipo: "objeto" } },
      h,
    );
    expect(vistos).toEqual(['{"NUM":7}', "ver Pedido 7-2026.pdf"]);
    expect(r.log).toEqual(["mensaje: Pedido 7-2026.pdf", "mensaje: sin PDF"]);
  });
  it("Localizador, NFC (sin Web NFC: «Si falla») y Leer texto con patrón", async () => {
    const h = anfitrion();
    h.a.localizar = async (_p, spec) => (spec.inicial === "po" ? { ID: 3, NAME: "Pollo" } : null);
    h.a.leerTexto = async () => "LOTE L4821";
    const r = await correr(
      [
        { cmd: "localizar", tabla: "ART_M", campoBusqueda: "NAME", inicial: "'po'", variable: "R", siOk: [{ cmd: "mensaje", texto: "jsonGet(R, 'NAME')" }] },
        { cmd: "leerNfc", variable: "N", siError: [{ cmd: "mensaje", texto: "error.codigo" }] },
      ],
      { R: { tipo: "objeto" }, N: { tipo: "objeto" } },
      h,
    );
    expect(r.log).toEqual(["mensaje: Pollo", "mensaje: nfc"]);
    const r2 = await correr(
      [
        { cmd: "leerTexto", patron: "L([0-9]{4})", variable: "T", siOk: [{ cmd: "mensaje", texto: "T" }] },
        { cmd: "leerTexto", patron: "CAD", variable: "T", textoCompleto: "C", siNo: [{ cmd: "mensaje", texto: "'no: ' + C" }] },
      ],
      { T: { tipo: "texto" }, C: { tipo: "texto" } },
      h,
    );
    expect(r2.log.slice(2)).toEqual(["mensaje: 4821", "mensaje: no: LOTE L4821"]);
  });
});
