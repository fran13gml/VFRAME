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
