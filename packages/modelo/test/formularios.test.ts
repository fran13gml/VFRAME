import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aplicarOperaciones, expandirPagina, formulariosDe, idsReservados, operacionesDesvincular, hijoAbierto, pestanasActivas, fuentesDiferidas, senalesDe, validarApp, validarEstructura, type Pagina } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));

const datosFormulario = {
  id: "datosArticulo",
  tabla: "ART_M",
  senales: [{ id: "alRevisar", nombre: "Al revisar" }],
  variables: { MODO: { tipo: "texto", entrada: true, obligatoria: true }, AUX: { tipo: "numero" } },
  manejadores: { REVISAR: { instrucciones: [{ cmd: "emitirSenal", senal: "alRevisar" }] } },
  conexiones: [{ control: "fRevisar", senal: "alPulsar", manejador: "REVISAR" }],
  raiz: { id: "fRaiz", tipo: "seccion", hijos: [{ id: "fNombre", tipo: "campo", props: { campo: "NAME" } }, { id: "fRevisar", tipo: "boton", props: { texto: "Revisar" } }] },
};
const listaFormulario = {
  id: "masCaros",
  fuentes: { caros: { tipo: "lista", tabla: "ART_M", filtros: [{ campo: "PVP", op: "gte", valor: "MINIMO" }] } },
  variables: { MINIMO: { tipo: "numero", entrada: true } },
  raiz: { id: "lRaiz", tipo: "seccion", hijos: [{ id: "lRej", tipo: "rejilla", props: { fuente: "caros", columnas: ["NAME"] } }] },
};
const pagina = (hijos: unknown[], extra: Record<string, unknown> = {}) => ({
  id: "articulos",
  ruta: "/p/:clave?",
  fuentes: { art: { tipo: "registro", tabla: "ART_M", clave: "param.clave", campoClave: "ID" } },
  conexiones: [],
  manejadores: {},
  raiz: { id: "r", tipo: "seccion", hijos },
  ...extra,
});
const cargar = (paginas: unknown[], formularios: unknown[] = [datosFormulario, listaFormulario]) =>
  validarEstructura(base, [...paginas.map((d) => ({ fichero: "paginas/articulos.json", datos: d })), ...formularios.map((d) => ({ fichero: `formularios/${(d as { id: string }).id}.json`, datos: d }))]);
const errores = (paginas: unknown[], formularios?: unknown[]) => {
  const r = cargar(paginas, formularios);
  return [...r.problemas, ...(r.cargada ? validarApp(r.cargada, esquema()) : [])].filter((x) => x.nivel === "error").map((x) => `${x.donde}: ${x.mensaje}`);
};

