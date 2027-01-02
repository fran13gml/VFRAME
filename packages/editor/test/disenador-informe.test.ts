/** Lo puro del diseñador de informes: orden de las bandas, bandas de la tabla rápida, escribir en una ruta, elementos nuevos. */
import { describe, expect, it } from "vitest";
import { Informe } from "@velneo-builder/modelo";
import { elementoNuevo, enRuta, idNuevo, ranurasDe } from "../lib/disenador-informe";

const inf = Informe.parse({
  nombre: "T",
  datos: { filas: { tipo: "lista", tabla: "ART_M" } },
  recorre: "filas",
  grupos: [{ id: "fam", por: "#FAM", nombre: "Familia" }],
  tabla: { columnas: [{ titulo: "Nombre", valor: "#NAME" }, { titulo: "PVP", valor: "#PVP", total: "suma" }] },
  bandas: { titulo: { alto: 12, elementos: [] }, piePagina: { alto: 8, elementos: [] } },
});

describe("diseñador de informes (lo puro)", () => {
  it("las bandas en el orden en que se pintan; las de la tabla rápida, marcadas y sin editar", () => {
    const r = ranurasDe(inf);
    expect(r.map((x) => x.clave)).toEqual(["titulo", "cabeceraColumnas", "grupoCab:0", "detalle:0", "grupoPie:0", "resumen", "piePagina"]);
    expect(r.filter((x) => x.deLaTabla).map((x) => x.clave)).toEqual(["cabeceraColumnas", "grupoCab:0", "detalle:0", "grupoPie:0", "resumen"]);
    expect(r.find((x) => x.clave === "grupoCab:0")!.ruta).toEqual(["grupos", 0, "cabecera"]);
    expect(r.find((x) => x.clave === "detalle:0")!.conFila).toBe(true);
    expect(r.find((x) => x.clave === "titulo")!.conFila).toBe(false);
  });

  it("escribir en una ruta devuelve solo lo que cambia en el primer nivel, sin tocar el original", () => {
    const base = { nombre: "T", grupos: [{ id: "fam", por: "#FAM" }], bandas: { titulo: { alto: 5, elementos: [] } } };
    const c = enRuta(base, ["grupos", 0, "pie"], { alto: 7, elementos: [] });
    expect(Object.keys(c)).toEqual(["grupos"]);
    expect((c.grupos as { pie: unknown }[])[0]!.pie).toEqual({ alto: 7, elementos: [] });
    expect((base.grupos[0] as { pie?: unknown }).pie).toBeUndefined();
    expect(enRuta(base, ["bandas", "titulo"], undefined)).toEqual({ bandas: {} });
    expect(enRuta({ bandas: { detalle: [{ alto: 1 }, { alto: 2 }] } }, ["bandas", "detalle", 0], undefined)).toEqual({ bandas: { detalle: [{ alto: 2 }] } });
    expect(enRuta({}, ["bandas", "detalle", 0], { alto: 6 })).toEqual({ bandas: { detalle: [{ alto: 6 }] } });
  });

  it("elementos nuevos: id libre, dentro de la banda, y un campo con su fórmula y formato", () => {
    const banda = { alto: 8, elementos: [{ tipo: "texto" as const, id: "texto1", x: 0, y: 0, ancho: 10, alto: 5, texto: "a" }] };
    expect(idNuevo(banda, "texto")).toBe("texto2");
    const t = elementoNuevo("texto", banda, 12.4, 30);
    expect(t).toMatchObject({ tipo: "texto", id: "texto2", x: 12, y: 3 });
    const campo = { id: "PVP", nombre: "Precio", tipo: "numero", velneo: { tipo: 1, longitud: 0, decimales: 2 }, calculado: false, punteroCompuesto: null, enlace: null } as never;
    expect(elementoNuevo("campo", banda, 0, 0, campo)).toMatchObject({ tipo: "texto", id: "pvp1", valor: "#PVP", formato: { tipo: "numero", decimales: 2 }, estiloPropio: { alineacion: "derecha" } });
    expect(elementoNuevo("linea", banda, 0, 0)).toMatchObject({ tipo: "linea", alto: 0 });
  });

  it("códigos e imágenes de un campo: un campo objeto arrastrado es su imagen; lo creado valida", () => {
    const banda = { alto: 30, elementos: [] };
    const img = { id: "IMG", nombre: "Imagen", tipo: "objeto", velneo: { tipo: 11, longitud: 8, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null } as never;
    const a = elementoNuevo("campo", banda, 5, 2, img);
    expect(a).toMatchObject({ tipo: "imagen", id: "img1", origen: "campo", valor: "#IMG", ancho: 25, alto: 20 });
    const q = elementoNuevo("codigo", banda, 0, 0);
    expect(q).toMatchObject({ tipo: "codigo", formato: "qr", valor: "#ID", ancho: 20, alto: 20 });
    const inf = Informe.parse({ nombre: "x", bandas: { titulo: { alto: 30, elementos: [a, q] } } });
    expect(inf.bandas.titulo!.elementos.map((e) => e.tipo)).toEqual(["imagen", "codigo"]);
  });
});
