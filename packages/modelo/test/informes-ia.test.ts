/** IA de informes (lo puro) y asistentes de ficha y documento. */
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { construirDocumento, contextoInformeIA, datosDeMuestra, documentoDeTablas, fichaDeTabla, juzgarInforme, lineasPosibles, medirEstimado, paginar, sistemaInformes, validarInformes } from "../src/index.js";

const campo = (id: string, nombre: string, tipo: string, extra: Record<string, unknown> = {}) => ({ id, nombre, tipo, velneo: { tipo: 0, longitud: 40, decimales: tipo === "numero" ? 2 : 0 }, calculado: false, punteroCompuesto: null, enlace: null, ...extra });
const esquema = {
  tablas: [
    { id: "PED_M", nombre: "Pedidos", tieneIndiceId: true, plurales: [{ id: "LINEAS", tabla: "LIN_M", nombre: "Líneas" }], indices: [], campos: [campo("ID", "Número", "numero"), campo("FCH", "Fecha", "fecha"), campo("CLT", "Cliente", "numero", { enlace: { tipo: "maestro", tabla: "CLT_M" } }), campo("OBS", "Observaciones", "texto"), campo("TOT", "Total", "numero")] },
    { id: "LIN_M", nombre: "Líneas de pedido", tieneIndiceId: true, indices: [], campos: [campo("ID", "Línea", "numero"), campo("PED", "Pedido", "numero", { enlace: { tipo: "maestro", tabla: "PED_M" } }), campo("ART", "Artículo", "texto"), campo("CANT", "Cantidad", "numero"), campo("IMP", "Importe", "numero")] },
    { id: "CLT_M", nombre: "Clientes", tieneIndiceId: true, indices: [], campos: [campo("ID", "Código", "numero"), campo("NAME", "Nombre", "texto"), campo("POB", "Población", "texto")] },
  ],
  tablasEstaticas: [],
  procesos: [{ id: "FWK_DATOS_EMPRESA", variables: [] }],
  busquedas: [],
} as unknown as EsquemaLock;
const [PED, LIN, CLT] = esquema.tablas as unknown as [EsquemaLock["tablas"][number], EsquemaLock["tablas"][number], EsquemaLock["tablas"][number]];

describe("IA de informes: sistema, contexto y juez", () => {
  it("el sistema describe cada pieza con la forma de su esquema y cabe en la caché", () => {
    const s = sistemaInformes();
    for (const x of ["proponer_informe", "elemento texto:", "banda.listas[]:", "columna de tabla:", "PARÉNTESIS", "«Página X de Y»"]) expect(s).toContain(x);
    expect(s.length).toBeLessThan(16_000);
  });

  it("el contexto lleva la estructura de las tablas del informe, las de la petición y sus maestros; nunca datos", () => {
    const c = contextoInformeIA(esquema, "quiero un albarán de pedidos", { nombre: "x", datos: { l: { tipo: "lista", tabla: "LIN_M" } } });
    expect(c).toContain("LIN_M «Líneas de pedido»");
    expect(c).toContain("PED_M «Pedidos»");
    expect(c).toContain("CLT_M «Clientes»"); // maestro de PED_M
    expect(c).toContain("CANT:numero");
    expect(contextoInformeIA(null, "x", null)).toMatch(/Sin esquema/);
  });

  it("el juez: formato, campos que no existen (error) y solapes (aviso, no impide)", () => {
    const malo = juzgarInforme({ nombre: "x", datos: { f: { tipo: "lista", tabla: "PED_M" } }, recorre: "f", bandas: { detalle: [{ alto: 5, elementos: [{ tipo: "texto", id: "a", x: 0, y: 0, ancho: 20, alto: 5, valor: "#NOPE" }] }] } }, esquema, []);
    expect(malo.ok).toBe(false);
    if (!malo.ok) expect(malo.errores[0]).toMatch(/PED_M\.NOPE no existe/);
    expect(juzgarInforme({ nombre: 1 }, esquema, []).ok).toBe(false);
    const bueno = juzgarInforme({ nombre: "x", datos: { f: { tipo: "lista", tabla: "PED_M" } }, recorre: "f", bandas: { detalle: [{ alto: 5, elementos: [{ tipo: "texto", id: "a", x: 0, y: 0, ancho: 20, alto: 5, valor: "#ID" }, { tipo: "texto", id: "b", x: 5, y: 0, ancho: 20, alto: 5, valor: "#FCH" }] }] } }, esquema, []);
    expect(bueno.ok).toBe(true);
    if (bueno.ok) expect(bueno.avisos.join()).toMatch(/se solapan/);
  });
});

describe("asistentes de ficha y documento", () => {
  it("ficha: válida, con el maestro por su nombre y, si se pide, una por página", () => {
    const f = fichaDeTabla(PED, esquema, { unaPorPagina: true });
    expect(validarInformes({ f }, esquema, []).filter((p) => p.nivel === "error")).toEqual([]);
    const textos = JSON.stringify(f.bandas.detalle);
    expect(textos).toContain("#CLT.NAME");
    expect(f.bandas.detalle![0]!.saltoDespues).toBe(true);
    const { paginas } = paginar(construirDocumento(f, datosDeMuestra(f, esquema, 3)), medirEstimado);
    expect(paginas).toHaveLength(3);
  });

  it("documento: líneas posibles, válido, datos de la cabecera (y su maestro) arriba, totales, y un lote saca uno por valor", () => {
    expect(lineasPosibles(PED, esquema).map((t) => t.id)).toEqual(["LIN_M"]);
    expect(lineasPosibles(CLT, esquema).map((t) => t.id)).toEqual(["PED_M"]);
    const d = documentoDeTablas(PED, LIN, esquema);
    expect(d.nombre).toBe("Pedido");
    expect(validarInformes({ d }, esquema, []).filter((p) => p.nivel === "error")).toEqual([]);
    expect(d.datos.lineas).toMatchObject({ filtros: [{ campo: "PED", op: "eq", valor: "param.id" }] });
    expect(d.tabla!.columnas.map((c) => c.valor)).not.toContain("#PED");
    const doc = construirDocumento(d, { cabecera: { registro: { ID: 7, FCH: "2026-03-01", "CLT.NAME": "Ana López", OBS: "Urgente", TOT: 50 } }, lineas: { filas: [{ ID: 1, ART: "Tornillo", CANT: 10, IMP: 20 }, { ID: 2, ART: "Tuerca", CANT: 5, IMP: 30 }] } }, { parametros: { id: 7 } });
    expect(doc.avisos).toEqual([]);
    const titulo = doc.instancias[0]!.elementos.filter((e) => e.tipo === "texto").map((e) => (e as { texto: string }).texto);
    expect(titulo).toEqual(expect.arrayContaining(["PEDIDO", "Nº 7", "Fecha: 01/03/2026", "Ana López", "Urgente"]));
    expect(doc.instancias.at(-1)!.elementos.some((e) => e.tipo === "texto" && (e as { texto: string }).texto === "50,00")).toBe(true);
    expect(() => documentoDeTablas(PED, CLT, esquema)).toThrow(/no tiene un puntero/);
  });
});