describe("formularios reutilizables: expansión", () => {
  it("se cargan desde formularios/ con su ruta interna", () => {
    const r = cargar([pagina([])]);
    const f = r.cargada!.paginas.find((p) => p.id === "datosArticulo")!;
    expect(f.tipo).toBe("formulario");
    expect(f.ruta).toBe("/_formulario/datosarticulo/:clave?");
    expect(r.cargada!.paginas.find((p) => p.id === "masCaros")!.ruta).toBe("/_formulario/mascaros");
  });
  it("dentro de una ficha de su tabla: mismo registro (sus campos son de la ficha); señales al que lo usa", () => {
    const c = cargar([pagina([{ id: "ficha", tipo: "formulario", props: { fuente: "art" }, hijos: [{ id: "sv", tipo: "subvista", props: { formulario: "datosArticulo", entradas: { MODO: "'ver'" } } }] }])]).cargada!;
    const e = expandirPagina(c.paginas.find((p) => p.id === "articulos")!, formulariosDe(c.paginas));
    expect(e.problemas).toEqual([]);
    const sv = e.pagina.raiz.hijos![0]!.hijos![0]!;
    expect(sv.hijos![0]!.id).toBe("fRaiz"); // sin ficha propia: la de la página
    expect(e.pagina.manejadores.REVISAR!.instrucciones[0]).toMatchObject({ cmd: "emitirSenal", senal: "alRevisar", control: "sv" });
    expect(e.pagina.conexiones).toContainEqual({ control: "fRevisar", senal: "alPulsar", manejador: "REVISAR" });
    expect(e.entradas).toEqual({ MODO: { formula: "'ver'" } });
    expect(e.pagina.variables.MODO).toMatchObject({ entrada: false });
    expect(senalesDe(c.paginas.find((p) => p.id === "articulos")!, "sv", c.paginas).map((s) => s.senal.id)).toContain("alRevisar");
  });
  it("fuera de una ficha: su propia ficha con la clave del uso", () => {
    const c = cargar([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "datosArticulo", clave: "param.clave", entradas: { MODO: "'x'" } } }])]).cargada!;
    const e = expandirPagina(c.paginas[0]!, formulariosDe(c.paginas));
    expect(e.problemas).toEqual([]);
    expect(e.pagina.raiz.hijos![0]!.hijos![0]).toMatchObject({ id: "svFicha", tipo: "formulario", props: { fuente: "datosArticuloRegistro" } });
    expect(e.pagina.fuentes.datosArticuloRegistro).toMatchObject({ tipo: "registro", tabla: "ART_M", clave: "param.clave" });
  });
  it("reglas: clave que falta, entrada obligatoria, entrada que no existe, dos veces, nombres repetidos, ficha de otra tabla", () => {
    expect(errores([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "datosArticulo" } }])])).toEqual(
      expect.arrayContaining([expect.stringMatching(/sv: Falta la entrada obligatoria MODO/), expect.stringMatching(/sv: El formulario datosArticulo es de ART_M: fuera de una ficha/)]),
    );
    expect(errores([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "masCaros", entradas: { OTRA: "1" } } }])])).toEqual([expect.stringMatching(/OTRA no es una entrada del formulario masCaros/)]);
    expect(errores([pagina([{ id: "a", tipo: "subvista", props: { formulario: "masCaros" } }, { id: "b", tipo: "subvista", props: { formulario: "masCaros" } }])])).toEqual([expect.stringMatching(/b: El formulario masCaros ya se usa en esta página/)]);
    expect(errores([pagina([{ id: "lRej", tipo: "texto", props: { texto: "x" } }, { id: "sv", tipo: "subvista", props: { formulario: "masCaros" } }])])).toEqual([expect.stringMatching(/nombres repetidos: el componente lRej/)]);
    expect(errores([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "nada" } }])])).toEqual([expect.stringMatching(/El formulario "nada" no existe/)]);
  });
  it("el formulario se valida por sí mismo: campos de su tabla y señales declaradas", () => {
    const malo = { ...datosFormulario, raiz: { id: "fRaiz", tipo: "seccion", hijos: [{ id: "fNombre", tipo: "campo", props: { campo: "NOPE" } }] }, manejadores: { REVISAR: { instrucciones: [{ cmd: "emitirSenal", senal: "otra" }] } } };
    const e = errores([pagina([])], [malo, listaFormulario]);
    expect(e).toEqual(expect.arrayContaining([expect.stringMatching(/^formularios\/datosArticulo\.json › .*fNombre.*NOPE/), expect.stringMatching(/no declara la señal "otra"/)]));
    expect(errores([pagina([], { manejadores: { X: { instrucciones: [{ cmd: "emitirSenal", senal: "a" }] } } })])).toEqual(expect.arrayContaining([expect.stringMatching(/solo se usa en un formulario reutilizable/)]));
  });
  it("una conexión de la página a la señal propia del formulario es válida", () => {
    const p = pagina([{ id: "sv", tipo: "subvista", props: { formulario: "masCaros" } }], { manejadores: { AVISO: { instrucciones: [{ cmd: "notificar", texto: "'x'", tipo: "info" }] } }, conexiones: [{ control: "sv", senal: "alPulsar", manejador: "AVISO" }] });
    expect(errores([p])).toEqual([expect.stringMatching(/"sv" no tiene la señal "alPulsar"/)]);
    const f2 = { ...listaFormulario, senales: [{ id: "alElegir", nombre: "Al elegir" }] };
    expect(errores([{ ...p, conexiones: [{ control: "sv", senal: "alElegir", manejador: "AVISO" }] }], [datosFormulario, f2])).toEqual([]);
  });
});

