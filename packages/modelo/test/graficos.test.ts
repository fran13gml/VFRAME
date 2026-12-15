import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { agregarParaGrafico, claveFecha, FAMILIAS, TIPOS_GRAFICO, validarApp as validar, validarDatosGrafico, validarEstructura } from "../src/index.js";
import { PLANTILLAS_TARJETA } from "../src/componentes.js";
import { esquema } from "./apoyo.js";

const regs = [
  { FAM: "A", PVP: 10, ALT_TIM: "2026-01-05T10:00:00", EMP: "X" },
  { FAM: "B", PVP: 30, ALT_TIM: "2026-01-20T11:00:00", EMP: "Y" },
  { FAM: "A", PVP: 5, ALT_TIM: "2026-02-02T09:00:00", EMP: "Y" },
  { FAM: "C", PVP: 1, ALT_TIM: "2026-03-01T09:00:00", EMP: "X" },
];
const fecha = (c: string) => c === "ALT_TIM";

describe("gráficos: contratos", () => {
  it("cada ejemplo de familia valida con su esquema; hay más de 25 tipos", () => {
    expect(TIPOS_GRAFICO.length).toBeGreaterThanOrEqual(25);
    for (const t of TIPOS_GRAFICO) expect(validarDatosGrafico(t.id, FAMILIAS[t.familia].ejemplo).ok, t.id).toBe(true);
  });
  it("un JSON con otra forma dice qué se esperaba", () => {
    const r = validarDatosGrafico("barras", '{"categorias":["a","b"],"series":[{"nombre":"x","datos":[1]}]}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(/tiene 1 valores y hay 2 categorías/);
    const r2 = validarDatosGrafico("tarta", "{ no es json");
    expect(r2.ok === false && r2.mensaje).toBe("No es un JSON válido");
    const r3 = validarDatosGrafico("tarta", { datos: [{ nombre: "x" }] });
    expect(r3.ok === false && r3.ejemplo).toEqual(FAMILIAS.partes.ejemplo);
  });
  it("fechas agrupadas: día, semana ISO, mes, trimestre, año, día de la semana", () => {
    expect(claveFecha("2026-01-05T10:00:00", "mes")).toEqual({ clave: "2026-01", etiqueta: "ene 2026" });
    expect(claveFecha("2026-01-05", "semana")).toEqual({ clave: "2026-S02", etiqueta: "S2 2026" });
    expect(claveFecha("2026-12-31", "semana")?.clave).toBe("2026-S53");
    expect(claveFecha("2026-05-01", "trimestre")?.etiqueta).toBe("T2 2026");
    expect(claveFecha("2026-12-14", "diaSemana")?.etiqueta).toBe("lun");
  });
});

describe("gráficos: agregar una fuente", () => {
  it("barras por mes, suma y cuenta", () => {
    expect(agregarParaGrafico("barras", regs, { dimension: "ALT_TIM", agruparFecha: "mes", series: [{ campo: "PVP", agregacion: "suma" }, { agregacion: "cuenta", nombre: "Altas" }] }, fecha)).toEqual({
      categorias: ["ene 2026", "feb 2026", "mar 2026"],
      series: [
        { nombre: "PVP", datos: [40, 5, 1] },
        { nombre: "Altas", datos: [2, 1, 1] },
      ],
    });
  });
  it("series por otro campo (pivote), Top N con «Otros», Pareto ordenado", () => {
    expect(agregarParaGrafico("barras", regs, { dimension: "FAM", seriePor: "EMP", series: [{ campo: "PVP" }] })).toEqual({
      categorias: ["A", "B", "C"],
      series: [
        { nombre: "X", datos: [10, null, 1] },
        { nombre: "Y", datos: [5, 30, null] },
      ],
    });
    expect(agregarParaGrafico("tarta", regs, { dimension: "FAM", series: [{ campo: "PVP" }], limite: 1 })).toEqual({ datos: [{ nombre: "B", valor: 30 }, { nombre: "Otros", valor: 16 }] });
    expect((agregarParaGrafico("pareto", regs, { dimension: "FAM", series: [{ campo: "PVP" }] }) as { categorias: string[] }).categorias).toEqual(["B", "A", "C"]);
  });
  it("mapa de calor, Sankey, dispersión y jerarquía", () => {
    expect(agregarParaGrafico("matriz", regs, { dimension: "FAM", seriePor: "EMP", series: [{ agregacion: "cuenta" }] })).toMatchObject({ x: ["A", "B", "C"], y: ["X", "Y"] });
    expect(agregarParaGrafico("flujo", regs, { dimension: "EMP", seriePor: "FAM", series: [] })).toMatchObject({ enlaces: expect.arrayContaining([{ origen: "X", destino: "A", valor: 1 }]) });
    expect(agregarParaGrafico("dispersion", regs, { campoX: "PVP", campoY: "PVP", series: [] })).toEqual({ series: [{ nombre: "PVP", puntos: [[10, 10], [30, 30], [5, 5], [1, 1]] }] });
    expect(agregarParaGrafico("treemap", regs, { dimension: "EMP", seriePor: "FAM", series: [{ campo: "PVP" }] })).toMatchObject({ datos: [{ nombre: "X", hijos: [{ nombre: "A", valor: 10 }, { nombre: "C", valor: 1 }] }, expect.anything()] });
  });
});

describe("gráficos: validador", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const comprobar = (props: Record<string, unknown>) => {
    const pagina = { id: "articulos", ruta: "/p", fuentes: { arts: { tipo: "lista", tabla: "ART_M" } }, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos: [{ id: "g", tipo: "grafico", props }] } };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("fuente con sus campos; JSON con su forma; proceso existente", () => {
    expect(comprobar({ tipoGrafico: "barras", origen: "fuente", fuente: "arts", dimension: "FAM", series: [{ campo: "PVP" }] })).toEqual([]);
    expect(comprobar({ tipoGrafico: "barras", origen: "fuente", fuente: "arts", dimension: "NOPE" })).toEqual(["ART_M.NOPE no existe"]);
    expect(comprobar({ tipoGrafico: "gantt", origen: "fuente", fuente: "arts", dimension: "NAME" })).toEqual([expect.stringMatching(/inicio y fin/)]);
    expect(comprobar({ tipoGrafico: "tarta", origen: "json", datos: '{"datos":[{"nombre":"a"}]}' })[0]).toMatch(/no tiene la forma de «Tarta».*Se espera algo como/);
    expect(comprobar({ tipoGrafico: "barras", origen: "proceso", proceso: "NADA" })).toEqual([expect.stringMatching(/NADA no existe/)]);
    expect(comprobar({ tipoGrafico: "barras", origen: "json", datos: JSON.stringify(FAMILIAS.categorias.ejemplo), opcionesExtra: "[1]" })).toEqual(["Las opciones de ECharts tienen que ser un objeto JSON"]);
  });
});

