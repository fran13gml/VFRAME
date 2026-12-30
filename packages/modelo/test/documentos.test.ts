import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import {
  compilarEsbozo,
  normalizarRuta,
  partirRutaDisco,
  PIEZAS_VELNEO,
  propsSugeridasFicheros,
  puedeFicheros,
  rutaDePlantilla,
  rutaDentroDe,
  sanearNombreFichero,
  scriptDisco,
  tareasVelneo,
  tipoAceptado,
  validarApp,
  validarEstructura,
  type AppCargada,
  type Documentos,
} from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const esquema = leer("esquema.lock.json") as EsquemaLock;
const paginas = () => readdirSync(new URL("paginas/", DIR)).map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) }));
const cargar = (cambiar?: (app: Record<string, unknown>, ps: { fichero: string; datos: Record<string, unknown> }[]) => void): AppCargada => {
  const app = leer("app.json");
  const ps = paginas();
  cambiar?.(app, ps);
  const r = validarEstructura(app, ps);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
};
const problemasDe = (c: AppCargada, e: EsquemaLock | null = esquema) => validarApp(c, e).filter((p) => p.nivel === "error");

describe("rutas y nombres", () => {
  it("rutas relativas: sin subir de carpeta, sin absolutas ni barras invertidas; las barras repetidas se juntan", () => {
    expect(normalizarRuta("ART_M//4/plano.pdf")).toEqual({ ok: true, partes: ["ART_M", "4", "plano.pdf"], texto: "ART_M/4/plano.pdf" });
    for (const mala of ["../x", "a/../../x", "./a", "a\\b", "/etc/passwd", "C:/x", "a\u0000b"]) expect(normalizarRuta(mala).ok).toBe(false);
    expect(normalizarRuta("").ok).toBe(false);
    expect(normalizarRuta("", { permitirVacia: true })).toMatchObject({ ok: true, texto: "" });
    expect(rutaDentroDe("CLIENTES/7", "facturas/f1.pdf")).toMatchObject({ ok: true, texto: "CLIENTES/7/facturas/f1.pdf" });
    expect(rutaDentroDe("CLIENTES/7", "../8/f1.pdf").ok).toBe(false);
  });

  it("ruta completa del disco virtual → carpeta y relativa (la de S3 de ejemplo de vERP no lo es)", () => {
    expect(partirRutaDisco("VFRAME/ART_M/4/plano.pdf")).toEqual({ carpeta: "VFRAME", relativa: "ART_M/4/plano.pdf" });
    expect(partirRutaDisco("//CV_fRAN.pdf")).toBeNull();
    expect(partirRutaDisco("solo.pdf")).toBeNull();
  });

  it("nombres de fichero seguros y plantilla de ruta", () => {
    expect(sanearNombreFichero('a/b\\c:d*e?"f<g>h|i.pdf')).toBe("a-b-c-d-e-f-g-h-i.pdf");
    expect(sanearNombreFichero("..oculto")).toBe("oculto");
    expect(sanearNombreFichero("")).toBe("fichero");
    expect(sanearNombreFichero(`${"x".repeat(200)}.pdf`)).toHaveLength(120);
    const ahora = new Date(2026, 11, 27, 9, 5, 7);
    expect(rutaDePlantilla("{tabla}/{clave}/{fecha}-{hora}-{base}.{ext}", { tabla: "ART_M", clave: 4, nombre: "Plano montaje.pdf", ahora })).toMatchObject({ ok: true, texto: "ART_M/4/2026-12-27-090507-Plano montaje.pdf" });
    expect(rutaDePlantilla("{tabla}/{clave}/{nombre}", { tabla: "ART_M", clave: "../x", nombre: "a.pdf" })).toMatchObject({ ok: true, texto: "ART_M/-x/a.pdf" });
    expect(rutaDePlantilla("{otra}/{nombre}", { tabla: "T", clave: 1, nombre: "a" })).toMatchObject({ ok: false });
  });

  it("tipos aceptados como <input accept>", () => {
    expect(tipoAceptado("image/*,.pdf", "a.PDF", "application/pdf")).toBe(true);
    expect(tipoAceptado("image/*,.pdf", "a.png", "image/png")).toBe(true);
    expect(tipoAceptado("image/*,.pdf", "a.zip", "application/zip")).toBe(false);
    expect(tipoAceptado("", "a.zip", "application/zip")).toBe(true);
  });
});

