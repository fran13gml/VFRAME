import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { aplicarReemplazos, autoCorregir, conPistas, contextoDePeticion, escribeVelneo, tablasDePeticion, verTablas, type Problema } from "../src/index.js";

const campo = (id: string, nombre = id, enlace?: string) => ({ id, nombre, tipo: "texto", velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: enlace ? { tipo: "maestro", tabla: enlace } : null });
const E = {
  tablas: [
    { id: "PED_M", nombre: "Pedidos", tieneIndiceId: true, tipoTabla: "maestra", indices: [], campos: [campo("ID"), campo("FCH_ENT", "Fecha de entrega"), campo("CLI", "Cliente", "CLI_M")], plurales: [{ id: "LINEAS", nombre: "Líneas", tabla: "LIN_G", indice: "PED" }] },
    { id: "LIN_G", nombre: "Líneas", tieneIndiceId: true, tipoTabla: "maestra", indices: [], campos: [campo("ID"), campo("PED", "Pedido", "PED_M"), campo("ART", "Artículo", "ART_M"), campo("CAN_PEN", "Cantidad pendiente")], plurales: [] },
    { id: "CLI_M", nombre: "Clientes", tieneIndiceId: true, tipoTabla: "maestra", indices: [], campos: [campo("ID"), campo("NAME")], plurales: [] },
    { id: "ART_M", nombre: "Artículos", tieneIndiceId: true, tipoTabla: "maestra", indices: [], campos: [campo("ID"), campo("NAME"), campo("EXS", "Existencias")], plurales: [] },
    { id: "FAM_M", nombre: "Familias", tieneIndiceId: true, tipoTabla: "maestra", indices: [], campos: [campo("ID")], plurales: [] },
  ],
  tablasEstaticas: [],
  procesos: [],
  busquedas: [],
} as unknown as EsquemaLock;

const err = (mensaje: string): Problema => ({ nivel: "error", donde: "x", mensaje });

describe("tablas de la petición", () => {
  it("las nombradas, sus líneas y sus maestros; no las que no tocan", () => {
    expect(tablasDePeticion(E, "Lista de PED_M pendientes")).toEqual(["PED_M", "LIN_G", "CLI_M", "ART_M"]);
    expect(tablasDePeticion(E, "algo sin tablas")).toEqual([]);
    const t = contextoDePeticion(E, "Lista de PED_M");
    expect(t).toContain("TABLAS YA CONSULTADAS");
    expect(t).toContain("CAN_PEN");
    expect(t).not.toContain("FAM_M «");
  });
});

describe("correcciones sin rehacer el esbozo", () => {
  it("arregla solo los campos con un candidato claro, también en fórmulas", () => {
    const esbozo = { fuente: { tabla: "PED_M", campos: ["FCH_ENTR", "cli", "RARO"] }, formula: "#FCH_ENTR > hoy()" };
    const r = autoCorregir(esbozo, [err("PED_M.FCH_ENTR no existe"), err("PED_M.cli no existe"), err("PED_M.RARO no existe")], E);
    expect(r.cambios).toEqual(["PED_M.FCH_ENTR → FCH_ENT", "PED_M.cli → CLI"]);
    expect(r.esbozo).toEqual({ fuente: { tabla: "PED_M", campos: ["FCH_ENT", "CLI", "RARO"] }, formula: "#FCH_ENT > hoy()" });
  });

  it("arregla una tabla escrita por su nombre", () => {
    const r = autoCorregir({ tabla: "Clientes" }, [err("La tabla Clientes no existe en el esquema")], E);
    expect(r.esbozo).toEqual({ tabla: "CLI_M" });
  });

  it("añade pistas a lo que no puede arreglar", () => {
    const [p] = conPistas([err("LIN_G.PENDIENTE no existe")], E);
    expect(p!.mensaje).toContain("¿quizá CAN_PEN");
  });

  it("aplica reemplazos y avisa si no encuentra o hay varios", () => {
    const base = { a: "X", b: "X", c: "Y" };
    expect(aplicarReemplazos(base, [{ buscar: '"c":"Y"', poner: '"c":"Z"' }]).esbozo).toEqual({ a: "X", b: "X", c: "Z" });
    expect(aplicarReemplazos(base, [{ buscar: '"X"', poner: '"W"' }]).error).toContain("2 veces");
    expect(aplicarReemplazos(base, [{ buscar: '"X"', poner: '"W"', todas: true }]).esbozo).toEqual({ a: "W", b: "W", c: "Y" });
    expect(aplicarReemplazos(base, [{ buscar: "nada", poner: "" }]).error).toContain("no encuentro");
    expect(aplicarReemplazos(base, [{ buscar: '"c":"Y"}', poner: '"c":' }]).error).toContain("JSON");
    expect(aplicarReemplazos(null, []).error).toContain("proponer");
  });
});

describe("lo que hace Velneo solo (triggers y actualizaciones)", () => {
  const L = structuredClone(E) as EsquemaLock;
  const mov = L.tablas.find((t) => t.id === "LIN_G")!;
  mov.triggers = [{ id: "M1", operacion: "modificacion", cuando: "antes", intencion: ["Guardar usuario y fecha de modificación"], lineas: ["Modificar campo ( MOD_TIM, currentDateTime() )"], procesos: [] }];
  mov.actualizaciones = [{ id: "EXS", nombre: "Existencias", campoEnlazado: "ART", tabla: "ART_M", componentes: [{ campo: "EXS", modo: "acumulado", formula: "-#CAN_PEN", condicion: "#SRV" }] }];
  L.tablas.find((t) => t.id === "ART_M")!.campos.find((c) => c.id === "EXS")!.rellenaVelneo = "acumula la actualización desde LIN_G (si #SRV)";

  it("la IA ve qué hace Velneo al grabar y qué campos escribe él", () => {
    const t = verTablas(L, ["LIN_G", "ART_M"]);
    expect(t).toContain("trigger antes de modificación: Guardar usuario y fecha de modificación");
    expect(t).toContain("actualiza ART_M (por ART): EXS += -#CAN_PEN si #SRV");
    expect(t).toContain("EXS:texto(velneo)");
    expect(t).toContain("la actualizan: LIN_G");
    expect(escribeVelneo(L.tablas.find((x) => x.id === "ART_M")!.campos.find((c) => c.id === "EXS"))).toBe(true);
  });
});
