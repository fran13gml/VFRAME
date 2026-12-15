import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { coincideAtajo, filtrosDePanel, leerAtajo, normalizarAtajo, periodoAnterior, rangoPanel, validarApp as validar, validarEstructura, type FiltroPanel } from "../src/index.js";
import { esquema } from "./apoyo.js";

const tabla = esquema().tablas[0]!;
const ahora = new Date("2026-12-15T10:00:00Z");
const panel = (filtros: FiltroPanel[], query: Record<string, string> = {}) => filtrosDePanel([{ id: "f", filtros }], (fu) => (fu === "arts" || fu === "otra" ? tabla : undefined), query, { zonaHoraria: "Europe/Madrid", ahora });

describe("panel de filtros: fechas y periodo anterior", () => {
  it("atajos del panel", () => {
    expect(rangoPanel("mes", "2026-12-15")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(rangoPanel("mesAnterior", "2026-01-10")).toEqual(["2025-12-01", "2025-12-31"]);
    expect(rangoPanel("trimestre", "2026-11-03")).toEqual(["2026-10-01", "2026-12-31"]);
    expect(rangoPanel("anioAnterior", "2026-11-03")).toEqual(["2025-01-01", "2025-12-31"]);
    expect(rangoPanel("90d", "2026-12-15")).toEqual(["2026-09-17", "2026-12-15"]);
  });
  it("periodo anterior: de la misma forma o el mismo del año pasado", () => {
    expect(periodoAnterior("mes", "2026-03-01", "2026-03-31", "anterior")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(periodoAnterior("mes", "2026-01-01", "2026-01-31", "anterior")).toEqual(["2025-12-01", "2025-12-31"]);
    expect(periodoAnterior("trimestre", "2026-01-01", "2026-03-31", "anterior")).toEqual(["2025-10-01", "2025-12-31"]);
    expect(periodoAnterior("trimestre", "2026-04-01", "2026-06-30", "anterior")).toEqual(["2026-01-01", "2026-03-31"]);
    expect(periodoAnterior("semana", "2026-12-14", "2026-12-20", "anterior")).toEqual(["2026-12-07", "2026-12-13"]);
    expect(periodoAnterior(null, "2026-12-01", "2026-12-10", "anterior")).toEqual(["2026-11-21", "2026-11-30"]);
    expect(periodoAnterior("mes", "2028-02-01", "2028-02-29", "anioAnterior")).toEqual(["2027-02-01", "2027-02-28"]);
  });
  it("un filtro mueve varias fuentes, cada una con su campo y su tipo; el defecto vale sin nada en la URL", () => {
    const f: FiltroPanel = { id: "fecha", titulo: "Fecha", aplicaA: { arts: "ALT_TIM", otra: "INV_VAL_FCH" }, defecto: "mes" };
    const r = panel([f]);
    expect(r.porFuente.get("arts")!.actual).toEqual([{ campo: "ALT_TIM", op: "between", valor: ["2026-12-01T00:00:00", "2026-12-31T23:59:59.999"] }]);
    expect(r.porFuente.get("otra")!.actual).toEqual([{ campo: "INV_VAL_FCH", op: "between", valor: ["2026-12-01", "2026-12-31"] }]);
    expect(r.porFuente.get("otra")!.anterior).toEqual([{ campo: "INV_VAL_FCH", op: "between", valor: ["2026-11-01", "2026-11-30"] }]);
    expect(r.valores.fecha).toMatchObject({ activo: true, desde: "2026-12-01", hasta: "2026-12-31", anteriorDesde: "2026-11-01" });
    expect(r.valoresAnterior.fecha).toMatchObject({ desde: "2026-11-01", hasta: "2026-11-30" });
    expect(r.periodoAnterior?.texto).toBe("1/11/2026 – 30/11/2026");
    expect(r.activos[0]).toMatchObject({ texto: "Fecha: este mes", quitar: { "f.fecha": "*", "f.fecha.d": null, "f.fecha.h": null } });
    // «*» quita el defecto; un rango a mano manda sobre él.
    expect(panel([f], { "f.fecha": "*" }).porFuente.size).toBe(0);
    expect(panel([f], { "f.fecha.d": "2026-12-01", "f.fecha.h": "2026-12-10" }).valores.fecha!.anteriorHasta).toBe("2026-11-30");
    expect(panel([f], { "f.fecha.d": "1/12/2026" }).avisos[0]).toMatch(/no es válida/);
  });
  it("texto, rango, sí/no y opciones, convertidos al tipo; un campo inexistente no se usa", () => {
    const r = panel(
      [
        { id: "nombre", titulo: "Nombre", aplicaA: { arts: "NAME" } },
        { id: "precio", titulo: "Precio", aplicaA: { arts: "PVP", otra: "NOPE" } },
        { id: "web", titulo: "Web", aplicaA: { arts: "WEB_VIS" } },
        { id: "prv", titulo: "Proveedor", aplicaA: { arts: "PRV" }, origen: "lista", opciones: [{ valor: "7", texto: "Granja Paco" }] },
      ],
      { "f.nombre": "Pollo Asado", "f.precio.d": "1.234,5", "f.web": "si", "f.prv": "7" },
    );
    expect(r.porFuente.get("arts")!.actual).toEqual([
      { campo: "NAME", op: "contains", valor: "Pollo Asado" },
      { campo: "PVP", op: "gte", valor: 1234.5 },
      { campo: "WEB_VIS", op: "eq", valor: true },
      { campo: "PRV", op: "eq", valor: 7 },
    ]);
    expect(r.porFuente.has("otra")).toBe(false);
    expect(r.activos.map((a) => a.texto)).toContain("Proveedor: Granja Paco");
    expect(r.valores.precio).toMatchObject({ desde: 1234.5, hasta: null });
  });
  it("solo cuentan los filtros declarados", () => {
    expect(panel([], { "f.PVP": "1", "arts.f.PVP.d": "3" }).porFuente.size).toBe(0);
  });
});

describe("atajos de teclado", () => {
  it("se leen en español o inglés y se comparan", () => {
    expect(normalizarAtajo("ctrl+s")).toBe("Ctrl+S");
    expect(normalizarAtajo("Mayús+Supr")).toBe("Mayús+Supr");
    expect(leerAtajo("F2")).toEqual({ ctrl: false, alt: false, shift: false, tecla: "F2" });
    expect(leerAtajo("S")).toBeNull();
    expect(leerAtajo("Ctrl+Ctrl+S")).toBeNull();
    expect(coincideAtajo(leerAtajo("Ctrl+S")!, { key: "s", ctrlKey: false, metaKey: true, altKey: false, shiftKey: false })).toBe(true);
  });
});

describe("barra de acciones y panel: validador", () => {
  const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
  const comprobar = (hijos: unknown[], extra: Record<string, unknown> = {}) => {
    const pagina = { id: "articulos", ruta: "/p", fuentes: { arts: { tipo: "lista", tabla: "ART_M" }, uno: { tipo: "registro", tabla: "ART_M", clave: "1", campoClave: "ID" } }, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos }, ...extra };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
  };
  it("barra: rejilla enlazada, atajos válidos y sin repetir, solo botones y espaciadores", () => {
    const rejilla = { id: "rj", tipo: "rejilla", props: { fuente: "arts", columnas: ["NAME"], seleccion: "varias", variableSeleccion: "SEL" } };
    const b = (hijos: unknown[], props: Record<string, unknown> = { rejilla: "rj" }) => comprobar([rejilla, { id: "ba", tipo: "barraAcciones", props, hijos }], { variables: { SEL: { tipo: "lista" } } });
    expect(b([{ id: "b1", tipo: "boton", props: { texto: "Borrar", seleccion: "alMenosUna", atajo: "Supr" } }, { id: "e", tipo: "espaciador", props: { tipo: "expandible" } }])).toEqual([]);
    expect(b([{ id: "b1", tipo: "boton", props: { texto: "A", atajo: "Ctrl+S" } }, { id: "b2", tipo: "boton", props: { texto: "B", atajo: "ctrl+s" } }])).toEqual(["El atajo ctrl+s ya lo usa b1"]);
    expect(b([{ id: "b1", tipo: "boton", props: { texto: "A", atajo: "S" } }])[0]).toMatch(/no es un atajo/);
    expect(b([], { rejilla: "r" })[0]).toMatch(/no es una rejilla/);
    expect(b([{ id: "t", tipo: "texto", props: { texto: "x" } }])[0]).toMatch(/solo va/);
  });
  it("panel: fuentes y campos, tipos, defecto y filtros.x en las fórmulas", () => {
    const p = (filtros: unknown[], otros: unknown[] = []) => comprobar([{ id: "pf", tipo: "filtros", props: { filtros } }, ...otros]);
    expect(p([{ id: "fecha", titulo: "Fecha", aplicaA: { arts: "ALT_TIM" }, defecto: "mes" }], [{ id: "k", tipo: "kpi", props: { titulo: "x", origen: "formula", formula: "filtros.fecha.desde", compOrigen: "periodoAnterior" } }])).toEqual([]);
    expect(p([{ id: "fecha", titulo: "Fecha", aplicaA: { arts: "ALT_TIM" }, defecto: "ayer2" }])[0]).toMatch(/atajo/);
    expect(p([{ id: "x", titulo: "X", aplicaA: { arts: "NAME", uno: "PVP" } }])).toEqual(expect.arrayContaining([expect.stringMatching(/es un registro/), expect.stringMatching(/tipos distintos/)]));
    expect(p([{ id: "x", titulo: "X", aplicaA: { arts: "NOPE" } }])).toEqual(["X: ART_M.NOPE no existe"]);
    expect(p([{ id: "a", titulo: "A", aplicaA: { arts: "NAME" } }], [{ id: "k", tipo: "kpi", props: { titulo: "x", formula: "filtros.b.valor" } }])[0]).toMatch(/ningún filtro "b"/);
    expect(p([{ id: "a", titulo: "A", aplicaA: { arts: "NAME" } }], [{ id: "k", tipo: "kpi", props: { titulo: "x", formula: "filtros.a.otro" } }])[0]).toMatch(/Usa filtros.a/);
    expect(comprobar([{ id: "k", tipo: "kpi", props: { titulo: "x", origen: "formula", formula: "1", compOrigen: "periodoAnterior" } }])[0]).toMatch(/necesita un panel/);
  });
});
