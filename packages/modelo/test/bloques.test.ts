import { describe, expect, it } from "vitest";
import { dondeAnadir, insertarInstrucciones, lineasVelneo, meterEnBloque, nuevaInstruccion, sacarDeBloque, textoVelneo, type Instruccion } from "../src/index.js";

/** Bloques como en un editor de código (decisión de Frankie, 2026-12-30). */
const n = (texto: string): Instruccion => ({ cmd: "notificar", texto: `'${texto}'` });
const anadir = (lista: Instruccion[], sel: Parameters<typeof dondeAnadir>[1], cmd: string, i: Instruccion = cmd === "notificar" ? n("x") : nuevaInstruccion(cmd)) => insertarInstrucciones(lista, dondeAnadir(lista, sel, cmd), [i]);

describe("bloques", () => {
  it("un If vacío enseña un hueco para meterle la primera línea (solo en el editor)", () => {
    const l = lineasVelneo([nuevaInstruccion("si")]);
    expect(l.map((x) => [x.numero, x.nivel, !!x.hueco, x.ruta])).toEqual([
      [1, 0, false, [0]],
      [null, 1, true, [0, "cuerpo"]],
    ]);
    expect(textoVelneo([nuevaInstruccion("si")])).toBe("If (  )");
  });

  it("If → lo siguiente entra dentro; Else se coloca detrás del If (y de sus Else if) aunque estés dentro", () => {
    let lista: Instruccion[] = [];
    let r = anadir(lista, null, "si");
    lista = r.lista;
    // Con el If seleccionado y vacío, el mensaje entra dentro.
    r = anadir(lista, { tipo: "linea", ruta: r.ruta }, "notificar", n("dentro"));
    lista = r.lista;
    expect(r.ruta).toEqual([0, "cuerpo", 0]);
    // Con la línea de dentro seleccionada, un Else if y luego un Else salen al nivel del If, en orden.
    r = anadir(lista, { tipo: "linea", ruta: [0, "cuerpo", 0] }, "sinoSi");
    lista = r.lista;
    expect(r.ruta).toEqual([1]);
    r = anadir(lista, { tipo: "linea", ruta: [0, "cuerpo", 0] }, "sino");
    lista = r.lista;
    expect(r.ruta).toEqual([2]);
    expect(lista.map((i) => i.cmd)).toEqual(["si", "sinoSi", "sino"]);
    // En el hueco del Else, entra dentro de él.
    r = anadir(lista, { tipo: "cabecera", dentro: [2], clave: "cuerpo" }, "notificar", n("si no"));
    expect(r.ruta).toEqual([2, "cuerpo", 0]);
    expect(textoVelneo(r.lista)).toBe(["If (  )", "    Notificación ( 'dentro', Correcto )", "Else if (  )", "Else", "    Notificación ( 'si no', Correcto )"].join("\n"));
  });

  it("con un bloque lleno seleccionado, lo nuevo va detrás (no dentro)", () => {
    const lista: Instruccion[] = [{ cmd: "si", condicion: "1", cuerpo: [n("a")] }];
    expect(dondeAnadir(lista, { tipo: "linea", ruta: [0] }, "notificar")).toEqual([0]);
  });

  it("Tab mete en el bloque de encima; Mayús+Tab saca detrás del bloque", () => {
    const lista: Instruccion[] = [{ cmd: "si", condicion: "1", cuerpo: [n("a")] }, n("b"), n("c")];
    const m = meterEnBloque(lista, [1])!;
    expect(m.ruta).toEqual([0, "cuerpo", 1]);
    expect(m.lista.map((i) => i.cmd)).toEqual(["si", "notificar"]);
    expect((m.lista[0]!.cuerpo as Instruccion[]).map((i) => i.texto)).toEqual(["'a'", "'b'"]);
    // Encima no hay bloque: no se puede.
    expect(meterEnBloque([n("a"), n("b")], [1])).toBeNull();
    expect(meterEnBloque(lista, [0])).toBeNull();
    const s = sacarDeBloque(m.lista, [0, "cuerpo", 0])!;
    expect(s.ruta).toEqual([1]);
    expect(s.lista.map((i) => i.texto ?? i.cmd)).toEqual(["si", "'a'", "'c'"]);
    expect(sacarDeBloque(lista, [1])).toBeNull();
    // En un comando con subramas con rótulo (Ejecutar proceso), entra en la última (Si falla).
    const p: Instruccion[] = [{ cmd: "ejecutarProceso", proceso: "P", siBien: [], siError: [] }, n("z")];
    const q = meterEnBloque(p, [1])!;
    expect(q.ruta).toEqual([0, "siError", 0]);
  });
});
