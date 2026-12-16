import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ClienteVelneo } from "@velneo-builder/conector";
import { conMemoria } from "../lib/memoria";

function falso() {
  let n = 0;
  const tablas = {
    listar: vi.fn(async () => ({ registros: [{ _dir: 1, NAME: `v${++n}` }] })),
    leer: vi.fn(async () => ({ _dir: 1, NAME: `r${++n}` })),
    modificar: vi.fn(async () => ({ dir: 1, camposIgnorados: [] })),
  };
  const busquedas = { ejecutar: vi.fn(async () => ({ registros: [] })) };
  const procesos = { ejecutar: vi.fn(async () => ({ variables: {} })) };
  return { tablas, busquedas, procesos } as unknown as ClienteVelneo & { tablas: typeof tablas };
}

describe("memoria de la petición", () => {
  it("dos lecturas iguales, una sola llamada; cada uno con su copia", async () => {
    const base = falso();
    const c = conMemoria(base, new Map());
    const [a, b] = await Promise.all([c.tablas.listar("ART_M", { campos: ["NAME"] }), c.tablas.listar("ART_M", { campos: ["NAME"] })]);
    expect(base.tablas.listar).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    a.registros[0]!.NAME = "tocado";
    expect(b.registros[0]!.NAME).toBe("v1");
    await c.tablas.listar("ART_M", { campos: ["PVP"] }); // otra lectura: otra llamada
    expect(base.tablas.listar).toHaveBeenCalledTimes(2);
  });

  it("grabar vacía la memoria (lo leído después es de Velneo); un proceso no (al pintar, es una fuente de datos)", async () => {
    const base = falso();
    const c = conMemoria(base, new Map());
    const antes = await c.tablas.leer("ART_M", { dir: 1 });
    await c.tablas.modificar("ART_M", { dir: 1 }, { NAME: "x" });
    const despues = await c.tablas.leer("ART_M", { dir: 1 });
    expect(base.tablas.leer).toHaveBeenCalledTimes(2);
    expect(despues.NAME).not.toBe(antes.NAME);
    await c.procesos.ejecutar("P");
    await c.tablas.leer("ART_M", { dir: 1 });
    expect(base.tablas.leer).toHaveBeenCalledTimes(2);
  });

  it("sin memoria (fuera de una petición), el cliente tal cual", () => {
    const base = falso();
    expect(conMemoria(base, null)).toBe(base);
  });
});

describe("envoltorios encadenados (memoria → reglas → auditoría)", () => {
  it("lo que un envoltorio no toca sigue llegando al cliente de Velneo", async () => {
    const { conReglas } = await import("../lib/reglas");
    const { conAuditoria } = await import("../lib/auditoria");
    const { Ventana } = await import("../lib/limites");
    const base = { ...falso(), objetos: { descargar: vi.fn() }, estaticas: { listar: vi.fn() }, http: {} } as unknown as ClienteVelneo;
    const reglas = new Map([["ART_M", { filtros: [], alta: {}, cerrada: null }]]) as never;
    const c = conAuditoria(conReglas(conMemoria(base, new Map()), reglas), { app: "a", usuario: "u", rol: "r" }, null, { escrituras: new Ventana(9, 1000), procesos: new Ventana(9, 1000) });
    await c.procesos.ejecutar("P");
    await c.busquedas.ejecutar("B", {});
    expect(c.estaticas).toBe(base.estaticas);
    expect(typeof c.objetos.descargar).toBe("function");
    expect(() => c.http).toThrow(/bajo nivel/);
  });
});
