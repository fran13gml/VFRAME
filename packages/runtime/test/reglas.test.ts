import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ClienteVelneo, Registro } from "@velneo-builder/conector";
import type { App } from "@velneo-builder/modelo";
import { conReglas, cumpleFiltro, ejecutarBusqueda, reglasActivas } from "../lib/reglas";

const app = {
  roles: [{ id: "admin" }, { id: "comercial" }],
  reglasDatos: {
    ART_M: { filtros: [{ campo: "EMP", op: "eq", valor: "$EMPRESA" }], alta: { ALT_USR: "usuario.id" }, exentos: ["admin"] },
  },
  sesion: { variables: { EMPRESA: { tipo: "texto" } } },
} as unknown as App;
const ctx = (empresa: string | null) => ({ usuario: { rol: "comercial", id: "7", nombre: "Ana" }, sesion: empresa === null ? {} : { EMPRESA: empresa } }) as never;

const registros: Registro[] = [
  { _dir: 1, ID: 1, EMP: "001", NAME: "Uno" },
  { _dir: 2, ID: 2, EMP: "002", NAME: "Dos" },
];

/** Cliente falso: guarda lo que se le pide. */
function falso() {
  const pedidas: { metodo: string; args: unknown[] }[] = [];
  const buscar = (clave: { dir?: number; partes?: Record<string, unknown> }) => registros.find((r) => (clave.dir !== undefined ? r._dir === clave.dir : r.ID === clave.partes?.ID));
  const c = {
    tablas: {
      listar: async (...args: unknown[]) => (pedidas.push({ metodo: "listar", args }), { registros: [], total: 0, offset: 0, limite: 20, hayMas: false, totalExacto: true }),
      leer: async (tabla: string, clave: never, op: unknown) => {
        pedidas.push({ metodo: "leer", args: [tabla, clave, op] });
        const r = buscar(clave);
        if (!r) throw new Error("404");
        return r;
      },
      crear: async (...args: unknown[]) => (pedidas.push({ metodo: "crear", args }), { dir: 3, clave: { ID: 3 }, registro: {}, camposIgnorados: [] }),
      modificar: async (...args: unknown[]) => (pedidas.push({ metodo: "modificar", args }), { dir: 1, camposIgnorados: [] }),
      eliminar: async (...args: unknown[]) => void pedidas.push({ metodo: "eliminar", args }),
    },
    objetos: { descargar: async (...args: unknown[]) => (pedidas.push({ metodo: "descargar", args }), null) },
    busquedas: { ejecutar: async () => ({ registros, total: 2, offset: 0, limite: 20, hayMas: false, totalExacto: true }) },
    procesos: {},
    estaticas: {},
    http: {},
  } as unknown as ClienteVelneo;
  return { c, pedidas };
}

