import { describe, expect, it } from "vitest";
import { clasificarProblema, saludApp } from "../src/salud.js";

const aviso = (mensaje: string, donde = "paginas/a.json") => ({ nivel: "aviso" as const, mensaje, donde });
const error = (mensaje: string, donde = "paginas/a.json") => ({ nivel: "error" as const, mensaje, donde });

describe("salud de la app", () => {
  it("clasifica en tres niveles y agrupa por causa", () => {
    expect(clasificarProblema(aviso("No está conectado a ninguna señal ni lo llama otro manejador: no se ejecuta nunca"))).toEqual({ nivel: "sugerencia", causa: "Manejadores que no se usan" });
    expect(clasificarProblema(aviso("El botón no hace nada: conéctale un manejador a «Al pulsar»"))).toEqual({ nivel: "conviene", causa: "Botones sin acción" });
    expect(clasificarProblema(aviso("Sin permisos importados para este rol"))).toEqual({ nivel: "conviene", causa: "Roles y permisos" });
    // «controles» no es un rol.
    expect(clasificarProblema(aviso("Los controles de la ficha están desordenados")).causa).toBe("Otros avisos");
    expect(clasificarProblema(error('El formulario "x" no existe')).nivel).toBe("bloquea");
  });

  it("la nota cuenta errores (−10) y lo que conviene arreglar (−3), no las sugerencias", () => {
    const s = saludApp([
      error("«Lista» enseña «Caros» y abre esta ficha, que no tiene ese contexto"),
      aviso("El botón no hace nada"),
      aviso("El botón no hace nada", "paginas/b.json"),
      aviso("No está conectado a ninguna señal: no se ejecuta nunca"),
    ]);
    expect(s.nota).toBe(84);
    expect(s.peor).toBe("bloquea");
    expect(s.cuentas).toEqual({ bloquea: 1, conviene: 2, sugerencia: 1 });
    expect(s.grupos.map((g) => [g.nivel, g.causa, g.entradas.length])).toEqual([
      ["bloquea", "Contexto perdido entre páginas", 1],
      ["conviene", "Botones sin acción", 2],
      ["sugerencia", "Manejadores que no se usan", 1],
    ]);
  });

  it("une los arreglos claros de la coherencia y no repite problemas", () => {
    const m = "«Lista» enseña «Caros» y abre esta ficha, que no tiene ese contexto";
    const arreglo = { texto: "Poner «Caros» en la ficha", operaciones: [{ op: "x" }] };
    const s = saludApp([error(m), error(m)], [{ mensaje: m, arreglo }]);
    expect(s.cuentas.bloquea).toBe(1);
    expect(s.arreglables).toEqual([arreglo]);
    expect(s.grupos[0]!.entradas[0]!.arreglo).toBe(arreglo);
    expect(saludApp([]).peor).toBe("bien");
  });
});
