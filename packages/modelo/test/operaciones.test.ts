import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aplicarOperacion,
  aplicarOperaciones,
  buscarNodo,
  duplicarNodo,
  ErrorOperacion,
  Historial,
  idLibre,
  validarApp,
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

const ids = (a: AppCargada, pagina = "articulos") => (a.paginas.find((p) => p.id === pagina)!.raiz.hijos ?? []).map((h) => h.id);

/** Aplicar y deshacer deja la app exactamente igual. */
function idaYVuelta(a: AppCargada, o: Operacion) {
  const r = aplicarOperacion(a, o);
  const vuelta = aplicarOperacion(r.app, r.inversa);
  expect(vuelta.app).toEqual(a);
  return r;
}

describe("operaciones de edición", () => {
  it("insertar y borrar nodos, con inversa exacta; la app original no cambia", () => {
    const a = app();
    const copia = structuredClone(a);
    const r = idaYVuelta(a, { op: "insertarNodo", pagina: "articulos", padre: "principal", posicion: 1, nodo: { id: "aviso1", tipo: "texto", props: { texto: "Hola" } } });
    expect(ids(r.app)[1]).toBe("aviso1");
    expect(a).toEqual(copia);
    idaYVuelta(a, { op: "borrarNodo", pagina: "articulos", nodo: "nuevo" });
  });

  it("insertar con un id que ya existe (también dentro del subárbol) se rechaza", () => {
    const a = app();
    expect(() => aplicarOperacion(a, { op: "insertarNodo", pagina: "articulos", padre: "principal", posicion: 0, nodo: { id: "nuevo", tipo: "texto" } })).toThrow(ErrorOperacion);
    expect(() =>
      aplicarOperacion(a, { op: "insertarNodo", pagina: "articulos", padre: "principal", posicion: 0, nodo: { id: "x", tipo: "seccion", hijos: [{ id: "nuevo", tipo: "texto" }] } }),
    ).toThrow(/Ya hay un nodo "nuevo"/);
  });

  it("mover dentro del mismo padre y a otro padre; nunca dentro de sí mismo", () => {
    const a = app();
    const antes = ids(a);
    const r = idaYVuelta(a, { op: "moverNodo", pagina: "articulos", nodo: antes[0]!, padre: "principal", posicion: 2 });
    expect(ids(r.app)).toEqual([antes[1], antes[2], antes[0], ...antes.slice(3)]);
    const f = app();
    idaYVuelta(f, { op: "moverNodo", pagina: "ficha_articulo", nodo: "c_name", padre: "principal", posicion: 0 });
    expect(() => aplicarOperacion(f, { op: "moverNodo", pagina: "ficha_articulo", nodo: "ficha", padre: "c_name", posicion: 0 })).toThrow(/dentro de sí mismo/);
    expect(() => aplicarOperacion(f, { op: "moverNodo", pagina: "ficha_articulo", nodo: "principal", padre: "ficha", posicion: 0 })).toThrow(/raíz/);
  });

  it("cambiar propiedades, condiciones y eventos; quitar una propiedad", () => {
    const a = app();
    const r1 = idaYVuelta(a, { op: "cambiarNodo", pagina: "articulos", nodo: "nuevo", ruta: ["props", "texto"], valor: "Alta" });
    expect(buscarNodo(r1.app.paginas[0]!.raiz, "nuevo")!.nodo.props!.texto).toBe("Alta");
    const r2 = idaYVuelta(a, { op: "cambiarNodo", pagina: "articulos", nodo: "nuevo", ruta: ["visibleSi"], valor: "usuario.rol = 'admin'" });
    expect(buscarNodo(r2.app.paginas[0]!.raiz, "nuevo")!.nodo.visibleSi).toBe("usuario.rol = 'admin'");
    const r3 = idaYVuelta(r2.app, { op: "cambiarNodo", pagina: "articulos", nodo: "nuevo", ruta: ["visibleSi"], valor: undefined });
    expect("visibleSi" in buscarNodo(r3.app.paginas[0]!.raiz, "nuevo")!.nodo).toBe(false);
    idaYVuelta(a, { op: "cambiarNodo", pagina: "ficha_articulo", nodo: "ficha", ruta: ["props", "valoresAlta", "EMP"], valor: "$EMPRESA" });
    expect(() => aplicarOperacion(a, { op: "cambiarNodo", pagina: "articulos", nodo: "nuevo", ruta: ["id"], valor: "x" })).toThrow(ErrorOperacion);
    expect(() => aplicarOperacion(a, { op: "cambiarNodo", pagina: "articulos", nodo: "nuevo", ruta: ["hijos"], valor: [] })).toThrow(ErrorOperacion);
  });

  it("páginas y app", () => {
    const a = app();
    const r = idaYVuelta(a, { op: "crearPagina", pagina: { id: "otra", ruta: "/otra", titulo: "Otra", fuentes: {}, manejadores: {}, conexiones: [], variables: {}, raiz: { id: "principal", tipo: "seccion" } } });
    expect(r.app.paginas.map((p) => p.id)).toEqual(["articulos", "ficha_articulo", "otra"]);
    idaYVuelta(a, { op: "borrarPagina", pagina: "articulos" });
    idaYVuelta(a, { op: "cambiarPagina", pagina: "articulos", ruta: ["titulo"], valor: "Catálogo" });
    idaYVuelta(a, { op: "cambiarPagina", pagina: "articulos", ruta: ["fuentes", "nueva"], valor: { tipo: "lista", tabla: "ART_M" } });
    idaYVuelta(a, { op: "cambiarApp", ruta: ["nombre"], valor: "Otro nombre" });
    expect(() => aplicarOperacion(a, { op: "cambiarPagina", pagina: "articulos", ruta: ["raiz"], valor: {} })).toThrow(ErrorOperacion);
  });

  it("un bloque es todo o nada", () => {
    const a = app();
    expect(() =>
      aplicarOperaciones(a, [
        { op: "cambiarApp", ruta: ["nombre"], valor: "X" },
        { op: "borrarNodo", pagina: "articulos", nodo: "no_existe" },
      ]),
    ).toThrow(ErrorOperacion);
    expect(a.app.nombre).not.toBe("X");
  });

  it("duplicar con ids nuevos, también en los hijos; el resultado sigue siendo válido", () => {
    const a = app();
    const o = duplicarNodo(a, "ficha_articulo", "ficha");
    const r = aplicarOperacion(a, o);
    const raiz = r.app.paginas[1]!.raiz;
    expect(raiz.hijos!.map((h) => h.id)).toEqual(["volver", "ficha", "ficha_2"]);
    expect(buscarNodo(raiz, "c_name_2")).not.toBeNull();
    expect(validarApp(r.app, null).filter((p) => p.mensaje.includes("repetido"))).toEqual([]);
  });

  it("ids libres", () => {
    expect(idLibre("rejilla", ["a"])).toBe("rejilla");
    expect(idLibre("rejilla", ["rejilla", "rejilla_2"])).toBe("rejilla_3");
    expect(idLibre("Mi Botón", [])).toBe("mi_Boton");
    expect(idLibre("2x", [])).toBe("x");
  });
});