describe("reglas de datos", () => {
  it("se aplican al rol que no está exento, con los valores de la sesión", () => {
    expect(reglasActivas(app, "admin", ctx("001")).size).toBe(0);
    const r = reglasActivas(app, "comercial", ctx("001")).get("ART_M")!;
    expect(r.filtros).toEqual([{ campo: "EMP", op: "eq", valor: "001" }]);
    expect(r.alta).toEqual({ ALT_USR: "7", EMP: "001" }); // el «igual a» también se impone en el alta
    expect(r.cerrada).toBeNull();
  });

  it("sin el valor en la sesión, la tabla queda cerrada (falla cerrada)", async () => {
    const reglas = reglasActivas(app, "comercial", ctx(null));
    expect(reglas.get("ART_M")!.cerrada).toMatch(/vacío/);
    const { c, pedidas } = falso();
    const v = conReglas(c, reglas);
    expect((await v.tablas.listar("ART_M")).registros).toEqual([]);
    await expect(v.tablas.leer("ART_M", { dir: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(v.tablas.crear("ART_M", { NAME: "x" })).rejects.toMatchObject({ status: 403 });
    expect(pedidas).toEqual([]); // ni se pregunta a Velneo
  });

  it("listar: el filtro de la regla se suma a los de quien pide", async () => {
    const { c, pedidas } = falso();
    await conReglas(c, reglasActivas(app, "comercial", ctx("001"))).tablas.listar("ART_M", { filtros: [{ campo: "NAME", op: "contains", valor: "u" }] });
    expect((pedidas[0]!.args[1] as { filtros: unknown[] }).filtros).toEqual([
      { campo: "NAME", op: "contains", valor: "u" },
      { campo: "EMP", op: "eq", valor: "001" },
    ]);
  });

  it("leer: un registro de otra empresa es como si no existiera; se pide también el campo de la regla", async () => {
    const { c, pedidas } = falso();
    const v = conReglas(c, reglasActivas(app, "comercial", ctx("001")));
    await expect(v.tablas.leer("ART_M", { dir: 1 }, { campos: ["NAME"] })).resolves.toMatchObject({ NAME: "Uno" });
    expect(pedidas[0]!.args[2]).toEqual({ campos: ["NAME", "EMP"] });
    await expect(v.tablas.leer("ART_M", { dir: 2 })).rejects.toMatchObject({ status: 404 });
  });

  it("crear impone la empresa; modificar y eliminar comprueban antes; no se puede sacar un registro de la regla", async () => {
    const { c, pedidas } = falso();
    const v = conReglas(c, reglasActivas(app, "comercial", ctx("001")));
    await v.tablas.crear("ART_M", { NAME: "Nuevo", EMP: "002" });
    expect(pedidas.at(-1)!.args[1]).toEqual({ NAME: "Nuevo", EMP: "001", ALT_USR: "7" });
    await expect(v.tablas.modificar("ART_M", { dir: 2 }, { NAME: "x" })).rejects.toMatchObject({ status: 404 });
    await expect(v.tablas.eliminar("ART_M", { dir: 2 })).rejects.toMatchObject({ status: 404 });
    await expect(v.objetos.descargar("ART_M", { dir: 2 }, "IMG")).rejects.toMatchObject({ status: 404 });
    await expect(v.tablas.modificar("ART_M", { dir: 1 }, { EMP: "002" })).rejects.toMatchObject({ status: 404 });
    await v.tablas.modificar("ART_M", { dir: 1 }, { NAME: "ok" });
    expect(pedidas.filter((p) => p.metodo === "modificar")).toHaveLength(1);
    // Leído una vez, no se vuelve a leer para comprobar
    const lecturas = pedidas.filter((p) => p.metodo === "leer").length;
    await v.tablas.modificar("ART_M", { dir: 1 }, { NAME: "otra vez" });
    expect(pedidas.filter((p) => p.metodo === "leer")).toHaveLength(lecturas);
  });

  it("búsquedas: con tabla, solo los registros que cumplen; sin tabla, no se ejecuta", async () => {
    const { c } = falso();
    const reglas = reglasActivas(app, "comercial", ctx("001"));
    const r = await ejecutarBusqueda(c, reglas, "BUS", "ART_M", {});
    expect(r.registros.map((x) => x.ID)).toEqual([1]);
    expect(r.recibidos).toBe(2);
    await expect(ejecutarBusqueda(c, reglas, "BUS", null, {})).rejects.toMatchObject({ status: 403 });
  });

  it("cumplir un filtro: sin el campo, no; números, booleanos y textos sin tildes", () => {
    expect(cumpleFiltro({ _dir: 1 }, { campo: "EMP", op: "eq", valor: "1" })).toBe(false);
    expect(cumpleFiltro({ _dir: 1, PVP: 10 }, { campo: "PVP", op: "gte", valor: "9,5".replace(",", ".") })).toBe(true);
    expect(cumpleFiltro({ _dir: 1, B: true }, { campo: "B", op: "eq", valor: "true" })).toBe(true);
    expect(cumpleFiltro({ _dir: 1, N: "Camión" }, { campo: "N", op: "contains", valor: "camion" })).toBe(true);
    expect(cumpleFiltro({ _dir: 1, N: 0 }, { campo: "N", op: "empty" })).toBe(true);
    expect(cumpleFiltro({ _dir: 1, F: "2026-12-05T10:00:00.000" }, { campo: "F", op: "between", valor: ["2026-12-01", "2026-12-31"] })).toBe(true);
  });
});

describe("contextos de datos de la página", () => {
  const conCtx = {
    ...app,
    contextos: {
      epis: { nombre: "Artículos de EPIS", tabla: "ART_M", filtros: [{ campo: "ES_EPI", op: "eq", valor: true }], alta: {}, campos: { importan: [], sobran: [], motivos: {} }, revisar: [] },
      familia: { nombre: "De una familia", tabla: "ART_M", filtros: [{ campo: "FAM", op: "eq", valor: "" }], alta: {}, campos: { importan: [], sobran: [], motivos: {} }, revisar: [{ tipo: "valor", campo: "FAM" }] },
    },
  } as unknown as App;
  const ctxPag = (contextosDatos: string[]) => ({ usuario: { rol: "comercial", id: "7" }, sesion: { EMPRESA: "001" }, contextosDatos }) as never;
  const tablas = [{ id: "ART_M", campos: [{ id: "ID" }, { id: "EMP" }, { id: "ES_EPI" }, { id: "FAM" }] }] as never;

  it("se suman a la regla de datos (AND) y el alta nace dentro", () => {
    const r = reglasActivas(conCtx, "comercial", ctxPag(["epis"]), tablas).get("ART_M")!;
    expect(r.cerrada).toBeNull();
    expect(r.filtros).toEqual([
      { campo: "EMP", op: "eq", valor: "001" },
      { campo: "ES_EPI", op: "eq", valor: true },
    ]);
    expect(r.alta).toMatchObject({ ES_EPI: true, EMP: "001" });
    // Sin contextos en la petición: solo la regla.
    expect(reglasActivas(conCtx, "comercial", ctxPag([]), tablas).get("ART_M")!.filtros).toHaveLength(1);
  });

  it("un contexto que espera un campo nuevo o un valor por elegir no deja ver nada", () => {
    const sinCampo = [{ id: "ART_M", campos: [{ id: "ID" }, { id: "EMP" }] }] as never;
    expect(reglasActivas(conCtx, "admin", ctxPag(["epis"]), sinCampo).get("ART_M")!.cerrada).toMatch(/espera a Velneo/);
    expect(reglasActivas(conCtx, "admin", ctxPag(["familia"]), tablas).get("ART_M")!.cerrada).toMatch(/falta elegir/);
  });

  it("en la ficha: un registro de fuera del contexto da 404 y un alta lleva su valor", async () => {
    const { c, pedidas } = falso();
    const v = conReglas(c, reglasActivas(conCtx, "admin", ctxPag(["epis"]), tablas));
    await expect(v.tablas.leer("ART_M", { partes: { ID: 1 } }, {})).rejects.toMatchObject({ status: 404 });
    await v.tablas.crear("ART_M", { NAME: "Guantes" });
    expect(pedidas.find((p) => p.metodo === "crear")!.args[1]).toMatchObject({ NAME: "Guantes", ES_EPI: true });
  });
});
