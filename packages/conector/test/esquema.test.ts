import { describe, expect, it } from "vitest";
import { compararEsquemas, crearCliente, importarEsquema, type EsquemaLock } from "../src/index.js";
import { fixture } from "./ayuda.js";

const ETAG = '"73dbe6a14ec26c7c720ddad57dee5c1a9c12a85b"';

/** Instancia simulada con respuestas reales (tablas, schema de ART_M, estáticas, OpenAPI recortado). */
function instancia() {
  const llamadas: string[] = [];
  const fetchFalso: typeof fetch = async (entrada, init) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.replace("/fwk_api/", "");
    llamadas.push(ruta);
    const h = (init?.headers ?? {}) as Record<string, string>;
    const ok = (cuerpo: string, extra: Record<string, string> = {}) =>
      new Response(cuerpo, { status: 200, headers: { "content-type": "application/json", ...extra } });

    if (ruta === "data/tables") return ok(fixture("tablas.json"));
    const m = /^data\/tables\/(\w+)\/schema$/.exec(ruta);
    if (m) {
      if (m[1] === "ART_M") return ok(fixture("schema-art-m.json"));
      if (m[1] === "FPG_M") {
        return new Response('{"status":403,"detail":"Tabla no permitida"}', { status: 403, headers: { "content-type": "application/problem+json" } });
      }
      return ok(JSON.stringify({ id: m[1], name: "", numFields: 1, numIndices: 1, hasIdIndex: true, listIndex: "ID",
        fields: [{ id: "ID", name: "Código", index: 0, type: 3, length: 4, decimals: 0 }],
        indices: [{ id: "ID", name: "Código", type: 0 }] }));
    }
    if (ruta === "data/static-tables") return ok(fixture("estaticas.json"));
    if (/^data\/static-tables\/\w+\/items$/.test(ruta)) return ok(fixture("estatica-items.json"));
    if (ruta === "openapi.json") {
      if (h["if-none-match"] === ETAG) return new Response(null, { status: 304, headers: { etag: ETAG } });
      return ok(fixture("openapi-recortado.json"), { etag: ETAG });
    }
    throw new Error(`Ruta no simulada: ${ruta}`);
  };
  const cliente = () => crearCliente({ url: "https://77.216.204.2/fwk_api", credencial: "k", fetch: fetchFalso, reintentos: 0 });
  return { cliente, llamadas };
}

const reloj = () => new Date("2026-12-06T21:40:00.000Z");

