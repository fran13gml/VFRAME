import { describe, expect, it } from "vitest";
import { contraste, cssTema, paletaDePixeles, derivarOscuro, resolverTema, SistemaDiseno, TEMAS_DE_SERIE, temaParaPublicar, textoSobre, TemaApp, type Paleta } from "../src/index.js";

describe("temas (ESTILOS.md)", () => {
  it("sin tema: el azul de siempre, claro; el formato antiguo sigue valiendo", () => {
    const { tema } = resolverTema(undefined);
    expect(tema.claro.principal).toBe("#185fa5");
    expect(tema.modo).toBe("claro");
    const viejo = resolverTema(TemaApp.parse({ base: "oscuro", colorPrincipal: "#aa3300" })).tema;
    expect(viejo.claro.principal).toBe("#aa3300");
    expect(viejo.modo).toBe("oscuro");
  });

  it("sistema de diseño + retoques de la app; variantes por componente mezcladas", () => {
    const { tema } = resolverTema({ sistema: "vframe-burdeos", colores: { claro: { principal: "#5a1020" } }, componentes: { boton: { variante: "secundario" } } });
    expect(tema.sistema).toBe("vframe-burdeos");
    expect(tema.claro.principal).toBe("#5a1020");
    expect(tema.claro.acento).toBe("#b8860b");
    expect(tema.tipografia.titulos).toBe("serif");
    expect(tema.componentes.boton).toEqual({ variante: "secundario" });
    const propio: SistemaDiseno = { id: "navarro", nombre: "Navarro", colores: { claro: { principal: "#123456" } }, densidad: "compacta", componentes: { rejilla: { rayas: true } } };
    const r = resolverTema({ sistema: "navarro", componentes: { rejilla: { densa: true } } }, (id) => (id === "navarro" ? propio : null));
    expect(r.tema).toMatchObject({ sistema: "navarro", densidad: "compacta", componentes: { rejilla: { rayas: true, densa: true } } });
    expect(r.tema.claro.principal).toBe("#123456");
    expect(resolverTema({ sistema: "no-existe" }).aviso).toMatch(/no existe/);
  });

  it("oscuro derivado: el principal y los estados se leen sobre la superficie oscura", () => {
    for (const s of TEMAS_DE_SERIE) {
      expect(SistemaDiseno.parse(s)).toBeTruthy();
      const { tema } = resolverTema({ sistema: s.id });
      for (const k of ["principal", "exito", "aviso", "error", "info"] as (keyof Paleta)[]) expect(contraste(tema.oscuro[k], tema.oscuro.superficie)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(tema.claro.texto, tema.claro.superficie)).toBeGreaterThanOrEqual(7);
      expect(contraste(textoSobre(tema.claro.principal), tema.claro.principal)).toBeGreaterThanOrEqual(4.5);
    }
    expect(derivarOscuro(resolverTema(undefined).tema.claro).fondo).toMatch(/^#[0-9a-f]{6}$/);
    expect(textoSobre("#185fa5")).toBe("#ffffff");
    expect(textoSobre("#ffd166")).toBe("#111418");
  });

  it("CSS: claro en :root, oscuro con data-aspecto y automático según el sistema", () => {
    const css = cssTema(resolverTema({ sistema: "vframe-campo" }).tema);
    expect(css).toMatch(/^:root\{--fuente:[^}]*--principal:#2f6b3a;--sobre-principal:#ffffff;/);
    expect(css).toContain(':root[data-aspecto="oscuro"]{');
    expect(css).toContain('@media (prefers-color-scheme: dark){:root[data-aspecto="automatico"]{');
    expect(css).not.toMatch(/undefined|NaN/);
  });

  it("al publicar viaja resuelto y vuelve a dar el mismo tema", () => {
    const { tema } = resolverTema({ sistema: "vframe-grafito", logo: "logo.svg", componentes: { boton: { variante: "fantasma" } } });
    const t = TemaApp.parse(temaParaPublicar(tema));
    expect(resolverTema(t).tema).toEqual({ ...tema, sistema: null });
  });
});

describe("tema desde el logo", () => {
  const px = (...grupos: [number, [number, number, number, number]][]) => grupos.flatMap(([n, c]) => Array.from({ length: n }, () => c)).flat();
  it("principal = color más abundante (legible con blanco); acento = otro tono; ignora blanco, transparente y gris", () => {
    const p = paletaDePixeles(px([500, [255, 255, 255, 255]], [300, [0, 0, 0, 0]], [200, [30, 120, 60, 255]], [60, [240, 170, 20, 255]], [50, [128, 128, 128, 255]]))!;
    expect(contraste(p.principal, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(p.acento).toBe("#f0aa14");
  });
  it("logo sin color: principal oscuro; vacío: null", () => {
    expect(paletaDePixeles(px([100, [40, 40, 40, 255]]))?.acento).toBeUndefined();
    expect(paletaDePixeles(px([100, [255, 255, 255, 255]]))).toBeNull();
  });
});
