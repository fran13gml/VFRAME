import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMPONENTES_CAMPO, declaracion, validarApp as validar, validarEstructura } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
const comprobar = (hijos: unknown[], enFicha = true) => {
  const raiz = enFicha ? [{ id: "f", tipo: "formulario", props: { fuente: "art" }, hijos }] : hijos;
  const pagina = { id: "articulos", ruta: "/articulos/:clave", fuentes: { art: { tipo: "registro", tabla: "ART_M", clave: "param.clave" } }, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos: raiz } };
  const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
  const todos = [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])];
  return { errores: todos.filter((x) => x.nivel === "error").map((x) => x.mensaje), avisos: todos.filter((x) => x.nivel === "aviso").map((x) => x.mensaje) };
};
const lineas = (extra: Record<string, unknown> = {}) => ({ id: "l", tipo: "subrejilla", props: { tabla: "ART_M", campoEnlace: "PRV", columnas: [{ campo: "NAME", editable: true }, { campo: "PVP", editable: true, total: "suma" }], ...extra } });

describe("tanda D: declaraciones", () => {
  it("el buscador es un control de campo; las líneas no (se graban aparte)", () => {
    expect(COMPONENTES_CAMPO.has("buscadorMaestro")).toBe(true);
    expect(COMPONENTES_CAMPO.has("subrejilla")).toBe(false);
    expect(declaracion("subrejilla")!.propiedades.parse({ tabla: "X", campoEnlace: "C", columnas: ["NAME"].map((campo) => ({ campo })) })).toMatchObject({ valorEnlace: "#ID", permitirAlta: true, permitirEditar: true, permitirEliminar: true, maximo: 300 });
  });
});

describe("tanda D: validador", () => {
  it("líneas correctas, dentro de una ficha", () => {
    expect(comprobar([lineas()]).errores).toEqual([]);
    expect(comprobar([lineas()], false).errores).toEqual(["Las líneas van dentro de una ficha (su cabecera)"]);
  });
  it("enlace, columnas, totales y buscador de las columnas", () => {
    const r = comprobar([
      lineas({
        campoEnlace: "NADA",
        columnas: [
          { campo: "EXS_DIS", editable: true },
          { campo: "PRV", editable: true, buscarEn: { tabla: "ART_M", campoTexto: "NOPE" } },
          { campo: "NAME", total: "suma" },
          { campo: "PVP", total: "formula" },
        ],
      }),
    ]);
    expect(r.errores).toEqual(
      expect.arrayContaining([
        "ART_M.NADA no existe",
        expect.stringMatching(/EXS_DIS no se puede editar/),
        "ART_M.NOPE no existe",
        expect.stringMatching(/Escribe la fórmula del total/),
      ]),
    );
    expect(r.avisos).toEqual(expect.arrayContaining([expect.stringMatching(/Total «suma» de NAME/)]));
  });
  it("buscador de maestro: tabla, código y columnas", () => {
    expect(comprobar([{ id: "b", tipo: "buscadorMaestro", props: { campo: "PRV", tabla: "ART_M", columnas: ["ID", "NAME", "PVP"] } }]).errores).toEqual([]);
    expect(comprobar([{ id: "b", tipo: "buscadorMaestro", props: { campo: "PRV", tabla: "ART_M", campoCodigo: "X1", columnas: ["X2"] } }]).errores).toEqual(expect.arrayContaining(["ART_M.X1 no existe", "ART_M.X2 no existe"]));
  });
});
