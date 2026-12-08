import { describe, expect, it } from "vitest";
import { componentesRegistrados, declaracion, metaDe, propiedadesDe } from "../src/index.js";

describe("prop.*: cada propiedad valida y dice cómo editarse", () => {
  it("todas las propiedades de los componentes de serie llevan descripción para el editor", () => {
    for (const d of componentesRegistrados()) {
      const forma = (d.propiedades as unknown as { shape: Record<string, unknown> }).shape;
      const conMeta = propiedadesDe(d.propiedades).map(([k]) => k);
      expect(conMeta, d.tipo).toEqual(Object.keys(forma));
      expect(d.descripcion, d.tipo).toBeTruthy();
      expect(d.icono, d.tipo).toBeTruthy();
    }
  });

  it("controles ligados al esquema y a la página", () => {
    const r = Object.fromEntries(propiedadesDe(declaracion("rejilla")!.propiedades).map(([k, , m]) => [k, m]));
    expect(r.fuente!.editor).toEqual({ control: "fuente", tipos: ["lista", "busqueda"] });
    expect(r.columnas!.editor).toEqual({ control: "columnas", propFuente: "fuente" });
    expect(r.miniaturas).toMatchObject({ editor: { control: "booleano" }, defecto: true, requerida: false });
    expect(r.accionesFila!.editor.control).toBe("lista");
    const c = Object.fromEntries(propiedadesDe(declaracion("campo")!.propiedades).map(([k, , m]) => [k, m]));
    expect(c.campo).toMatchObject({ etiqueta: "Campo", requerida: true, editor: { control: "campo", de: "ficha" } });
  });

  it("la validación sigue funcionando: obligatorias, valores por defecto y opciones", () => {
    const texto = declaracion("texto")!.propiedades;
    expect(texto.safeParse({}).success).toBe(false);
    expect(texto.parse({ texto: "Hola" })).toEqual({ texto: "Hola", estilo: "normal" });
    expect(texto.safeParse({ texto: "Hola", estilo: "gigante" }).success).toBe(false);
    const f = declaracion("formulario")!.propiedades.parse({ fuente: "art" }) as Record<string, unknown>;
    expect(f).toMatchObject({ textoGuardar: "Guardar", permitirEliminar: false, alGuardar: [], valoresAlta: {} });
  });

  it("las plantillas del catálogo son válidas", () => {
    for (const d of componentesRegistrados()) {
      if (d.plantilla) expect(d.propiedades.safeParse(d.plantilla()).success, d.tipo).toBe(true);
    }
  });

  it("metaDe sin prop.* devuelve undefined", async () => {
    const { z } = await import("zod");
    expect(metaDe(z.string())).toBeUndefined();
  });
});
