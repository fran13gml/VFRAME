import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import {
  leerPreguntas,
  peticionIAModulo,
  planDeRespuestas,
  propuestaPlan,
  rankingTablas,
  responderInicio,
  resumenEsquema,
  revisarPlan,
  siguientePreguntaInicio,
  validarEstructura,
  verDominio,
  type RespuestasInicio,
} from "../src/index.js";

const campo = (id: string, enlace?: string) => ({ id, nombre: id, tipo: enlace ? "numero" : "texto", velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: enlace ? { tipo: "maestro", tabla: enlace } : null });
const tabla = (id: string, nombre: string, enlaces: string[] = [], plurales: [string, string][] = []) => ({
  id,
  nombre,
  indiceLista: "ID",
  tieneIndiceId: true,
  tipoTabla: "maestra",
  campos: [campo("ID"), campo("NAME"), ...enlaces.map((e) => campo(e.replace(/_.*/, ""), e))],
  indices: [],
  plurales: plurales.map(([pid, t]) => ({ id: pid, nombre: pid, tabla: t, indice: "PADRE" })),
});

const ERP = {
  tablas: [
    tabla("EMP_M", "Empresas"),
    tabla("CLI_M", "Clientes", ["EMP_M"]),
    tabla("PED_M", "Pedidos de venta", ["CLI_M", "EMP_M"], [["LINEAS", "LIN_G"]]),
    tabla("LIN_G", "Líneas de pedido", ["PED_M", "ART_M"]),
    tabla("ART_M", "Artículos", ["FAM_M", "EMP_M"]),
    tabla("FAM_M", "Familias", ["EMP_M"]),
    tabla("PRV_M", "Proveedores", ["EMP_M"]),
    tabla("CMP_M", "Pedidos de compra", ["PRV_M", "EMP_M"], [["LINEAS", "CML_G"]]),
    tabla("CML_G", "Líneas de compra", ["CMP_M", "ART_M"]),
  ],
  tablasEstaticas: [],
  procesos: [],
  busquedas: [],
} as unknown as EsquemaLock;

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
function cargar() {
  const r = validarEstructura(leer("app.json"), [{ fichero: "paginas/inicio.json", datos: { id: "inicio", ruta: "/", titulo: "Inicio", fuentes: {}, raiz: { id: "principal", tipo: "seccion", props: {} } } }]);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}

