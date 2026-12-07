import { describe, expect, it } from "vitest";
import { VelneoError } from "../src/index.js";
import { clienteSimulado, fixture, json } from "./ayuda.js";

describe("escrituras (respuestas reales del sondeo 4)", () => {
  it("alta: POST {fields}, ficha completa y clave", async () => {
    const { cliente, llamadas } = clienteSimulado([json("alta-art-m.json", 201)]);
    const r = await cliente.tablas.crear("ART_M", { NAME: "PRUEBA VFRAME" });
    expect(llamadas[0]!.metodo).toBe("POST");
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/records");
    expect(llamadas[0]!.cuerpo).toEqual({ fields: { NAME: "PRUEBA VFRAME" } });
    expect(r.clave).toEqual({ ID: 5 });
    expect(r.dir).toBe(5);
    expect(r.registro.NAME).toBe("PRUEBA VFRAME");
    expect(r.registro.ALT_USR).toBe(1);
    expect(r.camposIgnorados).toEqual([]);
  });

  it("alta con campo desconocido: se graba y se informa", async () => {
    const { cliente } = clienteSimulado([json("alta-campo-desconocido.json", 201)]);
    expect((await cliente.tablas.crear("ART_M", { NAME: "X", NO_EXISTE_CAMPO: 1 })).camposIgnorados).toEqual(["NO_EXISTE_CAMPO"]);
  });

  it("modificar por clave: lee el _dir por clave y hace PATCH", async () => {
    const { cliente, llamadas } = clienteSimulado([
      { status: 200, cuerpo: JSON.stringify({ ID: 5, _dir: 5 }), tipo: "application/json" },
      json("modificacion.json"),
    ]);
    const r = await cliente.tablas.modificar("ART_M", { partes: { ID: 5 } }, { NAME: "OTRO", PVP: 3.5 });
    expect(llamadas[0]!.metodo).toBe("GET");
    expect(Object.fromEntries(llamadas[0]!.url.searchParams)).toEqual({ fields: "ID", "key[ID]": "5" });
    expect(llamadas[1]!.metodo).toBe("PATCH");
    expect(llamadas[1]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/records/5");
    expect(llamadas[1]!.cuerpo).toEqual({ fields: { NAME: "OTRO", PVP: 3.5 } });
    expect(r).toEqual({ dir: 5, camposIgnorados: [] });
  });

  it("modificar por _dir de la sesión: sin lectura previa", async () => {
    const { cliente, llamadas } = clienteSimulado([json("modificacion.json")]);
    await cliente.tablas.modificar("ART_M", { dir: 5 }, { NAME: "OTRO" });
    expect(llamadas.map((l) => l.metodo)).toEqual(["PATCH"]);
  });

  it("modificar sin campos válidos: 400 de Velneo y sin reintentos", async () => {
    const { cliente, llamadas } = clienteSimulado([json("error-400-modificacion.json", 400)]);
    const e = await cliente.tablas.modificar("ART_M", { dir: 5 }, { NO_EXISTE_CAMPO: 1 }).catch((x) => x);
    expect(e).toBeInstanceOf(VelneoError);
    expect(e.status).toBe(400);
    expect(e.mensaje).toContain("Ningún campo válido");
    expect(llamadas).toHaveLength(1);
  });

  it("baja por clave y baja de algo que ya no existe", async () => {
    const { cliente, llamadas } = clienteSimulado([
      { status: 200, cuerpo: JSON.stringify({ ID: 5, _dir: 5 }), tipo: "application/json" },
      json("baja.json"),
      json("error-404-baja.json", 404),
    ]);
    await cliente.tablas.eliminar("ART_M", { partes: { ID: 5 } });
    expect(llamadas[1]!.metodo).toBe("DELETE");
    expect(llamadas[1]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/records/5");
    const e = await cliente.tablas.eliminar("ART_M", { dir: 5 }).catch((x) => x);
    expect(e.status).toBe(404);
  });

  it("alta masiva: creados y errores por índice", async () => {
    const { cliente, llamadas } = clienteSimulado([json("alta-masiva.json")]);
    const r = await cliente.tablas.crearVarios("ART_M", [{ NAME: "A" }, { NAME: "B" }, { NO_EXISTE_CAMPO: 1 }]);
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/records/bulk");
    expect(llamadas[0]!.cuerpo).toEqual({ records: [{ NAME: "A" }, { NAME: "B" }, { NO_EXISTE_CAMPO: 1 }] });
    expect(r.creados).toEqual([
      { indice: 0, dir: 9, clave: { ID: 9 } },
      { indice: 1, dir: 10, clave: { ID: 10 } },
    ]);
    expect(r.errores).toEqual([{ indice: 2, mensaje: "Ningún campo válido — todos desconocidos", camposIgnorados: ["NO_EXISTE_CAMPO"] }]);
  });

  it("las escrituras no se reintentan ante 503", async () => {
    const { cliente, llamadas } = clienteSimulado([{ status: 503, cuerpo: fixture("error-404-baja.json").replace("404", "503"), tipo: "application/problem+json" }]);
    await expect(cliente.tablas.crear("ART_M", { NAME: "X" })).rejects.toBeInstanceOf(VelneoError);
    expect(llamadas).toHaveLength(1);
  });
});
