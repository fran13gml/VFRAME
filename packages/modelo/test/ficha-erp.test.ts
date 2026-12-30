import { describe, expect, it } from "vitest";
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { campoTituloDe, MAX_IMPORTA, paginasDePlantilla, validarApp, validarEstructura } from "../src/index.js";

const campo = (id: string, tipo = "texto", longitud = 40) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud, decimales: 2 }, calculado: false, punteroCompuesto: null, enlace: null });
const extra = Array.from({ length: 12 }, (_, i) => campo(`C${String(i).padStart(2, "0")}`));
const T = { id: "ART_M", nombre: "Artículos", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("NAME", "texto", 160), campo("REF", "texto", 24), ...extra], indices: [], plurales: [] } as unknown as TablaEsquema;
const E = { tablas: [T], tablasEstaticas: [], procesos: [], busquedas: [], roles: { admin: { etag: "", tablas: { ART_M: ["GET", "POST", "PUT", "PATCH", "DELETE"] }, procesos: [], busquedas: [] } } } as unknown as EsquemaLock;

describe("ficha ERP (U3)", () => {
  const [ficha] = paginasDePlantilla({ tipo: "ficha", titulo: "Artículo", id: "art", ruta: "/art/:clave?", tabla: T, esquema: E }, []);
  const form = ficha!.raiz.hijos!.find((h) => h.tipo === "formulario")!;

  it("la ficha nueva es ERP, con el título del registro", () => {
    expect(form.props).toMatchObject({ disposicion: "erp", campoTitulo: "NAME" });
    expect(campoTituloDe(T, ["ID", "REF", "NAME"])).toBe("NAME");
  });

  it("identificación arriba (clave, nombre, referencia), lo que importa en el cuerpo y el resto en «Más datos»", () => {
    const seccion = (c: string) => form.hijos!.find((h) => (h.props as { campo?: string }).campo === c)?.seccion ?? "importa";
    expect(["ID", "NAME", "REF"].map(seccion)).toEqual(["identificacion", "identificacion", "identificacion"]);
    const resto = form.hijos!.filter((h) => !h.seccion || h.seccion !== "identificacion");
    expect(resto.filter((h) => !h.seccion)).toHaveLength(Math.min(MAX_IMPORTA, resto.length));
    expect(resto.some((h) => h.seccion === "mas")).toBe(true);
  });

  it("valida contra el esquema", () => {
    const v = validarEstructura({ modelo: "0.5", id: "x", nombre: "x", version: "1", inicio: "art", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "VELNEO_KEY_ADMIN" }] }, [{ fichero: "paginas/art.json", datos: ficha }]);
    expect(v.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    const errores = validarApp(v.cargada!, E).filter((p) => p.nivel === "error");
    expect(errores).toEqual([]);
  });
});
