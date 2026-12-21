import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { camposUsados, campoNombre, maestrosUsados, punterosDe, rutaMaestro, validarApp, validarEstructura, type Pagina } from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const esquema = leer("esquema.lock.json") as EsquemaLock;
const paginas = () => readdirSync(new URL("paginas/", DIR)).map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) }));

/** Esquema de pruebas con una estática enlazada (ART_M.TIP_IVA → TIP_IVA) y un segundo nivel (FAM_M.GRP → GRP_M). */
function esquemaAmpliado(): EsquemaLock {
  const e = structuredClone(esquema);
  const art = e.tablas.find((t) => t.id === "ART_M")!;
  const tip = art.campos.find((c) => c.id === "TIP_MAT")!;
  tip.enlace = { tipo: "estatica", tabla: "TIP_IVA" };
  const fam = e.tablas.find((t) => t.id === "FAM_M")!;
  fam.campos.push({ ...fam.campos[0]!, id: "GRP", nombre: "Grupo", enlace: { tipo: "maestro", tabla: "GRP_M" } });
  e.tablas.push({ ...fam, id: "GRP_M", nombre: "Grupos", campos: fam.campos.filter((c) => c.id !== "GRP"), plurales: [] });
  return e;
}

describe("rutas de maestros", () => {
  it("FAM.NAME: un paso a FAM_M y el campo final con su tipo", () => {
    const r = rutaMaestro(esquema, "ART_M", "FAM.NAME");
    expect(r).toMatchObject({ ok: true, pasos: [{ tipo: "maestro", puntero: "FAM", desde: "ART_M", tabla: "FAM_M" }], campo: { id: "NAME", tipo: "texto" }, tablaFinal: "FAM_M" });
  });

  it("maestros encadenados y tablas estáticas", () => {
    const e = esquemaAmpliado();
    expect(rutaMaestro(e, "ART_M", "FAM.GRP.NAME")).toMatchObject({ ok: true, pasos: [{ tabla: "FAM_M" }, { tabla: "GRP_M" }] });
    expect(rutaMaestro(e, "ART_M", "TIP_MAT.NAME")).toMatchObject({ ok: true, pasos: [{ tipo: "estatica", estatica: "TIP_IVA" }], tablaFinal: null });
    expect(rutaMaestro(e, "ART_M", "TIP_MAT.OTRO")).toMatchObject({ ok: false, error: expect.stringContaining("solo se leen ID y NAME") });
  });

  it("errores explicados: campo inexistente, no puntero, sin inspector, maestro no publicado, demasiados niveles", () => {
    expect(rutaMaestro(esquema, "ART_M", "NOEXISTE.NAME")).toMatchObject({ ok: false, error: expect.stringContaining("ART_M.NOEXISTE no existe") });
    expect(rutaMaestro(esquema, "ART_M", "FAM.NOEXISTE")).toMatchObject({ ok: false, error: expect.stringContaining("FAM_M.NOEXISTE no existe") });
    expect(rutaMaestro(esquema, "ART_M", "NAME.X")).toMatchObject({ ok: false, error: expect.stringContaining("no es un puntero") });
    const sinInspector = structuredClone(esquema);
    delete sinInspector.inspector;
    sinInspector.tablas.find((t) => t.id === "ART_M")!.campos.find((c) => c.id === "FAM")!.enlace = null;
    expect(rutaMaestro(sinInspector, "ART_M", "FAM.NAME")).toMatchObject({ ok: false, error: expect.stringContaining("Instala el inspector") });
    const sinMaestro = structuredClone(esquema);
    sinMaestro.tablas = sinMaestro.tablas.filter((t) => t.id !== "FAM_M");
    expect(rutaMaestro(sinMaestro, "ART_M", "FAM.NAME")).toMatchObject({ ok: false, error: expect.stringContaining("no publica") });
    expect(rutaMaestro(esquema, "ART_M", "A.B.C.D.E")).toMatchObject({ ok: false, error: expect.stringContaining("más de 3 maestros") });
  });

  it("punteros de una tabla para el editor y el campo «nombre» del maestro", () => {
    expect(punterosDe(esquemaAmpliado(), "ART_M").map((p) => p.campo.id)).toEqual(["FAM", "TIP_MAT"]);
    expect(campoNombre(esquema.tablas.find((t) => t.id === "FAM_M")!)).toBe("NAME");
  });
});