describe("permisos de app.json › documentos", () => {
  const doc = leer("app.json").documentos as Documentos;
  it("leer todos; escribir y borrar, admin; carpeta no declarada, nadie", () => {
    const d = doc.destinos.disco!;
    expect(puedeFicheros(d, "VFRAME", "otro", "leer")).toBe(true);
    expect(puedeFicheros(d, "VFRAME", "otro", "escribir")).toBe(false);
    expect(puedeFicheros(d, "VFRAME", "admin", "borrar")).toBe(true);
    expect(puedeFicheros(d, "OTRA", "admin", "leer")).toBe(false);
    expect(puedeFicheros(d, "__proto__", "admin", "leer")).toBe(false);
  });
});

describe("validador de ficheros", () => {
  it("la app de pruebas es válida (documentos, explorador y comandos de disco)", () => {
    expect(problemasDe(cargar()).filter((p) => p.donde.includes("documentos"))).toEqual([]);
  });

  it("sin app.json › documentos, los componentes y comandos de disco lo piden", () => {
    const c = cargar((app) => delete app.documentos);
    const ps = problemasDe(c).filter((p) => p.donde.startsWith("paginas/pruebas_ficheros"));
    expect(ps.some((p) => p.mensaje.includes("El componente «Documentos» necesita app.json › documentos"))).toBe(true);
    expect(ps.some((p) => p.mensaje.includes("El explorador de disco necesita app.json › documentos"))).toBe(true);
    expect(ps.some((p) => p.mensaje.includes("«SDV: subir fichero al servidor» necesita"))).toBe(true);
  });

  it("carpeta no declarada, roles que no existen, destino inexistente y carpeta de instancias", () => {
    const c = cargar((app, ps) => {
      const d = app.documentos as { destinos: Record<string, { carpetas: Record<string, unknown> }>; porDefecto: string };
      d.destinos.disco!.carpetas.OTRA = { leer: ["*"], escribir: ["jefe"] };
      const pg = ps.find((x) => x.fichero.endsWith("pruebas_ficheros.json"))!.datos as { raiz: { hijos: { id: string; props: Record<string, unknown> }[] } };
      pg.raiz.hijos.find((h) => h.id === "dp_explorador")!.props.carpeta = "NO_DECLARADA";
    });
    const e = structuredClone(esquema);
    e.disco = { proceso: "FWK_DISCO", carpetas: [{ nombre: "VFRAME", existe: true, instancias: true }] };
    const ps = problemasDe(c, e).map((p) => p.mensaje);
    expect(ps).toContain('El rol "jefe" no existe en app.json');
    expect(ps.some((m) => m.includes("La carpeta OTRA no está en CARPETAS de FWK_DISCO.js"))).toBe(true);
    expect(ps.some((m) => m.includes("tiene los ficheros de las instancias"))).toBe(true);
    expect(ps.some((m) => m.includes("La carpeta NO_DECLARADA no está declarada"))).toBe(true);
  });

  it("destino por defecto que no existe", () => {
    const c = cargar((app) => {
      (app.documentos as { porDefecto: string }).porDefecto = "nada";
    });
    expect(problemasDe(c).map((p) => p.mensaje)).toContain('El destino "nada" no existe en destinos');
  });

  it("tabla temporal y proceso: campos, índice TOKEN y variables", () => {
    const e = structuredClone(esquema);
    const t = e.tablas.find((x) => x.id === "FWK_DISCO_TMP")!;
    t.indices = t.indices.filter((i) => i.id !== "TOKEN");
    t.campos = t.campos.filter((x) => x.id !== "NAME");
    e.procesos.find((p) => p.id === "FWK_DISCO")!.variables = [{ id: "OPERACION", tipo: "string" }];
    const todos = validarApp(cargar(), e);
    expect(todos.some((p) => p.mensaje === "FWK_DISCO_TMP no tiene el campo NAME")).toBe(true);
    expect(todos.some((p) => p.nivel === "aviso" && p.mensaje.includes("no tiene el índice TOKEN"))).toBe(true);
    expect(todos.some((p) => p.mensaje.includes("El proceso FWK_DISCO no tiene las variables RUTA, DESTINO"))).toBe(true);
  });

  it("documentos: tipos de campo, plantilla y ficha", () => {
    const c = cargar((_a, ps) => {
      const pg = ps.find((x) => x.fichero.endsWith("pruebas_ficheros.json"))!.datos as { raiz: { hijos: { id: string; hijos?: { id: string; props: Record<string, unknown> }[] }[] } };
      const d = pg.raiz.hijos.find((h) => h.id === "dp_ficha")!.hijos!.find((h) => h.id === "dp_docs")!;
      d.props.campoTamano = "NAME";
      d.props.plantillaRuta = "{tabla}/{raro}";
    });
    const ps = problemasDe(c).map((p) => p.mensaje);
    expect(ps.some((m) => m.includes("DOC_W.NAME es de tipo texto: aquí va el tamaño"))).toBe(true);
    expect(ps.some((m) => m.includes("Hueco desconocido: {raro}"))).toBe(true);
  });
});

