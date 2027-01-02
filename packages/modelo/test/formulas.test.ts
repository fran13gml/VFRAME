import { describe, expect, it } from "vitest";
import { compilarFormula, definirFuncion, evaluarFormula, funcionesRegistradas } from "../src/index.js";

const ev = (f: string, ctx = {}) => evaluarFormula(f, ctx);

describe("fórmulas · literales y operadores", () => {
  it("números, textos y booleanos", () => {
    expect(ev("12.5")).toBe(12.5);
    expect(ev("'hola'")).toBe("hola");
    expect(ev('"hola"')).toBe("hola");
    expect(ev("'l\\'ego'")).toBe("l'ego");
    expect(ev("true")).toBe(true);
    expect(ev("FALSE")).toBe(false);
  });

  it("aritmética del mismo nivel, de izquierda a derecha", () => {
    expect(ev("10 - 3 - 2")).toBe(5);
    expect(ev("8 / 2 * 3")).toBe(12);
    expect(ev("7 % 3")).toBe(1);
    expect(ev("-5 + 2")).toBe(-3);
  });

  it("paréntesis", () => {
    expect(ev("2 + (3 * 4)")).toBe(14);
    expect(ev("(2 + 3) * 4")).toBe(20);
  });

  it("+ decide el primer operando: texto concatena, número suma", () => {
    expect(ev("'A' + 1")).toBe("A1");
    expect(ev("1 + '2'")).toBe(3);
    expect(ev("#COD + '-' + #NOM", { registro: { COD: "A1", NOM: "Tornillo" } })).toBe("A1-Tornillo");
  });

  it("comparaciones con sintaxis Velneo y alternativas", () => {
    expect(ev("3 = 3")).toBe(true);
    expect(ev("3 == 3")).toBe(true);
    expect(ev("3 ! 4")).toBe(true);
    expect(ev("3 != 3")).toBe(false);
    expect(ev("'b' > 'a'")).toBe(true);
    expect(ev("2 <= 2")).toBe(true);
  });

  it("lógicos & | && || y negación", () => {
    expect(ev("(1 > 0) & (2 > 1)")).toBe(true);
    expect(ev("(1 > 0) && (2 < 1)")).toBe(false);
    expect(ev("(1 < 0) | (2 > 1)")).toBe(true);
    expect(ev("(1 < 0) || (2 < 1)")).toBe(false);
    expect(ev("!(1 > 0)")).toBe(false);
    expect(ev("true & true & false")).toBe(false);
  });

  it("dividir por cero da 0 [VALIDAR]", () => {
    expect(ev("5 / 0")).toBe(0);
  });
});

describe("fórmulas · regla de los paréntesis", () => {
  it("rechaza mezclar niveles y propone paréntesis de izquierda a derecha", () => {
    const r = compilarFormula("2 + 3 * 4");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.columna).toBe(1);
    expect(r.error.sugerencia).toBe("(2 + 3) * 4");
  });

  it("caso típico: comparación con & sin paréntesis", () => {
    const r = compilarFormula("#A > 1 & #B < 2");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.sugerencia).toBe("((#A > 1) & #B) < 2");
    // Lo que casi siempre se quería decir: se ofrece también, y el desarrollador elige.
    expect(r.error.alternativa).toBe("(#A > 1) & (#B < 2)");
  });

  it("alternativa por prioridad: cálculos, luego comparaciones, luego & y |", () => {
    const r = compilarFormula("#A + 1 > 2 & #B = 3 | #C");
    if (r.ok) throw new Error("debía fallar");
    expect(r.error.alternativa).toBe("(((#A + 1) > 2) & (#B = 3)) | #C");
    expect(compilarFormula(r.error.alternativa!).ok).toBe(true);
    // Si coincide con la de izquierda a derecha no se repite.
    const s = compilarFormula("#A * 2 + 1");
    if (s.ok) throw new Error("debía fallar");
    expect(s.error.sugerencia).toBe("(#A * 2) + 1");
    expect(s.error.alternativa).toBeUndefined();
  });

  it("la sugerencia conserva lo que hay alrededor", () => {
    const r = compilarFormula("choose(#A + #B * 2, 1, 0)");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.sugerencia).toBe("choose((#A + #B) * 2, 1, 0)");
    expect(r.error.columna).toBe(8);
  });

  it("== y = son del mismo nivel que los demás comparadores", () => {
    expect(compilarFormula("(#A > 1) & (#B = 2)").ok).toBe(true);
  });
});

describe("fórmulas · referencias", () => {
  it("#CAMPO y #PUNTERO.CAMPO (plano o anidado)", () => {
    expect(ev("#PVP * 2", { registro: { PVP: 10 } })).toBe(20);
    expect(ev("#FAM.NAME", { registro: { "FAM.NAME": "Tornillería" } })).toBe("Tornillería");
    expect(ev("#FAM.NAME", { registro: { FAM: { NAME: "Tuercas" } } })).toBe("Tuercas");
  });

  it("$VARIABLE de sesión y contexto", () => {
    expect(ev("$EMPRESA", { sesion: { EMPRESA: "01" } })).toBe("01");
    expect(ev("usuario.rol = 'admin'", { contexto: { usuario: { rol: "admin" } } })).toBe(true);
  });

  it("el maestro ya resuelto («CLT.NAME») se encuentra también dentro del contexto (datos.cabecera.CLT.NAME)", () => {
    const contexto = { datos: { cabecera: { CLT: 7, "CLT.NAME": "Ana", DIR: { CP: "28001" } } } };
    expect(ev("datos.cabecera.CLT.NAME", { contexto })).toBe("Ana");
    expect(ev("datos.cabecera.CLT", { contexto })).toBe(7);
    expect(ev("datos.cabecera.DIR.CP", { contexto })).toBe("28001");
    expect(ev("datos.cabecera.NADA.X", { contexto })).toBe(null);
  });

  it("lo que no existe vale vacío", () => {
    expect(ev("#NADA")).toBe(null);
    expect(ev("isEmpty(#NADA)")).toBe(true);
    expect(ev("#NADA + 1")).toBe(1);
  });

  it("extrae dependencias", () => {
    const r = compilarFormula("choose($EMPRESA = '01', #FAM.NAME, #NOM + estado.filtro)");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dependencias).toEqual({ campos: ["FAM.NAME", "NOM"], variables: ["EMPRESA"], contexto: ["estado.filtro"] });
  });
});