describe("historial", () => {
  it("deshacer y rehacer", () => {
    let a = app();
    const original = a;
    let h = new Historial();
    ({ app: a, historial: h } = h.hacer(a, [{ op: "cambiarApp", ruta: ["nombre"], valor: "Uno" }], "Cambiar nombre"));
    ({ app: a, historial: h } = h.hacer(a, [{ op: "borrarNodo", pagina: "articulos", nodo: "nuevo" }], "Borrar botón"));
    expect(h.puedeDeshacer).toBe(true);
    const d1 = h.deshacer(a)!;
    expect(d1.etiqueta).toBe("Borrar botón");
    expect(ids(d1.app)).toContain("nuevo");
    const d2 = d1.historial.deshacer(d1.app)!;
    expect(d2.app).toEqual(original);
    expect(d2.historial.puedeDeshacer).toBe(false);
    const r1 = d2.historial.rehacer(d2.app)!;
    expect(r1.app.app.nombre).toBe("Uno");
    const r2 = r1.historial.rehacer(r1.app)!;
    expect(ids(r2.app)).not.toContain("nuevo");
    expect(r2.historial.puedeRehacer).toBe(false);
  });

  it("teclear en la misma propiedad es un solo paso de deshacer; un cambio nuevo borra el futuro", () => {
    let a = app();
    let h = new Historial();
    for (const t of ["A", "Al", "Alt", "Alta"]) ({ app: a, historial: h } = h.hacer(a, [{ op: "cambiarNodo", pagina: "articulos", nodo: "nuevo", ruta: ["props", "texto"], valor: t }], "Texto del botón"));
    expect(h.pasado).toHaveLength(1);
    const d = h.deshacer(a)!;
    expect(buscarNodo(d.app.paginas[0]!.raiz, "nuevo")!.nodo.props!.texto).toBe("+ Nuevo artículo");
    const otro = d.historial.hacer(d.app, [{ op: "cambiarApp", ruta: ["nombre"], valor: "X" }], "Nombre");
    expect(otro.historial.puedeRehacer).toBe(false);
  });
});
