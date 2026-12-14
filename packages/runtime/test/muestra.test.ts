import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { clienteMuestra, valorMuestra } = await import("../lib/muestra");

const campo = (id: string, tipo: string, longitud = 40, decimales = 0) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud, decimales }, calculado: false, punteroCompuesto: null, enlace: null }) as never;
const app = {
  esquema: { tablas: [{ id: "ART_M", nombre: "Artículos", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("NAME", "texto", 40), campo("PVP", "numero", 10, 2), campo("ALT", "fecha"), campo("COD", "texto", 6)], indices: [] }], busquedas: [] },
  paginas: [],
} as never;

describe("datos de muestra del lienzo", () => {
  it("valores creíbles y estables por tipo", () => {
    expect(valorMuestra(campo("ID", "numero"), 4)).toBe(5);
    expect(valorMuestra(campo("PVP", "numero", 10, 2), 0)).toBe(79.19);
    expect(valorMuestra(campo("ALT", "fecha"), 0)).toMatch(/^2026-\d\d-\d\d$/);
    expect(String(valorMuestra(campo("COD", "texto", 6), 2)).length).toBeLessThanOrEqual(6);
    expect(valorMuestra(campo("NAME", "texto"), 1)).toBe(valorMuestra(campo("NAME", "texto"), 1));
    expect(valorMuestra(campo("IMG", "imagen"), 0)).toBeNull();
  });
  it("lista paginada, solo los campos pedidos (y el ID)", async () => {
    const c = clienteMuestra(app, "muestra");
    const p = await c.tablas.listar("ART_M", { campos: ["NAME"], limite: 10, offset: 120 });
    expect(p.total).toBe(128);
    expect(p.registros).toHaveLength(8);
    expect(Object.keys(p.registros[0]!).sort()).toEqual(["ID", "NAME", "_dir"]);
    expect(p.hayMas).toBe(false);
  });
  it("vacío, error y nada se escribe", async () => {
    expect((await clienteMuestra(app, "vacio").tablas.listar("ART_M")).registros).toEqual([]);
    await expect(clienteMuestra(app, "error").tablas.listar("ART_M")).rejects.toThrow(/Error de muestra/);
    await expect(clienteMuestra(app, "muestra").tablas.crear("ART_M", {} as never)).rejects.toThrow(/no se guarda/);
  });
});
