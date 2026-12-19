import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  catalogoComandos,
  catalogoComponentes,
  comandosRegistrados,
  compilarEsbozo,
  componentesRegistrados,
  ejecutarHerramientaConsulta,
  HERRAMIENTAS_IA,
  sistemaIA,
  validarEstructura,
  type AppCargada,
} from "../src/index.js";
import { esquema } from "./apoyo.js";

const EJEMPLO = new URL("../../../ejemplos/articulos/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, EJEMPLO), "utf8"));

function app(): AppCargada {
  const paginas = ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) }));
  const r = validarEstructura(leer("app.json"), paginas);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}
const errores = (r: { problemas: { nivel: string; mensaje: string; donde: string }[] }) => r.problemas.filter((p) => p.nivel === "error").map((p) => `${p.donde}: ${p.mensaje}`);

const paginaNueva = {
  id: "caros",
  ruta: "/caros",
  titulo: "Artículos caros",
  carpeta: "Almacén",
  fuentes: { caros: { tipo: "lista", tabla: "ART_M", filtros: [{ campo: "PVP", op: "gte", valor: 50 }], orden: ["-PVP"] } },
  eventos: { alCargar: { instrucciones: [{ cmd: "notificar", texto: "'Cargado'" }] } },
  contenido: [
    { tipo: "rejilla", id: "rej", props: { fuente: "caros", columnas: ["NAME", { campo: "PVP", titulo: "Precio" }] } },
    {
      tipo: "boton",
      props: { texto: "Recalcular" },
      eventos: { alPulsar: { variables: { R: { tipo: "texto" } }, instrucciones: [{ cmd: "ejecutarProceso", proceso: "FWK_PRUEBA", argumentos: { TXT: "'x'" } }] } },
    },
  ],
  navegacion: { menu: { icono: "gem" } },
};

