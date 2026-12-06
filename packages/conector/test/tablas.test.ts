import { describe, expect, it } from "vitest";
import { ErrorUsoConector } from "../src/index.js";
import { clienteSimulado, json, type Llamada, type RespuestaSimulada } from "./ayuda.js";

const q = (l: Llamada) => Object.fromEntries(l.url.searchParams);

describe("catálogo y esquema", () => {
  it("catálogo de tablas", async () => {
    const { cliente } = clienteSimulado([json("tablas.json")]);
    const t = await cliente.tablas.catalogo();
    expect(t[0]).toEqual({ id: "ART_M", nombre: "Artículos" });
  });

  it("esquema crudo de ART_M", async () => {
    const { cliente, llamadas } = clienteSimulado([json("schema-art-m.json")]);
    const s = await cliente.tablas.esquema("ART_M");
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/schema");
    expect(s.listIndex).toBe("ID");
    expect(s.fields.find((f) => f.id === "IMG")?.type).toBe(11);
    expect(s.indices.find((i) => i.id === "WORDS")?.type).toBe(1);
  });
});

describe("listar", () => {
  it("convierte el sobre de Velneo en Pagina", async () => {
    const { cliente } = clienteSimulado([json("lista-art-m.json")]);
    const p = await cliente.tablas.listar("ART_M");
    expect(p.total).toBe(4);
    expect(p.registros).toHaveLength(4);
    expect(p.hayMas).toBe(false);
    expect(p.totalExacto).toBe(true);
    expect(p.registros[1]!.IMG).toBe("/fwk_api/data/tables/ART_M/records/2/IMG");
    expect(p.registros[0]!._dir).toBe(1);
  });

  it("límite por defecto 50 y recorte a 500", async () => {
    const { cliente, llamadas } = clienteSimulado([json("lista-art-m.json"), json("lista-art-m.json")]);
    await cliente.tablas.listar("ART_M");
    await cliente.tablas.listar("ART_M", { limite: 9999 });
    expect(q(llamadas[0]!).limit).toBe("50");
    expect(q(llamadas[1]!).limit).toBe("500");
  });

  it("campos, orden y filtros con operador", async () => {
    const { cliente, llamadas } = clienteSimulado([json("lista-art-m.json")]);
    await cliente.tablas.listar("ART_M", {
      campos: ["ID", "NAME"],
      orden: ["FAM", "-NAME"],
      offset: 20,
      filtros: [
        { campo: "NAME", op: "contains", valor: "POLLO" },
        { campo: "WEB_VIS", op: "eq", valor: false },
        { campo: "PVP", op: "between", valor: [10, 100] },
        { campo: "REF", op: "notEmpty" },
      ],
    });
    expect(q(llamadas[0]!)).toEqual({
      limit: "50",
      offset: "20",
      fields: "ID,NAME",
      sort: "FAM,-NAME",
      "filter[NAME][contains]": "POLLO",
      "filter[WEB_VIS][eq]": "false",
      "filter[PVP][between]": "10,100",
      "filter[REF][notEmpty]": "",
    });
  });

  it("offset fuera de rango: página vacía con total real", async () => {
    const { cliente } = clienteSimulado([json("lista-vacia.json")]);
    const p = await cliente.tablas.listar("ART_M", { offset: 999999999 });
    expect(p.registros).toEqual([]);
    expect(p.total).toBe(1);
  });

  it("rechaza identificadores peligrosos antes de llamar", async () => {
    const { cliente, llamadas } = clienteSimulado([]);
    await expect(cliente.tablas.listar("ART_M/../x")).rejects.toBeInstanceOf(ErrorUsoConector);
    await expect(cliente.tablas.listar("ART_M", { campos: ["A,B"] })).rejects.toBeInstanceOf(ErrorUsoConector);
    await expect(cliente.tablas.listar("ART_M", { limite: 0 })).rejects.toBeInstanceOf(ErrorUsoConector);
    expect(llamadas).toHaveLength(0);
  });
});

describe("leer por clave", () => {
  it("por _dir", async () => {
    const { cliente, llamadas } = clienteSimulado([json("ficha-art-m.json")]);
    const r = await cliente.tablas.leer("ART_M", { dir: 1 });
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/records/1");
    expect(r.NAME).toBe("Artículo Ejemplo");
  });

  it("por campo clave (keyField)", async () => {
    const { cliente, llamadas } = clienteSimulado([json("ficha-art-m.json")]);
    await cliente.tablas.leer("ART_M", { campo: "ID", valor: 1 }, { campos: ["NAME"] });
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/ART_M/records/1");
    expect(q(llamadas[0]!)).toEqual({ keyField: "ID", fields: "NAME" });
  });

  it("por clave durable (key[...]) con índice", async () => {
    const { cliente, llamadas } = clienteSimulado([json("ficha-art-m.json")]);
    await cliente.tablas.leer("EXS_G", { partes: { ALM: "01", ART: 2, EMP: "1" }, indice: "ALM_ART_EMP" });
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/EXS_G/records/0");
    expect(q(llamadas[0]!)).toEqual({ "key[ALM]": "01", "key[ART]": "2", "key[EMP]": "1", index: "ALM_ART_EMP" });
  });

  it("codifica valores de clave alfanuméricos", async () => {
    const { cliente, llamadas } = clienteSimulado([json("ficha-art-m.json")]);
    await cliente.tablas.leer("FAM_M", { campo: "ID", valor: "A B/C" });
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables/FAM_M/records/A%20B%2FC");
  });
});

describe("recorrer", () => {
  function pagina(desde: number, n: number, total: number, extra: object = {}): RespuestaSimulada {
    const records = Array.from({ length: n }, (_, i) => ({ _dir: desde + i, ID: desde + i }));
    return {
      cuerpo: JSON.stringify({ count: n, hasMore: desde + n - 1 < total, limit: 2, offset: desde - 1, records, totalRecords: total, ...extra }),
      tipo: "application/json",
    };
  }

  it("pagina con offset hasta hasMore=false", async () => {
    const { cliente, llamadas } = clienteSimulado([pagina(1, 2, 5), pagina(3, 2, 5), pagina(5, 1, 5)]);
    const ids: number[] = [];
    for await (const r of cliente.tablas.recorrer("ART_M", { limite: 2 })) ids.push(r._dir);
    expect(ids).toEqual([1, 2, 3, 4, 5]);
    expect(llamadas.map((l) => l.url.searchParams.get("offset"))).toEqual([null, "2", "4"]);
  });

  it("usa since_dir en tablas sin índice de recorrido", async () => {
    const { cliente, llamadas } = clienteSimulado([
      pagina(1, 2, 3, { totalIsExact: false, next_since_dir: 2 }),
      pagina(3, 1, 3, { totalIsExact: false, hasMore: false }),
    ]);
    const ids: number[] = [];
    for await (const r of cliente.tablas.recorrer("MEM_T", { limite: 2 })) ids.push(r._dir);
    expect(ids).toEqual([1, 2, 3]);
    expect(llamadas[1]!.url.searchParams.get("since_dir")).toBe("2");
    expect(llamadas[1]!.url.searchParams.get("offset")).toBeNull();
  });
});
