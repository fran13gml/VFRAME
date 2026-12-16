import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { rutaFormulario, type AppCargada, type Pagina } from "@velneo-builder/modelo";
import { crearValidador, validar } from "../lib/validar";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const app: AppCargada = {
  app: leer("app.json"),
  paginas: [...readdirSync(new URL("paginas/", DIR)).map((f) => leer(`paginas/${f}`)), ...readdirSync(new URL("formularios/", DIR)).map((f) => {
      // Como los carga el editor: con su tipo y su ruta interna.
      const d = leer(`formularios/${f}`);
      return { ...d, tipo: "formulario", ruta: rutaFormulario(d.id, !!d.tabla) };
    })] as Pagina[],
};
const esquema = leer("esquema.lock.json") as EsquemaLock;
const orden = app.paginas.map((p) => p.id);

describe("validador en segundo plano", () => {
  it("con lo que va cambiando da lo mismo que validar la app entera", () => {
    const v = crearValidador();
    const r0 = v({ version: 1, esquema, app: app.app, paginas: app.paginas, orden });
    expect(r0.problemas).toEqual(validar(app, esquema));
    // Solo viaja la página tocada: una rejilla que apunta a una tabla que no existe.
    const tocada = structuredClone(app.paginas.find((p) => p.id === "articulos")!) as Pagina & { fuentes: Record<string, { tabla?: string }> };
    const fuente = Object.values(tocada.fuentes ?? {})[0]!;
    fuente.tabla = "NO_EXISTE";
    const r1 = v({ version: 2, paginas: [tocada], orden });
    const completa = validar({ ...app, paginas: app.paginas.map((p) => (p.id === tocada.id ? tocada : p)) }, esquema);
    expect(r1.problemas).toEqual(completa);
    expect(r1.problemas.filter((p) => p.nivel === "error").map((p) => p.mensaje).join("\n")).toMatch(/NO_EXISTE/);
    // Quitar una página: basta con el orden.
    const sin = orden.filter((id) => id !== "articulos");
    const r2 = v({ version: 3, orden: sin });
    expect(r2.problemas).toEqual(validar({ ...app, paginas: app.paginas.filter((p) => p.id !== "articulos") }, esquema));
    expect(r2.version).toBe(3);
  });
});
