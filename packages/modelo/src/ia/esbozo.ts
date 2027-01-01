/**
 * El esbozo que escribe la IA (GENERADOR-IA.md §3) y su compilación a OPERACIONES normales. El esbozo es compacto
 * (ids opcionales, eventos en línea, navegación en una línea); el compilador lo convierte en definición corriente
 * y el validador juzga el resultado. Nada de lo que la IA escriba se aplica sin pasar por aquí.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { z } from "zod";
import { ComandoPropio, ComponentePropio, Contexto, Fuente, Lista, ReglaLogica } from "../esquemas.js";
import { Manejador, VariablePagina, type Conexion } from "../eventos/tipos.js";
import { Nodo, Pagina } from "../esquemas.js";
import { navegacionPropuesta, ponerEnMenu } from "../navegacion.js";
import { aplicarOperaciones, idLibre, type Operacion } from "../operaciones.js";
import { validarApp, type AppCargada, type Problema } from "../validar.js";
import { tareasVelneo, type TareaVelneo } from "./tareas-velneo.js";
import { Documentos } from "../documentos.js";

// ---------------------------------------------------------------- formato

const idNodo = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/, "id: empieza por minúscula; letras, cifras y _");
const idMay = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "en MAYÚSCULAS (letras, cifras y _)");

export const EventoEsbozo = z.union([
  idMay,
  z.object({
    manejador: idMay.optional(),
    nombre: z.string().optional(),
    variables: z.record(z.string(), z.unknown()).optional(),
    instrucciones: z.array(z.record(z.string(), z.unknown())),
  }),
]);
export type EventoEsbozo = z.infer<typeof EventoEsbozo>;

export interface NodoEsbozo {
  id?: string;
  tipo: string;
  props?: Record<string, unknown>;
  hijos?: NodoEsbozo[];
  eventos?: Record<string, EventoEsbozo>;
  [comun: string]: unknown;
}
export const NodoEsbozo: z.ZodType<NodoEsbozo> = z.lazy(() =>
  z
    .object({
      id: idNodo.optional(),
      tipo: z.string().min(1),
      props: z.record(z.string(), z.unknown()).optional(),
      hijos: z.array(NodoEsbozo).optional(),
      eventos: z.record(z.string(), EventoEsbozo).optional(),
    })
    .catchall(z.unknown()),
) as z.ZodType<NodoEsbozo>;

const NavegacionEsbozo = z.object({
  menu: z.union([z.boolean(), z.object({ texto: z.string().optional(), grupo: z.string().optional(), icono: z.string().optional() })]).optional(),
  accionNuevo: z.union([z.boolean(), z.string()]).optional(),
  buscador: z.object({ tabla: z.string(), campo: z.string(), columnas: z.array(z.string()).min(1), parametro: z.string() }).optional(),
});

export const PaginaEsbozo = z.object({
  id: idNodo,
  ruta: z.string(),
  titulo: z.string().optional(),
  carpeta: z.string().optional(),
  roles: z.array(z.string()).optional(),
  fuentes: z.record(z.string(), z.unknown()).optional(),
  variables: z.record(z.string(), z.unknown()).optional(),
  manejadores: z.record(z.string(), z.unknown()).optional(),
  eventos: z.record(z.string(), EventoEsbozo).optional(),
  contenido: z.array(NodoEsbozo).optional(),
  raiz: NodoEsbozo.optional(),
  navegacion: NavegacionEsbozo.optional(),
});
export type PaginaEsbozo = z.infer<typeof PaginaEsbozo>;

export const RetoqueEsbozo = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("insertar"), pagina: z.string(), dentroDe: z.string(), posicion: z.number().int().min(0).optional(), nodo: NodoEsbozo }),
  z.object({ tipo: z.literal("cambiar"), pagina: z.string(), nodo: z.string(), props: z.record(z.string(), z.unknown()).optional(), comunes: z.record(z.string(), z.unknown()).optional() }),
  z.object({ tipo: z.literal("borrar"), pagina: z.string(), nodo: z.string() }),
  z.object({ tipo: z.literal("mover"), pagina: z.string(), nodo: z.string(), dentroDe: z.string(), posicion: z.number().int().min(0).optional() }),
  z.object({ tipo: z.literal("evento"), pagina: z.string(), nodo: z.string(), subcontrol: z.string().optional(), senal: z.string(), evento: EventoEsbozo.nullable() }),
  z.object({ tipo: z.literal("fuente"), pagina: z.string(), id: z.string(), fuente: z.unknown() }),
  z.object({ tipo: z.literal("variable"), pagina: z.string(), id: z.string(), variable: z.unknown() }),
  z.object({ tipo: z.literal("pagina"), pagina: z.string(), titulo: z.string().optional(), ruta: z.string().optional(), roles: z.array(z.string()).nullable().optional(), carpeta: z.string().nullable().optional() }),
  z.object({ tipo: z.literal("navegacion"), pagina: z.string(), navegacion: NavegacionEsbozo }),
  /** Las líneas de un manejador, COMPLETAS como deben quedar (IA en el evento). Las variables se suman a las suyas. */
  z.object({ tipo: z.literal("manejador"), pagina: z.string(), manejador: idMay, variables: z.record(z.string(), z.unknown()).optional(), instrucciones: z.array(z.record(z.string(), z.unknown())) }),
]);
export type RetoqueEsbozo = z.infer<typeof RetoqueEsbozo>;

