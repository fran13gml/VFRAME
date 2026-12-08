import { funcionesRegistradas } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { aplicarSugerencia, dentroDeTexto, firmaEnCursor, insertarEn, palabraEnCursor, sugerencias, type Insertables } from "../lib/autocompletar";

const ins: Insertables = {
  campos: [
    { id: "NAME", nombre: "Nombre", tipo: "texto" },
    { id: "PVP", nombre: "Precio de venta", tipo: "numero" },
    { id: "FAM", nombre: "Familia", tipo: "puntero" },
  ],
  variables: [{ id: "EMPRESA", nombre: "Empresa activa" }],
  contexto: [
    { texto: "usuario.rol", detalle: "rol activo" },
    { texto: "usuario.id", detalle: "código" },
    { texto: "usuario.nombre", detalle: "nombre" },
    { texto: "param.clave", detalle: "/articulo/:clave" },
  ],
  funciones: funcionesRegistradas(),
};
const fin = (t: string) => sugerencias(t, t.length, ins);

describe("autocompletado de fórmulas", () => {
  it("# propone campos: primero los que empiezan por lo escrito, luego por el nombre", () => {
    expect(fin("#")?.lista.map((s) => s.insertar)).toEqual(["#NAME", "#PVP", "#FAM"]);
    expect(fin("#pv")?.lista.map((s) => s.insertar)).toEqual(["#PVP"]);
    // "prec" no está en el identificador pero sí en el nombre del campo
    expect(fin("#prec")?.lista.map((s) => s.insertar)).toEqual(["#PVP"]);
  });

  it("$ propone variables de sesión", () => {
    expect(fin("$em")?.lista[0]?.insertar).toBe("$EMPRESA");
  });

  it("una palabra propone funciones con el cursor dentro del paréntesis", () => {
    const r = fin("cho")!;
    const s = r.lista[0]!;
    expect(s.insertar).toBe("choose()");
    expect(aplicarSugerencia("cho", r, s)).toEqual({ texto: "choose()", cursor: 7 });
  });

  it("sin paréntesis si ya hay uno detrás", () => {
    const t = "cho(1, 2, 3)";
    const r = sugerencias(t, 3, ins)!;
    expect(r.lista[0]!.insertar).toBe("choose");
    expect(aplicarSugerencia(t, r, r.lista[0]!).texto).toBe("choose(1, 2, 3)");
  });

  it("usuario. propone sus miembros; la palabra usuario se ofrece como raíz", () => {
    expect(fin("usuario.")?.lista.map((s) => s.insertar)).toEqual(["usuario.rol", "usuario.id", "usuario.nombre"]);
    expect(fin("usuario.no")?.lista.map((s) => s.insertar)).toEqual(["usuario.nombre"]);
    expect(fin("usu")?.lista[0]?.insertar).toBe("usuario.");
  });

  it("reemplaza la palabra entera aunque el cursor esté en medio", () => {
    const t = "#PVxx > 3";
    const r = sugerencias(t, 3, ins)!;
    expect(aplicarSugerencia(t, r, r.lista[0]!).texto).toBe("#PVP > 3");
  });

  it("detrás de un operador o un paréntesis empieza palabra nueva", () => {
    expect(palabraEnCursor("#A+#p", 5)?.prefijo).toBe("#p");
    expect(palabraEnCursor("choose(#P", 9)?.prefijo).toBe("#P");
  });

  it("nada dentro de un texto, ni en números, ni sin escribir (salvo Ctrl+Espacio)", () => {
    expect(dentroDeTexto("'hola #", 7)).toBe(true);
    expect(dentroDeTexto("'a' + #", 7)).toBe(false);
    expect(fin("'hola #")).toBeNull();
    expect(fin("12")).toBeNull();
    expect(fin("#PVP > ")).toBeNull();
    const forzado = sugerencias("#PVP > ", 7, ins, true)!;
    expect(forzado.lista[0]!.insertar).toBe("#NAME");
  });

  it("no molesta cuando lo escrito ya es la sugerencia", () => {
    expect(fin("#PVP")).toBeNull();
  });

  it("firma: qué función rodea al cursor y qué parámetro se escribe", () => {
    const fs = funcionesRegistradas();
    expect(firmaEnCursor("choose(", 7, fs)).toMatchObject({ funcion: { nombre: "choose" }, indice: 0 });
    expect(firmaEnCursor("choose(#A > 1, 'x, y', ", 23, fs)).toMatchObject({ funcion: { nombre: "choose" }, indice: 2 });
    expect(firmaEnCursor("choose(round(#A, ", 17, fs)).toMatchObject({ funcion: { nombre: "round" }, indice: 1 });
    expect(firmaEnCursor("choose(round(#A, 2), ", 21, fs)).toMatchObject({ funcion: { nombre: "choose" }, indice: 1 });
    expect(firmaEnCursor("(#A + 1", 7, fs)).toBeNull();
  });

  it("insertar desde los paneles: una función deja el cursor dentro", () => {
    expect(insertarEn("#A > ", 5, 5, "len()")).toEqual({ texto: "#A > len()", cursor: 9 });
    expect(insertarEn("x", 0, 1, "#NAME")).toEqual({ texto: "#NAME", cursor: 5 });
  });
});
