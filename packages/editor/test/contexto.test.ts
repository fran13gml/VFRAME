import { readFileSync } from "node:fs";
import type { EsquemaLock } from "@velneo-builder/conector";
import { aplicarOperacion, validarApp, validarEstructura, type AppCargada } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { cadena, datosDeNodo, destinoInsercion, operacionesAnadirCampos, operacionAnadir, operacionDesplazar, resumenNodo, tablaContexto, tablaFicha, ubicarProblemas } from "../lib/contexto";

const EJ = new URL("../../../ejemplos/articulos/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, EJ), "utf8"));
const app = (): AppCargada => validarEstructura(leer("app.json"), ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) }))).cargada!;
const esquema = {
  tablas: [{ id: "ART_M", nombre: "Artículos", indiceLista: "ID", tieneIndiceId: true, indices: [], campos: [{ id: "ID", nombre: "Código", tipo: "numero", velneo: { tipo: 4, longitud: 4, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null }] }],
  procesos: [],
  busquedas: [],
  tablasEstaticas: [],
  roles: {},
} as unknown as EsquemaLock;

describe("contexto de datos de cada propiedad", () => {
  it("ficha: el formulario que contiene el nodo; fila: la fuente de la rejilla; página: ninguna", () => {
    const a = app();
    const [lista, ficha] = a.paginas;
    expect(cadena(ficha!, "c_name").map((n) => n.id)).toEqual(["principal", "ficha", "c_name"]);
    expect(tablaFicha(ficha!, "c_name", esquema)?.id).toBe("ART_M");
    expect(tablaFicha(ficha!, "ficha", esquema)?.id).toBe("ART_M");
    expect(tablaFicha(ficha!, "volver", esquema)).toBeNull();
    expect(tablaContexto(lista!, "rejilla", "fila", esquema)?.id).toBe("ART_M");
    expect(tablaContexto(lista!, "nuevo", "pagina", esquema)).toBeNull();
  });
});

describe("problemas situados en su nodo y propiedad", () => {
  it("un campo inexistente se sitúa en el campo y en props › campo", () => {
    let a = app();
    a = aplicarOperacion(a, { op: "cambiarNodo", pagina: "ficha_articulo", nodo: "c_ref", ruta: ["props", "campo"], valor: "NO_EXISTE" }).app;
    const p = ubicarProblemas(a, validarApp(a, esquema)).find((x) => x.mensaje.includes("NO_EXISTE"))!;
    expect(p).toMatchObject({ pagina: "ficha_articulo", nodo: "c_ref", ruta: ["props", "campo"] });
  });

  it("problemas de app y de página sin nodo", () => {
    const a = app();
    const u = ubicarProblemas(a, [
      { nivel: "error", donde: "app.json › inicio", mensaje: "x" },
      { nivel: "aviso", donde: "paginas/articulos.json › fuentes › articulos", mensaje: "y" },
    ]);
    expect(u[0]).toMatchObject({ pagina: null, nodo: null });
    expect(u[1]).toMatchObject({ pagina: "articulos", nodo: null, ruta: ["fuentes", "articulos"] });
  });
});

describe("insertar, mover y nombrar", () => {
  it("dentro si admite hijos; si no, detrás", () => {
    const [lista, ficha] = app().paginas;
    expect(destinoInsercion(ficha!, "ficha")).toEqual({ padre: "ficha", posicion: 11 });
    expect(destinoInsercion(lista!, "nuevo")).toEqual({ padre: "principal", posicion: 2 });
    expect(destinoInsercion(lista!, null)).toEqual({ padre: "principal", posicion: lista!.raiz.hijos!.length });
  });

  it("añadir con id libre y plantilla; el resultado sigue siendo válido", () => {
    const a = app();
    const { op, id } = operacionAnadir(a.paginas[0]!, "boton", "nuevo");
    expect(id).toBe("boton");
    const r = aplicarOperacion(a, op).app;
    expect(r.paginas[0]!.raiz.hijos!.map((h) => h.id).slice(0, 3)).toEqual(["intro", "nuevo", "boton"]);
    const otro = operacionAnadir(r.paginas[0]!, "boton", null);
    expect(otro.id).toBe("boton_2");
  });

  it("subir y bajar entre hermanos, sin salirse", () => {
    const lista = app().paginas[0]!;
    expect(operacionDesplazar(lista, "intro", -1)).toBeNull();
    expect(operacionDesplazar(lista, "intro", 1)).toEqual({ op: "moverNodo", pagina: "articulos", nodo: "intro", padre: "principal", posicion: 1 });
    expect(operacionDesplazar(lista, "principal", 1)).toBeNull();
  });

  it("resumen para el árbol", () => {
    const ficha = app().paginas[1]!;
    expect(resumenNodo(ficha.raiz.hijos![1]!)).toBe("articulo");
    expect(resumenNodo({ id: "t", tipo: "texto", props: { texto: "Un texto muy largo que no cabe en la fila del árbol" } })).toMatch(/…$/);
  });
});

describe("datos de la tabla según lo seleccionado", () => {
  const buscar = (p: AppCargada["paginas"][number], id: string) => {
    const r = (n: typeof p.raiz): typeof p.raiz | null => (n.id === id ? n : (n.hijos ?? []).map(r).find(Boolean) ?? null);
    return r(p.raiz)!;
  };
  it("rejilla → columnas usadas · formulario → campos de la ficha · campo → enlazar · otro de la ficha → consulta", () => {
    const [lista, ficha] = app().paginas;
    const r = datosDeNodo(lista!, buscar(lista!, "rejilla"), esquema)!;
    expect(r.modo).toBe("columna");
    expect(r.usados.has("IMG") && r.usados.has("ID")).toBe(true);
    const f = datosDeNodo(ficha!, buscar(ficha!, "ficha"), esquema)!;
    expect(f.modo).toBe("fichaCampo");
    expect(f.usados.has("PVP")).toBe(true);
    expect(datosDeNodo(ficha!, buscar(ficha!, "c_pvp"), esquema)).toMatchObject({ modo: "enlazar", usados: new Set(["PVP"]) });
    expect(datosDeNodo(ficha!, buscar(ficha!, "volver"), esquema)).toBeNull();
    expect(datosDeNodo(lista!, buscar(lista!, "intro"), esquema)).toBeNull();
  });

  it("añadir varios campos a una ficha: al final, ids legibles sin repetir, y se puede deshacer de una vez", () => {
    const a = app();
    const ficha = a.paginas[1]!;
    const { ops, ids } = operacionesAnadirCampos(ficha, "ficha", ["OBS", "OBS"]);
    expect(ids).toEqual(["campo_obs", "campo_obs_2"]);
    let b = a;
    for (const op of ops) b = aplicarOperacion(b, op).app;
    const hijos = buscar(b.paginas[1]!, "ficha").hijos!;
    expect(hijos.slice(-2).map((h) => h.props?.campo)).toEqual(["OBS", "OBS"]);
  });
});
