import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { expandirListas, fuenteDeCarga, Lista, validarApp, validarEstructura, type Pagina } from "../src/index.js";

const campo = (id: string, tipo = "texto", extra: object = {}) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null, ...extra });
const E = {
  tablas: [
    { id: "ENT_G", nombre: "Entregas", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("FCH", "fecha"), campo("EMP", "numero", { enlace: { tipo: "maestro", tabla: "EMP_M" } }), campo("FIR", "booleano"), campo("OBS")], indices: [{ id: "ID", tipo: "clave_unica", partes: ["ID"] }, { id: "FCH", tipo: "acepta_repetidas", partes: ["FCH"] }] },
    { id: "EMP_M", nombre: "Empleados", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("NAME")], indices: [] },
  ],
  tablasEstaticas: [],
  procesos: [],
  busquedas: [{ id: "ENT_PDT", nombre: "Pendientes", variables: [] }],
  roles: { admin: { etag: "", tablas: { ENT_G: ["GET"], EMP_M: ["GET"] }, procesos: [], busquedas: ["ENT_PDT"] } },
} as unknown as EsquemaLock;

const LISTA = {
  nombre: "Entregas",
  tabla: "ENT_G",
  entradas: { EMPLEADO: { tipo: "numero" } },
  columnas: ["ID", "FCH", { campo: "EMP.NAME", titulo: "Empleado" }, "FIR"],
  carga: { modo: "filtro", filtros: [{ campo: "FCH", op: "gte", valor: "addDays(currentDate(), -30)" }, { campo: "EMP", op: "eq", valor: "entradas.EMPLEADO" }], orden: ["-FCH"], explicacion: "Últimos 30 días" },
  buscar: ["OBS"],
  filtros: ["FCH", "FIR"],
  vistas: [
    { id: "pendientes", nombre: "Pendientes de firma", carga: { modo: "filtro", filtros: [{ campo: "FIR", op: "eq", valor: false }], orden: ["FCH"] } },
    { id: "todas", nombre: "Todas", carga: { modo: "buscarPrimero" } },
  ],
  fila: { abrir: "ficha" },
};

const pagina = (raiz: object, extra: object = {}) => ({ id: "entregas", ruta: "/entregas", titulo: "Entregas", fuentes: {}, raiz, ...extra }) as unknown as Pagina;
const app = (listas: object, paginas: object[]) =>
  validarEstructura({ modelo: "0.5", id: "x", version: "1.0.0", nombre: "x", inicio: "entregas", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], listas }, paginas.map((p, i) => ({ fichero: `paginas/p${i}.json`, datos: p })));

