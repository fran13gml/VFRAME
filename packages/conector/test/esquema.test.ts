import { describe, expect, it } from "vitest";
import { compararEsquemas, crearCliente, hayCambiosEnVelneo, importarEsquema, importarEsquemaConResumen, leerInspector, type EsquemaLock } from "../src/index.js";
import { fixture } from "./ayuda.js";

const ETAG = '"73dbe6a14ec26c7c720ddad57dee5c1a9c12a85b"';

/** Instancia simulada con respuestas reales (tablas, schema de ART_M, estáticas, OpenAPI recortado). */
function instancia(inspector: "no" | "si" | "falla" | "rapido" = "no", estado = { huella: "proyectos:1", cambiaArt: false }) {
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
    if (ruta === "data/processes/FWK_INSPECTOR") {
      if (inspector === "no") {
        return new Response('{"status":404,"detail":"no accesible con este perfil"}', { status: 404, headers: { "content-type": "application/problem+json" } });
      }
      const args = (JSON.parse(String(init?.body)) as { arguments: { PARTE: number; OPERACION: string } }).arguments;
      llamadas.push(`inspector:${args.OPERACION}`);
      if (inspector === "rapido") {
        // Contrato 1.2: huella rápida y trozos de tablas.
        const d = JSON.parse(fixture("inspector-sondeo8.json")) as { tablas: { id: string; comentarios?: string }[]; contrato: string; huella: string };
        if (estado.cambiaArt) d.tablas.find((t) => t.id === "ART_M")!.comentarios = "cambiada";
        let salida: unknown;
        if (args.OPERACION === "huella") salida = { contrato: "1.2", huella: estado.huella, tablas: d.tablas.length };
        else {
          const [, n, m] = /^esquema:(\d+)\/(\d+)$/.exec(args.OPERACION)!.map(Number) as [number, number, number];
          salida = { ...d, contrato: "1.2", huella: estado.huella, tablas: d.tablas.filter((_, i) => i % m === n - 1), ...(n === 1 ? {} : { busquedas: [], procesos: [], tablasEstaticas: [] }) };
        }
        return ok(JSON.stringify({ processId: "FWK_INSPECTOR", processName: "", status: "success", returnValue: null, variables: { RESULTADO: JSON.stringify(salida), PARTES: 1, ERROR: "" } }));
      }
      // El esquema real del sondeo 8, servido en dos trozos como hace el proceso.
      const parte = Number((JSON.parse(String(init?.body)) as { arguments: { PARTE: number } }).arguments.PARTE);
      const texto = JSON.stringify(JSON.parse(fixture("inspector-sondeo8.json")));
      const mitad = Math.ceil(texto.length / 2);
      const variables =
        inspector === "falla"
          ? { RESULTADO: "", PARTES: 0, ERROR: "theApp is not defined" }
          : { RESULTADO: parte === 1 ? texto.slice(0, mitad) : texto.slice(mitad), PARTES: 2, ERROR: "" };
      return ok(JSON.stringify({ processId: "FWK_INSPECTOR", processName: "", status: "success", returnValue: null, variables }));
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
    expect(e.avisos.map((a) => a.codigo)).toEqual(["SCHEMA_ILEGIBLE", "INSPECTOR_NO_INSTALADO"]);
    expect(e.avisos[0]).toEqual({ codigo: "SCHEMA_ILEGIBLE", objeto: "FPG_M", mensaje: "403: Tabla no permitida" });
    expect(e.inspector).toBeNull();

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

    expect(Object.keys(e.roles)).toEqual(["diseno", "comercial"]);
    expect(e.roles["diseno"]).toEqual({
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

describe("importarEsquema: tablas que no se pueden leer", () => {
  it("una tabla que falla (403, tiempo de espera…) no desaparece: se conserva la del lock anterior y se avisa", async () => {
    const { cliente } = instancia();
    const primero = await importarEsquema({ diseno: cliente(), ahora: reloj });
    expect(primero.tablas.some((t) => t.id === "FPG_M")).toBe(false);
    // Como si antes se hubiera podido leer.
    const anterior = JSON.parse(JSON.stringify(primero)) as EsquemaLock;
    anterior.tablas.push({ ...anterior.tablas[0]!, id: "FPG_M", nombre: "Formas de pago" });
    const segundo = await importarEsquema({ diseno: cliente(), anterior, ahora: reloj });
    expect(segundo.tablas.find((t) => t.id === "FPG_M")?.nombre).toBe("Formas de pago");
    expect(segundo.avisos.find((a) => a.objeto === "FPG_M")?.mensaje).toContain("se conserva la estructura anterior");
  });

  it("un fallo pasajero se reintenta", async () => {
    let fallos = 0;
    const fetchFalso: typeof fetch = async (entrada) => {
      const ruta = new URL(String(entrada)).pathname.replace("/fwk_api/", "");
      const ok = (c: string) => new Response(c, { status: 200, headers: { "content-type": "application/json" } });
      if (ruta === "data/tables") return ok(JSON.stringify({ data: [{ id: "ART_M", name: "Artículos" }] }));
      if (ruta === "data/tables/ART_M/schema") {
        if (fallos++ < 1) return new Response('{"status":503,"detail":"ocupado"}', { status: 503, headers: { "content-type": "application/problem+json" } });
        return ok(fixture("schema-art-m.json"));
      }
      if (ruta === "data/static-tables") return ok(JSON.stringify({ data: [] }));
      if (ruta === "openapi.json") return ok(fixture("openapi-recortado.json"));
      return new Response('{"status":404,"detail":"no"}', { status: 404, headers: { "content-type": "application/problem+json" } });
    };
    const c = crearCliente({ url: "https://77.216.204.2/fwk_api", credencial: "k", fetch: fetchFalso, reintentos: 0 });
    const e = await importarEsquema({ diseno: c, ahora: reloj });
    expect(e.tablas.map((t) => t.id)).toContain("ART_M");
    expect(fallos).toBe(2);
  }, 10_000);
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

describe("inspector de esquema (sondeo 8)", () => {
  it("lee los trozos y enriquece enlaces, subtipos, partes de índices y plurales", async () => {
    const { cliente, llamadas } = instancia("si");
    const e = await importarEsquema({ diseno: cliente(), ahora: reloj });
    // Inspector 1.0: la huella rápida no existe (1 llamada para saberlo) y el esquema va en 2 trozos.
    expect(llamadas.filter((l) => l === "data/processes/FWK_INSPECTOR")).toHaveLength(4);
    expect(e.inspector).toMatchObject({ contrato: "1.0" });

    const art = e.tablas.find((t) => t.id === "ART_M")!;
    expect(art.singular).toBe("Artículo");
    expect(art.tipoTabla).toBe("maestra");
    const campo = (id: string) => art.campos.find((c) => c.id === id)!;
    expect(campo("FAM").enlace).toEqual({ tipo: "maestro", tabla: "FAM_M" });
    expect(campo("PRV").enlace).toEqual({ tipo: "maestro", tabla: "ENT_M" });
    // Campos objeto: la API no distingue; el inspector sí.
    expect(campo("IMG").tipo).toBe("imagen");
    expect(campo("DSC").tipo).toBe("textoLargo");
    expect(campo("IMG").velneo.subtipoObjeto).toBe(0);
    // Partes de los índices
    expect(art.indices.find((i) => i.id === "WORDS")?.partes).toEqual(["DSC", "NAME", "REF"]);
    expect(art.indices.find((i) => i.id === "FAM_ID_TPV")?.partes).toEqual(["FAM", "ID"]);
    // Plurales: solo hacia tablas que publica la API
    expect(e.tablas.find((t) => t.id === "FAM_M")?.plurales?.map((p) => p.tabla)).toContain("ART_M");
    expect(art.plurales?.every((p) => e.tablas.some((t) => t.id === p.tabla))).toBe(true);

    // Avisos resumidos, no uno por campo
    const codigos = e.avisos.map((a) => a.codigo);
    expect(codigos).toContain("ENLACE_FUERA_DE_LA_API");
    expect(codigos).toContain("ESTATICA_SIN_TABLA");
    expect(codigos).not.toContain("INSPECTOR_NO_INSTALADO");
  });

  it("inspector 1.2: trozos a la vez, sin cambios no relee nada, y con cambios solo lo cambiado", async () => {
    const estado = { huella: "proyectos:1", cambiaArt: false };
    const { cliente, llamadas } = instancia("rapido", estado);
    const r1 = await importarEsquemaConResumen({ diseno: cliente(), ahora: reloj, inspector: true });
    expect(r1.resumen.sinCambios).toBe(false);
    expect(llamadas.filter((l) => l.startsWith("inspector:esquema:"))).toHaveLength(1); // pocas tablas: 1 trozo
    expect(r1.esquema.inspector?.huella).toBe("proyectos:1");
    expect(r1.esquema.tablas.find((t) => t.id === "ART_M")!.campos.find((c) => c.id === "FAM")!.enlace).toEqual({ tipo: "maestro", tabla: "FAM_M" });

    // Sin cambios: 1 llamada al inspector (huella) + permisos 304; ni catálogo ni schemas.
    llamadas.length = 0;
    const r2 = await importarEsquemaConResumen({ diseno: cliente(), anterior: r1.esquema, ahora: reloj });
    expect(r2.resumen.sinCambios).toBe(true);
    expect(r2.esquema).toBe(r1.esquema);
    expect(llamadas.filter((l) => l.startsWith("inspector:"))).toEqual(["inspector:huella"]);
    expect(llamadas.some((l) => l.endsWith("/schema") || l === "data/tables")).toBe(false);
    expect(await hayCambiosEnVelneo({ diseno: cliente(), anterior: r1.esquema })).toBe(false);

    // Cambia ART_M: solo se relee su schema; el resto sale del lock anterior.
    estado.huella = "proyectos:2";
    estado.cambiaArt = true;
    expect(await hayCambiosEnVelneo({ diseno: cliente(), anterior: r1.esquema })).toBe(true);
    llamadas.length = 0;
    const r3 = await importarEsquemaConResumen({ diseno: cliente(), anterior: r1.esquema, ahora: reloj, inspector: true, concurrencia: 1, tablasPorTrozo: 2 } as never);
    expect(r3.resumen.sinCambios).toBe(false);
    expect(r3.resumen.releidas).toEqual(["ART_M"]);
    expect(llamadas.filter((l) => l.endsWith("/schema"))).toEqual(["data/tables/ART_M/schema", "data/tables/FPG_M/schema"]);
    expect(r3.esquema.tablas.map((t) => t.id)).toEqual(r1.esquema.tablas.map((t) => t.id));
    expect(r3.esquema.inspector?.huella).toBe("proyectos:2");
  });

  it("la huella cambia con el inspector y es estable entre importaciones", async () => {
    const sin = await importarEsquema({ diseno: instancia("no").cliente(), ahora: reloj });
    const con1 = await importarEsquema({ diseno: instancia("si").cliente(), ahora: reloj });
    const con2 = await importarEsquema({ diseno: instancia("si").cliente(), ahora: reloj });
    expect(con1.huella).not.toBe(sin.huella);
    expect(con2.huella).toBe(con1.huella);
  });

  it("si el proceso falla en Velneo, la importación sigue y lo avisa", async () => {
    const e = await importarEsquema({ diseno: instancia("falla").cliente(), ahora: reloj });
    expect(e.inspector).toBeNull();
    expect(e.avisos.find((a) => a.codigo === "INSPECTOR_FALLO")?.mensaje).toContain("theApp is not defined");
    expect(e.tablas.find((t) => t.id === "ART_M")?.campos.find((c) => c.id === "FAM")?.enlace).toBeNull();
  });

  it("se puede desactivar (importación rápida)", async () => {
    const { cliente, llamadas } = instancia("si");
    const e = await importarEsquema({ diseno: cliente(), ahora: reloj, inspector: false });
    expect(llamadas).not.toContain("data/processes/FWK_INSPECTOR");
    expect(e.avisos.some((a) => a.codigo.startsWith("INSPECTOR"))).toBe(false);
  });
});

describe("inspector antiguo (trozos de 30 KB)", () => {
  it("no se queda media hora leyendo: lo avisa y la importación sigue", async () => {
    const fetchFalso: typeof fetch = async () =>
      new Response(JSON.stringify({ processId: "FWK_INSPECTOR", status: "success", returnValue: null, variables: { RESULTADO: "{", PARTES: 109, ERROR: "" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const c = crearCliente({ url: "https://77.216.204.2/fwk_api", credencial: "k", fetch: fetchFalso, reintentos: 0 });
    await expect(leerInspector(c)).rejects.toThrow(/109 trozos.*versión actual de FWK_INSPECTOR/);
  });
});

describe("referencias de Velneo", () => {
  it("idDeRef entiende «alias/ID» y «idProyecto@ID» (propiedades de objeto)", async () => {
    const { idDeRef } = await import("../src/index.js");
    expect(idDeRef("velneo_verp_2_dat/FAM_M")).toBe("FAM_M");
    expect(idDeRef("4ek4uta3.vcd@AGE_AVA")).toBe("AGE_AVA");
    expect(idDeRef("ART_M")).toBe("ART_M");
  });
});

describe("disco del servidor al importar (FWK_DISCO carpetas)", () => {
  it("lee las carpetas de la lista blanca; un resultado que no se entiende es null; un ERROR lanza", async () => {
    const { leerDisco } = await import("../src/index.js");
    const cliente = (variables: Record<string, unknown>) => ({ procesos: { ejecutar: async () => ({ variables }) } }) as never;
    expect(await leerDisco(cliente({ RESULTADO: JSON.stringify([{ nombre: "VFRAME", existe: true, instancias: false }, { x: 1 }]), ERROR: "" }))).toEqual({ proceso: "FWK_DISCO", carpetas: [{ nombre: "VFRAME", existe: true, instancias: false }] });
    expect(await leerDisco(cliente({ RESULTADO: "no es json", ERROR: "" }))).toBeNull();
    await expect(leerDisco(cliente({ RESULTADO: "", ERROR: "sin permiso" }))).rejects.toThrow("FWK_DISCO: sin permiso");
  });
});
