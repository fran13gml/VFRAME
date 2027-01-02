/** I4b: gráficos (ámbito del grupo, otra fuente, orden y «Otros»), tablas cruzadas y subinformes. */
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { completarDocumentos, construirDocumento, htmlPaginas, Informe, medirEstimado, opcionGrafico, paginar, pivotar, svgDeGrafico, TablaCruzada, validarInformes, type DatosInforme, type EspecGrafico } from "../src/index.js";

const campo = (id: string, tipo: string) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 40, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null });
const esquema = {
  tablas: [
    { id: "VTA_M", nombre: "Ventas", tieneIndiceId: true, indices: [], campos: [campo("ID", "numero"), campo("FAM", "texto"), campo("MES", "numero"), campo("IMP", "numero"), campo("CLT", "numero")] },
    { id: "CLT_M", nombre: "Clientes", tieneIndiceId: true, indices: [], campos: [campo("ID", "numero"), campo("NAME", "texto")] },
  ],
  tablasEstaticas: [],
  procesos: [],
  busquedas: [],
} as unknown as EsquemaLock;
const ventas = [
  { ID: 1, FAM: "A", MES: 1, IMP: 10, CLT: 1 },
  { ID: 2, FAM: "A", MES: 2, IMP: 20, CLT: 1 },
  { ID: 3, FAM: "B", MES: 1, IMP: 5, CLT: 2 },
  { ID: 4, FAM: "B", MES: 1, IMP: 7, CLT: 2 },
  { ID: 5, FAM: "C", MES: 3, IMP: 100, CLT: 1 },
];
const graf = (extra: Record<string, unknown> = {}) => ({ tipo: "grafico", id: "g", x: 0, y: 0, ancho: 80, alto: 50, categoria: "#FAM", series: [{ nombre: "Importe", valor: "#IMP" }], ...extra });

describe("gráficos", () => {
  it("en el resumen, todas las filas; en el pie de un grupo, las del grupo; orden por valor y «Otros»", () => {
    const inf = Informe.parse({
      nombre: "x",
      datos: { v: { tipo: "lista", tabla: "VTA_M" } },
      recorre: "v",
      grupos: [{ id: "cl", por: "#CLT", pie: { alto: 50, elementos: [graf()] } }],
      bandas: { resumen: { alto: 50, elementos: [graf({ orden: "valorDesc", maximo: 1, etiquetas: true })] } },
    });
    const doc = construirDocumento(inf, { v: { filas: ventas } });
    const espec = (b: number) => (doc.instancias[b]!.elementos[0] as { espec: EspecGrafico }).espec;
    const pies = doc.instancias.map((b, i) => [b.clase, i] as const).filter(([c]) => c === "pieGrupo").map(([, i]) => espec(i));
    expect(pies[0]).toMatchObject({ categorias: ["A", "C"], series: [{ valores: [30, 100] }] }); // cliente 1
    expect(pies[1]).toMatchObject({ categorias: ["B"], series: [{ valores: [12] }] }); // cliente 2
    const res = espec(doc.instancias.length - 1);
    expect(res.categorias).toEqual(["C", "Otros"]);
    expect(res.series[0]).toMatchObject({ valores: [100, 42], textos: ["100,00", "42,00"] });
  });

  it("de otra fuente, con cuenta; la opción de ECharts lleva barras, líneas o tarta y el SVG sale con el ECharts que se pase", async () => {
    const inf = Informe.parse({ nombre: "x", datos: { v: { tipo: "lista", tabla: "VTA_M" } }, bandas: { titulo: { alto: 50, elementos: [graf({ fuente: "v", grafico: "tarta", series: [{ nombre: "Ventas", calculo: "cuenta" }] })] } } });
    const doc = construirDocumento(inf, { v: { filas: ventas } });
    const e = doc.instancias[0]!.elementos[0] as { espec: EspecGrafico; src: string | null };
    expect(e.espec.series[0]!.valores).toEqual([2, 2, 1]);
    expect(opcionGrafico(e.espec).series[0].type).toBe("pie");
    expect(opcionGrafico({ ...e.espec, grafico: "lineas" }).series[0].type).toBe("line");
    const bh = opcionGrafico({ ...e.espec, grafico: "barrasHorizontales" });
    expect(bh.yAxis.type).toBe("category");
    expect(bh.xAxis.axisLabel.formatter(1234.5)).toBe("1.234,5");
    // Un ECharts de mentira: recibe el tamaño en píxeles (80 × 50 mm a 96 ppp).
    const visto: unknown[] = [];
    const falso = { init: (_d: unknown, _t: unknown, o: { width: number; height: number }) => (visto.push(o), { setOption: (x: unknown) => visto.push(x), renderToSVGString: () => "<svg>ok</svg>", dispose: () => undefined }) };
    expect(svgDeGrafico(falso, e.espec)).toBe("<svg>ok</svg>");
    expect(visto[0]).toMatchObject({ width: 302, height: 189, ssr: true, renderer: "svg" });
    await completarDocumentos([doc], { grafico: async (x) => svgDeGrafico(falso, x) });
    expect(e.src).toMatch(/^data:image\/svg\+xml;base64,/);
    const html = htmlPaginas(paginar(doc, medirEstimado).paginas, doc.pagina);
    expect(html).toContain('alt="Gráfico"');
  });

  it("el validador: fuente, series sin valor y gráfico en el detalle", () => {
    const p = validarInformes({ x: { nombre: "x", datos: { v: { tipo: "lista", tabla: "VTA_M" } }, recorre: "v", bandas: { detalle: [{ alto: 50, elementos: [graf({ series: [{ nombre: "s", calculo: "suma" }] }), { ...graf({ fuente: "nada" }), id: "h" }] }] } } }, esquema, []);
    expect(p.map((x) => x.mensaje)).toEqual(expect.arrayContaining(["«suma» necesita el valor que se acumula", "La fuente nada no existe en «datos»", "En el detalle, el gráfico solo ve su fila: ponlo en la cabecera o el pie de un grupo, en el título o en el resumen"]));
  });
});