describe("fórmulas · errores con columna", () => {
  const error = (f: string) => {
    const r = compilarFormula(f);
    if (r.ok) throw new Error("se esperaba error");
    return r.error;
  };
  it("textos sin cerrar, paréntesis, vacías", () => {
    expect(error("'hola").mensaje).toMatch(/cerrar el texto/);
    expect(error("(1 + 2").mensaje).toMatch(/cerrar el paréntesis/);
    expect(error("1 + 2)").mensaje).toMatch(/Sobra/);
    expect(error("").mensaje).toMatch(/vacía/);
    expect(error("1 +").mensaje).toMatch(/incompleta/);
  });
  it("función desconocida y número de parámetros", () => {
    const e = error("1 + noExiste(2)");
    expect(e.columna).toBe(5);
    expect(e.mensaje).toMatch(/desconocida/);
    expect(error("left('a')").mensaje).toMatch(/necesita 2 parámetros/);
  });
  it("carácter raro y falta de operador", () => {
    expect(error("1 @ 2").columna).toBe(3);
    expect(error("#A #B").mensaje).toMatch(/Falta un operador/);
  });
});

describe("fórmulas · funciones", () => {
  it("choose", () => {
    expect(ev("choose(#PVP > 100, 'Caro', 'Normal')", { registro: { PVP: 150 } })).toBe("Caro");
    expect(ev("CHOOSE(0, 'a', 'b')")).toBe("b");
  });
  it("numéricas", () => {
    expect(ev("round(2.345, 2)")).toBe(2.35);
    expect(ev("round(1.005, 2)")).toBe(1.01);
    expect(ev("round(-2.5)")).toBe(-3);
    expect(ev("cut(2.349, 2)")).toBe(2.34);
    expect(ev("cut(-2.7)")).toBe(-2);
    expect(ev("abs(-5)")).toBe(5);
    expect(ev("max(3, 7)")).toBe(7);
    expect(ev("min(3, 7)")).toBe(3);
  });
  it("cadenas (mid empieza en 0, como Velneo)", () => {
    expect(ev("len('velneo')")).toBe(6);
    expect(ev("left('velneo', 3)")).toBe("vel");
    expect(ev("right('velneo', 3)")).toBe("neo");
    expect(ev("mid('velneo', 3, 2)")).toBe("ne");
    expect(ev("mid('velneo', 3)")).toBe("neo");
    expect(ev("toUpper('velneo')")).toBe("VELNEO");
    expect(ev("toLower('VELNEO')")).toBe("velneo");
    expect(ev("isEmpty('')")).toBe(true);
    expect(ev("isEmpty('x')")).toBe(false);
  });
  it("fechas", () => {
    const ctx = { registro: { F: "2012-12-01T00:00:00.000" } };
    expect(ev("addDays(#F, 11)", ctx)).toBe("2012-12-12");
    expect(ev("addDays(#F, 31)", ctx)).toBe("2013-01-01");
    expect(ev("addDays(#F, -1)", ctx)).toBe("2012-11-30");
    expect(ev("year(#F)", ctx)).toBe(2012);
    expect(ev("month(#F)", ctx)).toBe(12);
    expect(ev("day(#F)", ctx)).toBe(1);
    expect(ev("dateToString(#F, 'dd/MM/yyyy')", ctx)).toBe("01/12/2012");
    expect(ev("dateToString(#F, 'dddd d \\'de\\' MMMM')", ctx)).toBe("sábado 1 de diciembre");
    expect(ev("dateToString('2003-12-01', 'd\\'MM\\'MMcaryyyy')")).toBe("1MM12car2003");
    expect(ev("year('')")).toBe(0);
  });
  it("currentDate en la zona de la instancia", () => {
    const ahora = () => new Date("2026-12-07T23:30:00Z");
    expect(ev("currentDate()", { ahora, zonaHoraria: "Europe/Madrid" })).toBe("2026-12-08");
    expect(ev("currentDate()", { ahora, zonaHoraria: "UTC" })).toBe("2026-12-07");
  });
  it("funciones propias se registran igual que las de serie", () => {
    definirFuncion({
      nombre: "prueba_iva",
      categoria: "propias",
      parametros: [{ nombre: "base", tipo: "numero" }],
      resultado: "numero",
      descripcion: "Base + 21 %",
      implementar: ([b]) => Number(b) * 1.21,
    });
    expect(ev("round(prueba_iva(100), 2)")).toBe(121);
    expect(funcionesRegistradas().some((f) => f.nombre === "prueba_iva")).toBe(true);
    expect(() => definirFuncion({ ...funcionesRegistradas()[0]! })).toThrow(/duplicada/);
  });
});