describe("plan de datos con maestros", () => {
  const r = validarEstructura(leer("app.json"), paginas());
  const pagina = r.cargada!.paginas.find((p) => p.id === "maestros_prueba") as Pagina;

  it("de FAM.NAME se pide el puntero FAM; la ruta completa va aparte para leer el maestro", () => {
    expect([...camposUsados(pagina).get("arts")!]).toEqual(["ID", "NAME", "FAM"]);
    expect([...maestrosUsados(pagina).get("arts")!]).toEqual(["FAM.NAME"]);
    expect([...camposUsados(pagina).get("articulo")!]).toContain("FAM");
    expect([...maestrosUsados(pagina).get("articulo")!]).toEqual(["FAM.NAME"]);
  });

  it("el validador acepta la página y explica los errores de maestros", () => {
    const errores = validarApp(r.cargada!, esquema).filter((p) => p.nivel === "error");
    expect(errores.filter((p) => p.donde.includes("maestros_prueba"))).toEqual([]);
    const mala = structuredClone(r.cargada!);
    const pm = mala.paginas.find((p) => p.id === "maestros_prueba")!;
    (pm.raiz.hijos![0]!.props as { columnas: string[] }).columnas.push("FAM.NOEXISTE");
    (pm.raiz.hijos![1]!.hijos![1]!.props as { valor: string }).valor = "#NAME.X";
    const msgs = validarApp(mala, esquema).filter((p) => p.nivel === "error" && p.donde.includes("maestros_prueba")).map((p) => p.mensaje);
    expect(msgs).toContainEqual(expect.stringContaining("FAM_M.NOEXISTE no existe"));
    expect(msgs).toContainEqual(expect.stringContaining("ART_M.NAME no es un puntero"));
  });
});

describe("control de un campo que se suelta en una ficha (como vDevelop)", () => {
  it("puntero a maestro → buscador; tabla estática → combo u opciones; el resto, campo", async () => {
    const { nodoParaCampo } = await import("../src/index.js");
    const e = esquemaAmpliado();
    const art = e.tablas.find((t) => t.id === "ART_M")!;
    expect(nodoParaCampo(e, art, "FAM")).toEqual({ tipo: "buscadorMaestro", props: { campo: "FAM", tabla: "FAM_M" } });
    expect(nodoParaCampo(e, art, "TIP_MAT")).toMatchObject({ props: { campo: "TIP_MAT", origen: "estatica", estatica: "TIP_IVA" } });
    expect(nodoParaCampo(e, art, "NAME")).toEqual({ tipo: "campo", props: { campo: "NAME" } });
    // Maestro no publicado o enlace que no es a maestro: campo normal.
    const sinFam = structuredClone(e);
    sinFam.tablas = sinFam.tablas.filter((t) => t.id !== "FAM_M");
    expect(nodoParaCampo(sinFam, sinFam.tablas.find((t) => t.id === "ART_M")!, "FAM").tipo).toBe("campo");
    const raro = structuredClone(e);
    raro.tablas.find((t) => t.id === "ART_M")!.campos.find((c) => c.id === "FAM")!.enlace = { tipo: "hermano_contiguo", tabla: "FAM_M" };
    expect(nodoParaCampo(raro, raro.tablas.find((t) => t.id === "ART_M")!, "FAM").tipo).toBe("campo");
  });
});

describe("columnas de maestro que ofrece el editor", () => {
  it("el nombre de cada maestro y de cada tabla estática", async () => {
    const { columnasMaestro } = await import("../src/index.js");
    expect(columnasMaestro(esquemaAmpliado(), "ART_M")).toEqual([
      { id: "FAM.NAME", nombre: "Familia › Nombre", tipo: "texto" },
      { id: "TIP_MAT.NAME", nombre: expect.stringContaining("› Nombre"), tipo: "texto" },
    ]);
  });
});