export const ProcesoNecesario = z.object({
  id: idMay,
  objetivo: z.string(),
  tabla: z.string().optional(),
  entradas: z.array(z.object({ nombre: z.string(), tipo: z.string(), descripcion: z.string().optional() })).default([]),
  salidas: z.array(z.object({ nombre: z.string(), tipo: z.string(), descripcion: z.string().optional() })).default([]),
  pasos: z.array(z.string()).default([]),
  /**
   * El proceso como script JavaScript de Velneo (ES5), listo para pegar en un proceso JavaScript con acceso web.
   * Velella lo entrega como fichero <ID>.js en las tareas de Velneo.
   */
  js: z.string().max(60_000).optional(),
  /** Páginas de la documentación de Velneo en que se apoya. */
  doc: z.array(z.string()).optional(),
});
export type ProcesoNecesario = z.infer<typeof ProcesoNecesario>;

export const CambioVelneo = z.object({
  tipo: z.enum(["campo", "indice", "busqueda", "tabla", "otro"]),
  id: z.string().min(1),
  tabla: z.string().optional(),
  descripcion: z.string(),
  pasos: z.array(z.string()).optional(),
  doc: z.array(z.string()).optional(),
});
export type CambioVelneo = z.infer<typeof CambioVelneo>;

/**
 * Pregunta de la IA al desarrollador: texto libre o con opciones para elegir (botones o casillas en el chat). Siempre
 * se puede contestar escribiendo.
 */
export const PreguntaIA = z.union([
  z.string(),
  z.object({
    pregunta: z.string().min(1),
    opciones: z.array(z.string().min(1).max(120)).max(12).default([]),
    /** Se pueden elegir varias (casillas). */
    varias: z.boolean().default(false),
  }),
]);
export type PreguntaIA = z.infer<typeof PreguntaIA>;
export interface PreguntaConOpciones {
  pregunta: string;
  opciones: string[];
  varias: boolean;
}
/** Normaliza lo que mande la IA (tolerante: lo que no se entienda se descarta). */
export function leerPreguntas(v: unknown, max = 5): PreguntaConOpciones[] {
  if (!Array.isArray(v)) return [];
  return v
    .flatMap((x) => {
      const r = PreguntaIA.safeParse(x);
      if (!r.success) return [];
      return typeof r.data === "string" ? [{ pregunta: r.data, opciones: [], varias: false }] : [r.data];
    })
    .slice(0, max);
}

