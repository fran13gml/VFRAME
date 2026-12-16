import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { camposUsados, planDeDatos, validarEstructura, type App, type Pagina } from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const r = validarEstructura(leer("app.json"), readdirSync(new URL("paginas/", DIR)).map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) })));
const app = r.cargada!.app as App;
const pagina = (id: string) => r.cargada!.paginas.find((p) => p.id === id) as Pagina;
const esquema = leer("esquema.lock.json") as EsquemaLock;

describe("plan de datos de una página", () => {
  it("lista: tabla, campos que usa la página (con la clave), orden, tamaño y quién la usa", () => {
    const plan = planDeDatos(app, pagina("articulos"), esquema, "admin");
    const l = plan.llamadas.find((x) => x.fuente === "articulos" && x.tipo === "lista")!;
    expect(l).toMatchObject({ tabla: "ART_M", estado: "pide", orden: ["NAME"], tamano: 20 });
    expect(l.campos).toContain("ID");
    expect([...(camposUsados(pagina("articulos")).get("articulos") ?? [])].every((c) => l.campos.includes(c))).toBe(true);
    expect(l.usadaPor.length).toBeGreaterThan(0);
  });

  it("los indicadores y gráficos de una fuente: una sola lectura completa con la unión de campos", () => {
    const plan = planDeDatos(app, pagina("graficos_prueba"), esquema, "admin");
    const completas = plan.llamadas.filter((x) => x.tipo === "completa");
    expect(completas).toHaveLength(1);
    expect(completas[0]!.campos).toEqual(["ALT_TIM", "EMP", "FAM", "PVP"]);
    expect(completas[0]!.usadaPor.length).toBe(4);
    // Y la lista de la página no se pide: nadie usa sus 20 primeras filas.
    expect(plan.llamadas.find((x) => x.tipo === "lista")).toMatchObject({ estado: "noSePide", motivo: expect.stringContaining("Solo la leen entera") });
  });

  it("las reglas de datos aparecen como filtros obligatorios (salvo para los roles exentos)", () => {
    const conReglas = { ...app, reglasDatos: { ART_M: { filtros: [{ campo: "FAM", op: "ne" as const, valor: "'SUM'" }], alta: {}, exentos: ["jefe"] } } } as App;
    const l = planDeDatos(conReglas, pagina("articulos"), esquema, "admin").llamadas.find((x) => x.fuente === "articulos")!;
    expect(l.filtros).toContainEqual({ campo: "FAM", op: "ne", valor: "'SUM'", origen: "regla" });
    const exento = planDeDatos(conReglas, pagina("articulos"), esquema, "jefe").llamadas.find((x) => x.fuente === "articulos")!;
    expect(exento.filtros.some((f) => f.origen === "regla")).toBe(false);
  });

  it("avisos: fuente sin usar, demasiadas filas, la misma lectura dos veces, campos a mano que nadie usa", () => {
    const p = structuredClone(pagina("articulos")) as Pagina & { fuentes: Record<string, unknown> };
    p.fuentes.huerfana = <never>{ tipo: "lista", tabla: "ART_M", orden: ["NAME"], pagina: 500, filtros: [], campos: ["NAME", "PVP"] };
    p.fuentes.gemela = <never>{ tipo: "lista", tabla: "ART_M", orden: ["NAME"], pagina: 20, filtros: [] };
    const plan = planDeDatos(app, validarEstructura(leer("app.json"), [{ fichero: "paginas/articulos.json", datos: p }]).cargada!.paginas[0]!, esquema, "admin");
    const textos = plan.avisos.map((a) => a.texto).join("\n");
    expect(textos).toMatch(/«huerfana» no la usa ningún componente/);
    expect(textos).toMatch(/«huerfana» pide 500 filas/);
    expect(textos).toMatch(/«articulos» y «(huerfana|gemela)» leen lo mismo/);
    expect(textos).toMatch(/«huerfana» pide NAME, PVP, que no usa/);
  });

  it("pestañas cerradas: lo de dentro no se pide; el contador, solo el total", () => {
    const plan = planDeDatos(app, pagina("pestanas_prueba"), esquema, "admin");
    const estados = plan.llamadas.filter((x) => x.tipo !== "completa").map((x) => x.estado);
    expect(estados).toContain("pide");
    expect(estados.some((e) => e !== "pide")).toBe(true);
    for (const l of plan.llamadas.filter((x) => x.estado !== "pide")) expect(l.motivo).toBeTruthy();
  });
});
