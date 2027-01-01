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
  estadoTareas,
  impactoComoTexto,
  impactoDeCambios,
  tareasComoTexto,
  validarApp,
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
    expect(errores(r).filter((e) => e.includes("ART_RECALCULAR"))).toEqual([]);
    expect(r.tareasVelneo.map((t) => t.titulo)).toEqual(["Crear el proceso ART_RECALCULAR", "Dar permisos al rol «Administración» en vAdmin", "Actualizar el esquema en Velella"]);
    expect(r.tareasVelneo[0]!.pasos.join("\n")).toMatch(/Para qué: Recalcular precios[\s\S]*de entrada: TXT \(texto\)[\s\S]*Cargar lista \( ART_M \)[\s\S]*Acceso web/);
    expect(r.tareasVelneo[1]!.pasos).toContain("Permitir ejecutar el proceso ART_RECALCULAR");
    expect(tareasComoTexto(r.tareasVelneo)).toMatch(/^1\. Crear el proceso ART_RECALCULAR\n {3}- En vDevelop/);
  });

  it("permisos que le faltan a un rol: tarea en vAdmin (no error de la IA); campo declarado: tarea; sin declarar: error", () => {
    const e = esquema();
    e.procesos.push({ id: "ART_PESAR", variables: [] }); // existe, pero el perfil del rol no lo permite
    const p = structuredClone(paginaNueva) as Record<string, any>;
    p.contenido[0].props.columnas = ["NAME", "PESO"];
    p.contenido[1].eventos.alPulsar.instrucciones[0] = { cmd: "ejecutarProceso", proceso: "ART_PESAR" };
    const r = compilarEsbozo(app(), e, { resumen: "x", paginas: [p], cambiosVelneo: [{ tipo: "campo", tabla: "ART_M", id: "PESO", descripcion: "Peso en kg, numérico con 3 decimales" }] });
    expect(errores(r)).toEqual([]);
    expect(r.tareasVelneo.map((t) => t.tipo)).toEqual(["campo", "permiso", "otro"]);
    expect(r.tareasVelneo[0]!.titulo).toBe("Crear el campo ART_M.PESO");
    expect(r.tareasVelneo[1]!.pasos).toContain("Permitir ejecutar el proceso ART_PESAR");
    const sin = compilarEsbozo(app(), esquema(), { resumen: "x", paginas: [p] });
    expect(errores(sin).join()).toMatch(/PESO/);
    expect(sin.tareasVelneo).toEqual([]);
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
    expect(HERRAMIENTAS_IA.map((h) => h.nombre)).toEqual(["ver_tablas", "ver_procesos", "ver_pagina", "ver_relaciones", "ver_dominio", "proponer_plan", "corregir", "proponer"]);
    expect(bloques[1]!.texto).toMatch(/- articulos: tablas ART_M; .*abre ficha_articulo/);
    expect(ejecutarHerramientaConsulta("ver_relaciones", { objeto: "ART_M" }, a, esquema())).toBe("Tabla ART_M: lo usan articulos, ficha_articulo.");
    expect(ejecutarHerramientaConsulta("ver_relaciones", { objeto: "ficha_articulo" }, a, esquema())).toMatch(/^Página ficha_articulo \(\/articulo\/:clave\?\): la abren articulos/);
    expect(ejecutarHerramientaConsulta("ver_tablas", { tablas: ["ART_M", "NOPE"] }, a, esquema())).toMatch(/ART_M «[^»]+»[\s\S]*campos: .*NAME:texto[\s\S]*NOPE: no existe/);
    expect(ejecutarHerramientaConsulta("ver_procesos", { ids: ["FWK_PRUEBA"] }, a, esquema())).toMatch(/FWK_PRUEBA \(proceso\): variables .*TXT/);
  });
});