export const Esbozo = z.object({
  resumen: z.string(),
  paginas: z.array(PaginaEsbozo).default([]),
  retoques: z.array(RetoqueEsbozo).default([]),
  procesosNecesarios: z.array(ProcesoNecesario).default([]),
  cambiosVelneo: z.array(CambioVelneo).default([]),
  /** app.json › documentos (dónde van los ficheros): se MEZCLA con lo que ya tenga la app (destinos y carpetas). */
  documentos: z.record(z.string(), z.unknown()).optional(),
  preguntas: z.array(PreguntaIA).default([]),
  /**
   * Lo que falta en el catálogo, creado para ESTA app (app.json › componentes y comandos). Cada uno con «porQue»:
   * qué componentes o comandos de serie se miraron y por qué no bastan. Se valida como cualquier definición.
   */
  componentesNuevos: z.record(z.string(), z.object({ porQue: z.string().min(1), definicion: z.unknown() })).default({}),
  comandosNuevos: z.record(z.string(), z.object({ porQue: z.string().min(1), definicion: z.unknown() })).default({}),
  /** Listas reutilizables nuevas (LISTAS-OBJETO): id en minúscula → definición de la lista. */
  listasNuevas: z.record(z.string(), z.unknown()).default({}),
  /** Contextos de datos nuevos (CONTEXTOS-DATOS.md): id en minúscula → definición. */
  contextosNuevos: z.record(z.string(), z.unknown()).default({}),
  /** Reglas de lógica de negocio que la IA propone guardar (el desarrollador las acepta con el resto). */
  logicaNueva: z.array(z.unknown()).default([]),
});
export type Esbozo = z.infer<typeof Esbozo>;

// ---------------------------------------------------------------- compilación

export interface ResultadoCompilar {
  ops: Operacion[];
  /** La app con las operaciones aplicadas (para la vista previa y el validador). */
  app: AppCargada;
  /** Problemas NUEVOS (los que la app ya tenía no cuentan). */
  problemas: Problema[];
  /** Páginas creadas y tocadas (para el resumen y la vista previa). */
  creadas: string[];
  tocadas: string[];
  /** Lo que hay que hacer en Velneo para que funcione (lo declarado por la IA + permisos que faltan). No bloquea. */
  tareasVelneo: TareaVelneo[];
}

