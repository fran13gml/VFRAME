/**
 * Lógica pura del editor (sin React): contexto de datos de cada propiedad, problemas por nodo, dónde insertar,
 * nombres para el árbol. Se prueba en test/contexto.test.ts.
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import {
  buscarNodo,
  declaracion,
  motivoNoContiene,
  caminoA,
  COMPONENTES_CAMPO,
  idLibre,
  idsDe,
  idsReservados,
  type AppCargada,
  type ContextoDatos,
  type Nodo,
  type Operacion,
  type Pagina,
  type Problema,
  propsSugeridasFicheros,
} from "@velneo-builder/modelo";

export type Seleccion = { tipo: "app" } | { tipo: "pagina"; pagina: string } | { tipo: "nodo"; pagina: string; nodo: string };

export function tabla(esquema: EsquemaLock | null, id: string | null | undefined): TablaEsquema | null {
  if (!esquema || !id) return null;
  return esquema.tablas.find((t) => t.id === id) ?? null;
}

/** Tabla de una fuente de la página (lista o registro; una búsqueda no tiene tabla conocida). */
export function tablaDeFuente(pagina: Pagina, fuente: unknown, esquema: EsquemaLock | null): TablaEsquema | null {
  const f = typeof fuente === "string" ? pagina.fuentes?.[fuente] : undefined;
  return f && "tabla" in f ? tabla(esquema, f.tabla) : null;
}

/** Antepasados del nodo, de la raíz al propio nodo. */
export function cadena(pagina: Pagina, nodo: string): Nodo[] {
  const out: Nodo[] = [];
  const buscar = (n: Nodo): boolean => {
    out.push(n);
    if (n.id === nodo) return true;
    for (const h of n.hijos ?? []) if (buscar(h)) return true;
    out.pop();
    return false;
  };
  return buscar(pagina.raiz) ? out : [];
}

/** Tabla del formulario que contiene el nodo (o el propio nodo si es un formulario); dentro de una tarjeta desde cero, la de sus registros. */
export function tablaFicha(pagina: Pagina, nodo: string, esquema: EsquemaLock | null): TablaEsquema | null {
  const f = [...cadena(pagina, nodo)].reverse().find((n) => n.tipo === "formulario" || (n.tipo === "tarjetas" && n.id !== nodo && n.props?.modo === "libre"));
  return f ? tablaDeFuente(pagina, f.props?.fuente, esquema) : null;
}

/**
 * Tabla cuyos #CAMPO se pueden usar en una propiedad del nodo:
 *   pagina → ninguna · fila → la fuente de la rejilla · ficha → la del formulario.
 * Las propiedades comunes de un nodo dentro de un formulario ven la ficha aunque su contexto diga "pagina".
 */
export function tablaContexto(pagina: Pagina, nodo: string, contexto: ContextoDatos, esquema: EsquemaLock | null): TablaEsquema | null {
  if (contexto === "fila") {
    const n = buscarNodo(pagina.raiz, nodo)?.nodo;
    return n ? tablaDeFuente(pagina, n.props?.fuente, esquema) : null;
  }
  return tablaFicha(pagina, nodo, esquema);
}

// ---------------------------------------------------------------- problemas

export interface ProblemaUbicado extends Problema {
  pagina: string | null;
  nodo: string | null;
  /** Lo que viene detrás del nodo en `donde`: ["props", "campo"], ["visibleSi"], ["eventos", "alPulsar", "1:aviso"]… */
  ruta: string[];
}

/** Sitúa cada problema del validador en su página y su nodo ("paginas/x.json › … › nodo › props › campo"). */
export function ubicarProblemas(app: AppCargada, problemas: readonly Problema[]): ProblemaUbicado[] {
  return problemas.map((p) => {
    const partes = p.donde.split(" › ").map((s) => s.trim());
    const m = /^(?:paginas|formularios)\/([^/]+)\.json$/.exec(partes[0] ?? "");
    if (!m) return { ...p, pagina: null, nodo: null, ruta: partes };
    const pagina = app.paginas.find((x) => x.id === m[1]);
    if (!pagina) return { ...p, pagina: m[1]!, nodo: null, ruta: partes.slice(1) };
    const ids = new Set(idsDe(pagina.raiz));
    let indice = -1;
    partes.forEach((s, i) => {
      if (i > 0 && ids.has(s)) indice = i;
    });
    return indice < 0
      ? { ...p, pagina: pagina.id, nodo: null, ruta: partes.slice(1) }
      : { ...p, pagina: pagina.id, nodo: partes[indice]!, ruta: partes.slice(indice + 1) };
  });
}

// ---------------------------------------------------------------- árbol y catálogo

