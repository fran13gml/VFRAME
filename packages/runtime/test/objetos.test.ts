import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cambiarEnPaso, entradasDePagina, guardarPaso, leerPaso, variablesDeEntrada } from "../lib/objetos";

const pagina = {
  id: "elegir",
  ruta: "/elegir/:familia?",
  variables: { FILTRO: { tipo: "numero", entrada: true }, FICHA: { tipo: "registro", entrada: true }, INTERNA: { tipo: "texto" }, OUT: { tipo: "texto", salida: true } },
} as never;

describe("objetos en el servidor", () => {
  it("separa parámetros de la ruta y entradas; ignora lo no declarado como entrada", () => {
    const r = entradasDePagina(pagina, { familia: "F1", FILTRO: "7", INTERNA: "x", OUT: "y", $ficha: { ID: 3 } });
    expect(r.parametros).toEqual({ familia: "F1" });
    expect(r.variables).toMatchObject({ FILTRO: 7 });
    expect(r.variables).toHaveProperty("FICHA");
    expect(r.ignoradas.sort()).toEqual(["INTERNA", "OUT"]);
  });
  it("el token es de un usuario y una página", () => {
    const t = guardarPaso("u1", "elegir", { FILTRO: 7 });
    expect(leerPaso(t, "u1", "elegir")).toEqual({ FILTRO: 7 });
    expect(leerPaso(t, "u2", "elegir")).toBeNull();
    expect(leerPaso(t, "u1", "otra")).toBeNull();
    expect(leerPaso("../x", "u1", "elegir")).toBeNull();
    expect(cambiarEnPaso(t, "u1", pagina, "INTERNA", "x")).toBe(false);
    expect(cambiarEnPaso(t, "u1", pagina, "FILTRO", "9")).toBe(true);
    expect(leerPaso(t, "u1", "elegir")).toEqual({ FILTRO: 9 });
  });
  it("variables de entrada para las fórmulas: dadas o por defecto", () => {
    expect(variablesDeEntrada(pagina, {}, { FILTRO: 4 })).toMatchObject({ FILTRO: 4 });
    expect(variablesDeEntrada(pagina, {}, null)).toMatchObject({ FILTRO: 0 });
  });
});
