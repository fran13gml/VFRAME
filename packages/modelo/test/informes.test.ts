/** Informes: formato, tabla, motor (grupos, totales, corridos), paginador (crecer, saltos, repetir, suma y sigue), HTML y validador. */
import { describe, expect, it } from "vitest";
import {
  construirDocumento,
  documentoHtmlInforme,
  formatearValor,
  Informe,
  informeDeTabla,
  datosDeMuestra,
  camposDeInforme,
  maquetarBanda,
  medirEstimado,
  paginar,
  validarInformes,
  type InformeEntrada,
  type DatosInforme,
  type InstanciaBanda,
  type MedirTexto,
  tablaDeDocumento,
  csvDeTabla,
  xlsxDeTabla,
} from "../src/index.js";
import type { EsquemaLock } from "@velneo-builder/conector";

const texto = (p: PaginaTexto) => p.elementos.filter((e) => e.tipo === "texto").map((e) => (e as { texto: string }).texto);
type PaginaTexto = ReturnType<typeof paginar>["paginas"][number];

const lineas: DatosInforme = {
  filas: {
    filas: [
      { FAM: "B", NAME: "Tuerca", CANT: 2, PRE: 1.5 },
      { FAM: "A", NAME: "Tornillo", CANT: 10, PRE: 0.2 },
      { FAM: "A", NAME: "Arandela", CANT: 5, PRE: 0.1 },
      { FAM: "B", NAME: "Perno", CANT: 1, PRE: 3 },
    ],
  },
};

function base(extra: Partial<InformeEntrada> = {}): Informe {
  return Informe.parse({
    nombre: "Prueba",
    datos: { filas: { tipo: "lista", tabla: "ART_M" } },
    recorre: "filas",
    variables: {
      importe: { formula: "#CANT * #PRE" },
      total: { calculo: "suma", de: "var.importe" },
      totalFam: { calculo: "suma", de: "var.importe", reinicio: "grupo:fam" },
      saldo: { calculo: "suma", de: "var.importe", corrido: true },
    },
    grupos: [{ id: "fam", por: "#FAM", cabecera: { alto: 6, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0, ancho: 100, alto: 6, valor: "'Familia ' + grupo.fam.valor + ' (' + grupo.fam.cuenta + ') ' + var.totalFam" }] }, pie: { alto: 6, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0, ancho: 100, alto: 6, valor: "var.totalFam", formato: { tipo: "numero", decimales: 2 } }] } }],
    bandas: {
      titulo: { alto: 10, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0, ancho: 100, alto: 10, valor: "'Total: ' + var.total" }] },
      detalle: [{ alto: 5, elementos: [{ tipo: "texto", id: "n", x: 0, y: 0, ancho: 60, alto: 5, valor: "#NAME" }, { tipo: "texto", id: "s", x: 60, y: 0, ancho: 30, alto: 5, valor: "var.saldo" }] }],
    },
    ...extra,
  });
}

describe("formato es-ES", () => {
  it("números, moneda, fechas y vacíos", () => {
    expect(formatearValor(1234.5, { tipo: "numero", decimales: 2 })).toBe("1.234,50");
    expect(formatearValor(1234.5, { tipo: "moneda" })).toMatch(/^1\.234,50\s€$/);
    expect(formatearValor("2026-12-01", { tipo: "fecha" })).toBe("01/12/2026");
    expect(formatearValor("2026-12-01T10:30:00", { tipo: "fechaHora" })).toBe("01/12/2026 10:30");
    expect(formatearValor(null, { tipo: "numero", vacio: "—" })).toBe("—");
    expect(formatearValor(0, { tipo: "numero", ocultarCero: true })).toBe("");
    expect(formatearValor(true, undefined)).toBe("Sí");
  });
});