describe("compilar el esbozo de la IA", () => {
  it("página nueva: nodos con id, manejadores y conexiones en línea, menú; sin problemas nuevos", () => {
    const r = compilarEsbozo(app(), esquema(), { resumen: "x", paginas: [paginaNueva] });
    expect(errores(r)).toEqual([]);
    expect(r.creadas).toEqual(["caros"]);
    expect(r.ops.map((o) => o.op)).toEqual(["crearPagina", "cambiarApp"]);
    const p = r.app.paginas.find((x) => x.id === "caros")!;
    expect(p.raiz).toMatchObject({ id: "principal", tipo: "seccion", hijos: [{ id: "rej" }, { id: "boton", tipo: "boton" }] });
    expect(Object.keys(p.manejadores).sort()).toEqual(["BOTON_AL_PULSAR", "PAGINA_AL_CARGAR"]);
    expect(p.conexiones).toEqual(
      expect.arrayContaining([
        { control: "boton", senal: "alPulsar", manejador: "BOTON_AL_PULSAR" },
        { control: "", senal: "alCargar", manejador: "PAGINA_AL_CARGAR" },
      ]),
    );
    expect(r.app.app.navegacion!.menu.at(-1)).toMatchObject({ pagina: "caros", grupo: "Almacén", icono: "gem", texto: "Artículos caros" });
  });

  it("lo que no vale vuelve como problema para que la IA lo corrija (componente, campo, formato)", () => {
    const malo = structuredClone(paginaNueva) as Record<string, any>;
    malo.contenido[0].props.columnas = ["NO_EXISTE"];
    malo.contenido.push({ tipo: "inventado" });
    const r = compilarEsbozo(app(), esquema(), { resumen: "x", paginas: [malo] });
    const e = errores(r).join("\n");
    expect(e).toMatch(/NO_EXISTE/);
    expect(e).toMatch(/inventado/);
    expect(errores(compilarEsbozo(app(), esquema(), { paginas: [] })).join()).toMatch(/resumen/);
    expect(errores(compilarEsbozo(app(), esquema(), { resumen: "x", paginas: [{ ...paginaNueva, ruta: "/articulos" }] })).join()).toMatch(/ya la usa/);
  });

  it("retoques: insertar con evento, cambiar props, mover y borrar en una página que ya existe", () => {
    const r = compilarEsbozo(app(), esquema(), {
      resumen: "x",
      retoques: [
        { tipo: "insertar", pagina: "articulos", dentroDe: "principal", posicion: 0, nodo: { tipo: "boton", id: "imprimir", props: { texto: "Imprimir" }, eventos: { alPulsar: { instrucciones: [{ cmd: "mensaje", texto: "'hola'" }] } } } },
        { tipo: "cambiar", pagina: "articulos", nodo: "intro", props: { texto: "Nuevo texto" }, comunes: { visibleSi: "1 = 1" } },
        { tipo: "mover", pagina: "articulos", nodo: "verSeleccion", dentroDe: "principal", posicion: 0 },
        { tipo: "borrar", pagina: "articulos", nodo: "nuevo" },
      ],
    });
    expect(errores(r)).toEqual([]);
    expect(r.tocadas).toEqual(["articulos"]);
    const p = r.app.paginas.find((x) => x.id === "articulos")!;
    expect(p.raiz.hijos!.map((h) => h.id).slice(0, 3)).toEqual(["verSeleccion", "imprimir", "intro"]);
    expect(p.raiz.hijos!.find((h) => h.id === "intro")).toMatchObject({ props: { texto: "Nuevo texto" }, visibleSi: "1 = 1" });
    expect(p.conexiones).toContainEqual({ control: "imprimir", senal: "alPulsar", manejador: "IMPRIMIR_AL_PULSAR" });
    expect(p.conexiones.some((c) => c.control === "nuevo")).toBe(false);
  });

  it("retoque sobre algo que no existe: problema, y lo demás sigue", () => {
    const r = compilarEsbozo(app(), esquema(), {
      resumen: "x",
      retoques: [
        { tipo: "borrar", pagina: "nada", nodo: "x" },
        { tipo: "cambiar", pagina: "articulos", nodo: "fantasma", props: { a: 1 } },
        { tipo: "pagina", pagina: "articulos", titulo: "Catálogo" },
      ],
    });
    expect(errores(r)).toHaveLength(2);
    expect(r.app.paginas.find((x) => x.id === "articulos")!.titulo).toBe("Catálogo");
  });

  it("procesos que faltan en Velneo: se apartan como pendientes, no bloquean", () => {
    const p = structuredClone(paginaNueva) as Record<string, any>;
    p.contenido[1].eventos.alPulsar.instrucciones[0].proceso = "ART_RECALCULAR";
    const r = compilarEsbozo(app(), esquema(), {
      resumen: "x",
      paginas: [p],
      procesosNecesarios: [{ id: "ART_RECALCULAR", objetivo: "Recalcular precios", entradas: [{ nombre: "TXT", tipo: "texto" }], pasos: ["Cargar lista ( ART_M )"] }],
    });
    expect(r.pendientesVelneo.length).toBeGreaterThan(0);
    expect(errores(r).filter((e) => e.includes("ART_RECALCULAR"))).toEqual([]);
  });
});

describe("lo que se le enseña a la IA (solo estructura)", () => {
  it("el catálogo sale de las declaraciones: todos los componentes y comandos", () => {
    const c = catalogoComponentes();
    for (const d of componentesRegistrados()) expect(c).toContain(`## ${d.tipo} — `);
    const k = catalogoComandos();
    for (const d of comandosRegistrados()) expect(k).toContain(`- ${d.id}`);
  });

  it("sistema: reglas, catálogo, app y esquema; la página abierta si la hay; herramientas de consulta", () => {
    const a = app();
    const bloques = sistemaIA(a, esquema(), "articulos");
    expect(bloques[0]!.cachear).toBe(true);
    expect(bloques[0]!.texto).toContain("# COMANDOS");
    expect(bloques[1]!.texto).toContain("ART_M");
    expect(bloques[1]!.texto).toContain("PÁGINA ABIERTA EN EL EDITOR: articulos");
    expect(HERRAMIENTAS_IA.map((h) => h.nombre)).toEqual(["ver_tablas", "ver_procesos", "ver_pagina", "proponer"]);
    expect(ejecutarHerramientaConsulta("ver_tablas", { tablas: ["ART_M", "NOPE"] }, a, esquema())).toMatch(/ART_M «[^»]+»[\s\S]*campos: .*NAME:texto[\s\S]*NOPE: no existe/);
    expect(ejecutarHerramientaConsulta("ver_procesos", { ids: ["FWK_PRUEBA"] }, a, esquema())).toMatch(/FWK_PRUEBA \(proceso\): variables .*TXT/);
  });
});
