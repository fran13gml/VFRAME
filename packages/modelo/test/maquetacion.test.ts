import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { declaracion, clasesLayout, estiloCelda, estiloLayout, Medida, pesoDe } from "../src/index.js";

describe("maquetación (layouts de Velneo)", () => {
  it("medidas: auto, px y proporcional", () => {
    expect(Medida.safeParse("auto").success).toBe(true);
    expect(Medida.safeParse(240).success).toBe(true);
    expect(Medida.safeParse("2*").success).toBe(true);
    expect(Medida.safeParse("2x").success).toBe(false);
    expect(pesoDe("1.5*")).toBe(1.5);
    expect(pesoDe(120)).toBeNull();
  });
  it("estilo del contenedor por tipo", () => {
    expect(estiloLayout({ tipo: "horizontal", alineacionH: "justificado", espaciado: 8 })).toMatchObject({ display: "flex", flexDirection: "row", justifyContent: "space-between", gap: 8 });
    expect(estiloLayout({ tipo: "rejilla", columnas: 3 })).toMatchObject({ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))" });
    expect(estiloLayout({ tipo: "flujo" })).toMatchObject({ flexWrap: "wrap" });
    expect(estiloLayout({ tipo: "libre", alto: 400 })).toMatchObject({ position: "relative", height: 400 });
    expect(estiloLayout({})).toMatchObject({ flexDirection: "column", alignItems: "stretch" });
  });
  it("ancho/alto en layout de cada hijo", () => {
    expect(estiloCelda("horizontal", { ancho: 200 })).toMatchObject({ flex: "0 0 200px" });
    expect(estiloCelda("horizontal", { ancho: "2*" })).toMatchObject({ flex: "2 1 0" });
    expect(estiloCelda("horizontal", undefined)).toMatchObject({ flex: "0 1 auto" });
    expect(estiloCelda("rejilla", { columnas: 2 })).toMatchObject({ gridColumn: "span 2" });
    expect(estiloCelda("libre", { ancho: 120, alto: 40 }, { x: 10, y: 20 })).toMatchObject({ position: "absolute", left: 10, top: 20, width: 120, height: 40 });
    expect(estiloCelda("vertical", { alto: "1*" })).toMatchObject({ flex: "1 1 0" });
  });
  it("una columna en el móvil (clases) y el componente está declarado", () => {
    expect(clasesLayout({ tipo: "horizontal" })).toBe("vf-layout vf-horizontal vf-apilar");
    expect(clasesLayout({ tipo: "horizontal", apilarEnMovil: false })).toBe("vf-layout vf-horizontal");
    expect(clasesLayout({ tipo: "vertical" })).toBe("vf-layout vf-vertical");
    expect(declaracion("layout")?.hijos).toBe(true);
  });
});

import { validarApp as validar, validarEstructura } from "../src/index.js";
import { esquema } from "./apoyo.js";
describe("validación de la maquetación", () => {
  it("avisa de tamaño fuera de un layout y posición fuera de uno libre", () => {
    const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
    const pagina = { id: "articulos", ruta: "/articulos", fuentes: {}, raiz: { id: "r", tipo: "seccion", hijos: [
        { id: "t", tipo: "texto", props: { texto: "a" }, tamano: { ancho: 100 } },
        { id: "l", tipo: "layout", props: { tipo: "horizontal" }, hijos: [{ id: "b", tipo: "texto", props: { texto: "b" }, posicion: { x: 1, y: 2 }, tamano: { columnas: 2 } }] },
      ] } };
    const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
    expect(r.problemas.filter((x) => x.nivel === "error")).toEqual([]);
    const m = validar(r.cargada!, esquema()).filter((x) => x.nivel === "aviso").map((x) => x.mensaje);
    expect(m).toContain("t no está dentro de un layout: su tamaño no tiene efecto");
    expect(m).toContain("b no está en un layout libre: su posición no tiene efecto");
    expect(m).toContain("b: «columnas que ocupa» solo vale en un layout de rejilla");
  });
});
