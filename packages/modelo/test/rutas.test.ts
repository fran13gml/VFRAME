import { describe, expect, it } from "vitest";
import { construirRuta, encajarRuta, parametrosRuta } from "../src/index.js";

describe("rutas", () => {
  it("encaja rutas fijas, con parámetro y con parámetro opcional", () => {
    expect(encajarRuta("/articulos", "/articulos")).toEqual({});
    expect(encajarRuta("/articulos", "/articulos/1")).toBeNull();
    expect(encajarRuta("/articulo/:clave", "/articulo/5")).toEqual({ clave: "5" });
    expect(encajarRuta("/articulo/:clave", "/articulo")).toBeNull();
    expect(encajarRuta("/articulo/:clave?", "/articulo")).toEqual({});
    expect(encajarRuta("/articulo/:clave?", "/articulo/A%20B")).toEqual({ clave: "A B" });
    expect(encajarRuta("/articulo/:clave?", "/otro/5")).toBeNull();
    expect(encajarRuta("/articulo/:clave?", "/articulo/%E0")).toBeNull();
    expect(parametrosRuta("/a/:x/b/:y?")).toEqual(["x", "y"]);
  });

  it("construye la URL de navegar", () => {
    expect(construirRuta("/articulo/:clave?", { clave: "5" })).toBe("/articulo/5");
    expect(construirRuta("/articulo/:clave?", {})).toBe("/articulo");
    expect(construirRuta("/articulo/:clave?", { clave: "" })).toBe("/articulo");
    expect(construirRuta("/articulos", { familia: "VTA" })).toBe("/articulos?familia=VTA");
    expect(construirRuta("/a/:x", { x: "a/b" })).toBe("/a/a%2Fb");
    expect(() => construirRuta("/a/:x", {})).toThrow(/Falta el parámetro/);
  });
});
