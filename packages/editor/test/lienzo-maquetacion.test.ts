import { describe, expect, it } from "vitest";
import { aplicarOperaciones, buscarNodo, type AppCargada, type Nodo, type Pagina } from "@velneo-builder/modelo";
import {
  ajustar,
  operacionAnadirColumnas,
  operacionAnchoColumna,
  operacionesAlinear,
  operacionesIgualar,
  operacionesOrdenarPorPosicion,
  operacionesRepartir,
  operacionesSoltarCampos,
  operacionMoverColumna,
  operacionOrdenTab,
  operacionQuitarColumna,
} from "../lib/lienzo";

const pagina: Pagina = {
  id: "p",
  ruta: "/p",
  fuentes: {},
  manejadores: {},
  conexiones: [],
  variables: {},
  raiz: {
    id: "raiz",
    tipo: "seccion",
    hijos: [
      {
        id: "libre",
        tipo: "layout",
        props: { tipo: "libre" },
        hijos: [
          { id: "a", tipo: "boton", props: { texto: "a" }, posicion: { x: 200, y: 50 }, tamano: { ancho: 100, alto: 30 } },
          { id: "b", tipo: "boton", props: { texto: "b" }, posicion: { x: 0, y: 0 }, tamano: { ancho: 50 } },
          { id: "c", tipo: "boton", props: { texto: "c" }, posicion: { x: 100, y: 3 } },
        ],
      },
      { id: "rj", tipo: "layout", props: { tipo: "rejilla" }, hijos: [{ id: "r1", tipo: "texto", props: { texto: "x" }, tamano: { columnas: 2 } }, { id: "r2", tipo: "texto", props: { texto: "y" } }] },
      { id: "g", tipo: "rejilla", props: { fuente: "l", columnas: ["ID", { campo: "NAME", titulo: "Nombre" }] } },
      { id: "f", tipo: "formulario", props: { fuente: "r" }, hijos: [{ id: "cid", tipo: "campo", props: { campo: "ID" } }] },
    ],
  },
} as unknown as Pagina;
const app = { app: {}, paginas: [pagina] } as unknown as AppCargada;
const aplicar = (ops: Parameters<typeof aplicarOperaciones>[1]) => aplicarOperaciones(app, ops).app.paginas[0]!.raiz;
const nodo = (raiz: Nodo, id: string) => buscarNodo(raiz, id)!.nodo;
const cajas = { a: { x: 200, y: 50, ancho: 100, alto: 30 }, b: { x: 0, y: 0, ancho: 50, alto: 20 }, c: { x: 100, y: 3, ancho: 160, alto: 40 } };

describe("lienzo: barra de maquetación", () => {
  it("cuadrícula", () => {
    expect(ajustar(23, 10)).toBe(20);
    expect(ajustar(25.4, 0)).toBe(25);
  });
  it("alinear con la referencia (la última seleccionada)", () => {
    const r = aplicar(operacionesAlinear(pagina, ["b", "c", "a"], "derecha", cajas, "a"));
    expect(nodo(r, "b").posicion).toEqual({ x: 250, y: 0 });
    expect(nodo(r, "c").posicion).toEqual({ x: 140, y: 3 });
    const r2 = aplicar(operacionesAlinear(pagina, ["b", "a"], "centroV", cajas, "a"));
    expect(nodo(r2, "b").posicion).toEqual({ x: 0, y: 55 });
  });
  it("repartir deja quietos los extremos", () => {
    const ops = operacionesRepartir(pagina, ["a", "b", "c"], "h", cajas);
    // b 0..50, c, a 200..300: hueco = (300 - 0 - 310) / 2 = -5 → c en 45
    expect(aplicar(ops) && nodo(aplicar(ops), "c").posicion).toEqual({ x: 45, y: 3 });
    expect(operacionesRepartir(pagina, ["a", "b"], "h", cajas)).toEqual([]);
  });
  it("igualar: px en libre, columnas en rejilla", () => {
    const r = aplicar(operacionesIgualar(pagina, ["b", "c", "a"], "tamano", "a", cajas));
    expect(nodo(r, "b").tamano).toEqual({ ancho: 100, alto: 30 });
    expect(nodo(r, "c").tamano).toEqual({ ancho: 100, alto: 30 });
    const r2 = aplicar(operacionesIgualar(pagina, ["r2", "r1"], "ancho", "r1", {}));
    expect(nodo(r2, "r2").tamano).toEqual({ columnas: 2 });
  });
});

describe("lienzo: orden de tabulación", () => {
  it("pulsar en secuencia pone cada uno en su puesto", () => {
    let raiz = aplicar([operacionOrdenTab(pagina, "c", 0)!]);
    expect(raiz.hijos![0]!.hijos!.map((h) => h.id)).toEqual(["c", "a", "b"]);
    expect(operacionOrdenTab(pagina, "a", 0)).toBeNull();
    raiz = aplicar(operacionesOrdenarPorPosicion(pagina, "libre"));
    expect(raiz.hijos![0]!.hijos!.map((h) => h.id)).toEqual(["b", "c", "a"]);
  });
});

describe("lienzo: columnas de la rejilla de datos", () => {
  it("añadir, sin repetir", () => {
    const { op, repetidos } = operacionAnadirColumnas(pagina, "g", ["PRV", "ID"], 1);
    expect(repetidos).toEqual(["ID"]);
    expect((nodo(aplicar([op!]), "g").props as { columnas: unknown[] }).columnas).toEqual(["ID", "PRV", { campo: "NAME", titulo: "Nombre" }]);
  });
  it("mover, quitar y ancho", () => {
    expect((nodo(aplicar([operacionMoverColumna(pagina, "g", 0, 2)!]), "g").props as { columnas: unknown[] }).columnas).toEqual([{ campo: "NAME", titulo: "Nombre" }, "ID"]);
    expect(operacionMoverColumna(pagina, "g", 0, 1)).toBeNull();
    expect((nodo(aplicar([operacionQuitarColumna(pagina, "g", 0)!]), "g").props as { columnas: unknown[] }).columnas).toEqual([{ campo: "NAME", titulo: "Nombre" }]);
    const r = aplicar([operacionAnchoColumna(pagina, "g", 0, 120)!]);
    expect((nodo(r, "g").props as { columnas: unknown[] }).columnas[0]).toEqual({ campo: "ID", ancho: 120 });
    expect((nodo(aplicar([operacionAnchoColumna(pagina, "g", 1, undefined)!]), "g").props as { columnas: unknown[] }).columnas[1]).toEqual({ campo: "NAME", titulo: "Nombre" });
  });
});

describe("lienzo: asistente de campos", () => {
  it("varios campos → rejilla de 2 columnas; los que ya están no se repiten", () => {
    const r = operacionesSoltarCampos(pagina, "f", 1, ["ID", "NAME", "PRV"]);
    expect(r.repetidos).toEqual(["ID"]);
    const raiz = aplicar(r.ops);
    const l = nodo(raiz, r.seleccion!);
    expect(l).toMatchObject({ tipo: "layout", props: { tipo: "rejilla", columnas: 2 } });
    expect(l.hijos!.map((h) => (h.props as { campo: string }).campo)).toEqual(["NAME", "PRV"]);
  });
  it("uno solo, o dentro de una rejilla ya hecha: sueltos", () => {
    const r = operacionesSoltarCampos(pagina, "f", 0, ["NAME"]);
    expect(nodo(aplicar(r.ops), "f").hijos!.map((h) => h.id)).toEqual(["campo_name", "cid"]);
    expect(operacionesSoltarCampos(pagina, "f", 0, ["ID"]).ops).toEqual([]);
  });
});
