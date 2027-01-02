/** I5: personalización por el usuario final (limpiar, aplicar, literales seguros) y estilo de la casa. */
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { aplicarEstiloCasa, construirDocumento, estiloCasaDe, estiloCasaDeTema, evaluarFormula, Informe, informeDeTabla, limpiarPreferenciasInforme, literalFormula, medirEstimado, paginar, personalizarInforme, resolverTema, EstiloCasaInformes, validarInformes } from "../src/index.js";

const campo = (id: string, tipo: string) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 40, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null });
const esquema = { tablas: [{ id: "ART_M", nombre: "Artículos", tieneIndiceId: true, indices: [], campos: [campo("ID", "numero"), campo("NAME", "texto"), campo("PVP", "numero"), campo("FAM", "texto")] }], tablasEstaticas: [], procesos: [], busquedas: [] } as unknown as EsquemaLock;

const inf = Informe.parse({
  nombre: "Artículos",
  datos: { a: { tipo: "lista", tabla: "ART_M", orden: ["ID"] } },
  recorre: "a",
  tabla: { columnas: [{ titulo: "Código", valor: "#ID" }, { titulo: "Nombre", valor: "#NAME" }, { titulo: "PVP", valor: "#PVP" }] },
  bandas: { titulo: { alto: 12, elementos: [{ tipo: "imagen", id: "logo", x: 0, y: 0, ancho: 20, alto: 10, origen: "logo" }, { tipo: "texto", id: "titulo", x: 25, y: 0, ancho: 100, alto: 8, texto: "Artículos" }, { tipo: "texto", id: "fecha", x: 130, y: 0, ancho: 40, alto: 8, valor: "currentDate()" }] } },
  personalizable: { columnas: true, filtros: ["FAM", "PVP"], orden: ["NAME"], textos: ["titulo"], logo: true, compartir: ["admin"] },
});

describe("personalización del usuario final", () => {
  it("limpia: solo lo que el informe abre (columnas que existen, campos permitidos, textos marcados); nunca todas las columnas fuera", () => {
    const p = limpiarPreferenciasInforme(inf, {
      ocultas: ["#ID", "#NOPE"],
      orden: ["#PVP", "#NAME", "#PVP"],
      filtros: [{ campo: "FAM", op: "eq", valor: "Pintura" }, { campo: "ID", op: "gt", valor: "3" }],
      ordenarPor: { campo: "PVP", desc: true },
      textos: { titulo: "Mis artículos", fecha: "hackeo" },
      sinLogo: true,
    });
    expect(p).toEqual({ version: 1, ocultas: ["#ID"], orden: ["#PVP", "#NAME"], filtros: [{ campo: "FAM", op: "eq", valor: "Pintura" }], textos: { titulo: "Mis artículos" }, sinLogo: true });
    expect(limpiarPreferenciasInforme(inf, { ocultas: ["#ID", "#NAME", "#PVP"] })).toBeNull(); // todas fuera: nada
    expect(limpiarPreferenciasInforme(inf, { filtros: [{ campo: "FAM", op: "eval", valor: "x" }] })).toBeNull(); // operador no permitido
    expect(limpiarPreferenciasInforme({ ...inf, personalizable: undefined }, { sinLogo: true })).toBeNull();
  });

  it("aplica sobre una copia: columnas, filtros como datos, orden, texto y logo; la definición no cambia", () => {
    const p = limpiarPreferenciasInforme(inf, { ocultas: ["#ID"], orden: ["#PVP"], filtros: [{ campo: "FAM", op: "eq", valor: "O'Brien \\\\ cía" }, { campo: "PVP", op: "gte", valor: "10,5" }], ordenarPor: { campo: "NAME", desc: true }, textos: { titulo: "Mis artículos" }, sinLogo: true });
    const x = personalizarInforme(inf, p, { FAM: "texto", PVP: "numero" });
    expect(x.tabla!.columnas.map((c) => c.valor)).toEqual(["#PVP", "#NAME"]);
    const f = x.datos.a!;
    expect(f.tipo === "lista" && f.filtros).toEqual([{ campo: "FAM", op: "eq", valor: "'O\\'Brien \\\\\\\\ cía'" }, { campo: "PVP", op: "gte", valor: 10.5 }]);
    expect(f.tipo === "lista" && f.orden).toEqual(["-NAME", "ID"]);
    expect(x.bandas.titulo!.elementos.map((e) => e.id)).toEqual(["titulo", "fecha"]);
    expect(x.bandas.titulo!.elementos[0]).toMatchObject({ texto: "Mis artículos" });
    // El original intacto.
    expect(inf.tabla!.columnas).toHaveLength(3);
    expect(inf.bandas.titulo!.elementos).toHaveLength(3);
    const d = construirDocumento(x, { a: { filas: [{ ID: 1, NAME: "a", PVP: 2 }] } });
    expect(paginar(d, medirEstimado).paginas[0]!.elementos.filter((e) => e.tipo === "texto").map((e) => (e.tipo === "texto" ? e.texto : ""))).toContain("Mis artículos");
  });

  it("el literal de un texto del usuario se evalúa a ese mismo texto (comillas y barras): nunca es una fórmula", () => {
    for (const t of ["O'Brien", "a\\\\b", "'); currentDate() + ('", "\\\\'", ""]) expect(evaluarFormula(literalFormula(t))).toBe(t);
  });

  it("el validador: campos, textos fijos y roles que existen", () => {
    const p = validarInformes({ x: { ...inf, personalizable: { filtros: ["NOPE"], textos: ["fecha", "nada"], compartir: ["jefe"] } } }, esquema, ["admin"]);
    expect(p.map((x) => x.mensaje)).toEqual(expect.arrayContaining(["ART_M.NOPE no existe", "No hay un texto fijo con id fecha", "No hay un texto fijo con id nada", "El rol jefe no existe"]));
    expect(validarInformes({ x: inf }, esquema, ["admin"])).toEqual([]);
  });
});

