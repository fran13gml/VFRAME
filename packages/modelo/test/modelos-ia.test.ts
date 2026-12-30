import { describe, expect, it } from "vitest";
import { costeUSD, euros, leerLimites, leerSustitucionesModelos, modeloPara } from "../src/index.js";

describe("modelos y coste de la IA", () => {
  it("cada tarea tiene su modelo y se puede sustituir", () => {
    expect(modeloPara("plan")).toBe("claude-opus-5-5");
    expect(modeloPara("pagina")).toBe("claude-sonnet-5-5");
    expect(modeloPara("pequena")).toBe("claude-haiku-5-5");
    const s = leerSustitucionesModelos('{"pagina":"claude-opus-5-5","nada":"x","rubrica":"MAL MODELO"}');
    expect(s).toEqual({ pagina: "claude-opus-5-5" });
    expect(modeloPara("pagina", s)).toBe("claude-opus-5-5");
    expect(leerSustitucionesModelos("no es json")).toEqual({});
  });

  it("coste: entrada, salida y caché con su precio; modelo desconocido sin coste", () => {
    // Sonnet 5.5: 10.000 de entrada (0,02 $), 2.000 de salida (0,02 $), 50.000 de caché leída (0,005 $).
    expect(costeUSD("claude-sonnet-5-5", { entrada: 10_000, salida: 2_000, cache: 50_000 })).toBeCloseTo(0.045, 6);
    expect(costeUSD("claude-opus-5-5-20261201", { entrada: 1_000_000, salida: 0, cache: 0 })).toBe(4);
    expect(costeUSD("modelo-local", { entrada: 1, salida: 1, cache: 0 })).toBeNull();
    expect(euros(0.5, 0.92)).toBe("0,46 €");
    expect(euros(0.001)).toBe("< 0,01 €");
    expect(euros(null)).toBe("—");
  });

  it("límites por defecto y desde el entorno; lo absurdo se ignora", () => {
    expect(leerLimites({})).toEqual({ avisoEUR: 0.5, topeEUR: 2, diarioEUR: 10, personaEUR: 5, paralelo: 4, cambio: 0.92 });
    expect(leerLimites({ VFRAME_IA_PERSONA_EUR: "3" }).personaEUR).toBe(3);
    expect(leerLimites({ VFRAME_IA_TOPE_EUR: "5", VFRAME_IA_PARALELO: "99", VFRAME_IA_AVISO_EUR: "abc" })).toMatchObject({ topeEUR: 5, paralelo: 4, avisoEUR: 0.5 });
  });
});