describe("importarEsquema", () => {
  it("construye el lock con tablas, estáticas, procesos, búsquedas y permisos", async () => {
    const { cliente } = instancia();
    const e = await importarEsquema({ diseno: cliente(), roles: { comercial: cliente() }, ahora: reloj });

    expect(e.formato).toBe("1.0");
    expect(e.generado).toBe("2026-12-06T21:40:00.000Z");
    expect(e.origen).toEqual({ url: "https://77.216.204.2/fwk_api/", titulo: "Velneo REST API — vERP_2_dat", version: "38.0" });

    // 5 tablas en el catálogo; FPG_M falla → aviso, no rompe
    expect(e.tablas.map((t) => t.id)).toEqual(["ART_M", "ART_PRV_G", "FAM_M", "SER_CNT_M"]);
    expect(e.avisos).toEqual([{ codigo: "SCHEMA_ILEGIBLE", objeto: "FPG_M", mensaje: "403: Tabla no permitida" }]);

    const art = e.tablas[0]!;
    expect(art.nombre).toBe("Artículos");
    expect(art.indiceLista).toBe("ID");
    expect(art.campos).toHaveLength(51);
    expect(art.campos.find((c) => c.id === "NAME")).toMatchObject({ tipo: "texto", velneo: { tipo: 0, longitud: 160, decimales: 0 } });
    expect(art.campos.find((c) => c.id === "IMG")?.tipo).toBe("objeto");
    expect(art.campos.find((c) => c.id === "IMG_CHG_TIM")?.tipo).toBe("fechaHora");
    expect(art.indices.find((i) => i.id === "WORDS")?.tipo).toBe("palabras");
    expect(art.indices.find((i) => i.id === "PARTS")?.tipo).toBe("trozos_palabras");
    // Tabla sin nombre en schema → nombre del catálogo
    expect(e.tablas.find((t) => t.id === "FAM_M")?.nombre).toBe("Familias");

    expect(e.tablasEstaticas[0]).toEqual({ id: "AGE_AVA", nombre: "Avatares de la agenda", items: [{ id: "C", nombre: "Calendario" }, { id: "P", nombre: "Profesional" }] });

    expect(e.procesos).toEqual([{ id: "FWK_PRUEBA", variables: [{ id: "NUM", tipo: "integer" }, { id: "TXT", tipo: "string" }] }]);
    expect(e.busquedas.map((b) => b.id)).toEqual(["EXS_ALT", "EXS_ALT_LOT"]);
    expect(e.busquedas[0]!.variables.map((v) => v.id)).toEqual(["ALM", "ART", "EMP", "LOT", "PRE"]);

    expect(Object.keys(e.roles)).toEqual(["diseño", "comercial"]);
    expect(e.roles["diseño"]).toEqual({
      etag: ETAG,
      tablas: { ART_M: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"], FAM_M: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] },
      procesos: ["FWK_PRUEBA"],
      busquedas: ["EXS_ALT", "EXS_ALT_LOT"],
      tablasEstaticas: ["AGE_AVA"],
    });
    expect(e.huella).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("reimportar sin cambios: OpenAPI con 304 y misma huella", async () => {
    const { cliente, llamadas } = instancia();
    const primero = await importarEsquema({ diseno: cliente(), ahora: reloj });
    llamadas.length = 0;
    const segundo = await importarEsquema({ diseno: cliente(), anterior: primero, ahora: () => new Date() });
    expect(segundo.huella).toBe(primero.huella);
    expect(segundo.procesos).toEqual(primero.procesos);
    expect(compararEsquemas(primero, segundo)).toEqual([]);
  });
});

describe("compararEsquemas", () => {
  async function base(): Promise<EsquemaLock> {
    const { cliente } = instancia();
    return importarEsquema({ diseno: cliente(), roles: { comercial: cliente() }, ahora: reloj });
  }
  const clonar = (e: EsquemaLock): EsquemaLock => JSON.parse(JSON.stringify(e)) as EsquemaLock;

  it("detecta lo que rompe, lo que avisa y lo nuevo", async () => {
    const antes = await base();
    const despues = clonar(antes);
    const art = despues.tablas.find((t) => t.id === "ART_M")!;
    art.campos = art.campos.filter((c) => c.id !== "NAME");
    art.campos.find((c) => c.id === "PVP")!.tipo = "texto";
    art.campos.push({ ...art.campos[0]!, id: "NUEVO", nombre: "Nuevo" });
    despues.procesos[0]!.variables = [{ id: "NUM", tipo: "integer" }];
    despues.roles.comercial!.tablas.ART_M = ["GET", "HEAD"];
    despues.huella = "sha256:otra";

    const cambios = compararEsquemas(antes, despues).map((c) => `${c.gravedad} ${c.ruta}: ${c.mensaje}`);
    expect(cambios).toEqual([
      "rompe ART_M.NAME: El campo ya no existe",
      "rompe ART_M.PVP: Tipo cambiado: numero → texto",
      "rompe FWK_PRUEBA.TXT: La variable ya no existe o es privada",
      "aviso rol comercial → ART_M: Pierde: POST, PUT, PATCH, DELETE",
      "info ART_M.NUEVO: Campo nuevo",
    ]);
  });

  it("tabla eliminada", async () => {
    const antes = await base();
    const despues = clonar(antes);
    despues.tablas = despues.tablas.filter((t) => t.id !== "FAM_M");
    despues.huella = "sha256:otra";
    expect(compararEsquemas(antes, despues)[0]).toMatchObject({ gravedad: "rompe", ruta: "FAM_M" });
  });
});