describe("piezas de Velneo y tareas", () => {
  it("las piezas embebidas son las de velneo/ (npm: node scripts/piezas-velneo.mjs)", () => {
    for (const n of Object.keys(PIEZAS_VELNEO)) expect(PIEZAS_VELNEO[n]).toBe(readFileSync(new URL(`../../../velneo/${n}`, import.meta.url), "utf8"));
  });

  it("FWK_DISCO.js con las carpetas de la app (y la senda por escribir si no se conoce)", () => {
    const doc = leer("app.json").documentos as Documentos;
    const s = scriptDisco(doc).contenido;
    expect(s).toContain('VFRAME: "/opt/velneo/VFRAME" // ← senda física');
    expect(scriptDisco(doc, { VFRAME: "/datos/vframe" }).contenido).toContain('VFRAME: "/datos/vframe"\n};');
    expect(s.match(/var CARPETAS = \{/g)).toHaveLength(1);
  });

  it("lo que falta en Velneo para los ficheros se convierte en tareas con su guía y su script", () => {
    const e = structuredClone(esquema);
    e.tablas = e.tablas.filter((t) => t.id !== "FWK_DISCO_TMP");
    e.procesos = e.procesos.filter((p) => p.id !== "FWK_DISCO");
    const c = cargar();
    const { tareas, restantes } = tareasVelneo(c.app, validarApp(c, e));
    const tabla = tareas.find((t) => t.clave === "tabla:FWK_DISCO_TMP")!;
    expect(tabla.pasos.some((p) => p.startsWith("Campo TOKEN") && p.includes("Alfa 256"))).toBe(true);
    expect(tabla.pasos.some((p) => p.startsWith("Índice TOKEN"))).toBe(true);
    const proc = tareas.find((t) => t.clave === "proceso:FWK_DISCO")!;
    expect(proc.fichero?.nombre).toBe("FWK_DISCO.js");
    expect(proc.fichero?.contenido).toContain("VFRAME:");
    expect(restantes.filter((p) => p.donde.startsWith("app.json › documentos"))).toEqual([]);
  });

  it("un proceso que la IA escribe en JavaScript se entrega como fichero para pegar", () => {
    const c = cargar();
    const { tareas } = tareasVelneo(c.app, [], { procesos: [{ id: "VTA_SERVIR", objetivo: "Servir", entradas: [], salidas: [], pasos: [], js: "var X = 1;" }], cambios: [] });
    expect(tareas[0]!.fichero).toEqual({ nombre: "VTA_SERVIR.js", contenido: "var X = 1;" });
  });
});

describe("IA y editor", () => {
  it("el esbozo puede declarar app.json › documentos y se mezcla con lo que hay", () => {
    const c = cargar();
    const r = compilarEsbozo(c, esquema, { resumen: "x", documentos: { destinos: { disco: { tipo: "disco", carpetas: { FACTURAS: { leer: ["*"], escribir: ["admin"] } } } } } });
    const d = r.app.app.documentos!.destinos.disco!;
    expect(d.tipo === "disco" && Object.keys(d.carpetas).sort()).toEqual(["FACTURAS", "VFRAME"]);
    expect(r.app.app.documentos!.porDefecto).toBe("disco");
  });

  it("al añadir «Documentos» con DOC_W en el esquema se rellenan sus campos (concepto «Documentos vERP»)", () => {
    const p = propsSugeridasFicheros("documentos", { esquema, documentos: leer("app.json").documentos, variablesSesion: [] });
    expect(p).toMatchObject({ tabla: "DOC_W", campoTabla: "TAB", campoClave: "CLV", campoRuta: "FIC_URL", campoNombre: "FIC_NOM", carpeta: "VFRAME" });
    expect(propsSugeridasFicheros("boton", { esquema })).toEqual({});
  });
});