describe("tablas cruzadas", () => {
  it("pivotar: celdas, totales por fila, columna y general; columnas ordenadas y con tope", () => {
    const cz = TablaCruzada.parse({ id: "c", filas: "#FAM", columnas: "#MES", valor: "#IMP", maxColumnas: 2 });
    const ev = (t: string, r: Record<string, unknown>) => r[t.slice(1)] as never;
    const pv = pivotar(cz, ventas, ev);
    expect(pv.columnas.map((c) => c.etiqueta)).toEqual(["1", "2"]);
    expect(pv.cortadas).toBe(1);
    expect(pv.filas).toEqual([
      { etiqueta: "A", celdas: [10, 20], total: 30 },
      { etiqueta: "B", celdas: [12, null], total: 12 },
      { etiqueta: "C", celdas: [null, null], total: 100 },
    ]);
    expect(pv.totalesColumna).toEqual([22, 20]);
    expect(pv.total).toBe(142);
    // La media total es la media de todo, no la de las celdas.
    const media = pivotar(TablaCruzada.parse({ id: "c", filas: "#FAM", columnas: "#MES", valor: "#IMP", calculo: "media" }), ventas, ev);
    expect(media.total).toBeCloseTo(142 / 5);
  });

  it("se pinta debajo del resumen con su cabecera, las filas, la columna Total y la fila de totales en negrita", () => {
    const inf = Informe.parse({ nombre: "x", datos: { v: { tipo: "lista", tabla: "VTA_M" } }, recorre: "v", bandas: { resumen: { alto: 5, elementos: [], cruzadas: [{ id: "c", titulo: "Por familia y mes", tituloFilas: "Familia", filas: "#FAM", columnas: "#MES", valor: "#IMP" }] } } });
    const doc = construirDocumento(inf, { v: { filas: ventas } });
    const r = paginar(doc, medirEstimado);
    const textos = r.paginas[0]!.elementos.filter((e) => e.tipo === "texto").map((e) => (e.tipo === "texto" ? e.texto : ""));
    expect(textos).toEqual(["Por familia y mes", "Familia", "1", "2", "3", "Total", "A", "10,00", "20,00", "", "30,00", "B", "12,00", "", "", "12,00", "C", "", "", "100,00", "100,00", "Total", "22,00", "20,00", "100,00", "142,00"]);
    const totalFila = r.paginas[0]!.elementos.filter((e) => e.tipo === "texto").at(-1)!;
    expect(totalFila.estilo.negrita).toBe(true);
  });
});

