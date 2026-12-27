import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { aplicarOperaciones, estadoPlan, generarModulo, planComoTexto, planVacio, validarApp, validarEstructura, validarPlan, type AppCargada, type PlanApp } from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const esquema = leer("esquema.lock.json") as EsquemaLock;

const PLAN: PlanApp = {
  objetivo: "Catálogo y familias",
  personas: [{ rol: "admin", tareas: ["Mantener artículos y familias"], dispositivo: "oficina" }],
  modulos: [
    {
      id: "catalogo",
      titulo: "Catálogo",
      icono: "package",
      roles: ["admin"],
      paginas: [
        { id: "familias", titulo: "Familias", tipo: "listaFicha", tabla: "FAM_M" },
        { id: "resumen_catalogo", titulo: "Resumen", tipo: "panel", para: "Cuántos artículos hay por familia" },
      ],
    },
  ],
  inicios: { admin: "familias" },
};

function cargar(plan?: unknown): AppCargada {
  const app = leer("app.json");
  if (plan) app.plan = plan;
  const r = validarEstructura(app, [{ fichero: "paginas/inicio.json", datos: { id: "inicio", ruta: "/", titulo: "Inicio", fuentes: {}, raiz: { id: "principal", tipo: "seccion", props: { titulo: "Inicio" } } } }]);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}

describe("plan de la app", () => {
  it("plan vacío: una persona por rol", () => {
    const c = cargar();
    expect(planVacio(c.app).personas.map((p) => p.rol)).toEqual(c.app.roles.map((r) => r.id));
  });

  it("estado sin guardarlo: hecha si la página existe; listas y fichas, generables; paneles, para la IA", () => {
    const e = estadoPlan(PLAN, [{ id: "inicio" }]);
    expect(e[0]).toMatchObject({ hechas: 0, generables: 1, paraIA: 1 });
    expect(estadoPlan(PLAN, [{ id: "familias" }, { id: "ficha_familias" }])[0]!.paginas[0]).toMatchObject({ estado: "hecha", paginas: ["familias", "ficha_familias"] });
  });

  it("generar un módulo sin IA: lista y ficha enlazadas, carpeta, menú con grupo, roles e inicio; todo válido", () => {
    const c = cargar(PLAN);
    const g = generarModulo(c, esquema, "catalogo");
    expect(g.creadas).toEqual(["familias", "ficha_familias"]);
    expect(g.paraIA.map((p) => p.id)).toEqual(["resumen_catalogo"]);
    expect(g.avisos).toEqual([]);
    const app = aplicarOperaciones(c, g.operaciones).app;
    expect(app.app.carpetas).toContain("Catálogo");
    expect(app.app.navegacion?.menu.find((m) => m.pagina === "familias")).toMatchObject({ texto: "Familias", grupo: "Catálogo", icono: "package", roles: ["admin"] });
    expect(app.app.navegacion?.inicioPorRol).toEqual({ admin: "familias" });
    expect(app.paginas.find((p) => p.id === "ficha_familias")).toMatchObject({ ruta: "/ficha-familias/:clave?", carpeta: "Catálogo", roles: ["admin"] });
    // (La app de pruebas se carga solo con una página de inicio: se miran los errores de lo generado.)
    const errores = validarApp(app, esquema).filter((p) => p.nivel === "error" && /familias|plan/.test(p.donde));
    expect(errores).toEqual([]);
    // Segunda vez: nada que hacer.
    expect(generarModulo(app, esquema, "catalogo").operaciones).toEqual([]);
  });

  it("avisos del plan: roles, tablas, «para» y páginas repetidas (no bloquean publicar)", () => {
    const malo: PlanApp = {
      personas: [{ rol: "jefe", tareas: [] }],
      modulos: [
        { id: "a", titulo: "A", roles: [], paginas: [{ id: "x", titulo: "X", tipo: "lista", tabla: "NO_EXISTE" }, { id: "y", titulo: "Y", tipo: "libre" }] },
        { id: "b", titulo: "B", roles: ["otro_rol"], paginas: [{ id: "x", titulo: "X2", tipo: "lista" }] },
      ],
      inicios: { admin: "nada" },
    };
    const c = cargar(malo);
    const m = validarPlan(c.app, c.paginas, esquema).map((p) => p.mensaje);
    expect(m).toContain('El rol "jefe" no existe en app.json');
    expect(m).toContain("La tabla NO_EXISTE no está en el esquema");
    expect(m.some((x) => x.includes("Explica en «para»"))).toBe(true);
    expect(m).toContain("La página x está dos veces en el plan");
    expect(m).toContain("Elige la tabla de «X2»");
    expect(m.some((x) => x.includes("La página nada (inicio de admin)"))).toBe(true);
    expect(validarApp(c, esquema).filter((p) => p.donde.startsWith("app.json › plan") && p.nivel === "error")).toEqual([]);
  });

  it("una ruta que choca no se genera y se explica", () => {
    const c = cargar({ ...PLAN, modulos: [{ ...PLAN.modulos[0]!, paginas: [{ id: "inicio2", titulo: "Raíz", tipo: "lista", tabla: "FAM_M" }] }] });
    const choca = { ...c, paginas: [...c.paginas, { ...c.paginas[0]!, id: "otra", ruta: "/inicio2" }] } as AppCargada;
    const g = generarModulo(choca, esquema, "catalogo");
    expect(g.creadas).toEqual([]);
    expect(g.avisos[0]).toContain("coincide con la de otra");
  });

  it("texto del plan para la IA", () => {
    const t = planComoTexto(PLAN, []);
    expect(t).toContain("Módulo Catálogo [catalogo]");
    expect(t).toContain("Resumen [resumen_catalogo] Cuadro de mando · paraIA · para: Cuántos artículos hay por familia");
  });
});
