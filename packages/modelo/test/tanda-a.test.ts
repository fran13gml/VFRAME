import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { declaracion, propiedadesDe, validarApp as validar, validarEstructura } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
const comprobar = (hijos: unknown[], conexiones: unknown[] = []) => {
  const pagina = { id: "articulos", ruta: "/articulos/:clave", fuentes: { art: { tipo: "registro", tabla: "ART_M", clave: "param.clave" } }, conexiones, manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos } };
  const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
  const estructura = r.problemas.filter((x) => x.nivel === "error").map((x) => x.mensaje);
  return { estructura, problemas: r.cargada ? validar(r.cargada, esquema()) : [] };
};
const mensajes = (p: { problemas: { mensaje: string; nivel: string }[] }, nivel: string) => p.problemas.filter((x) => x.nivel === nivel).map((x) => x.mensaje);

describe("lote v1, tanda A: declaraciones", () => {
  it("están los seis, con sus propiedades y lo que admiten", () => {
    for (const t of ["grupo", "espaciador", "aviso", "etiquetaValor", "icono", "imagen"]) expect(declaracion(t), t).toBeDefined();
    expect(declaracion("grupo")!.hijos).toBe(true);
    expect(declaracion("imagen")!.hijos).toBe(false);
    expect(declaracion("aviso")!.senales?.map((s) => s.id)).toEqual(["alPulsarAccion"]);
    const props = (t: string) => propiedadesDe(declaracion(t)!.propiedades).map(([k]) => k);
    expect(props("grupo")).toEqual(expect.arrayContaining(["titulo", "tituloDatos", "plegable", "recordar", "botonesEnCabecera"]));
    expect(props("etiquetaValor")).toEqual(expect.arrayContaining(["valor", "formato", "copiable", "enlacePagina", "enlaceParametros"]));
    expect(propiedadesDe(declaracion("icono")!.propiedades).find(([k]) => k === "nombre")![2].editor.control).toBe("icono");
  });
  it("el nombre del icono es kebab-case y la imagen tiene valores por defecto", () => {
    const icono = declaracion("icono")!.propiedades;
    expect(icono.safeParse({ nombre: "triangle-alert" }).success).toBe(true);
    expect(icono.safeParse({ nombre: "TriangleAlert" }).success).toBe(false);
    expect(declaracion("imagen")!.propiedades.parse({})).toMatchObject({ origen: "campo", ajuste: "contener", alto: 160, redondeo: "suave", ampliar: true });
  });
});

describe("lote v1, tanda A: validador", () => {
  it("espaciador: sin efecto en rejilla o libre, y el expandible fuera de un layout", () => {
    const r = comprobar([
      { id: "e1", tipo: "espaciador" },
      { id: "l", tipo: "layout", props: { tipo: "rejilla" }, hijos: [{ id: "e2", tipo: "espaciador", props: { tipo: "fijo", tamano: 8 } }] },
      { id: "h", tipo: "layout", props: { tipo: "horizontal" }, hijos: [{ id: "e3", tipo: "espaciador" }] },
    ]);
    expect(r.estructura).toEqual([]);
    const a = mensajes(r, "aviso");
    expect(a.some((m) => m.startsWith("e1:"))).toBe(true);
    expect(a.some((m) => m.startsWith("e2:") && m.includes("rejilla"))).toBe(true);
    expect(a.some((m) => m.startsWith("e3:"))).toBe(false);
  });
  it("imagen de un campo: dentro de una ficha y de tipo imagen; recurso con ruta segura", () => {
    const r = comprobar([
      { id: "suelta", tipo: "imagen", props: { campo: "IMG" } },
      { id: "f", tipo: "formulario", props: { fuente: "art" }, hijos: [
        { id: "buena", tipo: "imagen", props: { campo: "IMG" } },
        { id: "mala", tipo: "imagen", props: { campo: "NAME" } },
      ] },
      { id: "logo", tipo: "imagen", props: { origen: "recurso", recurso: "img/logo.png" } },
      { id: "fuera", tipo: "imagen", props: { origen: "recurso", recurso: "../secreto.png" } },
    ]);
    const e = mensajes(r, "error");
    expect(e.some((m) => m.startsWith("suelta:") && m.includes("ficha"))).toBe(true);
    expect(e.some((m) => m.startsWith("mala:") && m.includes("no una imagen"))).toBe(true);
    expect(e.some((m) => m.startsWith("buena:"))).toBe(false);
    expect(e.some((m) => m.startsWith("logo:"))).toBe(false);
    expect(e.some((m) => m.startsWith("fuera:"))).toBe(true);
  });
  it("aviso con acción sin manejador: avisa", () => {
    const r = comprobar([{ id: "av", tipo: "aviso", props: { texto: "x", textoAccion: "Ver" } }]);
    expect(mensajes(r, "aviso")).toContain("El botón del aviso no hace nada: conéctale un manejador a «Al pulsar la acción»");
  });
});
