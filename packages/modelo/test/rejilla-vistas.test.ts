import { describe, expect, it } from "vitest";
import { fuentesNoCargadas, vistaActiva, vistasVisibles, type Pagina } from "../src/index.js";

const props = {
  fuente: "articulos",
  vistas: [
    { id: "caros", texto: "Caros", fuente: "caros" },
    { id: "admin", texto: "Solo admin", fuente: "todosAdmin", roles: ["admin"] },
  ],
};

describe("vistas de la rejilla", () => {
  it("la principal va primero; las de otro rol no existen", () => {
    expect(vistasVisibles(props, "ventas").map((v) => v.id)).toEqual(["", "caros"]);
    expect(vistasVisibles(props, "admin").map((v) => v.texto)).toEqual(["Todos", "Caros", "Solo admin"]);
  });
  it("vista de la URL, y la principal si no vale para el rol", () => {
    expect(vistaActiva(props, { "articulos.v": "caros" }, "ventas").fuente).toBe("caros");
    expect(vistaActiva(props, { "articulos.v": "admin" }, "ventas").fuente).toBe("articulos");
    expect(vistaActiva(props, { "articulos.v": "nada" }, null).id).toBe("");
  });
  it("solo se cargan los datos de la vista elegida (salvo que otro componente use la fuente)", () => {
    const pagina = {
      fuentes: { articulos: {}, caros: {}, todosAdmin: {} },
      raiz: { id: "r", tipo: "seccion", hijos: [{ id: "g", tipo: "rejilla", props }] },
    } as unknown as Pagina;
    expect([...fuentesNoCargadas(pagina, { "articulos.v": "caros" }, "admin")].sort()).toEqual(["articulos", "todosAdmin"]);
    expect([...fuentesNoCargadas(pagina, {}, "admin")].sort()).toEqual(["caros", "todosAdmin"]);
    const conOtro = { ...pagina, raiz: { ...pagina.raiz, hijos: [...pagina.raiz.hijos!, { id: "t", tipo: "grafico", props: { fuente: "caros" } }] } } as Pagina;
    expect([...fuentesNoCargadas(conOtro, {}, "admin")]).toEqual(["todosAdmin"]);
  });
});