/** Texto corto para el árbol: "Rejilla · articulos", "Campo · NAME", "Texto · «Hola…»". */
export function resumenNodo(n: Nodo): string {
  const p = n.props ?? {};
  const corto = (s: unknown) => {
    const t = String(s ?? "").replace(/\s+/g, " ").trim();
    return t.length > 28 ? `${t.slice(0, 27)}…` : t;
  };
  switch (n.tipo) {
    case "campo":
      return String(p.campo ?? "");
    case "texto":
    case "boton":
      return corto(p.texto);
    case "seccion":
    case "pestana":
    case "grupo":
      return corto(p.titulo);
    case "rejilla":
    case "formulario":
      return String(p.fuente ?? "");
    default:
      return "";
  }
}

/** Dónde va un componente nuevo: dentro del seleccionado si admite hijos; si no, detrás de él. */
export function destinoInsercion(pagina: Pagina, seleccionado: string | null, tipo?: string): { padre: string; posicion: number } {
  const d = destinoBase(pagina, seleccionado, tipo);
  // Un control de campo (campo, combo, opciones, interruptor) va en una ficha: si el sitio no está en una, a la
  // primera ficha de lo elegido o, si no hay, a la primera de la página.
  if (!tipo || !COMPONENTES_CAMPO.has(tipo)) return d;
  const camino = caminoA(pagina.raiz, d.padre) ?? [];
  if (camino.some((n) => n.tipo === "formulario")) return d;
  const primera = (n: Nodo | undefined): Nodo | null => {
    if (!n) return null;
    if (n.tipo === "formulario") return n;
    for (const h of n.hijos ?? []) {
      const f = primera(h);
      if (f) return f;
    }
    return null;
  };
  const f = primera(seleccionado ? buscarNodo(pagina.raiz, seleccionado)?.nodo : undefined) ?? primera(pagina.raiz);
  return f ? { padre: f.id, posicion: (f.hijos ?? []).length } : d;
}

function destinoBase(pagina: Pagina, seleccionado: string | null, tipo?: string): { padre: string; posicion: number } {
  const b = seleccionado ? buscarNodo(pagina.raiz, seleccionado) : null;
  const cabe = (padre: Nodo) => !!declaracion(padre.tipo)?.hijos && (!tipo || motivoNoContiene(padre.tipo, tipo) === null);
  if (b && cabe(b.nodo)) return { padre: b.nodo.id, posicion: (b.nodo.hijos ?? []).length };
  // Unas pestañas elegidas y algo que no es una pestaña: va dentro de su primera pestaña.
  const primera = b?.nodo.hijos?.[0];
  if (b && tipo && primera && cabe(primera) && declaracion(b.nodo.tipo)?.hijosPermitidos) return { padre: primera.id, posicion: (primera.hijos ?? []).length };
  // Si no, detrás de lo elegido, subiendo hasta un sitio donde quepa.
  let cur = b;
  while (cur?.padre) {
    if (cabe(cur.padre)) return { padre: cur.padre.id, posicion: cur.posicion + 1 };
    cur = buscarNodo(pagina.raiz, cur.padre.id);
  }
  return { padre: pagina.raiz.id, posicion: (pagina.raiz.hijos ?? []).length };
}

// Páginas y formularios de la app abierta: un componente nuevo no puede repetir id con los formularios que usa
// la página (ni con las páginas que usan el formulario), porque al expandir comparten página.
let paginasApp: readonly Pagina[] = [];
export const registrarPaginas = (p: readonly Pagina[]) => {
  paginasApp = p;
};
// Esquema y ficheros de la app abierta: valores de partida de los componentes de ficheros (concepto «Documentos vERP»).
let contextoFicheros: Parameters<typeof propsSugeridasFicheros>[1] = { esquema: null };
export const registrarContextoFicheros = (c: Parameters<typeof propsSugeridasFicheros>[1]) => {
  contextoFicheros = c;
};
/** Ids ocupados al añadir algo en esta página (los suyos y los de las que se juntan con ella). */
export function idsOcupados(pagina: Pagina): string[] {
  const r = idsReservados(paginasApp.some((x) => x.id === pagina.id) ? paginasApp.map((x) => (x.id === pagina.id ? pagina : x)) : [...paginasApp, pagina], pagina.id);
  for (const k of idsDe(pagina.raiz)) r.add(k);
  return [...r];
}