describe("motor", () => {
  it("ordena por grupo (estable), calcula totales finales en la cabecera y corridos en la fila", () => {
    const d = construirDocumento(base(), lineas);
    expect(d.avisos).toEqual([]);
    const clases = d.instancias.map((i) => i.clase);
    expect(clases).toEqual(["titulo", "cabeceraGrupo", "detalle", "detalle", "pieGrupo", "cabeceraGrupo", "detalle", "detalle", "pieGrupo"]);
    const t = (i: number) => (d.instancias[i]!.elementos[0] as { texto: string }).texto;
    expect(t(0)).toBe("Total: 8.5");
    expect(t(1)).toBe("Familia A (2) 2.5");
    expect(t(2)).toBe("Tornillo"); // dentro de A, el orden de Velneo
    expect(t(4)).toBe("2,50");
    expect(t(5)).toBe("Familia B (2) 6");
    // saldo corrido sobre todo el informe, ya ordenado
    expect(d.instancias.filter((i) => i.clase === "detalle").map((i) => (i.elementos[1] as { texto: string }).texto)).toEqual(["2", "2,5", "5,5", "8,5"]);
  });

  it("sin filas: título y «sin datos»; el detalle no sale", () => {
    const d = construirDocumento(base({ bandas: { titulo: { alto: 5, elementos: [] }, sinDatos: { alto: 5, elementos: [{ tipo: "texto", id: "x", x: 0, y: 0, ancho: 50, alto: 5, texto: "Nada" }] } } }), { filas: { filas: [] } });
    expect(d.instancias.map((i) => i.clase)).toEqual(["titulo", "sinDatos"]);
  });

  it("visibleSi, estiloSi y fórmulas rotas no tumban el informe", () => {
    const inf = base({
      grupos: [],
      bandas: {
        detalle: [{ alto: 5, elementos: [{ tipo: "texto", id: "n", x: 0, y: 0, ancho: 50, alto: 5, valor: "#NAME", visibleSi: "#CANT > 1", estiloSi: [{ si: "#CANT >= 10", estilo: { negrita: true } }] }, { tipo: "texto", id: "r", x: 50, y: 0, ancho: 20, alto: 5, valor: "#NAME +" }] }],
      },
    });
    const d = construirDocumento(inf, lineas);
    const det = d.instancias.filter((i) => i.clase === "detalle");
    expect(det[0]!.elementos.map((e) => e.id)).toEqual(["n", "r"]); // Tuerca, CANT 2
    expect(det[2]!.elementos.map((e) => e.id)).toEqual(["n", "r"]);
    expect(det[3]!.elementos.map((e) => e.id)).toEqual(["r"]); // Perno, CANT 1
    expect(det[1]!.elementos[0]!.estilo.negrita).toBe(true);
    expect(d.avisos.some((a) => a.includes("#NAME +"))).toBe(true);
  });

  it("la tabla se despliega con totales por grupo y en el resumen", () => {
    const inf = Informe.parse({
      nombre: "T",
      datos: { filas: { tipo: "lista", tabla: "ART_M" } },
      recorre: "filas",
      grupos: [{ id: "fam", por: "#FAM", nombre: "Familia" }],
      tabla: { columnas: [{ titulo: "Artículo", valor: "#NAME" }, { titulo: "Cant.", valor: "#CANT", ancho: 20, formato: { tipo: "numero" }, total: "suma" }] },
    });
    const d = construirDocumento(inf, lineas);
    expect(d.cabeceraColumnas!.elementos.filter((e) => e.tipo === "texto").map((e) => (e as { texto: string }).texto)).toEqual(["Artículo", "Cant."]);
    const pies = d.instancias.filter((i) => i.clase === "pieGrupo").map((i) => i.elementos.filter((e) => e.tipo === "texto").map((e) => (e as { texto: string }).texto));
    expect(pies).toEqual([["Total Familia", "15"], ["Total Familia", "3"]]);
    const resumen = d.instancias.at(-1)!;
    expect(resumen.clase).toBe("resumen");
    expect(resumen.elementos.filter((e) => e.tipo === "texto").map((e) => (e as { texto: string }).texto)).toEqual(["Total", "18"]);
    // cebra: solo en las filas pares
    const det = d.instancias.filter((i) => i.clase === "detalle");
    expect(det.map((i) => i.elementos.some((e) => e.id === "tabla_cebra"))).toEqual([false, true, false, true]);
  });
});

