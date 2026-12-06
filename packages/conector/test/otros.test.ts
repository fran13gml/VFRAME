import { describe, expect, it } from "vitest";
import { dateAFechaVelneo, fechaVelneoADate, VelneoError } from "../src/index.js";
import { clienteSimulado, json } from "./ayuda.js";

describe("procesos (respuesta real de FWK_PRUEBA)", () => {
  it("POST con arguments y variables de vuelta", async () => {
    const { cliente, llamadas } = clienteSimulado([json("proceso.json")]);
    const r = await cliente.procesos.ejecutar("FWK_PRUEBA", { TXT: "hola", NUM: 3 });
    expect(llamadas[0]!.metodo).toBe("POST");
    expect(llamadas[0]!.cuerpo).toEqual({ arguments: { TXT: "hola", NUM: 3 } });
    expect(llamadas[0]!.cabeceras["content-type"]).toBe("application/json");
    expect(r).toEqual({
      idProceso: "FWK_PRUEBA",
      nombreProceso: "Prueba framework",
      estado: "success",
      valorRetorno: null,
      variables: { NUM: 6, TXT: "RECIBIDOhola" },
      ambito: "data",
    });
  });

  it("GET para solo lectura, con ámbito", async () => {
    const { cliente, llamadas } = clienteSimulado([json("proceso.json")]);
    await cliente.procesos.ejecutar("FWK_PRUEBA", { TXT: "hola", NUM: 3, OK: true }, { soloLectura: true, ambito: "data" });
    expect(llamadas[0]!.metodo).toBe("GET");
    expect(Object.fromEntries(llamadas[0]!.url.searchParams)).toEqual({ scope: "data", TXT: "hola", NUM: "3", OK: "true" });
  });

  it("argumento desconocido → 400 de Velneo", async () => {
    const { cliente } = clienteSimulado([json("error-400-argumento.json", 400)]);
    const err = (await cliente.procesos.ejecutar("FWK_PRUEBA", { NO_EXISTE_VAR: 1 }).catch((x: unknown) => x)) as VelneoError;
    expect(err.mensaje).toBe("Argumento desconocido: 'NO_EXISTE_VAR'.");
  });
});

describe("búsquedas", () => {
  it("variables como parámetros con su nombre", async () => {
    const { cliente, llamadas } = clienteSimulado([json("lista-art-m.json")]);
    const p = await cliente.busquedas.ejecutar("EXS_ALT", { ART: 2, EMP: "1" }, { limite: 20, offset: 40 });
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/queries/EXS_ALT");
    expect(Object.fromEntries(llamadas[0]!.url.searchParams)).toEqual({ ART: "2", EMP: "1", limit: "20", offset: "40" });
    expect(p.total).toBe(4);
  });
});

describe("tablas estáticas", () => {
  it("catálogo e ítems", async () => {
    const { cliente } = clienteSimulado([json("estaticas.json"), json("estatica-items.json")]);
    expect((await cliente.estaticas.catalogo())[0]).toEqual({ id: "AGE_AVA", nombre: "Avatares de la agenda" });
    expect(await cliente.estaticas.items("AGE_VIS_INI")).toEqual([
      { id: "C", nombre: "Calendario" },
      { id: "P", nombre: "Profesional" },
    ]);
  });
});

describe("objetos", () => {
  it("lee la URL relativa vigente y descarga con Bearer", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const { cliente, llamadas } = clienteSimulado([
      { cuerpo: JSON.stringify({ _dir: 2, IMG: "/fwk_api/data/tables/ART_M/records/2/IMG" }), tipo: "application/json" },
      { cuerpo: jpeg, tipo: "image/jpeg", cabeceras: { "content-length": "4" } },
    ]);
    const o = await cliente.objetos.descargar("ART_M", { campo: "ID", valor: 2 }, "IMG");
    expect(llamadas[0]!.url.searchParams.get("fields")).toBe("IMG");
    expect(llamadas[1]!.url.href).toBe("https://77.216.204.2/fwk_api/data/tables/ART_M/records/2/IMG");
    expect(llamadas[1]!.cabeceras.authorization).toBe("Bearer CLAVE_SECRETA");
    expect(o?.contentType).toBe("image/jpeg");
    expect(o?.longitud).toBe(4);
    expect(new Uint8Array(await new Response(o!.cuerpo).arrayBuffer())).toEqual(jpeg);
  });

  it("campo vacío → null sin segunda llamada", async () => {
    const { cliente, llamadas } = clienteSimulado([{ cuerpo: JSON.stringify({ _dir: 1, IMG: null }), tipo: "application/json" }]);
    expect(await cliente.objetos.descargar("ART_M", { dir: 1 }, "IMG")).toBeNull();
    expect(llamadas).toHaveLength(1);
  });

  it("rechaza URLs de otra ruta", async () => {
    const { cliente } = clienteSimulado([]);
    await expect(cliente.objetos.descargarUrl("/otra_ruta/data/x")).rejects.toThrow("no pertenece");
  });
});

describe("fechas (hora local de la instancia, sin zona)", () => {
  it("invierno: Madrid UTC+1", () => {
    expect(fechaVelneoADate("2026-12-06T21:44:24.000", "Europe/Madrid")!.toISOString()).toBe("2026-12-06T20:44:24.000Z");
  });
  it("verano: Madrid UTC+2", () => {
    expect(fechaVelneoADate("2026-07-01T10:00:00.000", "Europe/Madrid")!.toISOString()).toBe("2026-07-01T08:00:00.000Z");
  });
  it("fecha pura y vacíos", () => {
    expect(fechaVelneoADate("2026-03-10", "Europe/Madrid")!.toISOString()).toBe("2026-03-09T23:00:00.000Z");
    expect(fechaVelneoADate(null, "Europe/Madrid")).toBeNull();
    expect(() => fechaVelneoADate("10/03/2026", "Europe/Madrid")).toThrow(RangeError);
  });
  it("ida y vuelta", () => {
    const t = "2026-10-25T02:30:00.000";
    expect(dateAFechaVelneo(fechaVelneoADate(t, "Europe/Madrid")!, "Europe/Madrid")).toBe(t);
    expect(dateAFechaVelneo(new Date("2026-12-06T20:44:24.000Z"), "Europe/Madrid")).toBe("2026-12-06T21:44:24.000");
  });
});
