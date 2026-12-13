import { describe, expect, it } from "vitest";
import { aplicarOperaciones, type AppCargada, type Pagina } from "@velneo-builder/modelo";
import { indiceDeCaida, operacionMover, operacionesEnvolver, operacionesQuitarLayout, operacionPegar, puedeCaer } from "../lib/lienzo";

const caja = (x: number, y: number, ancho = 100, alto = 30) => ({ x, y, ancho, alto });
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
      { id: "t1", tipo: "texto", props: { texto: "a" } },
      { id: "l", tipo: "layout", props: { tipo: "horizontal" }, hijos: [{ id: "b1", tipo: "boton", props: { texto: "x" }, tamano: { ancho: 100 } }] },
      { id: "f", tipo: "formulario", props: { fuente: "r" }, hijos: [] },
    ],
  },
} as unknown as Pagina;
const app = { app: {}, paginas: [pagina] } as unknown as AppCargada;
const aplicar = (ops: Parameters<typeof aplicarOperaciones>[1]) => aplicarOperaciones(app, ops).app.paginas[0]!.raiz;

describe("lienzo: soltar", () => {
  it("índice según la dirección del layout", () => {
    const vert = [caja(0, 0), caja(0, 40), caja(0, 80)];
    expect(indiceDeCaida("vertical", vert, 50, 10)).toBe(0);
    expect(indiceDeCaida("vertical", vert, 50, 60)).toBe(2);
    expect(indiceDeCaida("vertical", vert, 50, 200)).toBe(3);
    const hor = [caja(0, 0), caja(110, 0)];
    expect(indiceDeCaida("horizontal", hor, 120, 5)).toBe(1);
    expect(indiceDeCaida("horizontal", hor, 300, 5)).toBe(2);
    const rej = [caja(0, 0), caja(110, 0), caja(0, 40), caja(110, 40)];
    expect(indiceDeCaida("rejilla", rej, 180, 50)).toBe(4);
    expect(indiceDeCaida("rejilla", rej, 20, 45)).toBe(2);
  });
  it("qué puede caer y dónde", () => {
    expect(puedeCaer(pagina, "boton", "t1")).toMatchObject({ ok: false });
    expect(puedeCaer(pagina, "campo", "l")).toMatchObject({ ok: false, motivo: expect.stringContaining("formulario") });
    expect(puedeCaer(pagina, "campo", "f")).toEqual({ ok: true });
    expect(puedeCaer(pagina, "layout", "l", "l")).toMatchObject({ ok: false });
  });
  it("mover corrige el índice en el mismo padre", () => {
    expect(operacionMover(pagina, "t1", "raiz", 2)).toMatchObject({ posicion: 1 });
    expect(operacionMover(pagina, "t1", "raiz", 0)).toBeNull();
    expect(operacionMover(pagina, "f", "raiz", 0)).toMatchObject({ posicion: 0 });
  });
});

describe("lienzo: envolver, quitar y pegar", () => {
  it("envolver en un layout y quitarlo deja todo como estaba", () => {
    const e = operacionesEnvolver(pagina, "t1", "vertical")!;
    const r = aplicar(e.ops);
    expect(r.hijos![0]).toMatchObject({ id: e.id, tipo: "layout", hijos: [{ id: "t1" }] });
    const q = operacionesQuitarLayout({ ...pagina, raiz: r }, "l")!;
    const r2 = aplicarOperaciones({ ...app, paginas: [{ ...pagina, raiz: r }] } as AppCargada, q).app.paginas[0]!.raiz;
    expect(r2.hijos!.map((h) => h.id)).toEqual([e.id, "b1", "f"]);
    expect(r2.hijos![1]!.tamano).toBeUndefined();
  });
  it("pegar renombra los ids", () => {
    const { op, id } = operacionPegar(pagina, pagina.raiz.hijos![1]!, "raiz", 3);
    expect(id).not.toBe("l");
    const r = aplicar([op]);
    expect(r.hijos!.length).toBe(4);
    expect(r.hijos![3]!.hijos![0]!.id).not.toBe("b1");
  });
});