describe("líneas a partir de los plurales", () => {
  it("el plural ARTICULOS de FAM_M: enlace FAM (primera parte del índice) y columnas propuestas", async () => {
    const { lineasPropuestas } = await import("../src/index.js");
    const fam = esquema.tablas.find((t) => t.id === "FAM_M")!;
    const [l] = lineasPropuestas(fam, esquema);
    expect(l).toMatchObject({ id: "ARTICULOS", tabla: "ART_M", campoEnlace: "FAM", orden: [] });
    expect(l!.columnas.length).toBeGreaterThan(0);
    expect(l!.columnas).not.toContain("FAM");
    expect(l!.columnas.length).toBeLessThanOrEqual(5);
  });

  it("no propone plurales sin índice resuelto ni con un enlace que no apunta a la cabecera", async () => {
    const { lineasPropuestas } = await import("../src/index.js");
    const e = structuredClone(esquema);
    e.tablas.find((t) => t.id === "ART_M")!.indices.find((i) => i.id === "FAM")!.partes = undefined as never;
    expect(lineasPropuestas(e.tablas.find((t) => t.id === "FAM_M")!, e)).toEqual([]);
    const e2 = structuredClone(esquema);
    e2.tablas.find((t) => t.id === "ART_M")!.campos.find((c) => c.id === "FAM")!.enlace = { tipo: "maestro", tabla: "OTRA_M" };
    expect(lineasPropuestas(e2.tablas.find((t) => t.id === "FAM_M")!, e2)).toEqual([]);
  });

  it("el asistente pone las líneas elegidas al final, como subrejilla de la ficha (válida)", async () => {
    const { planInicial, generarContenido } = await import("../src/index.js");
    const fam = esquema.tablas.find((t) => t.id === "FAM_M")!;
    const plan = { ...planInicial(fam, esquema), lineas: ["ARTICULOS", "NO_EXISTE"] };
    const r = generarContenido(plan, fam, esquema);
    const ultimo = r.nodos[r.nodos.length - 1]!;
    expect(ultimo).toMatchObject({ tipo: "subrejilla", props: { titulo: "Artículos", tabla: "ART_M", campoEnlace: "FAM", valorEnlace: "#ID" } });
    expect(r.avisos).toContainEqual(expect.stringContaining("NO_EXISTE"));
    const consulta = generarContenido({ ...plan, uso: "consulta", lineas: ["ARTICULOS"] }, fam, esquema);
    expect(consulta.nodos.at(-1)!.props).toMatchObject({ permitirAlta: false, permitirEditar: false, permitirEliminar: false });
  });
});

describe("comandos «Leer ficha de maestro» y «Cargar plurales»", () => {
  it("el editor rellena la tabla del maestro y la del plural (completar)", async () => {
    const { buscarComando } = await import("../src/index.js");
    const leer = buscarComando("leerMaestro")!;
    expect(leer.completar!({ cmd: "leerMaestro", puntero: "FAM" }, { esquema, tabla: "ART_M" })).toEqual({ tabla: "FAM_M" });
    expect(leer.completar!({ cmd: "leerMaestro", puntero: "NAME" }, { esquema, tabla: "ART_M" })).toEqual({});
    const plurales = buscarComando("cargarPlurales")!;
    expect(plurales.completar!({ cmd: "cargarPlurales", plural: "ARTICULOS" }, { esquema, tabla: "FAM_M" })).toEqual({ tabla: "ART_M", campoEnlace: "FAM" });
  });

  it("peticiones al servidor: la tabla sale de la definición; del navegador solo el valor", async () => {
    const { peticionDatos } = await import("../src/index.js");
    expect(peticionDatos({ cmd: "leerMaestro", puntero: "FAM", tabla: "FAM_M", variable: "F" }, { clave: "VTA" })).toEqual({ ok: true, peticion: { op: "leer", tabla: "FAM_M", clave: "VTA", campos: [] } });
    expect(peticionDatos({ cmd: "leerMaestro", puntero: "FAM", tabla: "FAM_M", variable: "F" }, { clave: "" })).toMatchObject({ ok: false, motivo: "El puntero está vacío" });
    expect(peticionDatos({ cmd: "cargarPlurales", plural: "ARTICULOS", tabla: "ART_M", campoEnlace: "FAM", orden: ["ID"], variable: "L" }, { filtros: ["VTA"] })).toMatchObject({
      ok: true,
      peticion: { op: "lista", tabla: "ART_M", filtros: [{ campo: "FAM", op: "eq", valor: "VTA" }], orden: ["ID"] },
    });
  });

  it("el validador comprueba el puntero, el plural y las variables", async () => {
    const r = validarEstructura(leer("app.json"), paginas());
    const c = structuredClone(r.cargada!);
    const pm = c.paginas.find((p) => p.id === "maestros_prueba")!;
    const ins = (id: string) => pm.manejadores[id]!.instrucciones[0]!;
    ins("LEER").tabla = "OTRA_M";
    ins("CONTAR").plural = "NO_EXISTE";
    const msgs = validarApp(c, esquema).filter((p) => p.nivel === "error" && p.donde.includes("maestros_prueba")).map((p) => p.mensaje);
    expect(msgs).toContainEqual(expect.stringContaining("FAM apunta a FAM_M, no a OTRA_M"));
    expect(msgs).toContainEqual(expect.stringContaining("FAM_M no tiene el plural «NO_EXISTE». Tiene: ARTICULOS"));
  });
});
