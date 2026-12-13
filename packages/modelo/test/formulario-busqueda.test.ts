import { describe, expect, it } from "vitest";
import { controlDeducido, estadoBusqueda, formularioBusqueda, rangosDeducidos } from "../src/index.js";

const b = {
  id: "BUS",
  variables: [
    { id: "EMP", tipo: "string" },
    { id: "DESDE_FEC", tipo: "string" },
    { id: "HASTA_FEC", tipo: "string" },
    { id: "CANT", tipo: "integer" },
    { id: "NOMBRE", tipo: "string" },
  ],
};

describe("formulario de búsqueda", () => {
  it("deduce controles por tipo y nombre", () => {
    expect(controlDeducido("CANT", "integer")).toBe("numero");
    expect(controlDeducido("FEC_ALT", "string")).toBe("fecha");
    expect(controlDeducido("ALT_TIM", "string")).toBe("fechaHora");
    expect(controlDeducido("HORA", "string")).toBe("hora");
    expect(controlDeducido("NOMBRE", "string")).toBe("texto");
  });
  it("deduce parejas desde-hasta por el nombre", () => {
    expect(rangosDeducidos(["DESDE_FEC", "HASTA_FEC", "X_INI", "X_FIN", "D_CANT", "H_CANT", "SOLO_D"])).toEqual([
      { desde: "DESDE_FEC", hasta: "HASTA_FEC", etiqueta: "Fec" },
      { desde: "X_INI", hasta: "X_FIN", etiqueta: "X" },
      { desde: "D_CANT", hasta: "H_CANT", etiqueta: "Cant" },
    ]);
  });
  it("sin configurar: pregunta las no fijas, con el rango junto", () => {
    const els = formularioBusqueda({ variables: { EMP: "$EMPRESA" } }, b);
    expect(els.map((e) => (e.tipo === "rango" ? `rango ${e.desde.variable}-${e.hasta.variable} (${e.desde.control})` : `${e.campo.variable} (${e.campo.control})`))).toEqual([
      "rango DESDE_FEC-HASTA_FEC (fecha)",
      "CANT (numero)",
      "NOMBRE (texto)",
    ]);
  });
  it("con preguntar: solo esas, en ese orden, con su configuración", () => {
    const els = formularioBusqueda({ variables: {}, preguntar: { NOMBRE: { etiqueta: "Cliente", obligatoria: true }, CANT: {} } }, b);
    expect(els).toEqual([
      { tipo: "campo", campo: { variable: "NOMBRE", etiqueta: "Cliente", control: "texto", obligatoria: true } },
      { tipo: "campo", campo: { variable: "CANT", etiqueta: "Cant", control: "numero", obligatoria: false } },
    ]);
  });
  it("estado: convierte, no envía vacías ni lo no preguntado, avisa de lo no válido", () => {
    const f = { variables: { EMP: "$EMPRESA" } };
    const q = { "b.var.DESDE_FEC": "2026-12-01", "b.var.CANT": "1.234,5", "b.var.NOMBRE": "", "b.var.EMP": "999", "b.var.HASTA_FEC": "31/12/2026" };
    const e = estadoBusqueda(f, b, q, "b", () => null);
    expect(e.enviar).toEqual({ DESDE_FEC: "2026-12-01", CANT: 1234.5 });
    expect(e.avisos).toEqual(["Hasta fec: «31/12/2026» no es válido"]);
    expect(e.buscar).toBe(true);
  });
  it("obligatorias sin valor: no se busca; valor inicial por fórmula; buscarAlAbrir false espera", () => {
    const f = { variables: {}, preguntar: { NOMBRE: { obligatoria: true }, DESDE_FEC: { inicial: "currentDate()" } } };
    const e = estadoBusqueda(f, b, {}, "b", () => "2026-12-13");
    expect(e.faltan).toEqual(["Nombre"]);
    expect(e.buscar).toBe(false);
    expect(e.valores.DESDE_FEC).toBe("2026-12-13");
    const g = { variables: {}, preguntar: { NOMBRE: {} }, buscarAlAbrir: false };
    expect(estadoBusqueda(g, b, {}, "b", () => null).buscar).toBe(false);
    expect(estadoBusqueda(g, b, { "b.buscar": "1" }, "b", () => null).buscar).toBe(true);
  });
});