describe("formularios: desvincular e ids reservados", () => {
  it("desvincular copia el formulario en la página y queda válida", () => {
    const c = cargar([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "masCaros", entradas: { MINIMO: "25" } } }])]).cargada!;
    const r = operacionesDesvincular(c.paginas, "articulos", "sv");
    if ("error" in r) throw new Error(r.error);
    const { app } = aplicarOperaciones(c, r.ops);
    const p = app.paginas.find((x) => x.id === "articulos")!;
    expect(p.raiz.hijos![0]).toMatchObject({ id: "lRaiz" }); // la subvista deja su sitio al contenido
    expect(p.fuentes.caros).toBeTruthy();
    expect(p.variables.MINIMO).toMatchObject({ entrada: true, inicial: "25" });
    expect(validarApp(app, esquema()).filter((x) => x.nivel === "error")).toEqual([]);
  });
  it("no desvincula si la página usa sus señales propias", () => {
    const f2 = { ...listaFormulario, senales: [{ id: "alElegir", nombre: "Al elegir" }] };
    const c = cargar([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "masCaros" } }], { manejadores: { A: { instrucciones: [] } }, conexiones: [{ control: "sv", senal: "alElegir", manejador: "A" }] })], [datosFormulario, f2]).cargada!;
    expect(operacionesDesvincular(c.paginas, "articulos", "sv")).toMatchObject({ error: expect.stringMatching(/señales propias/) });
  });
  it("ids reservados: los del formulario que usa la página y los de las páginas que usan el formulario", () => {
    const c = cargar([pagina([{ id: "sv", tipo: "subvista", props: { formulario: "masCaros" } }])]).cargada!;
    expect(idsReservados(c.paginas, "articulos")).toContain("lRej");
    expect(idsReservados(c.paginas, "masCaros")).toContain("sv");
    expect(idsReservados(c.paginas, "datosArticulo").has("sv")).toBe(false);
  });
});

describe("pila y acordeón: qué está abierto y qué datos hacen falta", () => {
  const pg = {
    id: "x",
    ruta: "/x",
    fuentes: { a: { tipo: "lista", tabla: "ART_M" }, b: { tipo: "lista", tabla: "ART_M" }, c: { tipo: "lista", tabla: "ART_M" } },
    variables: {},
    manejadores: {},
    conexiones: [],
    raiz: {
      id: "r",
      tipo: "seccion",
      hijos: [
        { id: "pila", tipo: "pila", props: { mostrarSegun: "param.tipo" }, hijos: [{ id: "eA", tipo: "elementoPila", props: { valor: "'a'" }, hijos: [{ id: "ra", tipo: "rejilla", props: { fuente: "a" } }] }, { id: "eB", tipo: "elementoPila", props: { valor: "'b'", porDefecto: true }, hijos: [{ id: "rb", tipo: "rejilla", props: { fuente: "b" } }] }] },
        { id: "ac", tipo: "acordeon", hijos: [{ id: "s1", tipo: "seccionAcordeon", props: { titulo: "1", abierta: true } }, { id: "s2", tipo: "seccionAcordeon", props: { titulo: "2", contador: "fuentes.c.total" }, hijos: [{ id: "rc", tipo: "rejilla", props: { fuente: "c" } }] }] },
      ],
    },
  } as unknown as Pagina;
  const evaluar = (q: Record<string, string>) => (f: string) => (f === "param.tipo" ? (q.tipo ?? null) : f.replace(/'/g, ""));
  it("pila según una fórmula decidible antes de pedir datos: solo los del elemento visible", () => {
    const act = pestanasActivas(pg, {}, null, undefined, { evaluar: evaluar({ tipo: "a" }) });
    expect(act.get("pila")).toBe("eA");
    const d = fuentesDiferidas(pg, {}, null, act);
    expect([...d.omitir]).toContain("b");
    expect(hijoAbierto(act, pg.raiz.hijos![0]!, "eB")).toBe(false);
    expect(pestanasActivas(pg, {}, null, undefined, { evaluar: evaluar({ tipo: "zz" }) }).get("pila")).toBe("eB"); // por defecto
  });
  it("acordeón: abiertas por defecto, por URL o recordadas; la cerrada solo pide el total del contador", () => {
    const act = pestanasActivas(pg, {}, null);
    expect(act.get("ac")).toBe("s1");
    const d = fuentesDiferidas(pg, {}, null, act);
    expect([...d.soloTotal]).toContain("c");
    expect(pestanasActivas(pg, { "ac.t": "s1,s2" }, null).get("ac")).toBe("s1,s2");
    expect(pestanasActivas(pg, { "ac.t": "-" }, null).get("ac")).toBe("");
    expect(pestanasActivas(pg, {}, null, undefined, { recordado: () => ["s2"] }).get("ac")).toBe("s2");
    expect(pestanasActivas(pg, {}, null, undefined, { todoAbierto: true }).get("ac")).toBe("s1,s2");
  });
});