describe("estado de las tareas en Velneo", () => {
  it("tras actualizar el esquema: lo creado y los permisos dados salen hechos", () => {
    const p = structuredClone(paginaNueva) as Record<string, any>;
    p.contenido[1].eventos.alPulsar.instrucciones[0].proceso = "ART_RECALCULAR";
    const declarado = { procesos: [{ id: "ART_RECALCULAR", objetivo: "x", entradas: [], salidas: [], pasos: [] }], cambios: [{ tipo: "campo" as const, tabla: "ART_M", id: "PESO", descripcion: "peso" }, { tipo: "otro" as const, id: "Revisar trigger", descripcion: "x" }] };
    const r = compilarEsbozo(app(), esquema(), { resumen: "x", paginas: [p], procesosNecesarios: declarado.procesos, cambiosVelneo: declarado.cambios });
    const antes = estadoTareas(r.tareasVelneo, r.app.app, esquema(), validarApp(r.app, esquema()), declarado);
    expect(Object.fromEntries(antes)).toEqual({ "proceso:ART_RECALCULAR": "pendiente", "campo:ART_M.PESO": "pendiente", "otro:Revisar trigger": "aMano", "permiso:admin": "pendiente", esquema: "pendiente" });
    // Ya creado en Velneo y permitido al rol.
    const e = esquema();
    e.procesos.push({ id: "ART_RECALCULAR", variables: [] });
    e.roles.admin!.procesos.push("ART_RECALCULAR");
    e.tablas[0]!.campos.push({ ...e.tablas[0]!.campos[0]!, id: "PESO", nombre: "Peso" });
    const despues = estadoTareas(r.tareasVelneo, r.app.app, e, validarApp(r.app, e), declarado);
    expect(Object.fromEntries(despues)).toEqual({ "proceso:ART_RECALCULAR": "hecha", "campo:ART_M.PESO": "hecha", "otro:Revisar trigger": "aMano", "permiso:admin": "hecha", esquema: "hecha" });
  });
});

describe("impacto en el resto de la app (la app como un todo)", () => {
  const sin = (p: Record<string, any>, k: string) => {
    const c = structuredClone(p);
    delete c[k];
    return c;
  };
  it("lista nueva: sin menú nadie llega; y debería abrir la ficha que ya existe de su tabla", () => {
    const a = app();
    const r = compilarEsbozo(a, esquema(), { resumen: "x", paginas: [sin(paginaNueva, "navegacion")] });
    const i = impactoDeCambios(a, r.app, { creadas: r.creadas, tocadas: r.tocadas });
    expect(i.map((x) => x.clave)).toEqual(["huerfana:caros", "enlazar:caros->ficha_articulo"]);
    expect(i[1]!.sugerencia).toBe("En la página caros, que la fila de la rejilla abra la página ficha_articulo con clave = #ID");
    expect(impactoComoTexto(i)).toMatch(/^- \[conviene\] Nadie llega a «Artículos caros»/);
    // Con la acción de fila que abre la ficha («abrir.alPulsar») y en el menú: nada más que tocar.
    const conectada = structuredClone(paginaNueva) as Record<string, any>;
    conectada.contenido[0].props.accionesFila = [{ id: "abrir", texto: "Abrir" }];
    conectada.contenido[0].eventos = { "abrir.alPulsar": { instrucciones: [{ cmd: "navegar", pagina: "ficha_articulo", parametros: { clave: "#ID" } }] } };
    const r2 = compilarEsbozo(a, esquema(), { resumen: "x", paginas: [conectada] });
    expect(errores(r2)).toEqual([]);
    expect(r2.app.paginas.find((x) => x.id === "caros")!.conexiones).toContainEqual({ control: "rej", subcontrol: "abrir", senal: "alPulsar", manejador: "REJ_ABRIR_AL_PULSAR" });
    expect(impactoDeCambios(a, r2.app, { creadas: r2.creadas, tocadas: r2.tocadas })).toEqual([]);
  });

  it("ficha nueva: las listas de esa tabla que no abren ninguna ficha, a enlazar; campo obligatorio nuevo: rompe las fichas de alta", () => {
    const a = app();
    // Sin la ficha que ya había: la lista de artículos no abre ninguna.
    const base = { ...a, paginas: a.paginas.filter((p) => p.id !== "ficha_articulo") };
    const ficha = { id: "ficha_nueva", ruta: "/ficha-nueva/:clave", titulo: "Artículo", fuentes: { art: { tipo: "registro", tabla: "ART_M", clave: "{param.clave}" } }, contenido: [{ tipo: "texto", props: { texto: "x" } }] };
    const r = compilarEsbozo(base, null, { resumen: "x", paginas: [ficha] });
    expect(errores(r)).toEqual([]);
    const i = impactoDeCambios(base, r.app, { creadas: r.creadas, tocadas: r.tocadas });
    expect(i.find((x) => x.clave === "enlazar:articulos->ficha_nueva")?.paginas).toEqual(["articulos"]);
    const c = impactoDeCambios(a, a, { creadas: [], tocadas: [], declarado: { procesos: [], cambios: [{ tipo: "campo", tabla: "ART_M", id: "PESO", descripcion: "Peso, obligatorio" }] } });
    expect(c).toEqual([expect.objectContaining({ clave: "campo:ART_M.PESO:ficha_articulo", gravedad: "rompe", sugerencia: "Añade el campo PESO a la ficha de la página ficha_articulo" })]);
  });
});