describe("paginador", () => {
  const det = (n: number, alto: number, extra: Partial<InstanciaBanda> = {}): InstanciaBanda => ({ clase: "detalle", alto, crecer: false, mantenerJunto: false, saltoAntes: false, saltoDespues: false, fondo: null, elementos: [{ id: `e${n}`, tipo: "texto", texto: `fila ${n}`, crecer: false, x: 0, y: 0, ancho: 50, alto, estilo: {} }], ...extra });

  it("reparte en páginas, repite cabecera de columnas y resuelve «Página X de Y» y la suma y sigue", () => {
    const inf = Informe.parse({
      nombre: "P",
      pagina: { tamano: { ancho: 100, alto: 100 }, margenes: [10, 10, 10, 10] },
      datos: { filas: { tipo: "lista", tabla: "T" } },
      recorre: "filas",
      variables: { sumaPag: { calculo: "suma", de: "#CANT", reinicio: "pagina" }, sigue: { calculo: "suma", de: "#CANT", reinicio: "pagina", corrido: true } },
      bandas: {
        cabeceraPagina: { alto: 10, elementos: [{ tipo: "texto", id: "ant", x: 0, y: 0, ancho: 40, alto: 5, valor: "var.sigue" }] },
        cabeceraColumnas: { alto: 5, elementos: [{ tipo: "texto", id: "col", x: 0, y: 0, ancho: 40, alto: 5, texto: "COL" }] },
        detalle: [{ alto: 10, elementos: [{ tipo: "texto", id: "n", x: 0, y: 0, ancho: 40, alto: 10, valor: "#NAME" }] }],
        piePagina: { alto: 10, elementos: [{ tipo: "numeroPagina", id: "np", x: 0, y: 0, ancho: 40, alto: 5 }, { tipo: "texto", id: "sp", x: 40, y: 0, ancho: 20, alto: 5, valor: "var.sumaPag" }, { tipo: "texto", id: "sy", x: 60, y: 0, ancho: 20, alto: 5, valor: "var.sigue" }] },
      },
    });
    // útil: 100 - 10 - 10 - 10 (cabecera) - 10 (pie) = 60 → columnas 5 + 5 filas de 10 por página
    const filas = Array.from({ length: 12 }, (_, i) => ({ NAME: `F${i + 1}`, CANT: 1 }));
    const doc = construirDocumento(inf, { filas: { filas } });
    expect(doc.avisos).toEqual([]);
    const { paginas } = paginar(doc, medirEstimado);
    expect(paginas).toHaveLength(3);
    expect(texto(paginas[0]!)).toEqual(["0", "COL", "F1", "F2", "F3", "F4", "F5", "Página 1 de 3", "5", "5"]);
    expect(texto(paginas[1]!)).toEqual(["5", "COL", "F6", "F7", "F8", "F9", "F10", "Página 2 de 3", "5", "10"]);
    expect(texto(paginas[2]!)).toEqual(["10", "COL", "F11", "F12", "Página 3 de 3", "2", "12"]);
    // posiciones: margen + cabecera de página + columnas
    const f1 = paginas[0]!.elementos.find((e) => e.tipo === "texto" && e.texto === "F1")!;
    expect(f1.y).toBe(25);
    expect(f1.x).toBe(10);
  });

  it("el texto que crece hace crecer la banda y baja lo de debajo (solo lo que está debajo)", () => {
    const medir: MedirTexto = (t) => (t.length > 10 ? 15 : 5);
    const b: InstanciaBanda = {
      clase: "detalle", alto: 10, crecer: true, mantenerJunto: false, saltoAntes: false, saltoDespues: false, fondo: null,
      elementos: [
        { id: "fondo", tipo: "rectangulo", x: 0, y: 0, ancho: 100, alto: 10, estilo: {}, grosor: 0, color: "#000000", relleno: "#eeeeee", radio: 0 },
        { id: "largo", tipo: "texto", texto: "un texto muy largo", crecer: true, x: 0, y: 0, ancho: 40, alto: 5, estilo: {} },
        { id: "debajo", tipo: "texto", texto: "abajo", crecer: false, x: 0, y: 5, ancho: 40, alto: 5, estilo: {} },
        { id: "lado", tipo: "texto", texto: "lado", crecer: false, x: 50, y: 5, ancho: 40, alto: 5, estilo: {} },
      ],
    };
    const m = maquetarBanda(b, medir);
    expect(m.alto).toBe(20);
    const por = Object.fromEntries(m.elementos.map((e) => [e.id, e]));
    expect(por.largo!.alto).toBe(15);
    expect(por.debajo!.y).toBe(15);
    expect(por.lado!.y).toBe(5);
    expect(por.fondo!.alto).toBe(20);
  });

  it("saltos antes/después, mantener junto y cabeceras de grupo repetidas", () => {
    const pagina = { ancho: 100, alto: 60, margenes: [10, 10, 10, 10] as [number, number, number, number] };
    const cab: InstanciaBanda = { ...det(0, 10), clase: "cabeceraGrupo", repetible: true, mantenerJunto: true, elementos: [{ id: "cab", tipo: "texto", texto: "CAB", crecer: false, x: 0, y: 0, ancho: 50, alto: 10, estilo: {} }] };
    const instancias = [det(1, 10), det(2, 10), det(3, 10), cab, ...[4, 5, 6, 7].map((n) => ({ ...det(n, 10), abiertos: [3] }))];
    // 40 mm útiles: 1,2,3 y la cabecera no cabe con la 4 → cabecera pasa a la 2; allí CAB,4,5,6; en la 3, CAB repetida + 7
    const { paginas } = paginar({ pagina, cabeceraPagina: null, piePagina: null, cabeceraColumnas: null, instancias, variablesPagina: {}, filas: 7, avisos: [] }, medirEstimado);
    expect(paginas.map(texto)).toEqual([["fila 1", "fila 2", "fila 3"], ["CAB", "fila 4", "fila 5", "fila 6"], ["CAB", "fila 7"]]);
    const saltos = paginar({ pagina, cabeceraPagina: null, piePagina: null, cabeceraColumnas: null, instancias: [det(1, 5, { saltoDespues: true }), det(2, 5), det(3, 5, { saltoAntes: true })], variablesPagina: {}, filas: 3, avisos: [] }, medirEstimado);
    expect(saltos.paginas.map(texto)).toEqual([["fila 1"], ["fila 2"], ["fila 3"]]);
  });

  it("una banda más alta que la página se pone igual y se avisa", () => {
    const r = paginar({ pagina: { ancho: 100, alto: 50, margenes: [10, 10, 10, 10] }, cabeceraPagina: null, piePagina: null, cabeceraColumnas: null, instancias: [det(1, 80)], variablesPagina: {}, filas: 1, avisos: [] }, medirEstimado);
    expect(r.paginas).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/mide 80.0 mm/);
  });
});

