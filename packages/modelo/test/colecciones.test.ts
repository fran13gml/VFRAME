import { describe, expect, it } from "vitest";
import { compilarFormula, evaluarFormula, funcionesRegistradas } from "../src/index.js";

const ev = (f: string, contexto: Record<string, unknown> = {}) => evaluarFormula(f, { contexto });

describe("funciones de listas", () => {
  it("crear, contar, leer, añadir, quitar, buscar", () => {
    expect(ev("listNew(1, 'a', true)")).toEqual([1, "a", true]);
    expect(ev("listNew()")).toEqual([]);
    expect(ev("listCount(listNew(1, 2, 3))")).toBe(3);
    expect(ev("listGet(listNew(1, 2, 3), 0)")).toBe(1);
    expect(ev("listGet(listNew(1, 2, 3), -1)")).toBe(3);
    expect(ev("listGet(listNew(1), 5)")).toBeNull();
    expect(ev("listAppend(L, 4)", { L: [1] })).toEqual([1, 4]);
    expect(ev("listInsert(listNew(1, 3), 1, 2)")).toEqual([1, 2, 3]);
    expect(ev("listRemove(listNew(1, 2, 3), 1)")).toEqual([1, 3]);
    expect(ev("listIndexOf(listNew('a', 'b'), 'b')")).toBe(1);
    expect(ev("listContains(listNew(1, 2), '2')")).toBe(true);
    expect(ev("listJoin(listNew('a', 'b'))")).toBe("a, b");
    expect(ev("listSplit('a;b;c', ';')")).toEqual(["a", "b", "c"]);
    expect(ev("listSlice(listNew(1, 2, 3, 4), 1, 2)")).toEqual([2, 3]);
    expect(ev("listUnique(listNew(1, 1, '1', 2))")).toEqual([1, "1", 2]);
  });

  it("sumar, máximos, campos y ordenar listas de objetos", () => {
    const L = [{ COD: "B", CANT: 2 }, { COD: "A", CANT: 10 }, { COD: "C", CANT: 1 }];
    expect(ev("listSum(L, 'CANT')", { L })).toBe(13);
    expect(ev("listMax(L, 'CANT')", { L })).toBe(10);
    expect(ev("listMin(listNew())")).toBeNull();
    expect(ev("listField(L, 'COD')", { L })).toEqual(["B", "A", "C"]);
    expect(ev("listField(listSort(L, 'COD'), 'COD')", { L })).toEqual(["A", "B", "C"]);
    expect(ev("listField(listSort(L, 'CANT', true), 'CANT')", { L })).toEqual([10, 2, 1]);
    expect(L[0]!.COD).toBe("B"); // no se modifica la original
  });
});

describe("funciones de JSON", () => {
  it("leer y escribir por ruta, sin tocar el original", () => {
    const P = { cliente: { nombre: "Ana" }, lineas: [{ cant: 1 }, { cant: 4 }] };
    expect(ev("jsonGet(P, 'cliente.nombre')", { P })).toBe("Ana");
    expect(ev("jsonGet(P, 'lineas[1].cant')", { P })).toBe(4);
    expect(ev("jsonGet(P, 'lineas.0.cant')", { P })).toBe(1);
    expect(ev("jsonGet(P, 'no.existe')", { P })).toBeNull();
    expect(ev("jsonSet(P, 'cliente.nif', 'X1')", { P })).toEqual({ ...P, cliente: { nombre: "Ana", nif: "X1" } });
    expect(ev("jsonSet(objNew(), 'a.b[1]', 5)")).toEqual({ a: { b: [null, 5] } });
    expect(ev("jsonRemove(P, 'lineas')", { P })).toEqual({ cliente: { nombre: "Ana" } });
    expect(ev("jsonHas(P, 'lineas[1]')", { P })).toBe(true);
    expect(ev("jsonHas(P, 'lineas[5]')", { P })).toBe(false);
    expect(ev("jsonKeys(P)", { P })).toEqual(["cliente", "lineas"]);
    expect(P.cliente).toEqual({ nombre: "Ana" });
  });

  it("texto JSON de ida y vuelta (procesos de Velneo) y qué es cada valor", () => {
    expect(ev("jsonParse('{\"a\":[1,2]}')")).toEqual({ a: [1, 2] });
    expect(ev("jsonParse('no es json')")).toBeNull();
    expect(ev("jsonStringify(objNew('a', 1))")).toBe('{"a":1}');
    expect(ev("typeOf(listNew())")).toBe("lista");
    expect(ev("typeOf(objNew())")).toBe("objeto");
    expect(ev("typeOf('')")).toBe("texto");
    expect(ev("typeOf(jsonGet(objNew(), 'x'))")).toBe("vacio");
  });

  it("listas y objetos con los operadores: + concatena su JSON, = compara su contenido, vacío es falso", () => {
    expect(ev("'L=' + listNew(1, 2)")).toBe("L=[1,2]");
    expect(ev("listNew(1, 2) = listNew(1, 2)")).toBe(true);
    expect(ev("choose(listNew(), 'sí', 'no')")).toBe("no");
  });

  it("número de parámetros: variádicas y el resto", () => {
    const c = compilarFormula("objNew('a')");
    expect(c.ok).toBe(true);
    const e = compilarFormula("listCount()");
    expect(e.ok ? "" : e.error.message).toContain("1");
    expect(funcionesRegistradas().filter((f) => f.categoria === "listas" || f.categoria === "json").length).toBeGreaterThanOrEqual(25);
  });
});
