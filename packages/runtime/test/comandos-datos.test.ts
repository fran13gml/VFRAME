import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { VelneoError, type ClienteVelneo, type TablaEsquema } from "@velneo-builder/conector";
import { ejecutarDatos, ejecutarFilas, filtrosConector } from "../lib/comandos-datos";

const tabla = { id: "ART_M", campos: [{ id: "ID", tipo: "texto" }, { id: "NAME", tipo: "texto" }], tieneIndiceId: true } as unknown as TablaEsquema;

function falso(total = 1234) {
  const tablas = {
    listar: vi.fn(async (_t: string, op: { limite?: number; offset?: number }) => {
      const desde = op.offset ?? 0;
      const n = Math.max(0, Math.min(op.limite ?? 50, total - desde));
      return { registros: Array.from({ length: n }, (_, k) => ({ _dir: desde + k + 1 })), total, offset: desde, limite: op.limite, hayMas: desde + n < total, totalExacto: true };
    }),
    leer: vi.fn(async () => {
      throw new VelneoError({ status: 404, tipo: "no-encontrado", mensaje: "no", metodo: "GET", ruta: "", codigo: undefined, campos: undefined, requestId: undefined, problema: undefined });
    }),
    crear: vi.fn(async () => ({ dir: 9, registro: { _dir: 9, ID: "9" } })),
    modificar: vi.fn(async () => ({ dir: 1, camposIgnorados: [] })),
    eliminar: vi.fn(async () => {}),
  };
  const busquedas = {
    ejecutar: vi.fn(async (_b: string, _v: unknown, op: { limite?: number; offset?: number }) => {
      const desde = op.offset ?? 0;
      const n = Math.max(0, Math.min(op.limite ?? 50, 620 - desde));
      return { registros: Array.from({ length: n }, (_, k) => ({ _dir: desde + k })), total: 620, totalExacto: true };
    }),
  };
  return { tablas, busquedas } as unknown as ClienteVelneo & { tablas: typeof tablas; busquedas: typeof busquedas };
}

describe("comandos de datos en el servidor", () => {
  it("Cargar lista pagina de 500 en 500 hasta el límite", async () => {
    const c = falso();
    const r = await ejecutarDatos(c, new Map(), [tabla], { op: "lista", tabla: "ART_M", filtros: [], orden: ["-NAME"], campos: [], limite: 1200 });
    expect(r.registros).toHaveLength(1200);
    expect(r.total).toBe(1234);
    expect(c.tablas.listar.mock.calls.map((x) => [x[1].limite, x[1].offset])).toEqual([
      [500, 0],
      [500, 500],
      [200, 1000],
    ]);
  });
  it("búsqueda: pagina hasta que Velneo da menos de lo pedido", async () => {
    const c = falso();
    const r = await ejecutarDatos(c, new Map(), [tabla], { op: "busqueda", busqueda: "B", tabla: null, variables: { ALM: "01" }, limite: 5000 });
    expect(r.registros).toHaveLength(620);
    expect(c.busquedas.ejecutar).toHaveBeenCalledTimes(2);
    expect(c.busquedas.ejecutar.mock.calls[0]![1]).toEqual({ ALM: "01" });
  });
  it("leer: 404 es «no existe»; las claves van por el campo durable", async () => {
    const c = falso();
    expect(await ejecutarDatos(c, new Map(), [tabla], { op: "leer", tabla: "ART_M", clave: "A7", campos: [] })).toEqual({ registro: null });
    expect((c.tablas.leer.mock.calls[0] as unknown[])[1]).toEqual({ partes: { ID: "A7" } });
    await ejecutarDatos(c, new Map(), [tabla], { op: "eliminar", tabla: "ART_M", clave: "A7" });
    expect(c.tablas.eliminar).toHaveBeenCalledWith("ART_M", { partes: { ID: "A7" } });
  });
  it("¿ya existe? pide un registro y un campo", async () => {
    const c = falso(0);
    expect(await ejecutarDatos(c, new Map(), [tabla], { op: "existe", tabla: "ART_M", filtros: [{ campo: "NAME", op: "eq", valor: "x" }] })).toEqual({ existe: false });
    expect(c.tablas.listar.mock.calls[0]![1]).toMatchObject({ campos: ["NAME"], limite: 1 });
  });
  it("filtros al formato del conector", () => {
    expect(
      filtrosConector([
        { campo: "A", op: "between", valor: [1, 5] },
        { campo: "B", op: "empty", valor: null },
        { campo: "C", op: "eq", valor: null },
        { campo: "D", op: "contains", valor: "x" },
      ]),
    ).toEqual([
      { campo: "A", op: "between", valor: [1, 5] },
      { campo: "B", op: "empty" },
      { campo: "D", op: "contains", valor: "x" },
    ]);
  });
  it("filas de una rejilla: de 4 en 4, por clave; los fallos no paran a las demás", async () => {
    const c = falso();
    let enVuelo = 0;
    let maximo = 0;
    (c.tablas.modificar as unknown as { mockImplementation(f: (t: string, clave: { partes: { ID: string } }) => Promise<unknown>): void }).mockImplementation(async (_t, clave) => {
      enVuelo++;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((ok) => setTimeout(ok, 5));
      enVuelo--;
      if (clave.partes.ID === "3") throw new Error("bloqueado");
      return { dir: 1, camposIgnorados: [] };
    });
    await expect(ejecutarFilas(c, [tabla], { tabla: "ART_M", claves: ["1", "2", "3", "4", "5", "6"], valores: { PVP: 1 } })).rejects.toThrow(/No se pudieron modificar 1 de 6 \(3: bloqueado\)/);
    expect(c.tablas.modificar).toHaveBeenCalledTimes(6);
    expect(maximo).toBe(4);
    expect(await ejecutarFilas(c, [tabla], { tabla: "ART_M", claves: ["9"], valores: null })).toEqual({ hechas: 1 });
    expect(c.tablas.eliminar).toHaveBeenCalledWith("ART_M", { partes: { ID: "9" } });
  });
});