describe("html", () => {
  it("escapa los textos y no deja cargar imágenes de fuera", () => {
    const doc = construirDocumento(
      Informe.parse({ nombre: "<b>", bandas: { titulo: { alto: 20, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0, ancho: 50, alto: 5, texto: "<script>alert(1)</script>" }, { tipo: "imagen", id: "l", x: 0, y: 5, ancho: 20, alto: 10, origen: "logo" }] } } }),
      {},
      { logo: "https://malo.example/x.png" },
    );
    const { paginas } = paginar(doc, medirEstimado);
    const html = documentoHtmlInforme("<b>", paginas, doc.pagina);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("malo.example");
    expect(html).toContain("@page{size:210mm 297mm");
  });
});

const esquema = {
  tablas: [
    {
      id: "PED_M",
      nombre: "Pedidos",
      tieneIndiceId: true,
      campos: [
        { id: "ID", nombre: "Número", tipo: "numero", velneo: { tipo: 1, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null },
        { id: "FCH", nombre: "Fecha", tipo: "fecha", velneo: { tipo: 1, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null },
        { id: "CLT", nombre: "Cliente", tipo: "numero", velneo: { tipo: 1, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: { tipo: "maestro", tabla: "CLT_M" } },
        { id: "TOT", nombre: "Total", tipo: "numero", velneo: { tipo: 1, longitud: 0, decimales: 2 }, calculado: false, punteroCompuesto: null, enlace: null },
      ],
      indices: [{ id: "ID", tipo: "clave_unica", velneo: { tipo: 0 }, campos: ["ID"] }],
    },
    { id: "CLT_M", nombre: "Clientes", tieneIndiceId: true, campos: [{ id: "ID", nombre: "Código", tipo: "numero", velneo: { tipo: 1, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null }, { id: "NAME", nombre: "Nombre", tipo: "texto", velneo: { tipo: 0, longitud: 40, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null }], indices: [] },
  ],
  busquedas: [],
  procesos: [],
} as unknown as EsquemaLock;

describe("asistente y validador", () => {
  it("el asistente da un informe válido, con desde/hasta para un documento, que pinta con datos de muestra", () => {
    const inf = informeDeTabla(esquema.tablas[0]!, esquema, { agruparPor: "CLT" });
    expect(Object.keys(inf.parametros)).toEqual(["desde", "hasta"]);
    expect(validarInformes({ pedidos: inf }, esquema, ["admin"]).filter((p) => p.nivel === "error")).toEqual([]);
    expect(camposDeInforme(inf).fila).toContain("CLT");
    const datos = datosDeMuestra(inf, esquema);
    expect(datos.filas!.filas).toHaveLength(40);
    const doc = construirDocumento(inf, datos, { parametros: { desde: "2026-01-01", hasta: "2026-01-31" } });
    const { paginas } = paginar(doc, medirEstimado);
    expect(paginas.length).toBeGreaterThan(1);
    expect(texto(paginas[0]!)).toContain("Del 01/01/2026 al 31/01/2026");
  });

  it("señala campos, variables, parámetros y contextos que no existen, y lo que se sale o se solapa", () => {
    const mal = {
      nombre: "Mal",
      roles: ["nadie"],
      datos: { filas: { tipo: "lista", tabla: "PED_M", filtros: [{ campo: "NOPE", op: "eq", valor: 1 }] } },
      recorre: "filas",
      variables: { a: { formula: "var.b" }, b: { formula: "#TOT" }, pag: { calculo: "suma", de: "#TOT", reinicio: "pagina" }, g: { calculo: "suma", de: "#TOT", reinicio: "grupo:x" } },
      bandas: {
        detalle: [
          {
            alto: 5,
            elementos: [
              { tipo: "texto", id: "a", x: 0, y: 0, ancho: 50, alto: 8, valor: "#NOEXISTE + param.nada + estado.x" },
              { tipo: "texto", id: "b", x: 10, y: 0, ancho: 300, alto: 5, valor: "var.pag", estilo: "falta" },
              { tipo: "numeroPagina", id: "np", x: 0, y: 0, ancho: 10, alto: 5 },
            ],
          },
        ],
      },
    };
    const ps = validarInformes({ mal }, esquema, ["admin"]).map((p) => p.mensaje);
    const esperados = ["El rol nadie no existe", "Filtro por PED_M.NOPE", "PED_M.NOEXISTE no existe", "El parámetro nada no existe", "«estado.x» no se conoce", "pag se calcula por página", "El estilo falta no existe", "número de página solo", "grupo x, que no existe", "Usa b, que va después", "se sale por abajo", "se sale por la derecha", "se solapan"];
    for (const e of esperados) expect(ps.some((m) => m.includes(e)), e).toBe(true);
  });
});

describe("varias fuentes: listas dentro de bandas", () => {
  const pedidos = {
    nombre: "Pedidos con líneas",
    pagina: { tamano: { ancho: 120, alto: 80 }, margenes: [10, 10, 10, 10] },
    datos: {
      pedidos: { tipo: "lista", tabla: "PED_M" },
      lineas: { tipo: "lista", tabla: "LIN_M", filtros: [{ campo: "FCH", op: "gte", valor: "param.desde" }] },
      devoluciones: { tipo: "lista", tabla: "DEV_M" },
    },
    parametros: { desde: { tipo: "fecha" } },
    recorre: "pedidos",
    bandas: {
      detalle: [
        {
          alto: 6,
          elementos: [{ tipo: "texto", id: "p", x: 0, y: 0, ancho: 80, alto: 6, valor: "'Pedido ' + #ID + ' · ' + #CLI" }],
          listas: [{ id: "lin", fuente: "lineas", vinculo: { campo: "PED", valor: "#ID" }, sangria: 5, sinDatos: "Sin líneas", tabla: { alto: 5, cebra: false, columnas: [{ titulo: "Art.", valor: "#ART + ' (' + padre.CLI + ')'" }, { titulo: "Cant.", valor: "#CANT", ancho: 20, formato: { tipo: "numero" }, total: "suma" }] } }],
        },
      ],
      resumen: { alto: 6, elementos: [{ tipo: "texto", id: "r", x: 0, y: 0, ancho: 80, alto: 6, texto: "Devoluciones" }], listas: [{ id: "dev", fuente: "devoluciones", tabla: { columnas: [{ titulo: "Motivo", valor: "#MOT" }] } }] },
    },
  };
  const datos: DatosInforme = {
    pedidos: { filas: [{ ID: 1, CLI: "Ana" }, { ID: 2, CLI: "Luis" }, { ID: 3, CLI: "Eva" }] },
    lineas: { filas: [{ PED: 1, ART: "Tornillo", CANT: 10 }, { PED: 1, ART: "Tuerca", CANT: 5 }, { PED: 3, ART: "Perno", CANT: 2 }, { PED: "3", ART: "Clavo", CANT: 1 }] },
    devoluciones: { filas: [{ MOT: "Rotura" }, { MOT: "Error" }] },
  };

  it("cada pedido con SUS líneas (padre.CAMPO, totales, «sin líneas») y una lista suelta en el resumen", () => {
    const doc = construirDocumento(Informe.parse(pedidos), datos);
    expect(doc.avisos).toEqual([]);
    const textos = doc.instancias.map((i) => i.elementos.filter((e) => e.tipo === "texto").map((e) => (e as { texto: string }).texto).join("|"));
    expect(textos).toEqual([
      "Pedido 1 · Ana",
      "Art.|Cant.",
      "Tornillo (Ana)|10",
      "Tuerca (Ana)|5",
      "Total|15",
      "",
      "Pedido 2 · Luis",
      "Sin líneas",
      "Pedido 3 · Eva",
      "Art.|Cant.",
      "Perno (Eva)|2",
      "Clavo (Eva)|1", // el vínculo compara 3 con "3" como Velneo
      "Total|3",
      "",
      "Devoluciones",
      "Motivo",
      "Rotura",
      "Error",
      "",
    ]);
    // La sangría mueve la lista entera.
    const cab = doc.instancias[1]!;
    expect(Math.min(...cab.elementos.map((e) => e.x))).toBe(5);
  });

  it("la cabecera de la lista se repite si sigue en otra página", () => {
    const muchas = { ...datos, lineas: { filas: Array.from({ length: 30 }, (_, i) => ({ PED: 1, ART: `A${i}`, CANT: 1 })) } };
    const doc = construirDocumento(Informe.parse({ ...pedidos, bandas: { detalle: pedidos.bandas.detalle } }), muchas);
    const { paginas } = paginar(doc, medirEstimado);
    expect(paginas.length).toBeGreaterThan(1);
    expect(texto(paginas[1]!)[0]).toBe("Art.");
  });

  it("campos de cada fuente, datos de muestra vinculados y lo que el validador no deja", () => {
    const inf = Informe.parse(pedidos);
    const c = camposDeInforme(inf);
    expect(c.fila.sort()).toEqual(["CLI", "ID"]);
    expect(c.fuentes.lineas!.sort()).toEqual(["ART", "CANT", "PED"]);
    expect(c.fuentes.devoluciones).toEqual(["MOT"]);
    const m = datosDeMuestra(inf, null, 4);
    const ids = m.pedidos!.filas!.map((f) => f.ID);
    expect(m.lineas!.filas!.every((l) => ids.includes(l.PED))).toBe(true);
    expect(construirDocumento(inf, m).instancias.filter((i) => i.clase === "detalleLista").length).toBeGreaterThan(4);

    const mal = structuredClone(pedidos) as Record<string, any>;
    mal.bandas.resumen.listas[0].vinculo = { campo: "PED", valor: "#ID" };
    mal.bandas.resumen.listas[0].fuente = "lineas";
    mal.bandas.resumen.listas[0].tabla.columnas.push({ titulo: "x", valor: "padre.CLI" });
    mal.bandas.detalle[0].elementos[0].valor = "padre.CLI";
    mal.bandas.titulo = { alto: 5, elementos: [], listas: [{ id: "suelta", fuente: "lineas", tabla: { columnas: [{ titulo: "a", valor: "#ART" }] } }] };
    const ps = validarInformes({ mal }, null, []).map((x) => x.mensaje);
    for (const e of ["no tiene fila en curso", "padre.CAMPO solo vale", "vinculada (por PED) y sin vincular"]) expect(ps.some((m) => m.includes(e)), e).toBe(true);
  });
});

describe("exportar a Excel y CSV", () => {
  const inf = Informe.parse({
    nombre: "T",
    datos: { filas: { tipo: "lista", tabla: "ART_M" } },
    recorre: "filas",
    grupos: [{ id: "fam", por: "#FAM", nombre: "Familia" }],
    tabla: { columnas: [{ titulo: "Artículo", valor: "#NAME" }, { titulo: "Cant.", valor: "#CANT", ancho: 20, formato: { tipo: "numero", decimales: 2 }, total: "suma" }] },
  });

  it("filas y columnas como se ven, con los números como números", () => {
    const t = tablaDeDocumento(construirDocumento(inf, lineas));
    expect(t.columnas).toEqual(["Artículo", "Cant."]);
    expect(t.filas.map((f) => f.celdas)).toEqual([
      ["Familia: A"],
      ["Tornillo", 10],
      ["Arandela", 5],
      ["Total Familia", 15],
      ["Familia: B"],
      ["Tuerca", 2],
      ["Perno", 1],
      ["Total Familia", 3],
      ["Total", 18],
    ]);
  });

  it("CSV con «;», coma decimal, comillas y BOM", () => {
    const csv = csvDeTabla({ columnas: ["A", "B"], filas: [{ clase: "detalle", celdas: ['Dice "hola"; adiós', 1.5] }] });
    expect(csv).toBe('\ufeffA;B\r\n"Dice ""hola""; adiós";1,5\r\n');
  });

  it("un .xlsx que es un zip con la hoja, números sin comillas y textos escapados", () => {
    const z = xlsxDeTabla({ columnas: ["A"], filas: [{ clase: "detalle", celdas: ["<b>&"] }, { clase: "resumen", celdas: [42] }] }, "Hoja: 1/2");
    const texto = new TextDecoder().decode(z);
    expect(z[0]).toBe(0x50); // PK
    expect(texto).toContain('<sheet name="Hoja  1 2"');
    expect(texto).toContain("&lt;b&gt;&amp;");
    expect(texto).toContain('<c r="A3" s="1"><v>42</v></c>');
  });
});