describe("estilo de la casa", () => {
  const casa = EstiloCasaInformes.parse({ estilos: { total: { negrita: true, color: "#123456" } }, piePagina: { alto: 6, elementos: [{ tipo: "texto", id: "casa", x: 0, y: 0, ancho: 80, alto: 5, texto: "ACME S.L." }] }, margenes: [10, 10, 10, 10] });

  it("vive en el sistema de diseño, la app lo retoca (estilos que se suman) y se aplica al informe", () => {
    const sistema = { id: "acme", nombre: "ACME", informes: casa as Record<string, unknown> };
    const { tema } = resolverTema({ sistema: "acme", informes: { estilos: { celda: { tamano: 8 } } } }, () => sistema as never);
    const c = estiloCasaDeTema(tema)!;
    expect(Object.keys(c.estilos!)).toEqual(["total", "celda"]);
    const lista = informeDeTabla(esquema.tablas[0]!, esquema);
    const x = aplicarEstiloCasa(lista, c);
    expect(x.pagina.margenes).toEqual([10, 10, 10, 10]);
    expect(x.bandas.piePagina!.elementos[0]).toMatchObject({ texto: "ACME S.L." });
    expect(x.bandas.titulo).toEqual(lista.bandas.titulo);
    expect(Informe.safeParse(x).success).toBe(true);
    // De vuelta: lo que sale de un informe es un estilo de la casa válido.
    expect(estiloCasaDe(x)).toMatchObject({ estilos: { total: { negrita: true } }, margenes: [10, 10, 10, 10] });
  });

  it("una hoja de etiquetas no cambia márgenes ni cabecera ni pie; un estilo de la casa que no vale es un error de la app", () => {
    const e = Informe.parse({ nombre: "e", pagina: { margenes: [0.5, 0, 0.5, 0], etiquetas: { columnas: 3, ancho: 70, alto: 37 } }, bandas: {} });
    const x = aplicarEstiloCasa(e, casa);
    expect(x.pagina.margenes).toEqual([0.5, 0, 0.5, 0]);
    expect(x.bandas.piePagina).toBeUndefined();
    expect(estiloCasaDeTema({ informes: { piePagina: { alto: "mucho" } } })).toBeNull();
  });
});

