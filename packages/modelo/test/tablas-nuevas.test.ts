import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { estadoPlan, pasosTablaNueva, peticionIATablas, PlanApp, revisarApp, tablasPendientes, validarEstructura } from "../src/index.js";

const E = {
  tablas: [{ id: "ENT_M", nombre: "Empleados", indiceLista: "ID", tieneIndiceId: true, campos: [{ id: "ID", nombre: "Código", tipo: "numero", velneo: { tipo: 6, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null }], indices: [] }],
  tablasEstaticas: [],
  procesos: [],
  busquedas: [],
  roles: { admin: { etag: "", tablas: { ENT_M: ["GET"] }, procesos: [], busquedas: [] } },
} as unknown as EsquemaLock;

const plan = PlanApp.parse({
  objetivo: "Entregar EPIS",
  personas: [{ rol: "admin", tareas: [] }],
  modulos: [
    {
      id: "prevencion",
      titulo: "Prevención",
      paginas: [
        { id: "puestos", titulo: "Puestos de trabajo", tipo: "listaFicha", tabla: "EPI_PUE_M" },
        { id: "riesgos", titulo: "Catálogo de riesgos", tipo: "listaFicha", tabla: "EPI_RIE_M" },
      ],
    },
    { id: "entregas", titulo: "Entregas", paginas: [{ id: "entregas", titulo: "Entregas de EPIS", tipo: "listaFicha", tabla: "EPI_ENT_G" }] },
  ],
  tablasNuevas: [
    {
      id: "EPI_ENT_G",
      nombre: "Entregas de EPIS",
      campos: [
        { id: "EMP", nombre: "Empleado", tipo: "puntero", tabla: "ENT_M" },
        { id: "PUE", nombre: "Puesto", tipo: "puntero", tabla: "EPI_PUE_M" },
        { id: "FCH", nombre: "Fecha", tipo: "fecha", contenidoInicial: "currentDate()" },
        { id: "FIR", nombre: "Firma", tipo: "imagen" },
      ],
    },
    { id: "EPI_PUE_M", nombre: "Puestos de trabajo", campos: [{ id: "NAME", nombre: "Nombre", tipo: "alfa", longitud: 60 }], indices: [{ id: "NAME", tipo: "palabras", partes: ["NAME"] }] },
  ],
});

describe("tablas nuevas del plan", () => {
  it("pendientes en orden de creación (maestras antes), con las que no están definidas", () => {
    const t = tablasPendientes(plan, E);
    expect(t.map((x) => [x.id, !!x.definicion])).toEqual([
      ["EPI_PUE_M", true],
      ["EPI_RIE_M", false],
      ["EPI_ENT_G", true],
    ]);
    expect(t[2]!.paginas).toEqual(["Entregas de EPIS"]);
  });

  it("las listas y fichas de esas tablas esperan a Velneo (no se generan)", () => {
    const e = estadoPlan(plan, [], E);
    expect(e[0]).toMatchObject({ generables: 0, esperan: 2 });
  });

  it("pasos para vDevelop: ID, campos con su tipo, índices (también de los punteros) y permisos", () => {
    const p = pasosTablaNueva(plan.tablasNuevas![0]!, ["admin"]);
    expect(p[0]).toContain("nueva tabla EPI_ENT_G");
    expect(p).toContain("  · ID — «Código»: Numérico, sin decimales, autonumérico (es el código: índice ID de clave única)");
    expect(p).toContain("  · EMP — «Empleado»: Numérico, sin decimales, enlazado a la tabla maestra ENT_M (propiedad «Tabla enlazada»: puntero a maestro)");
    expect(p).toContain("  · FCH — «Fecha»: Fecha. Contenido inicial: currentDate()");
    expect(p).toContain("  · EMP: Acepta repetidas, partes: EMP");
    expect(p.some((x) => x.includes("Acceso web"))).toBe(true);
    expect(p.some((x) => x.includes("(admin)"))).toBe(true);
  });

  it("la revisión de la app las pone en «Qué hacer en Velneo»", () => {
    const app = { modelo: "0.5", id: "x", version: "1.0.0", nombre: "x", inicio: "x", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], navegacion: { menu: [] }, plan };
    const c = validarEstructura(app, [{ fichero: "paginas/x.json", datos: { id: "x", ruta: "/", titulo: "X", raiz: { id: "r", tipo: "texto", props: { texto: "hola" } } } }]).cargada!;
    const r = revisarApp(c, E);
    const tareas = r.tareas.filter((t) => t.tipo === "tabla");
    expect(tareas.map((t) => t.objeto).sort()).toEqual(["EPI_ENT_G", "EPI_PUE_M", "EPI_RIE_M"]);
    expect(tareas.find((t) => t.objeto === "EPI_RIE_M")!.pasos[0]).toContain("Que la IA defina las tablas que faltan");
    expect(r.resumen.tareasPendientes).toBeGreaterThanOrEqual(3);
  });

  it("petición a la IA solo de las que no están definidas", () => {
    const t = peticionIATablas(plan, E)!;
    expect(t).toContain("EPI_RIE_M");
    expect(t).not.toContain("EPI_ENT_G:");
    expect(t).toContain("tablasNuevas");
  });
});
