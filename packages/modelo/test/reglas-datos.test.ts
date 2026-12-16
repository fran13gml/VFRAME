import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { validarApp, validarEstructura } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
const pagina = (fuentes: Record<string, unknown>) => ({ id: "articulos", ruta: "/p", fuentes, conexiones: [], manejadores: {}, raiz: { id: "r", tipo: "seccion" } });
const problemas = (reglas: unknown, fuentes: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
  const r = validarEstructura({ ...base, ...extra, reglasDatos: reglas }, [{ fichero: "paginas/articulos.json", datos: pagina(fuentes) }]);
  return [...r.problemas, ...(r.cargada ? validarApp(r.cargada, esquema()) : [])].filter((p) => p.donde.includes("reglasDatos") || p.donde.includes("fuentes")).map((p) => `${p.nivel}: ${p.mensaje}`);
};
const sesion = { login: {}, sesion: { variables: { EMPRESA: { tipo: "texto" } }, inicio: "FWK_PRUEBA" } };

describe("reglas de datos en app.json", () => {
  it("una regla correcta (empresa de la sesión) no da errores", () => {
    expect(problemas({ ART_M: { filtros: [{ campo: "EMP", op: "eq", valor: "$EMPRESA" }], alta: { ALT_USR: "usuario.id" } } }, {}, sesion).filter((x) => x.startsWith("error"))).toEqual([]);
  });
  it("tabla o campo que no existen, valores que dependen de la página o del registro, falta de valor", () => {
    const p = problemas(
      {
        NO_EXISTE: { filtros: [{ campo: "EMP", op: "eq", valor: "'1'" }] },
        ART_M: {
          filtros: [
            { campo: "NOPE", op: "eq", valor: "'1'" },
            { campo: "EMP", op: "eq", valor: "param.emp" },
            { campo: "FAM", op: "eq", valor: "#FAM" },
            { campo: "PVP", op: "gt" },
          ],
          exentos: ["fantasma"],
        },
      },
      {},
      sesion,
    ).join("\n");
    expect(p).toContain("La tabla NO_EXISTE no existe");
    expect(p).toContain("ART_M.NOPE no existe");
    expect(p).toContain("param.emp: en una regla de datos solo valen el usuario");
    expect(p).toContain("#FAM: una regla de datos no tiene registro");
    expect(p).toContain("Falta el valor");
    expect(p).toContain('El rol "fantasma" no existe');
  });
  it("con reglas, una búsqueda tiene que decir su tabla", () => {
    const p = problemas({ ART_M: { filtros: [{ campo: "EMP", op: "eq", valor: "'001'" }] } }, { b: { tipo: "busqueda", busqueda: "EXS_ALT", variables: {} } });
    expect(p.join("\n")).toContain("indica la tabla de los registros de la búsqueda");
  });
});
