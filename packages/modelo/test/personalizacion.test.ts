import { describe, expect, it } from "vitest";
import { camposAnadibles, columnasEfectivas, consultaDeRejilla, cumpleResaltado, puedeExportar, limpiarPreferencias, nivelPara, PreferenciasRejilla, puedeCompartir, VistaUsuario } from "../src/index.js";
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

describe("mis vistas", () => {
  it("la consulta guardada es solo de la rejilla, sin la página", () => {
    const q = { "art.q": "pollo", "art.f.PVP.d": "10", "art.p": "3", "caros.o": "-PVP", "art.v": "caros", "otra.q": "x", "rejilla.mv": "abcd", "_x": "1" };
    expect(consultaDeRejilla(q, ["art", "caros"], "rejilla")).toEqual({ "art.q": "pollo", "art.f.PVP.d": "10", "caros.o": "-PVP", "art.v": "caros" });
  });
  it("valida vistas y limpia sus columnas", () => {
    expect(VistaUsuario.safeParse({ id: "ab", nombre: "x" }).success).toBe(false);
    expect(VistaUsuario.safeParse({ id: "abcd1234", nombre: "Mis caros", consulta: { "art.o": "-PVP" } }).success).toBe(true);
    expect(VistaUsuario.safeParse({ id: "abcd1234", nombre: "x", consulta: { "sin_punto": "1" } }).success).toBe(false);
    const p = PreferenciasRejilla.parse({ misVistas: [{ id: "abcd", nombre: "A", columnas: { anadidas: ["SECRETO", "ALT_TIM"] } }], vistaPorDefecto: "abcd" });
    expect(limpiarPreferencias(p, ["ID"], ["ALT_TIM"])).toEqual({ version: 1, misVistas: [{ id: "abcd", nombre: "A", columnas: { anadidas: ["ALT_TIM"] }, consulta: {} }], vistaPorDefecto: "abcd" });
  });
  it("compartir solo con el rol y personalización", () => {
    expect(puedeCompartir({ rolesCompartenVistas: ["admin"] }, "admin")).toBe(true);
    expect(puedeCompartir({ rolesCompartenVistas: ["admin"] }, "ventas")).toBe(false);
    expect(puedeCompartir({ personalizacion: "ninguna", rolesCompartenVistas: ["admin"] }, "admin")).toBe(false);
  });
});

describe("aspecto (tanda C)", () => {
  it("títulos, formatos, ajustar y totales llegan a las columnas efectivas", () => {
    const prefs = PreferenciasRejilla.parse({ titulos: { PVP: "PVP €" }, formatos: { PVP: { decimales: 2 } }, ajustar: ["NAME"], totales: ["PVP"], densidad: "compacta", porPagina: 50, fijas: 2 });
    const r = columnasEfectivas(decl, prefs, [], "columnas");
    expect(r.find((c) => c.campo === "PVP")).toMatchObject({ titulo: "PVP €", formato: { decimales: 2 }, total: true });
    expect(r.find((c) => c.campo === "NAME")!.ajustar).toBe(true);
  });
  it("limpiar quita reglas y formatos de campos que no se ven", () => {
    const p = PreferenciasRejilla.parse({ resaltados: [{ campo: "PVP", op: "gt", valor: "50", color: "rojo" }, { campo: "SECRETO", op: "empty", color: "gris" }], formatos: { SECRETO: { decimales: 1 } }, porPagina: 100 });
    expect(limpiarPreferencias(p, ["PVP"], [])).toEqual({ version: 1, resaltados: [{ campo: "PVP", op: "gt", valor: "50", color: "rojo" }], porPagina: 100 });
  });
  it("reglas de resaltado: números, texto, vacíos", () => {
    expect(cumpleResaltado({ campo: "PVP", op: "gt", valor: "50", color: "rojo" }, { PVP: 100 })).toBe(true);
    expect(cumpleResaltado({ campo: "PVP", op: "gt", valor: "50", color: "rojo" }, { PVP: 9 })).toBe(false);
    expect(cumpleResaltado({ campo: "PVP", op: "lte", valor: "20,5", color: "rojo" }, { PVP: 20.5 })).toBe(true);
    expect(cumpleResaltado({ campo: "NAME", op: "contains", valor: "pollo", color: "verde" }, { NAME: "POLLO2" })).toBe(true);
    expect(cumpleResaltado({ campo: "FAM", op: "empty", color: "gris" }, { FAM: "" })).toBe(true);
    expect(cumpleResaltado({ campo: "FAM", op: "eq", valor: "vta", color: "azul" }, { FAM: "VTA" })).toBe(true);
  });
  it("exportar: por defecto sí; limitado por rol o apagado", () => {
    expect(puedeExportar({}, "x")).toBe(true);
    expect(puedeExportar({ rolesExportan: ["admin"] }, "ventas")).toBe(false);
    expect(puedeExportar({ exportar: false }, "admin")).toBe(false);
  });
});