describe("indicador: validador", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const comprobar = (props: Record<string, unknown>) => {
    const pagina = { id: "articulos", ruta: "/p", fuentes: { arts: { tipo: "lista", tabla: "ART_M" }, uno: { tipo: "registro", tabla: "ART_M", clave: "1", campoClave: "ID" } }, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos: [{ id: "k", tipo: "kpi", props: { titulo: "K", ...props } }] } };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("cada origen comprueba lo suyo; la comparación también", () => {
    expect(comprobar({ origen: "agregado", fuente: "arts", campo: "PVP", compOrigen: "tabla", compTabla: "ART_M", compAgregacion: "cuenta", compFiltros: { FAM: "'VTA'" } })).toEqual([]);
    expect(comprobar({ origen: "campoRegistro", fuente: "arts", campo: "PVP" })).toEqual(["Un campo de un registro necesita una fuente de registro"]);
    expect(comprobar({ origen: "tabla", compOrigen: "proceso", compProceso: "NADA" })).toEqual(expect.arrayContaining(["El valor: elige la tabla", expect.stringMatching(/El proceso NADA no existe/)]));
    expect(comprobar({ origen: "totalFuente", fuente: "uno" })).toEqual(["Un total o un agregado necesita una lista o una búsqueda"]);
    expect(comprobar({ origen: "formula", formula: "1", tendenciaFuente: "arts" })).toEqual(["La minigráfica necesita el campo de fecha"]);
  });
});

describe("tarjetas: validador", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const comprobar = (props: Record<string, unknown>, hijos?: unknown[]) => {
    const pagina = { id: "articulos", ruta: "/p", fuentes: { arts: { tipo: "lista", tabla: "ART_M" }, uno: { tipo: "registro", tabla: "ART_M", clave: "1", campoClave: "ID" } }, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos: [{ id: "t", tipo: "tarjetas", props: { fuente: "arts", ...props }, ...(hijos ? { hijos } : {}) }] } };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("15 plantillas, cada una con título y huecos conocidos", () => {
    expect(PLANTILLAS_TARJETA.length).toBeGreaterThanOrEqual(15);
    expect(new Set(PLANTILLAS_TARJETA.map((p) => p.id)).size).toBe(PLANTILLAS_TARJETA.length);
    for (const p of PLANTILLAS_TARJETA) expect(p.ranuras).toContain("titulo");
  });
  it("los huecos se comprueban contra la tabla de la fuente", () => {
    expect(comprobar({ plantilla: "producto", titulo: "#NAME", valor: "#PVP", imagen: "NAME" })).toEqual([]);
    expect(comprobar({ plantilla: "producto", titulo: "#NOPE" })[0]).toMatch(/NOPE/);
    expect(comprobar({ plantilla: "basica", titulo: "#NAME", agruparPor: "NOPE" })).toEqual(["ART_M.NOPE no existe"]);
    expect(comprobar({ fuente: "uno", titulo: "#NAME" })).toEqual(["Las tarjetas necesitan una lista o una búsqueda (varios registros)"]);
  });
  it("desde cero: sus componentes ven #CAMPO del registro y no se edita nada", () => {
    expect(comprobar({ modo: "libre" }, [{ id: "x", tipo: "texto", props: { texto: "=#NAME" } }])).toEqual([]);
    expect(comprobar({ modo: "libre" }, [{ id: "c", tipo: "campo", props: { campo: "NAME" } }])[0]).toMatch(/no lo edita/);
  });
});