describe("subinformes", () => {
  const informes = {
    clientes: { nombre: "Clientes", datos: { c: { tipo: "lista", tabla: "CLT_M" } }, recorre: "c", bandas: { detalle: [{ alto: 6, elementos: [{ tipo: "texto", id: "n", x: 0, y: 0, ancho: 60, alto: 6, valor: "#NAME" }], subinformes: [{ id: "s", informe: "ventasDe", sangria: 10, parametros: { cliente: "#ID" } }] }] } },
    ventasDe: { nombre: "Ventas de un cliente", parametros: { cliente: { tipo: "numero", obligatorio: true } }, datos: { v: { tipo: "lista", tabla: "VTA_M", filtros: [{ campo: "CLT", op: "eq", valor: "param.cliente" }] } }, recorre: "v", tabla: { columnas: [{ titulo: "Venta", valor: "#ID" }, { titulo: "Importe", valor: "#IMP", total: "suma", formato: { tipo: "numero", decimales: 2 } }] } },
  };
  const clientes = [{ ID: 1, NAME: "Ana" }, { ID: 2, NAME: "Luis" }];

  it("primero pide lo que falta (pendientes); con los datos, pinta las bandas del otro informe con la sangría", () => {
    const principal = Informe.parse(informes.clientes);
    const sub = Informe.parse(informes.ventasDe);
    const vacio = construirDocumento(principal, { c: { filas: clientes } }, { subinformes: () => undefined });
    expect(vacio.pendientes).toEqual([{ informe: "ventasDe", parametros: { cliente: 1 } }, { informe: "ventasDe", parametros: { cliente: 2 } }]);
    const datos = (p: Record<string, unknown>): DatosInforme => ({ v: { filas: ventas.filter((x) => x.CLT === p.cliente) } });
    const doc = construirDocumento(principal, { c: { filas: clientes } }, { subinformes: (id, p) => (id === "ventasDe" ? { informe: sub, datos: datos(p) } : null) });
    expect(doc.pendientes).toBeUndefined();
    const r = paginar(doc, medirEstimado);
    const textos = r.paginas[0]!.elementos.filter((e) => e.tipo === "texto");
    expect(textos.map((e) => (e.tipo === "texto" ? e.texto : ""))).toEqual(["Ana", "Venta", "Importe", "1", "10,00", "2", "20,00", "5", "100,00", "Total", "130,00", "Luis", "Venta", "Importe", "3", "5,00", "4", "7,00", "Total", "12,00"]);
    expect(textos[1]!.x).toBe(12 + 10); // margen + sangría
  });

  it("niveles, bucles y parámetros: el validador y el motor", () => {
    const p = validarInformes({ ...informes, malo: { nombre: "m", bandas: { titulo: { alto: 5, elementos: [], subinformes: [{ id: "a", informe: "malo" }, { id: "b", informe: "nada" }, { id: "c", informe: "ventasDe", parametros: { otro: "1" } }] } } }, uno: { nombre: "u", bandas: { titulo: { alto: 5, elementos: [], subinformes: [{ id: "a", informe: "dos" }] } } }, dos: { nombre: "d", bandas: { titulo: { alto: 5, elementos: [], subinformes: [{ id: "a", informe: "uno" }] } } } }, esquema, []);
    const m = p.map((x) => x.mensaje);
    expect(m).toEqual(expect.arrayContaining(["Un informe no puede contenerse a sí mismo", "El informe nada no existe", "El informe ventasDe no tiene el parámetro otro", "Falta el parámetro obligatorio cliente del informe ventasDe", "El informe dos contiene (directa o indirectamente) a este: sería un bucle"]));
    expect(validarInformes(informes, esquema, [])).toEqual([]);
    // El motor corta en el tercer nivel aunque no haya bucle.
    const hondo = Informe.parse({ nombre: "h", bandas: { titulo: { alto: 5, elementos: [], subinformes: [{ id: "a", informe: "h2" }] } } });
    const doc = construirDocumento(hondo, {}, { subinformes: (id) => ({ informe: Informe.parse({ nombre: id, bandas: { titulo: { alto: 5, elementos: [], subinformes: [{ id: "a", informe: id + "x" }] } } }), datos: {} }) });
    expect(doc.avisos.join(" ")).toMatch(/pasa de 2 niveles/);
  });
});