describe("listas reutilizables", () => {
  it("un nodo lista se expande en una rejilla con sus fuentes, vistas, entradas y «Abrir»", () => {
    const { pagina: e, problemas } = expandirListas(pagina({ id: "raiz", tipo: "seccion", hijos: [{ id: "ents", tipo: "lista", props: { lista: "entregas", entradas: { EMPLEADO: "#ID" } } }] }), { entregas: LISTA });
    expect(problemas).toEqual([]);
    const r = e.raiz.hijos![0]!;
    expect(r).toMatchObject({ id: "ents", tipo: "rejilla", props: { fuente: "ents", mostrando: "Últimos 30 días", busquedaRapida: ["OBS"], filtrosUsuario: ["FCH", "FIR"], accionesFila: [{ id: "abrir", texto: "Abrir" }] } });
    expect((r.props!.vistas as { fuente: string }[]).map((v) => v.fuente)).toEqual(["ents_pendientes", "ents_todas"]);
    expect(e.fuentes.ents).toMatchObject({ tipo: "lista", tabla: "ENT_G", orden: ["-FCH"], filtros: [{ campo: "FCH" }, { campo: "EMP", valor: "(#ID)" }] });
    expect(e.fuentes.ents_todas).toMatchObject({ esperarBusqueda: true });
    expect(e.manejadores!.ENTS_ABRIR!.instrucciones[0]).toMatchObject({ cmd: "navegar", pagina: "ficha", parametros: { clave: "#ID" } });
    expect(e.conexiones!.map((c) => c.senal)).toEqual(["alPulsar", "alDobleClic"]);
  });

  it("la misma lista dos veces en una página, con la vista inicial cambiada; entradas que faltan o sobran", () => {
    const { pagina: e, problemas } = expandirListas(
      pagina({ id: "raiz", tipo: "seccion", hijos: [{ id: "a", tipo: "lista", props: { lista: "entregas" } }, { id: "b", tipo: "lista", props: { lista: "entregas", vista: "pendientes", titulo: "Por firmar", entradas: { OTRA: "1" } } }] }),
      { entregas: { ...LISTA, entradas: { EMPLEADO: { tipo: "numero", obligatoria: true } } } },
    );
    expect(Object.keys(e.fuentes).sort()).toEqual(["a", "a_pendientes", "a_todas", "b", "b_principal", "b_todas"]);
    expect(e.fuentes.b).toMatchObject({ filtros: [{ campo: "FIR" }] });
    expect(e.raiz.hijos![1]).toMatchObject({ id: "b_caja", tipo: "seccion", props: { titulo: "Por firmar" } });
    expect(problemas.map((p) => p.mensaje)).toEqual(["Falta la entrada EMPLEADO de la lista «Entregas»", "Falta la entrada EMPLEADO de la lista «Entregas»", "La lista «Entregas» no tiene la entrada OTRA"]);
    // Entrada sin valor: el filtro queda vacío y no filtra.
    expect(e.fuentes.a).toMatchObject({ filtros: [{ campo: "FCH" }, { campo: "EMP", valor: "''" }] });
  });

  it("cargas: búsqueda, índice sin kit y todo", () => {
    const l = Lista.parse(LISTA);
    expect(fuenteDeCarga(l, { modo: "busqueda", busqueda: "ENT_PDT", variables: { EMP: "entradas.EMPLEADO" }, buscarAlAbrir: true }, { EMPLEADO: 3 })).toMatchObject({ tipo: "busqueda", busqueda: "ENT_PDT", variables: { EMP: "3" } });
    expect(fuenteDeCarga(l, { modo: "indice", indice: "FCH", campos: ["FCH"], desde: "currentDate()", invertir: true }, {})).toMatchObject({ orden: ["-FCH"], filtros: [{ campo: "FCH", op: "gte", valor: "currentDate()" }] });
    expect(fuenteDeCarga(l, { modo: "todo", orden: ["NAME"] }, {})).toMatchObject({ filtros: [], orden: ["NAME"] });
  });

  it("la app con una lista valida, y el validador comprueba la definición", () => {
    const ficha = { id: "ficha", ruta: "/ficha/:clave?", titulo: "Ficha", fuentes: {}, raiz: { id: "t", tipo: "texto", props: { texto: "x" } } };
    const r = app({ entregas: LISTA }, [pagina({ id: "raiz", tipo: "seccion", hijos: [{ id: "ents", tipo: "lista", props: { lista: "entregas" } }] }), ficha]);
    expect(r.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    expect(validarApp(r.cargada!, E).filter((p) => p.nivel === "error")).toEqual([]);

    const mala = { ...LISTA, columnas: ["NOPE", "FIR.NAME"], buscar: [], filtros: [], fila: { abrir: "nada" }, carga: { modo: "buscarPrimero" }, vistas: [], medida: undefined };
    const r2 = app({ entregas: mala, grande: { ...LISTA, carga: { modo: "todo" }, medida: { registros: 9000, ms: 800, fecha: "x" } } }, [pagina({ id: "t", tipo: "texto", props: { texto: "x" } }), ficha]);
    const m = validarApp(r2.cargada!, E).map((p) => `${p.nivel}: ${p.mensaje}`);
    expect(m).toEqual(
      expect.arrayContaining([
        "error: ENT_G.NOPE no existe",
        "error: ENT_G.FIR.NAME no existe (o no es un puntero a otra tabla)",
        "error: La página nada (al abrir una fila) no existe",
        "error: «Buscar primero» sin búsqueda ni filtros: el usuario no tendría cómo ver nada",
        expect.stringContaining("aviso: Abre con todos los registros y hay 9000"),
      ]),
    );
  });
});

describe("convertir una rejilla en lista reutilizable", () => {
  it("pasa columnas, carga, búsqueda, filtros, vistas y la ficha que abre; quita lo que la lista pone sola", async () => {
    const { convertirEnLista, aplicarOperaciones } = await import("../src/index.js");
    const ficha = { id: "ficha", ruta: "/ficha/:clave?", titulo: "Entrega", raiz: { id: "raiz", tipo: "seccion" } };
    const p = {
      id: "entregas",
      ruta: "/entregas",
      titulo: "Entregas",
      fuentes: {
        ents: { tipo: "lista", tabla: "ENT_G", filtros: [{ campo: "FCH", op: "gte", valor: "addDays(currentDate(), -30)" }], orden: ["-FCH"] },
        pend: { tipo: "lista", tabla: "ENT_G", filtros: [{ campo: "FIR", op: "eq", valor: false }] },
      },
      raiz: {
        id: "raiz",
        tipo: "seccion",
        hijos: [{ id: "rej", tipo: "rejilla", props: { fuente: "ents", columnas: ["ID", "FCH"], busquedaRapida: ["OBS"], filtrosUsuario: ["FIR"], vistas: [{ id: "pend", texto: "Pendientes", fuente: "pend" }], accionesFila: [{ id: "editar", texto: "Editar" }] } }],
      },
      manejadores: { EDITAR: { lenguaje: "velneo", instrucciones: [{ cmd: "navegar", pagina: "ficha", parametros: { clave: "#ID" } }] } },
      conexiones: [{ control: "rej", senal: "alPulsar", subcontrol: "editar", manejador: "EDITAR" }],
    };
    const r0 = app({}, [p, ficha]);
    expect(r0.cargada).not.toBeNull();
    const pg = r0.cargada!.paginas.find((x) => x.id === "entregas")!;
    const r = convertirEnLista(pg, "rej", [], "Entregas");
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.lista.carga).toMatchObject({ modo: "filtro", orden: ["-FCH"] });
    expect(r.lista.vistas).toMatchObject([{ id: "pend", nombre: "Pendientes", carga: { modo: "filtro" } }]);
    expect(r.lista.fila.abrir).toBe("ficha");
    expect(r.lista.buscar).toEqual(["OBS"]);
    const tras = aplicarOperaciones(r0.cargada!, r.operaciones).app;
    const np = tras.paginas.find((x) => x.id === "entregas")!;
    expect(np.fuentes).toEqual({});
    expect(np.conexiones).toEqual([]);
    expect(np.manejadores?.EDITAR).toBeUndefined();
    expect(np.raiz.hijos![0]).toMatchObject({ id: "rej", tipo: "lista", props: { lista: "entregas" } });
    const errores = validarApp(tras, E).filter((x) => x.nivel === "error");
    expect(errores).toEqual([]);
  });
});

describe("la IA crea listas reutilizables", () => {
  it("listasNuevas + una página con un nodo lista: valida sin errores", async () => {
    const { compilarEsbozo } = await import("../src/index.js");
    const base = app({}, [{ id: "ficha", ruta: "/ficha/:clave?", titulo: "Entrega", raiz: { id: "raiz", tipo: "seccion" } }]).cargada!;
    const r = compilarEsbozo(base, E, {
      resumen: "Listado de entregas",
      listasNuevas: { entregas: { ...LISTA, entradas: {}, carga: { modo: "filtro", filtros: [{ campo: "FCH", op: "gte", valor: "addDays(currentDate(), -30)" }], orden: ["-FCH"] } } },
      paginas: [{ id: "entregas", ruta: "/entregas", titulo: "Entregas", raiz: { id: "raiz", tipo: "seccion", hijos: [{ id: "lis", tipo: "lista", props: { lista: "entregas" } }] } }],
    });
    expect(r.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    expect(r.app.app.listas?.entregas?.origen?.tipo).toBe("ia");
    expect(validarApp(r.app, E).filter((p) => p.nivel === "error")).toEqual([]);
  });
});
