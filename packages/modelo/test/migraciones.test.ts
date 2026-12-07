import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { migrarApp, prepararApp, VERSION_MODELO, type AppCruda, type Migracion } from "../src/index.js";

const leer = (ruta: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8"));
const EJEMPLO = "../../../ejemplos/articulos/";

function ejemplo(): AppCruda {
  return {
    app: leer(`${EJEMPLO}app.json`) as Record<string, unknown>,
    paginas: [{ fichero: "paginas/articulos.json", datos: leer(`${EJEMPLO}paginas/articulos.json`) }],
  };
}

/** Migraciones de prueba: 0.1 → 0.2 renombra "titulo" de las páginas; 0.2 → 0.3 solo avisa. */
const deMentira: Migracion[] = [
  {
    desde: "0.1",
    hasta: "0.2",
    descripcion: "titulo → encabezado",
    migrar: (a) => {
      for (const p of a.paginas) {
        const d = p.datos as Record<string, unknown>;
        if ("titulo" in d) {
          d.encabezado = d.titulo;
          delete d.titulo;
        }
      }
      return { app: a, avisos: [] };
    },
  },
  { desde: "0.2", hasta: "0.3", descripcion: "sin cambios", migrar: (a) => ({ app: a, avisos: ["revisa los colores"] }) },
];

describe("versión del formato", () => {
  it("la versión actual es 0.x mientras no haya usuarios externos", () => {
    expect(VERSION_MODELO).toBe("0.1");
  });

  it("el ejemplo ya está al día: no se migra nada", () => {
    const r = migrarApp(ejemplo());
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual([]);
    expect(prepararApp(ejemplo()).problemas).toEqual([]);
  });
});

describe("mecanismo de migraciones", () => {
  it("encadena migraciones hasta la versión actual sin tocar el original", () => {
    const original = ejemplo();
    const r = migrarApp(original, { migraciones: deMentira, actual: "0.3" });
    expect(r.error).toBeNull();
    expect(r.aplicadas).toEqual(["0.1 → 0.2", "0.2 → 0.3"]);
    expect(r.avisos).toEqual(["[0.2 → 0.3] revisa los colores"]);
    expect(r.app.app.modelo).toBe("0.3");
    expect((r.app.paginas[0]!.datos as Record<string, unknown>).encabezado).toBe("Artículos");
    // El original (p. ej. una versión publicada) no se modifica.
    expect(original.app.modelo).toBe("0.1");
    expect((original.paginas[0]!.datos as Record<string, unknown>).titulo).toBe("Artículos");
  });

  it("rechaza un formato más nuevo que el que entiende", () => {
    const a = ejemplo();
    a.app.modelo = "0.9";
    expect(migrarApp(a).error).toContain("más nuevo");
    expect(prepararApp(a).problemas[0]).toMatchObject({ nivel: "error", donde: "app.json › modelo" });
  });

  it("rechaza una versión sin camino de migración", () => {
    const a = ejemplo();
    a.app.modelo = "0.0";
    expect(migrarApp(a).error).toContain("No hay migración desde el formato 0.0");
  });

  it("exige que app.json indique la versión", () => {
    const a = ejemplo();
    delete a.app.modelo;
    expect(migrarApp(a).error).toContain("no indica la versión");
  });
});