class ErrorEsbozo extends Error {
  constructor(
    public donde: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

const zodAProblemas = (donde: string, e: z.ZodError): Problema[] => e.issues.map((i) => ({ nivel: "error" as const, donde: [donde, ...i.path.map(String)].join(" › "), mensaje: i.message }));

const mayus = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase()
    .replace(/^[^A-Z]+/, "") || "EVENTO";

function nombreLibre(base: string, usados: Set<string>): string {
  const b = mayus(base).slice(0, 40);
  if (!usados.has(b)) return b;
  for (let i = 2; ; i++) if (!usados.has(`${b}_${i}`)) return `${b}_${i}`;
}

const idsDe = (n: { id: string; hijos?: { id: string; hijos?: unknown[] }[] }, out = new Set<string>()): Set<string> => {
  out.add(n.id);
  for (const h of n.hijos ?? []) idsDe(h as never, out);
  return out;
};

const COMUNES = new Set(["roles", "rolesEdicion", "visibleSi", "activoSi", "soloLecturaSi", "obligatorioSi", "estiloSi", "tamano", "posicion"]);

/** Lo que sale de compilar un trozo con eventos: el nodo y sus manejadores y conexiones. */
interface Trozo {
  nodo: Nodo;
  manejadores: Record<string, Manejador>;
  conexiones: Conexion[];
}

function manejadorDe(ev: EventoEsbozo, base: string, usados: Set<string>, existentes: Record<string, unknown>, donde: string): { nombre: string; manejador?: Manejador } {
  if (typeof ev === "string") {
    if (!existentes[ev]) throw new ErrorEsbozo(donde, `El manejador ${ev} no existe en la página`);
    return { nombre: ev };
  }
  const nombre = ev.manejador && !usados.has(ev.manejador) && !existentes[ev.manejador] ? ev.manejador : nombreLibre(base, usados);
  usados.add(nombre);
  const r = Manejador.safeParse({ ...(ev.nombre ? { nombre: ev.nombre } : {}), lenguaje: "velneo", variables: ev.variables ?? {}, instrucciones: ev.instrucciones });
  if (!r.success) throw new ErrorEsbozo(donde, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return { nombre, manejador: r.data };
}

function compilarNodo(e: NodoEsbozo, ids: Set<string>, nombres: Set<string>, existentes: Record<string, unknown>, donde: string, t: Trozo = { nodo: null as never, manejadores: {}, conexiones: [] }): Trozo {
  const id = e.id && !ids.has(e.id) ? e.id : idLibre(e.id ?? e.tipo, ids);
  ids.add(id);
  const nodo: Nodo = { id, tipo: e.tipo, ...(e.props ? { props: e.props } : {}) };
  for (const [k, v] of Object.entries(e)) if (COMUNES.has(k)) (nodo as unknown as Record<string, unknown>)[k] = v;
  if (e.hijos?.length) nodo.hijos = e.hijos.map((h, i) => compilarNodo(h, ids, nombres, existentes, `${donde} › ${id} › hijos[${i}]`, t).nodo);
  for (const [clave, ev] of Object.entries(e.eventos ?? {})) {
    // «senal» o «subcontrol.senal» (p. ej. «abrir.alPulsar»: la acción de fila «abrir» de una rejilla).
    const [sub, senal] = clave.includes(".") ? (clave.split(".", 2) as [string, string]) : [undefined, clave];
    const m = manejadorDe(ev, `${id}_${sub ? `${sub}_` : ""}${senal}`, nombres, { ...existentes, ...t.manejadores }, `${donde} › ${id} › eventos › ${clave}`);
    if (m.manejador) t.manejadores[m.nombre] = m.manejador;
    t.conexiones.push({ control: id, ...(sub ? { subcontrol: sub } : {}), senal, manejador: m.nombre });
  }
  return { ...t, nodo };
}

/** Lo que propone la navegación de una página (menú, «Nuevo …», buscador). */
function opsNavegacion(app: AppCargada, p: Pagina, n: z.infer<typeof NavegacionEsbozo>): Operacion[] {
  const ops: Operacion[] = [];
  let actual = app;
  const poner = (o: Operacion[]) => {
    ops.push(...o);
    actual = aplicarOperaciones(actual, o).app;
  };
  if (n.menu) {
    const m = n.menu === true ? {} : n.menu;
    poner([ponerEnMenu(actual.app, { texto: m.texto ?? p.titulo ?? p.id, pagina: p.id, ...(m.grupo ? { grupo: m.grupo } : p.carpeta ? { grupo: p.carpeta } : {}), ...(m.icono ? { icono: m.icono } : {}) })]);
  }
  if (n.accionNuevo) poner(navegacionPropuesta(actual.app, { pagina: p, alta: {}, ...(typeof n.accionNuevo === "string" ? { singular: n.accionNuevo.replace(/^nuevo\s+/i, "") } : {}) }));
  if (n.buscador) poner(navegacionPropuesta(actual.app, { pagina: p, tabla: n.buscador.tabla, buscador: n.buscador }));
  return ops;
}

/**
 * Compila un esbozo sobre la app: operaciones + app resultante + problemas NUEVOS. Cada operación se aplica en
 * cuanto se genera, para que lo siguiente (otro retoque, la navegación) vea lo anterior.
 */
export function compilarEsbozo(app: AppCargada, esquema: EsquemaLock | null, crudo: unknown): ResultadoCompilar {
  const parse = Esbozo.safeParse(crudo);
  const vacio = { ops: [], app, creadas: [], tocadas: [], tareasVelneo: [] };
  if (!parse.success) return { ...vacio, problemas: zodAProblemas("esbozo", parse.error) };
  const esbozo = parse.data;
  const ops: Operacion[] = [];
  let actual = app;
  const problemas: Problema[] = [];
  const creadas: string[] = [];
  const tocadas = new Set<string>();
  const aplicar = (o: Operacion[], donde: string) => {
    try {
      actual = aplicarOperaciones(actual, o).app;
      ops.push(...o);
    } catch (e) {
      problemas.push({ nivel: "error", donde, mensaje: e instanceof Error ? e.message : String(e) });
    }
  };

  // Componentes y comandos propios: antes que las páginas, que los usan. Marcados como hechos por la IA.
  for (const [clase, lista, Esq, re] of [
    ["componentes", esbozo.componentesNuevos, ComponentePropio, /^[a-z][a-zA-Z0-9_]*$/],
    ["comandos", esbozo.comandosNuevos, ComandoPropio, /^[A-Z][A-Z0-9_]*$/],
  ] as const) {
    for (const [id, x] of Object.entries(lista)) {
      const donde = `esbozo › ${clase === "componentes" ? "componentesNuevos" : "comandosNuevos"} › ${id}`;
      if (!re.test(id)) {
        problemas.push({ nivel: "error", donde, mensaje: clase === "componentes" ? "id: minúscula inicial, letras, números y _" : "id en MAYÚSCULAS (letras, números y _)" });
        continue;
      }
      const def = { ...(x.definicion as Record<string, unknown>), origen: { tipo: "ia", peticion: x.porQue.slice(0, 2000) } };
      const r = (Esq as z.ZodType).safeParse(def);
      if (!r.success) problemas.push(...zodAProblemas(donde, r.error));
      else aplicar([{ op: "cambiarApp", ruta: [clase, id], valor: r.data }], donde);
    }
  }

  // Contextos de datos: antes que las listas y las páginas, que los usan.
  for (const [id, x] of Object.entries(esbozo.contextosNuevos)) {
    const donde = `esbozo › contextosNuevos › ${id}`;
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(id)) {
      problemas.push({ nivel: "error", donde, mensaje: "id: minúscula inicial, letras, números y _" });
      continue;
    }
    const r = Contexto.safeParse({ ...(x as Record<string, unknown>), origen: { tipo: "ia", ...((x as { origen?: { pista?: string } }).origen?.pista ? { pista: (x as { origen: { pista: string } }).origen.pista } : {}) } });
    if (!r.success) problemas.push(...zodAProblemas(donde, r.error));
    else aplicar([{ op: "cambiarApp", ruta: ["contextos", id], valor: r.data }], donde);
  }
  if (esbozo.logicaNueva.length) {
    const nuevas: unknown[] = [];
    esbozo.logicaNueva.forEach((x, i) => {
      const r = ReglaLogica.safeParse({ ...(x as Record<string, unknown>), origen: { tipo: "ia" } });
      if (!r.success) problemas.push(...zodAProblemas(`esbozo › logicaNueva › ${i}`, r.error));
      else if (!(actual.app.logica ?? []).some((y) => y.id === r.data.id)) nuevas.push(r.data);
    });
    if (nuevas.length) aplicar([{ op: "cambiarApp", ruta: ["logica"], valor: [...(actual.app.logica ?? []), ...nuevas] }], "esbozo › logicaNueva");
  }

  // Listas reutilizables: antes que las páginas, que las usan.
  for (const [id, x] of Object.entries(esbozo.listasNuevas)) {
    const donde = `esbozo › listasNuevas › ${id}`;
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(id)) {
      problemas.push({ nivel: "error", donde, mensaje: "id: minúscula inicial, letras, números y _" });
      continue;
    }
    const r = Lista.safeParse({ ...(x as Record<string, unknown>), origen: { tipo: "ia" } });
    if (!r.success) problemas.push(...zodAProblemas(donde, r.error));
    else aplicar([{ op: "cambiarApp", ruta: ["listas", id], valor: r.data }], donde);
  }

  // Ficheros (app.json › documentos): antes que las páginas, que los usan. Se mezcla con lo que ya hay.
  if (esbozo.documentos) {
    const previo = actual.app.documentos;
    const nuevo = esbozo.documentos as { destinos?: Record<string, Record<string, unknown>> } & Record<string, unknown>;
    const destinos: Record<string, unknown> = { ...(previo?.destinos ?? {}) };
    for (const [id, d] of Object.entries(nuevo.destinos ?? {})) {
      const antes = destinos[id] as { tipo?: string; carpetas?: Record<string, unknown> } | undefined;
      destinos[id] = antes?.tipo === "disco" && d.tipo === "disco" ? { ...antes, ...d, carpetas: { ...(antes.carpetas ?? {}), ...((d.carpetas as Record<string, unknown>) ?? {}) } } : d;
    }
    const r = Documentos.safeParse({ ...(previo ?? {}), ...nuevo, destinos, porDefecto: nuevo.porDefecto ?? previo?.porDefecto ?? Object.keys(destinos)[0] });
    if (!r.success) problemas.push(...zodAProblemas("esbozo › documentos", r.error));
    else aplicar([{ op: "cambiarApp", ruta: ["documentos"], valor: r.data }], "esbozo › documentos");
  }

  // Páginas nuevas.
  esbozo.paginas.forEach((pe, i) => {
    const donde = `esbozo › paginas[${i}] (${pe.id})`;
    try {
      if (actual.paginas.some((p) => p.id === pe.id)) throw new ErrorEsbozo(donde, `Ya hay una página ${pe.id}: usa otro id o retoques`);
      if (actual.paginas.some((p) => p.ruta === pe.ruta)) throw new ErrorEsbozo(donde, `La ruta ${pe.ruta} ya la usa otra página`);
      const ids = new Set<string>();
      const nombres = new Set<string>(Object.keys(pe.manejadores ?? {}));
      const t: Trozo = { nodo: null as never, manejadores: {}, conexiones: [] };
      const raizEsbozo: NodoEsbozo = pe.raiz ?? { id: "principal", tipo: "seccion", props: { titulo: pe.titulo ?? pe.id }, hijos: pe.contenido ?? [] };
      const raiz = compilarNodo(raizEsbozo, ids, nombres, pe.manejadores ?? {}, donde, t).nodo;
      for (const [senal, ev] of Object.entries(pe.eventos ?? {})) {
        const m = manejadorDe(ev, `PAGINA_${senal}`, nombres, { ...(pe.manejadores ?? {}), ...t.manejadores }, `${donde} › eventos › ${senal}`);
        if (m.manejador) t.manejadores[m.nombre] = m.manejador;
        t.conexiones.push({ control: "", senal, manejador: m.nombre });
      }
      const r = Pagina.safeParse({
        id: pe.id,
        ruta: pe.ruta,
        ...(pe.titulo ? { titulo: pe.titulo } : {}),
        ...(pe.carpeta ? { carpeta: pe.carpeta } : {}),
        ...(pe.roles ? { roles: pe.roles } : {}),
        fuentes: pe.fuentes ?? {},
        variables: pe.variables ?? {},
        manejadores: { ...(pe.manejadores ?? {}), ...t.manejadores },
        conexiones: t.conexiones,
        raiz,
      });
      if (!r.success) {
        problemas.push(...zodAProblemas(donde, r.error));
        return;
      }
      aplicar([{ op: "crearPagina", pagina: r.data }], donde);
      creadas.push(pe.id);
      if (pe.navegacion) aplicar(opsNavegacion(actual, r.data, pe.navegacion), `${donde} › navegacion`);
    } catch (e) {
      if (e instanceof ErrorEsbozo) problemas.push({ nivel: "error", donde: e.donde, mensaje: e.message });
      else throw e;
    }
  });

  // Retoques sobre páginas existentes (o recién creadas).
  esbozo.retoques.forEach((r, i) => {
    const donde = `esbozo › retoques[${i}] (${r.tipo} en ${r.pagina})`;
    try {
      const p = actual.paginas.find((x) => x.id === r.pagina);
      if (!p) throw new ErrorEsbozo(donde, `La página ${r.pagina} no existe`);
      tocadas.add(p.id);
      const ids = idsDe(p.raiz);
      const nombres = new Set(Object.keys(p.manejadores));
      switch (r.tipo) {
        case "insertar": {
          if (!ids.has(r.dentroDe)) throw new ErrorEsbozo(donde, `No hay ningún control ${r.dentroDe} en ${p.id}`);
          const t = compilarNodo(r.nodo, ids, nombres, p.manejadores, donde);
          const r2 = Nodo.safeParse(t.nodo);
          if (!r2.success) throw new ErrorEsbozo(donde, r2.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "));
          const padre = buscarNodo(p.raiz, r.dentroDe)!;
          const posicion = Math.min(r.posicion ?? padre.hijos?.length ?? 0, padre.hijos?.length ?? 0);
          const o: Operacion[] = [{ op: "insertarNodo", pagina: p.id, padre: r.dentroDe, posicion, nodo: r2.data }];
          for (const [k, m] of Object.entries(t.manejadores)) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["manejadores", k], valor: m });
          if (t.conexiones.length) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["conexiones"], valor: [...p.conexiones, ...t.conexiones] });
          aplicar(o, donde);
          break;
        }
        case "cambiar": {
          if (!ids.has(r.nodo)) throw new ErrorEsbozo(donde, `No hay ningún control ${r.nodo} en ${p.id}`);
          const o: Operacion[] = [];
          for (const [k, v] of Object.entries(r.props ?? {})) o.push({ op: "cambiarNodo", pagina: p.id, nodo: r.nodo, ruta: ["props", k], valor: v === null ? undefined : v });
          for (const [k, v] of Object.entries(r.comunes ?? {})) {
            if (!COMUNES.has(k)) throw new ErrorEsbozo(donde, `${k} no es una propiedad común (${[...COMUNES].join(", ")})`);
            o.push({ op: "cambiarNodo", pagina: p.id, nodo: r.nodo, ruta: [k], valor: v === null ? undefined : v });
          }
          aplicar(o, donde);
          break;
        }
        case "borrar":
          if (!ids.has(r.nodo) || r.nodo === p.raiz.id) throw new ErrorEsbozo(donde, `No se puede borrar ${r.nodo}`);
          aplicar([{ op: "borrarNodo", pagina: p.id, nodo: r.nodo }, { op: "cambiarPagina", pagina: p.id, ruta: ["conexiones"], valor: p.conexiones.filter((c) => c.control !== r.nodo) }], donde);
          break;
        case "mover": {
          if (!ids.has(r.nodo) || !ids.has(r.dentroDe)) throw new ErrorEsbozo(donde, `Control desconocido (${r.nodo} o ${r.dentroDe})`);
          const destino = buscarNodo(p.raiz, r.dentroDe)!;
          aplicar([{ op: "moverNodo", pagina: p.id, nodo: r.nodo, padre: r.dentroDe, posicion: Math.min(r.posicion ?? destino.hijos?.length ?? 0, destino.hijos?.length ?? 0) }], donde);
          break;
        }
        case "evento": {
          if (r.nodo !== "" && !ids.has(r.nodo)) throw new ErrorEsbozo(donde, `No hay ningún control ${r.nodo} en ${p.id}`);
          const resto = p.conexiones.filter((c) => !(c.control === r.nodo && c.senal === r.senal && (c.subcontrol ?? undefined) === r.subcontrol));
          if (r.evento === null) {
            aplicar([{ op: "cambiarPagina", pagina: p.id, ruta: ["conexiones"], valor: resto }], donde);
            break;
          }
          const m = manejadorDe(r.evento, `${r.nodo || "PAGINA"}_${r.subcontrol ? `${r.subcontrol}_` : ""}${r.senal}`, nombres, p.manejadores, donde);
          const o: Operacion[] = [];
          if (m.manejador) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["manejadores", m.nombre], valor: m.manejador });
          o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["conexiones"], valor: [...resto, { control: r.nodo, ...(r.subcontrol ? { subcontrol: r.subcontrol } : {}), senal: r.senal, manejador: m.nombre }] });
          aplicar(o, donde);
          break;
        }
        case "fuente":
        case "variable": {
          // Con su esquema (valores por defecto incluidos): lo que la IA omite no debe llegar sin rellenar al validador.
          const crudo = r.tipo === "fuente" ? r.fuente : r.variable;
          let valor: unknown;
          if (crudo !== null && crudo !== undefined) {
            const v = (r.tipo === "fuente" ? Fuente : VariablePagina).safeParse(crudo);
            if (!v.success) throw new ErrorEsbozo(donde, v.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "));
            valor = v.data;
          }
          aplicar([{ op: "cambiarPagina", pagina: p.id, ruta: [r.tipo === "fuente" ? "fuentes" : "variables", r.id], valor }], donde);
          break;
        }
        case "pagina": {
          const o: Operacion[] = [];
          if (r.titulo !== undefined) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["titulo"], valor: r.titulo });
          if (r.ruta !== undefined) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["ruta"], valor: r.ruta });
          if (r.roles !== undefined) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["roles"], valor: r.roles ?? undefined });
          if (r.carpeta !== undefined) o.push({ op: "cambiarPagina", pagina: p.id, ruta: ["carpeta"], valor: r.carpeta ?? undefined });
          aplicar(o, donde);
          break;
        }
        case "navegacion":
          aplicar(opsNavegacion(actual, p, r.navegacion), donde);
          break;
        case "manejador": {
          const previo = p.manejadores[r.manejador];
          const m = Manejador.safeParse({ ...(previo ?? { lenguaje: "velneo" }), variables: { ...(previo?.variables ?? {}), ...(r.variables ?? {}) }, instrucciones: r.instrucciones });
          if (!m.success) throw new ErrorEsbozo(donde, m.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "));
          aplicar([{ op: "cambiarPagina", pagina: p.id, ruta: ["manejadores", r.manejador], valor: m.data }], donde);
          break;
        }
      }
    } catch (e) {
      if (e instanceof ErrorEsbozo) problemas.push({ nivel: "error", donde: e.donde, mensaje: e.message });
      else throw e;
    }
  });

  // Solo cuentan los problemas nuevos; «falta el proceso X» de un proceso que la IA declara necesario, aparte.
  const clave = (x: Problema) => `${x.nivel}|${x.donde}|${x.mensaje}`;
  const antes = new Set(validarApp(app, esquema).map(clave));
  const nuevos = ops.length ? validarApp(actual, esquema).filter((x) => !antes.has(clave(x))) : [];
  const t = tareasVelneo(actual.app, nuevos, { procesos: esbozo.procesosNecesarios, cambios: esbozo.cambiosVelneo });
  return {
    ops,
    app: actual,
    problemas: [...problemas, ...t.restantes],
    tareasVelneo: t.tareas,
    creadas,
    tocadas: [...tocadas].filter((t) => !creadas.includes(t)),
  };
}

function buscarNodo(n: Nodo, id: string): Nodo | undefined {
  if (n.id === id) return n;
  for (const h of n.hijos ?? []) {
    const r = buscarNodo(h, id);
    if (r) return r;
  }
  return undefined;
}