/** Operación para añadir un componente del catálogo, con id libre y su plantilla. */
export function operacionAnadir(pagina: Pagina, tipo: string, seleccionado: string | null, extra?: Record<string, unknown>): { op: Operacion; id: string } {
  const d = declaracion(tipo);
  if (!d) throw new Error(`Componente desconocido: ${tipo}`);
  const usados = idsOcupados(pagina);
  const id = idLibre(tipo, usados);
  const destino = destinoInsercion(pagina, seleccionado, tipo);
  const nodo: Nodo = { id, tipo, props: { ...(d.plantilla?.() ?? {}), ...propsSugeridasFicheros(tipo, contextoFicheros), ...extra } };
  // Compuestos: nacen con sus hijos (unas pestañas, con dos pestañas).
  const iniciales = d.hijosIniciales?.() ?? [];
  if (iniciales.length) {
    const todos = [...usados, id];
    nodo.hijos = iniciales.map((h) => {
      const hid = idLibre(h.tipo, todos);
      todos.push(hid);
      return { id: hid, tipo: h.tipo, props: { ...(declaracion(h.tipo)?.plantilla?.() ?? {}), ...(h.props ?? {}) } };
    });
  }
  return { op: { op: "insertarNodo", pagina: pagina.id, ...destino, nodo }, id };
}

/** Operación para subir (-1) o bajar (+1) un nodo entre sus hermanos; null si no se puede. */
export function operacionDesplazar(pagina: Pagina, nodo: string, delta: -1 | 1): Operacion | null {
  const b = buscarNodo(pagina.raiz, nodo);
  if (!b?.padre) return null;
  const destino = b.posicion + delta;
  if (destino < 0 || destino >= (b.padre.hijos ?? []).length) return null;
  return { op: "moverNodo", pagina: pagina.id, nodo, padre: b.padre.id, posicion: destino };
}

/** Etiqueta de un campo para listas desplegables: "NAME · Nombre (texto)". */
export function etiquetaCampo(c: CampoEsquema): string {
  return `${c.id} · ${c.nombre}${c.calculado ? " (calculado)" : ""}`;
}

// ---------------------------------------------------------------- datos en contexto

/**
 * Qué hace un clic en un campo del apartado «Datos de TABLA» según lo seleccionado:
 *   rejilla → añade o quita la columna · formulario → añade el campo a la ficha · campo → lo enlaza a ese campo
 *   cualquier otro dentro de una ficha → solo consulta.
 */
export type ModoDatos = "columna" | "fichaCampo" | "enlazar" | "consulta";

export function datosDeNodo(pagina: Pagina, nodo: Nodo, esquema: EsquemaLock | null): { tabla: TablaEsquema; modo: ModoDatos; usados: Set<string> } | null {
  if (nodo.tipo === "rejilla") {
    const t = tablaDeFuente(pagina, nodo.props?.fuente, esquema);
    const cols = (nodo.props?.columnas as (string | { campo: string })[] | undefined) ?? [];
    return t ? { tabla: t, modo: "columna", usados: new Set(cols.map((c) => (typeof c === "string" ? c : c.campo))) } : null;
  }
  if (nodo.tipo === "formulario") {
    const t = tablaDeFuente(pagina, nodo.props?.fuente, esquema);
    const usados = new Set<string>();
    const visitar = (n: Nodo) => {
      if (COMPONENTES_CAMPO.has(n.tipo) && typeof n.props?.campo === "string") usados.add(n.props.campo);
      (n.hijos ?? []).forEach(visitar);
    };
    visitar(nodo);
    return t ? { tabla: t, modo: "fichaCampo", usados } : null;
  }
  const t = tablaFicha(pagina, nodo.id, esquema);
  if (!t) return null;
  if (COMPONENTES_CAMPO.has(nodo.tipo)) return { tabla: t, modo: "enlazar", usados: new Set(typeof nodo.props?.campo === "string" ? [nodo.props.campo] : []) };
  return { tabla: t, modo: "consulta", usados: new Set() };
}

/** Inserta un componente «campo» por cada campo, al final del formulario, con ids legibles y sin repetir. */
export function operacionesAnadirCampos(
  pagina: Pagina,
  formulario: string,
  campos: readonly string[],
  /** Control de cada campo (buscador de maestro para un puntero…): modelo › nodoParaCampo. Por defecto, «campo». */
  control: (campo: string) => { tipo: string; props: Record<string, unknown> } = (campo) => ({ tipo: "campo", props: { campo } }),
): { ops: Operacion[]; ids: string[] } {
  const f = buscarNodo(pagina.raiz, formulario)?.nodo;
  if (!f) throw new Error(`No existe el nodo ${formulario}`);
  const existentes = idsOcupados(pagina);
  const base = (f.hijos ?? []).length;
  const ids: string[] = [];
  const ops: Operacion[] = campos.map((campo, i) => {
    const id = idLibre(`campo_${campo.toLowerCase()}`, [...existentes, ...ids]);
    ids.push(id);
    return { op: "insertarNodo", pagina: pagina.id, padre: formulario, posicion: base + i, nodo: { id, ...control(campo) } as Nodo };
  });
  return { ops, ids };
}