describe("dominio de la solución", () => {
  it("ranking: los maestros centrales arriba, las líneas abajo y las palabras del plan cuentan", () => {
    const r = rankingTablas(ERP);
    expect(r[0]!.id).toBe("EMP_M");
    expect(r.find((t) => t.id === "LIN_G")!.esLineas).toBe(true);
    const conCompras = rankingTablas(ERP, { texto: "Recepcionar los pedidos de compra de los proveedores" });
    expect(conCompras.findIndex((t) => t.id === "PRV_M")).toBeLessThan(r.findIndex((t) => t.id === "PRV_M"));
    expect(conCompras.find((t) => t.id === "PRV_M")!.coincidencias.length).toBeGreaterThan(0);
  });

  it("ver_dominio: maestros, plurales, de quién es líneas y quién apunta", () => {
    const d = verDominio(ERP, "PED_M");
    expect(d).toContain("CLI→CLI_M «Clientes»");
    expect(d).toContain("LINEAS");
    expect(d).toContain("LIN_G «Líneas de pedido»");
    expect(verDominio(ERP, "LIN_G")).toContain("es líneas de: PED_M");
    expect(verDominio(ERP, "NO_EXISTE")).toContain("no existe");
  });

  it("resumen: con muchas tablas solo las primeras del ranking", () => {
    const muchas = { ...ERP, tablas: [...ERP.tablas, ...Array.from({ length: 70 }, (_, i) => tabla(`T${i}_M`, `Tabla ${i}`))] } as EsquemaLock;
    const s = resumenEsquema(muchas);
    expect(s).toContain("Tablas: 79");
    expect(s).toContain("ver_dominio");
    expect(resumenEsquema(ERP)).toContain("Tablas (9)");
  });

  it("propuesta sin IA: un módulo por grupo, maestros comunes aparte, sin páginas de líneas", () => {
    const p = propuestaPlan(ERP);
    const tablasDe = (m: (typeof p.modulos)[number]) => m.paginas.map((x) => x.tabla).sort();
    const mods = p.modulos.map(tablasDe);
    expect(mods).toContainEqual(["CLI_M", "PED_M"]);
    expect(mods).toContainEqual(["CMP_M", "PRV_M"]);
    expect(mods).toContainEqual(["ART_M", "FAM_M"]);
    expect(p.modulos.at(-1)!.titulo).toBe("Maestros");
    expect(p.modulos.flatMap((m) => m.paginas).some((x) => x.tabla === "LIN_G" || x.tabla === "CML_G")).toBe(false);
    expect(p.modulos.flatMap((m) => m.paginas).every((x) => x.tipo === "listaFicha")).toBe(true);
    // Ids únicos (también las fichas).
    const ids = p.modulos.flatMap((m) => m.paginas.flatMap((x) => [x.id, `ficha_${x.id}`]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("preguntas de la IA: texto libre o con opciones; lo que no se entiende se descarta", () => {
    expect(leerPreguntas(["¿Qué tabla?", { pregunta: "¿Quién?", opciones: ["admin", "almacen"], varias: true }, 42])).toEqual([
      { pregunta: "¿Qué tabla?", opciones: [], varias: false },
      { pregunta: "¿Quién?", opciones: ["admin", "almacen"], varias: true },
    ]);
  });
});

describe("empezar el plan sin IA (guion de opciones)", () => {
  it("recorre objetivo, roles, dispositivo, tareas y tablas, y monta el plan", () => {
    const c = cargar();
    let r: RespuestasInicio = {};
    const vistas: string[] = [];
    for (let i = 0; i < 20; i++) {
      const p = siguientePreguntaInicio(c.app, ERP, r);
      if (!p) break;
      vistas.push(p.clave);
      if (p.clave === "objetivo") r = responderInicio(r, p, [], "Gestionar compras a proveedores");
      else if (p.clave === "roles") r = responderInicio(r, p, [p.opciones[0]!.valor]);
      else if (p.clave === "dispositivo") r = responderInicio(r, p, ["movil"]);
      else if (p.clave === "tareas") r = responderInicio(r, p, [], "Recepcionar pedidos de compra\n\nVer proveedores");
      else r = responderInicio(r, p, ["CMP_M", "PRV_M"]);
    }
    expect(vistas).toEqual(["objetivo", "roles", "dispositivo", "tareas", "tablas"]);
    const plan = planDeRespuestas(c.app, ERP, r);
    expect(plan.objetivo).toBe("Gestionar compras a proveedores");
    expect(plan.personas[0]).toMatchObject({ dispositivo: "movil", tareas: ["Recepcionar pedidos de compra", "Ver proveedores"] });
    expect(plan.modulos.flatMap((m) => m.paginas.map((p) => p.tabla)).sort()).toEqual(["CMP_M", "PRV_M"]);
  });

  it("en las tablas, las que casan con lo contado salen antes", () => {
    const c = cargar();
    const p = siguientePreguntaInicio(c.app, ERP, { objetivo: "Compras a proveedores", roles: [], tablas: undefined });
    expect(p!.clave).toBe("tablas");
    expect(p!.opciones.slice(0, 3).map((o) => o.valor)).toContain("PRV_M");
  });
});

describe("plan propuesto por la IA", () => {
  it("revisar: el formato malo da errores; el bueno, avisos", () => {
    const c = cargar();
    expect(revisarPlan(c.app, c.paginas, ERP, { modulos: [{ id: "Mal id", titulo: "x" }] }).errores.length).toBeGreaterThan(0);
    const r = revisarPlan(c.app, c.paginas, ERP, { modulos: [{ id: "ventas", titulo: "Ventas", paginas: [{ id: "panel_ventas", titulo: "Resumen", tipo: "panel" }] }] });
    expect(r.errores).toEqual([]);
    expect(r.avisos.join(" ")).toContain("para");
  });

  it("petición para la IA de las páginas que no son plantilla de un módulo", () => {
    const c = cargar();
    const plan = {
      personas: [],
      modulos: [{ id: "ventas", titulo: "Ventas", icono: "receipt", roles: ["admin"], paginas: [{ id: "pedidos", titulo: "Pedidos", tipo: "listaFicha" as const, tabla: "PED_M" }, { id: "panel_ventas", titulo: "Resumen de ventas", tipo: "panel" as const, para: "Ventas del mes por cliente" }] }],
      inicios: { admin: "panel_ventas" },
    };
    const t = peticionIAModulo(plan, c.paginas, "ventas")!;
    expect(t).toContain("id panel_ventas");
    expect(t).toContain("Ventas del mes por cliente");
    expect(t).toContain("inicio de admin");
    expect(t).not.toContain("id pedidos");
    expect(peticionIAModulo(plan, [...c.paginas, { id: "panel_ventas" }], "ventas")).toBeNull();
  });
});
