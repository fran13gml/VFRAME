import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aplicarOperaciones,
  arbolCarpetas,
  ErrorCarpeta,
  Historial,
  normalizarCarpeta,
  operacionesBorrarCarpeta,
  operacionesCambiarRutaCarpeta,
  operacionesCrearCarpeta,
  operacionesMoverPagina,
  todasLasCarpetas,
  validarEstructura,
  type AppCargada,
  type Operacion,
} from "../src/index.js";

const EJEMPLO = new URL("../../../ejemplos/articulos/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, EJEMPLO), "utf8"));
function app(): AppCargada {
  const r = validarEstructura(leer("app.json"), ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) })));
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}
const aplicar = (a: AppCargada, ops: Operacion[]) => aplicarOperaciones(a, ops).app;
const carpetaDe = (a: AppCargada, id: string) => a.paginas.find((p) => p.id === id)!.carpeta;

/** Comercial / Ventas (con "articulos") / Ventas/Clientes (con "ficha_articulo") */
function conCarpetas(): AppCargada {
  let a = app();
  a = aplicar(a, operacionesCrearCarpeta(a, "", "Ventas").ops);
  a = aplicar(a, operacionesCrearCarpeta(a, "Ventas", "Clientes").ops);
  a = aplicar(a, operacionesCrearCarpeta(a, "", "Comercial").ops);
  a = aplicar(a, operacionesMoverPagina(a, "articulos", "Ventas"));
  a = aplicar(a, operacionesMoverPagina(a, "ficha_articulo", "Ventas/Clientes"));
  return a;
}

describe("carpetas del editor", () => {
  it("formato: nombres separados por /, sin espacios en los bordes; se normaliza lo escrito", () => {
    expect(normalizarCarpeta("  Ventas //  Clientes  activos / ")).toBe("Ventas/Clientes activos");
    const a = app();
    const r = validarEstructura({ ...a.app, carpetas: ["Ventas", "Ventas/ Clientes"] }, a.paginas.map((p) => ({ fichero: `paginas/${p.id}.json`, datos: p })));
    expect(r.problemas.some((p) => p.mensaje.includes("carpeta"))).toBe(true);
  });

  it("árbol: carpetas primero y todo por nombre; las páginas sin carpeta en la raíz", () => {
    const a = conCarpetas();
    const r = arbolCarpetas(a);
    expect(r.carpetas.map((c) => c.nombre)).toEqual(["Comercial", "Ventas"]);
    const ventas = r.carpetas[1]!;
    expect(ventas.paginas.map((p) => p.id)).toEqual(["articulos"]);
    expect(ventas.carpetas[0]).toMatchObject({ nombre: "Clientes", ruta: "Ventas/Clientes" });
    expect(ventas.carpetas[0]!.paginas.map((p) => p.id)).toEqual(["ficha_articulo"]);
    expect(r.paginas).toEqual([]);
  });

  it("las carpetas vacías se guardan en app.json; una carpeta que solo usa una página también aparece", () => {
    const a = conCarpetas();
    expect(a.app.carpetas).toEqual(["Comercial", "Ventas", "Ventas/Clientes"]);
    // Página con una carpeta no declarada (hecha a mano): aparece igualmente, con sus antepasadas.
    const b = { ...a, app: { ...a.app, carpetas: undefined }, paginas: a.paginas.map((p) => (p.id === "articulos" ? { ...p, carpeta: "Compras/Proveedores" } : p)) } as AppCargada;
    expect(todasLasCarpetas(b)).toEqual(["Compras", "Compras/Proveedores", "Ventas", "Ventas/Clientes"]);
  });

  it("no se repiten nombres (sin distinguir mayúsculas) ni se aceptan vacíos", () => {
    const a = conCarpetas();
    expect(() => operacionesCrearCarpeta(a, "", "ventas")).toThrow(ErrorCarpeta);
    expect(() => operacionesCrearCarpeta(a, "", "   ")).toThrow(ErrorCarpeta);
  });

  it("renombrar arrastra subcarpetas y páginas; deshacer lo deja todo como estaba", () => {
    const a = conCarpetas();
    const ops = operacionesCambiarRutaCarpeta(a, "Ventas", "Comercial/Ventas");
    const h = new Historial().hacer(a, ops, "Mover carpeta");
    const b = h.app;
    expect(b.app.carpetas).toEqual(["Comercial", "Comercial/Ventas", "Comercial/Ventas/Clientes"]);
    expect(carpetaDe(b, "articulos")).toBe("Comercial/Ventas");
    expect(carpetaDe(b, "ficha_articulo")).toBe("Comercial/Ventas/Clientes");
    const vuelta = h.historial.deshacer(b)!;
    expect(vuelta.app).toEqual(a);
  });

  it("una carpeta no puede ir dentro de sí misma ni chocar con otra", () => {
    const a = conCarpetas();
    expect(() => operacionesCambiarRutaCarpeta(a, "Ventas", "Ventas/Clientes/Ventas")).toThrow(/sí misma/);
    expect(() => operacionesCambiarRutaCarpeta(a, "Comercial", "Ventas")).toThrow(/Ya existe/);
  });

  it("borrar una carpeta sube su contenido a la de arriba (no se pierde ninguna página)", () => {
    const a = conCarpetas();
    const b = aplicar(a, operacionesBorrarCarpeta(a, "Ventas"));
    expect(b.app.carpetas).toEqual(["Clientes", "Comercial"]);
    expect(carpetaDe(b, "articulos")).toBeUndefined();
    expect(carpetaDe(b, "ficha_articulo")).toBe("Clientes");
    const c = aplicar(a, operacionesBorrarCarpeta(a, "Ventas/Clientes"));
    expect(carpetaDe(c, "ficha_articulo")).toBe("Ventas");
  });

  it("mover una página solo toca esa página (y declara la carpeta si hacía falta)", () => {
    const a = conCarpetas();
    const ops = operacionesMoverPagina(a, "articulos", "Comercial");
    expect(ops).toEqual([{ op: "cambiarPagina", pagina: "articulos", ruta: ["carpeta"], valor: "Comercial" }]);
    expect(operacionesMoverPagina(a, "articulos", "Ventas")).toEqual([]);
    const sacar = aplicar(a, operacionesMoverPagina(a, "articulos", ""));
    expect(carpetaDe(sacar, "articulos")).toBeUndefined();
    const nueva = operacionesMoverPagina(a, "articulos", "Almacén");
    expect(nueva[0]).toMatchObject({ op: "cambiarApp", ruta: ["carpetas"] });
  });

  it("la app sigue siendo válida con carpetas (no afectan a rutas ni al runtime)", () => {
    const a = conCarpetas();
    const r = validarEstructura(a.app, a.paginas.map((p) => ({ fichero: `paginas/${p.id}.json`, datos: p })));
    expect(r.problemas.filter((p) => p.nivel === "error")).toEqual([]);
  });
});
