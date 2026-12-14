import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fuentesDiferidas, fuentesNoCargadas, motivoNoContiene, pestanasActivas, validarApp as validar, validarEstructura, type Pagina } from "../src/index.js";
import { esquema } from "./apoyo.js";

const base = JSON.parse(readFileSync(fileURLToPath(new URL("../../../ejemplos/articulos/app.json", import.meta.url)), "utf8"));
const pagina = (hijos: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    id: "articulos",
    ruta: "/articulos",
    fuentes: {
      lineas: { tipo: "lista", tabla: "ART_M" },
      notas: { tipo: "lista", tabla: "ART_M" },
      fotos: { tipo: "lista", tabla: "ART_M" },
      todo: { tipo: "lista", tabla: "ART_M" },
    },
    conexiones: [],
    manejadores: {},
    raiz: { id: "r", tipo: "seccion", hijos },
    ...extra,
  }) as unknown as Pagina;
const comprobar = (p: Pagina) => {
  const r = validarEstructura(base, [{ fichero: "paginas/articulos.json", datos: p }]);
  return [...r.problemas, ...(r.cargada ? validar(r.cargada, esquema()) : [])];
};
const tabs = (cargaDiferida = true) => ({
  id: "t",
  tipo: "pestanas",
  props: { cargaDiferida },
  hijos: [
    { id: "gen", tipo: "pestana", props: { titulo: "General" }, hijos: [{ id: "g1", tipo: "rejilla", props: { fuente: "todo", columnas: [{ campo: "ID" }] } }] },
    { id: "lin", tipo: "pestana", props: { titulo: "Líneas", contador: "fuentes.lineas.total" }, hijos: [{ id: "g2", tipo: "rejilla", props: { fuente: "lineas", columnas: [{ campo: "ID" }] } }] },
    { id: "not", tipo: "pestana", props: { titulo: "Notas" }, roles: ["admin"], hijos: [{ id: "g3", tipo: "rejilla", props: { fuente: "notas", columnas: [{ campo: "ID" }] } }] },
  ],
});

describe("pestañas: quién va dentro de quién", () => {
  it("dentro de unas pestañas solo pestañas; una pestaña solo dentro de unas pestañas", () => {
    expect(motivoNoContiene("pestanas", "pestana")).toBeNull();
    expect(motivoNoContiene("pestanas", "boton")).toMatch(/solo va: Pestaña/);
    expect(motivoNoContiene("grupo", "pestana")).toMatch(/solo va dentro de: Pestañas/);
    const m = comprobar(pagina([{ id: "t", tipo: "pestanas", hijos: [{ id: "b", tipo: "boton", props: { texto: "x" } }] }, { id: "p", tipo: "pestana", props: { titulo: "Suelta" } }])).map((x) => x.mensaje);
    expect(m).toEqual(expect.arrayContaining([expect.stringMatching(/Dentro de «Pestañas» solo va/), expect.stringMatching(/«Pestaña» solo va dentro de/)]));
  });
  it("«Abrir pestaña» comprueba que la pestaña es de esas pestañas", () => {
    const p = pagina([tabs(), { id: "b", tipo: "boton", props: { texto: "x" } }], {
      manejadores: { M: { instrucciones: [{ cmd: "abrirPestana", control: "t", pestana: "lin" }, { cmd: "abrirPestana", control: "b", pestana: "lin" }, { cmd: "abrirPestana", control: "t", pestana: "g1" }] } },
      conexiones: [{ control: "b", senal: "alPulsar", manejador: "M" }],
    });
    const m = comprobar(p).filter((x) => x.nivel === "error").map((x) => x.mensaje);
    expect(m).toEqual(expect.arrayContaining(["b no son unas pestañas", "g1 no es una pestaña de t"]));
    expect(m.filter((x) => /pestaña/.test(x))).toHaveLength(2);
  });
});

describe("pestañas: pestaña abierta y datos", () => {
  it("la abierta sale de la URL; si no vale (o el rol no la ve), la primera visible", () => {
    const p = pagina([tabs()]);
    expect(pestanasActivas(p, {}, "admin").get("t")).toBe("gen");
    expect(pestanasActivas(p, { "t.t": "not" }, "admin").get("t")).toBe("not");
    expect(pestanasActivas(p, { "t.t": "not" }, "otro").get("t")).toBe("gen");
    expect(pestanasActivas(p, { "t.t": "nada" }, "admin").get("t")).toBe("gen");
  });
  it("carga diferida: lo de las cerradas no se pide; del contador, solo el total", () => {
    const p = pagina([tabs()]);
    const d = fuentesDiferidas(p, {}, "admin");
    expect([...d.omitir].sort()).toEqual(["notas"]);
    expect([...d.soloTotal]).toEqual(["lineas"]);
    const d2 = fuentesDiferidas(p, { "t.t": "lin" }, "admin");
    expect([...d2.omitir].sort()).toEqual(["notas", "todo"]);
    expect(d2.soloTotal.size).toBe(0);
    expect(fuentesNoCargadas(p, {}, "admin")).toEqual(d.omitir);
  });
  it("sin carga diferida se pide todo; lo que usa otra parte de la página, también", () => {
    expect(fuentesDiferidas(pagina([tabs(false)]), {}, "admin").omitir.size).toBe(0);
    const fuera = pagina([tabs(), { id: "a", tipo: "aviso", props: { textoDatos: "'Notas: ' + fuentes.notas.total" } }]);
    const d = fuentesDiferidas(fuera, {}, "admin");
    expect(d.omitir.has("notas")).toBe(false);
    expect(d.soloTotal.has("notas")).toBe(true);
    const manejador = pagina([tabs()], { manejadores: { M: { instrucciones: [{ cmd: "set", variable: "X", valor: "fuentes.notas.ID" }] } } });
    expect(fuentesDiferidas(manejador, {}, "admin").omitir.has("notas")).toBe(false);
  });
  it("dentro de una ficha no hay carga diferida: es el mismo registro", () => {
    const p = pagina([{ id: "f", tipo: "formulario", props: { fuente: "reg" }, hijos: [tabs()] }], {
      fuentes: { reg: { tipo: "registro", tabla: "ART_M", clave: "1", campoClave: "ID" }, lineas: { tipo: "lista", tabla: "ART_M" }, notas: { tipo: "lista", tabla: "ART_M" }, todo: { tipo: "lista", tabla: "ART_M" } },
    });
    const d = fuentesDiferidas(p, {}, "admin");
    expect(d.omitir.size + d.soloTotal.size).toBe(0);
  });
});

describe("pestañas: fichas del mismo registro", () => {
  it("dos fichas de la misma fuente en pestañas distintas: aviso (cada una guarda lo suyo)", () => {
    const ficha = (id: string) => ({ id, tipo: "formulario", props: { fuente: "reg" }, hijos: [{ id: `c_${id}`, tipo: "campo", props: { campo: "NAME" } }] });
    const p = pagina(
      [{ id: "t", tipo: "pestanas", hijos: [{ id: "a", tipo: "pestana", props: { titulo: "A" }, hijos: [ficha("fa")] }, { id: "b", tipo: "pestana", props: { titulo: "B" }, hijos: [ficha("fb")] }] }],
      { fuentes: { reg: { tipo: "registro", tabla: "ART_M", clave: "1", campoClave: "ID" } } },
    );
    const m = comprobar(p).filter((x) => x.nivel === "aviso").map((x) => x.mensaje);
    expect(m.some((x) => /mismo registro pero cada una guarda lo suyo/.test(x))).toBe(true);
  });
});
