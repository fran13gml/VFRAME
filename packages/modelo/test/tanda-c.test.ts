import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMPONENTES_CAMPO, declaracion, propiedadesDe, validarApp as validar, validarEstructura } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
const conEstaticas = () => {
  const e = esquema();
  e.tablasEstaticas = [{ id: "TIP_IVA", nombre: "Tipo de IVA", items: [{ id: "G", nombre: "General" }, { id: "R", nombre: "Reducido" }] }];
  e.busquedas = [{ id: "ART_FAM", variables: [{ id: "FAM", tipo: "string" }] }];
  return e;
};
const comprobar = (hijos: unknown[], dentroDeFicha = true) => {
  const raiz = dentroDeFicha ? [{ id: "f", tipo: "formulario", props: { fuente: "art" }, hijos }] : hijos;
  const pagina = { id: "articulos", ruta: "/articulos/:clave", fuentes: { art: { tipo: "registro", tabla: "ART_M", clave: "param.clave" } }, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion", hijos: raiz } };
  const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: pagina }]);
  return [...r.problemas, ...(r.cargada ? validar(r.cargada, conEstaticas()) : [])].filter((x) => x.nivel === "error").map((x) => x.mensaje);
};

describe("tanda C: declaraciones", () => {
  it("combo, opciones e interruptor son campos de la ficha, con «Al cambiar»", () => {
    for (const t of ["combo", "opciones", "interruptor"]) {
      expect(declaracion(t)?.editable, t).toBe(true);
      expect(COMPONENTES_CAMPO.has(t)).toBe(true);
      expect(declaracion(t)!.senales?.map((s) => s.id)).toEqual(["alCambiar"]);
    }
    const meta = Object.fromEntries(propiedadesDe(declaracion("combo")!.propiedades).map(([k, , m]) => [k, m]));
    expect(meta.estatica!.soloSi).toEqual({ prop: "origen", en: ["estatica"] });
    expect(meta.filtros!.soloSi).toEqual({ prop: "origen", en: ["maestro"] });
    expect(propiedadesDe(declaracion("opciones")!.propiedades).find(([k]) => k === "origen")![1].safeParse("busqueda").success).toBe(false);
  });
});

describe("tanda C: validador", () => {
  it("origen estático, lista y maestro: lo que falta o no existe", () => {
    expect(comprobar([{ id: "c1", tipo: "combo", props: { campo: "REG_IVA_VTA", origen: "estatica", estatica: "TIP_IVA" } }])).toEqual([]);
    expect(comprobar([{ id: "c1", tipo: "combo", props: { campo: "REG_IVA_VTA", origen: "estatica", estatica: "NADA" } }])).toEqual([expect.stringMatching(/estática NADA no existe/)]);
    expect(comprobar([{ id: "c1", tipo: "combo", props: { campo: "FAM", origen: "lista", opciones: [{ valor: "A", texto: "a" }, { valor: "A", texto: "b" }] } }])).toEqual([expect.stringMatching(/Valor repetido: A/)]);
    expect(comprobar([{ id: "c1", tipo: "combo", props: { campo: "FAM", origen: "maestro", tabla: "ART_M", filtros: { EMP: "#EMP" } } }])).toEqual([]);
    expect(comprobar([{ id: "c1", tipo: "combo", props: { campo: "FAM", origen: "maestro", tabla: "ART_M", campoTexto: "NOPE", filtros: { NADA: "1" } } }])).toEqual(
      expect.arrayContaining([expect.stringMatching(/ART_M.NOPE no existe/), expect.stringMatching(/ART_M.NADA no existe/)]),
    );
    expect(comprobar([{ id: "c1", tipo: "combo", props: { campo: "FAM", origen: "busqueda", busqueda: "ART_FAM", variables: { OTRA: "1" } } }])).toEqual(
      expect.arrayContaining([expect.stringMatching(/no tiene la variable OTRA/), expect.stringMatching(/Indica la tabla/)]),
    );
  });
  it("el interruptor necesita un booleano; todos van dentro de una ficha", () => {
    expect(comprobar([{ id: "i1", tipo: "interruptor", props: { campo: "WEB_VIS" } }])).toEqual([]);
    expect(comprobar([{ id: "i1", tipo: "interruptor", props: { campo: "NAME" } }])).toEqual([expect.stringMatching(/necesita un campo booleano/)]);
    expect(comprobar([{ id: "o1", tipo: "opciones", props: { campo: "FAM", origen: "lista", opciones: [{ valor: "A", texto: "a" }] } }], false)).toEqual([expect.stringMatching(/Opciones tiene que ir dentro de un formulario/)]);
  });
});
