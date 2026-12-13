import { describe, expect, it } from "vitest";
import { camposAnadibles, columnasEfectivas, limpiarPreferencias, nivelPara, PreferenciasRejilla } from "../src/index.js";
import { esquema } from "./apoyo.js";

const tabla = esquema().tablas[0]!;
const decl = [{ campo: "ID" }, { campo: "NAME", titulo: "Nombre" }, { campo: "PVP" }];
const ids = (c: { campo: string }[]) => c.map((x) => x.campo);

describe("personalización de rejillas", () => {
  it("nivel por rol", () => {
    expect(nivelPara({}, "x")).toBe("columnas");
    expect(nivelPara({ personalizacion: "campos", rolesPersonalizan: ["admin"] }, "ventas")).toBe("ninguna");
    expect(nivelPara({ personalizacion: "campos", rolesPersonalizan: ["admin"] }, "admin")).toBe("campos");
  });
  it("campos que se pueden añadir: solo con nivel campos, permiso de lectura y sin los excluidos", () => {
    const a = camposAnadibles(tabla, { personalizacion: "campos", camposExcluidos: ["EMP"] }, ["ID", "NAME"], true, "admin");
    expect(a).not.toContain("EMP");
    expect(a).not.toContain("ID");
    expect(a).toContain("ALT_TIM");
    expect(camposAnadibles(tabla, { personalizacion: "columnas" }, [], true, "admin")).toEqual([]);
    expect(camposAnadibles(tabla, { personalizacion: "campos" }, [], false, "admin")).toEqual([]);
  });
  it("orden, ocultas, anchos y añadidas; lo no permitido se ignora", () => {
    const prefs = PreferenciasRejilla.parse({ orden: ["PVP", "ALT_TIM", "ID"], ocultas: ["NAME"], anadidas: ["ALT_TIM", "SECRETO"], anchos: { PVP: 90 } });
    const r = columnasEfectivas(decl, prefs, ["ALT_TIM"], "campos");
    expect(ids(r)).toEqual(["PVP", "ALT_TIM", "ID"]);
    expect(r[0]!.ancho).toBe(90);
    expect(r[1]!.anadida).toBe(true);
    // Con nivel «columnas» las añadidas no salen.
    expect(ids(columnasEfectivas(decl, prefs, ["ALT_TIM"], "columnas"))).toEqual(["PVP", "ID"]);
    // Sin personalización, la definición tal cual.
    expect(ids(columnasEfectivas(decl, prefs, ["ALT_TIM"], "ninguna"))).toEqual(["ID", "NAME", "PVP"]);
  });
  it("una columna nueva del desarrollador le llega al usuario, al final de su orden", () => {
    const prefs = PreferenciasRejilla.parse({ orden: ["PVP", "ID", "NAME"] });
    expect(ids(columnasEfectivas([...decl, { campo: "FAM" }], prefs, [], "columnas"))).toEqual(["PVP", "ID", "NAME", "FAM"]);
  });
  it("nunca se queda sin columnas; limpiar quita lo inválido", () => {
    const todas = PreferenciasRejilla.parse({ ocultas: ["ID", "NAME", "PVP"] });
    expect(ids(columnasEfectivas(decl, todas, [], "columnas"))).toEqual(["ID"]);
    expect(limpiarPreferencias(PreferenciasRejilla.parse({ orden: ["X", "ID", "ID"], anadidas: ["NOPE"], anchos: { X: 100, ID: 80 } }), ["ID"], [])).toEqual({ version: 1, orden: ["ID"], anchos: { ID: 80 } });
  });
  it("rechaza preferencias raras", () => {
    expect(PreferenciasRejilla.safeParse({ orden: ["a b"] }).success).toBe(false);
    expect(PreferenciasRejilla.safeParse({ anchos: { ID: 5 } }).success).toBe(false);
    expect(PreferenciasRejilla.safeParse({ otra: 1 }).success).toBe(false);
  });
});
