/**
 * Lógica pura del lienzo (LIENZO.md, tanda 2): dónde cae lo que se arrastra, si puede caer ahí, envolver en un
 * layout, quitarlo y pegar con ids nuevos. Todo devuelve OPERACIONES normales (deshacer/rehacer incluidos).
 */
import { buscarNodo, declaracion, idLibre, idsDe, motivoNoContiene, COMPONENTES_CAMPO, type Nodo, type Operacion, type Pagina, type TipoLayout } from "@velneo-builder/modelo";
import { idsOcupados } from "./contexto";

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Índice donde cae un elemento según el layout y la posición del puntero (antes de qué hijo). */
export function indiceDeCaida(tipo: TipoLayout | "pila", hijos: Caja[], px: number, py: number): number {
  if (!hijos.length) return 0;
  const centro = (c: Caja) => ({ x: c.x + c.ancho / 2, y: c.y + c.alto / 2 });
  if (tipo === "horizontal") {
    const i = hijos.findIndex((c) => px < centro(c).x);
    return i < 0 ? hijos.length : i;
  }
  if (tipo === "rejilla" || tipo === "flujo") {
    // El hijo más cercano; antes o después según el lado del centro (en su fila).
    let mejor = 0;
    let dist = Infinity;
    hijos.forEach((c, i) => {
      const dx = Math.max(c.x - px, 0, px - (c.x + c.ancho));
      const dy = Math.max(c.y - py, 0, py - (c.y + c.alto));
      const d = dx * dx + dy * dy * 4;
      if (d < dist) {
        dist = d;
        mejor = i;
      }
    });
    return px > centro(hijos[mejor]!).x ? mejor + 1 : mejor;
  }
  const i = hijos.findIndex((c) => py < centro(c).y);
  return i < 0 ? hijos.length : i;
}

/** Línea que marca dónde va a caer (en coordenadas de las cajas). */
export function lineaDeCaida(tipo: TipoLayout | "pila", hijos: Caja[], indice: number, contenedor: Caja): Caja {
  const horizontal = tipo === "horizontal" || tipo === "rejilla" || tipo === "flujo";
  if (!hijos.length) return { x: contenedor.x + 4, y: contenedor.y + contenedor.alto / 2 - 1, ancho: Math.max(contenedor.ancho - 8, 8), alto: 3 };
  if (horizontal) {
    const ref = hijos[Math.min(indice, hijos.length - 1)]!;
    const x = indice >= hijos.length ? ref.x + ref.ancho + 2 : ref.x - 4;
    return { x, y: ref.y, ancho: 3, alto: ref.alto };
  }
  const ref = hijos[Math.min(indice, hijos.length - 1)]!;
  const y = indice >= hijos.length ? ref.y + ref.alto + 2 : ref.y - 4;
  return { x: ref.x, y, ancho: ref.ancho, alto: 3 };
}

/** ¿Puede caer un componente de este tipo dentro de `padre`? (y si no, por qué). */
export function puedeCaer(pagina: Pagina, tipo: string, padre: string, moviendo?: string): { ok: true } | { ok: false; motivo: string } {
  const b = buscarNodo(pagina.raiz, padre);
  if (!b) return { ok: false, motivo: "Ese sitio ya no existe" };
  if (!declaracion(b.nodo.tipo)?.hijos) return { ok: false, motivo: `«${declaracion(b.nodo.tipo)?.nombre ?? b.nodo.tipo}» no admite componentes dentro` };
  // Compuestos: dentro de unas pestañas solo pestañas; una pestaña solo dentro de unas pestañas.
  const tipoMovido = moviendo ? (buscarNodo(pagina.raiz, moviendo)?.nodo.tipo ?? tipo) : tipo;
  const motivo = motivoNoContiene(b.nodo.tipo, tipoMovido);
  if (motivo) return { ok: false, motivo };
  if (moviendo) {
    const m = buscarNodo(pagina.raiz, moviendo);
    if (m && idsDe(m.nodo).includes(padre)) return { ok: false, motivo: "No se puede meter un componente dentro de sí mismo" };
  }
  if (COMPONENTES_CAMPO.has(tipo) && !dentroDeFormulario(pagina, padre)) return { ok: false, motivo: `${declaracion(tipo)?.nombre ?? "Un campo"} va dentro de un formulario (ficha): suéltalo dentro de una ficha` };
  return { ok: true };
}

/** El formulario que contiene un nodo (o él mismo), o null. */
export function dentroDeFormulario(pagina: Pagina, nodo: string): Nodo | null {
  const camino: Nodo[] = [];
  const buscar = (n: Nodo): boolean => {
    camino.push(n);
    if (n.id === nodo) return true;
    for (const h of n.hijos ?? []) if (buscar(h)) return true;
    camino.pop();
    return false;
  };
  buscar(pagina.raiz);
  return [...camino].reverse().find((n) => n.tipo === "formulario") ?? null;
}

/** moverNodo con el índice ya corregido (al mover dentro del mismo padre, hacia delante, se resta uno). */
export function operacionMover(pagina: Pagina, nodo: string, padre: string, indice: number): Operacion | null {
  const b = buscarNodo(pagina.raiz, nodo);
  if (!b?.padre) return null;
  let pos = indice;
  if (b.padre.id === padre && b.posicion < indice) pos -= 1;
  if (b.padre.id === padre && pos === b.posicion) return null;
  return { op: "moverNodo", pagina: pagina.id, nodo, padre, posicion: pos };
}

/** Envolver un nodo en un layout nuevo, en su mismo sitio (el layout se lleva su tamaño). */
export function operacionesEnvolver(pagina: Pagina, nodo: string, tipo: TipoLayout): { ops: Operacion[]; id: string } | null {
  const b = buscarNodo(pagina.raiz, nodo);
  if (!b?.padre) return null;
  const id = idLibre("layout", idsOcupados(pagina));
  const { tamano, posicion, ...resto } = b.nodo;
  const layout: Nodo = { id, tipo: "layout", props: { tipo }, hijos: [resto] };
  if (tamano) layout.tamano = tamano;
  if (posicion) layout.posicion = posicion;
  return {
    id,
    ops: [
      { op: "borrarNodo", pagina: pagina.id, nodo },
      { op: "insertarNodo", pagina: pagina.id, padre: b.padre.id, posicion: b.posicion, nodo: layout },
    ],
  };
}

/** Quitar un layout dejando su contenido en su sitio (los hijos pierden el tamaño y la posición del layout). */
export function operacionesQuitarLayout(pagina: Pagina, layout: string): Operacion[] | null {
  const b = buscarNodo(pagina.raiz, layout);
  if (!b?.padre || b.nodo.tipo !== "layout") return null;
  const hijos = (b.nodo.hijos ?? []).map((h) => {
    const { tamano: _t, posicion: _p, ...resto } = h;
    return resto as Nodo;
  });
  return [
    { op: "borrarNodo", pagina: pagina.id, nodo: layout },
    ...hijos.map((h, i): Operacion => ({ op: "insertarNodo", pagina: pagina.id, padre: b.padre!.id, posicion: b.posicion + i, nodo: h })),
  ];
}

/** Pegar una copia (con ids nuevos) en un sitio. */
export function operacionPegar(pagina: Pagina, copia: Nodo, padre: string, posicion: number): { op: Operacion; id: string } {
  const usados = new Set(idsOcupados(pagina));
  const nodo = JSON.parse(JSON.stringify(copia)) as Nodo;
  const renombrar = (n: Nodo) => {
    n.id = idLibre(n.id.replace(/_\d+$/, ""), usados);
    usados.add(n.id);
    (n.hijos ?? []).forEach(renombrar);
  };
  renombrar(nodo);
  return { op: { op: "insertarNodo", pagina: pagina.id, padre, posicion, nodo }, id: nodo.id };
}

// =====================================================================================================
// Tanda 3: barra de maquetación, orden de tabulación, columnas de la rejilla de datos y asistente de campos.
// =====================================================================================================

/** Ajustar a la cuadrícula (paso 0 = sin cuadrícula). */
export const ajustar = (v: number, paso: number) => (paso > 0 ? Math.round(v / paso) * paso : Math.round(v));

export type ModoAlinear = "izquierda" | "centroH" | "derecha" | "arriba" | "centroV" | "abajo";

/**
 * Alinear con la REFERENCIA (la última seleccionada, como en vDevelop). Solo en un layout libre: en el resto la
 * colocación la manda el layout. `cajas` en coordenadas de la definición (x/y de `posicion`, ancho y alto medidos).
 */
export function operacionesAlinear(pagina: Pagina, ids: string[], modo: ModoAlinear, cajas: Record<string, Caja>, ref: string): Operacion[] {
  const r = cajas[ref];
  if (!r) return [];
  const ops: Operacion[] = [];
  for (const id of ids) {
    const c = cajas[id];
    if (!c || id === ref) continue;
    let { x, y } = c;
    if (modo === "izquierda") x = r.x;
    else if (modo === "derecha") x = r.x + r.ancho - c.ancho;
    else if (modo === "centroH") x = r.x + (r.ancho - c.ancho) / 2;
    else if (modo === "arriba") y = r.y;
    else if (modo === "abajo") y = r.y + r.alto - c.alto;
    else y = r.y + (r.alto - c.alto) / 2;
    x = Math.max(0, Math.round(x));
    y = Math.max(0, Math.round(y));
    if (x !== c.x || y !== c.y) ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: { x, y } });
  }
  return ops;
}

/** Repartir: el primero y el último se quedan; los de en medio, con el mismo hueco entre ellos (mínimo 3). */
export function operacionesRepartir(pagina: Pagina, ids: string[], eje: "h" | "v", cajas: Record<string, Caja>): Operacion[] {
  const cs = ids.map((id) => ({ id, c: cajas[id]! })).filter((x) => x.c);
  if (cs.length < 3) return [];
  const pos = (c: Caja) => (eje === "h" ? c.x : c.y);
  const tam = (c: Caja) => (eje === "h" ? c.ancho : c.alto);
  cs.sort((a, b) => pos(a.c) - pos(b.c));
  const primero = cs[0]!.c;
  const ultimo = cs[cs.length - 1]!.c;
  const ocupado = cs.reduce((s, x) => s + tam(x.c), 0);
  const hueco = (pos(ultimo) + tam(ultimo) - pos(primero) - ocupado) / (cs.length - 1);
  const ops: Operacion[] = [];
  let p = pos(primero) + tam(primero) + hueco;
  for (const { id, c } of cs.slice(1, -1)) {
    const v = Math.max(0, Math.round(p));
    if (v !== pos(c)) ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: eje === "h" ? { x: v, y: c.y } : { x: c.x, y: v } });
    p += tam(c) + hueco;
  }
  return ops;
}

/**
 * Igualar ancho, alto o los dos al de la referencia. En una rejilla, el ancho son columnas que ocupa;
 * en un layout vertical el ancho no se iguala (ocupan todo el ancho).
 */
export function operacionesIgualar(pagina: Pagina, ids: string[], que: "ancho" | "alto" | "tamano", ref: string, cajas: Record<string, Caja>): Operacion[] {
  const r = buscarNodo(pagina.raiz, ref);
  if (!r?.padre) return [];
  const tipoPadre = r.padre.tipo === "layout" ? (((r.padre.props ?? {}) as { tipo?: TipoLayout }).tipo ?? "vertical") : null;
  const rt = r.nodo.tamano ?? {};
  const ops: Operacion[] = [];
  for (const id of ids) {
    if (id === ref) continue;
    const b = buscarNodo(pagina.raiz, id);
    if (!b) continue;
    const t: Record<string, unknown> = { ...(b.nodo.tamano ?? {}) };
    if (que !== "alto" && tipoPadre !== "vertical") {
      if (tipoPadre === "rejilla") {
        if (rt.columnas && rt.columnas > 1) t.columnas = rt.columnas;
        else delete t.columnas;
      } else t.ancho = typeof rt.ancho === "string" ? rt.ancho : Math.round(cajas[ref]?.ancho ?? 0) || undefined;
    }
    if (que !== "ancho") t.alto = typeof rt.alto === "string" ? rt.alto : Math.round(cajas[ref]?.alto ?? 0) || undefined;
    for (const k of Object.keys(t)) if (t[k] === undefined) delete t[k];
    const valor = Object.keys(t).length ? t : undefined;
    if (JSON.stringify(valor) !== JSON.stringify(b.nodo.tamano)) ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["tamano"], valor });
  }
  return ops;
}

/**
 * Orden de tabulación. En web, orden de tabulación = orden en el documento = orden en que se apilan en el móvil
 * (nada de tabindex > 0). En un layout ese orden ES el visual; en un libre no, y por eso se fija aquí:
 * al pulsar los controles en secuencia (como en vDevelop), cada uno pasa al puesto `n` dentro de su contenedor.
 */
export function operacionOrdenTab(pagina: Pagina, nodo: string, n: number): Operacion | null {
  const b = buscarNodo(pagina.raiz, nodo);
  if (!b?.padre) return null;
  const pos = Math.min(n, (b.padre.hijos ?? []).length - 1);
  if (pos === b.posicion) return null;
  return { op: "moverNodo", pagina: pagina.id, nodo, padre: b.padre.id, posicion: pos };
}

/** «Ordenar por posición» en un libre: de arriba abajo y, en la misma franja (±10 px), de izquierda a derecha. */
export function operacionesOrdenarPorPosicion(pagina: Pagina, contenedor: string): Operacion[] {
  const b = buscarNodo(pagina.raiz, contenedor);
  const hijos = b?.nodo.hijos ?? [];
  const p = (n: Nodo) => n.posicion ?? { x: 0, y: 0 };
  const deseado = [...hijos].sort((a, c) => (Math.abs(p(a).y - p(c).y) <= 10 ? p(a).x - p(c).x : p(a).y - p(c).y)).map((n) => n.id);
  const actual = hijos.map((n) => n.id);
  const ops: Operacion[] = [];
  deseado.forEach((id, i) => {
    const j = actual.indexOf(id);
    if (j !== i) {
      ops.push({ op: "moverNodo", pagina: pagina.id, nodo: id, padre: contenedor, posicion: i });
      actual.splice(j, 1);
      actual.splice(i, 0, id);
    }
  });
  return ops;
}

// ---- columnas de la rejilla de datos (se editan como la lista `props.columnas`)

type Col = string | { campo: string; titulo?: string; ancho?: number };
const campoDe = (c: Col) => (typeof c === "string" ? c : c.campo);
const columnasDe = (n: Nodo) => [...((((n.props ?? {}) as { columnas?: Col[] }).columnas ?? []) as Col[])];
const ponerColumnas = (pagina: Pagina, n: Nodo, cols: Col[]): Operacion => ({ op: "cambiarNodo", pagina: pagina.id, nodo: n.id, ruta: ["props", "columnas"], valor: cols });

/** Añadir columnas (si ya están, no se repiten). Devuelve también las que ya estaban. */
export function operacionAnadirColumnas(pagina: Pagina, rejilla: string, campos: string[], indice: number): { op: Operacion | null; repetidos: string[] } {
  const b = buscarNodo(pagina.raiz, rejilla);
  if (!b) return { op: null, repetidos: [] };
  const cols = columnasDe(b.nodo);
  const ya = new Set(cols.map(campoDe));
  const repetidos = campos.filter((c) => ya.has(c));
  const nuevos = campos.filter((c) => !ya.has(c));
  if (!nuevos.length) return { op: null, repetidos };
  cols.splice(Math.max(0, Math.min(indice, cols.length)), 0, ...nuevos);
  return { op: ponerColumnas(pagina, b.nodo, cols), repetidos };
}

export function operacionMoverColumna(pagina: Pagina, rejilla: string, de: number, a: number): Operacion | null {
  const b = buscarNodo(pagina.raiz, rejilla);
  if (!b) return null;
  const cols = columnasDe(b.nodo);
  const destino = de < a ? a - 1 : a;
  if (de === destino || de < 0 || de >= cols.length) return null;
  const [c] = cols.splice(de, 1);
  cols.splice(destino, 0, c!);
  return ponerColumnas(pagina, b.nodo, cols);
}

/** Quitar una columna (la última no: una rejilla necesita al menos una). */
export function operacionQuitarColumna(pagina: Pagina, rejilla: string, i: number): Operacion | null {
  const b = buscarNodo(pagina.raiz, rejilla);
  if (!b) return null;
  const cols = columnasDe(b.nodo);
  if (cols.length <= 1 || i < 0 || i >= cols.length) return null;
  cols.splice(i, 1);
  return ponerColumnas(pagina, b.nodo, cols);
}

/** Ancho por defecto de una columna (lo que el usuario ve si no ha personalizado nada). */
export function operacionAnchoColumna(pagina: Pagina, rejilla: string, i: number, ancho: number | undefined): Operacion | null {
  const b = buscarNodo(pagina.raiz, rejilla);
  if (!b) return null;
  const cols = columnasDe(b.nodo);
  const c = cols[i];
  if (c === undefined) return null;
  const obj = typeof c === "string" ? { campo: c } : { ...c };
  if (ancho) obj.ancho = Math.max(40, Math.round(ancho));
  else delete obj.ancho;
  cols[i] = Object.keys(obj).length === 1 ? obj.campo : obj;
  return ponerColumnas(pagina, b.nodo, cols);
}

/** Campos que ya tiene una ficha (para no ponerlos dos veces). */
export function camposDeFicha(ficha: Nodo): Set<string> {
  const r = new Set<string>();
  const ver = (n: Nodo) => {
    if (COMPONENTES_CAMPO.has(n.tipo)) r.add(String(((n.props ?? {}) as { campo?: string }).campo ?? ""));
    (n.hijos ?? []).forEach(ver);
  };
  ver(ficha);
  return r;
}

/**
 * Asistente de campos (vDevelop): soltar uno o varios campos en una ficha. Cada campo es un control con su
 * etiqueta (el nombre del campo en Velneo). Si son varios y no caen en una rejilla, se crea un layout rejilla de
 * 2 columnas con ellos. Los que ya están en la ficha no se repiten.
 */
export function operacionesSoltarCampos(pagina: Pagina, contenedor: string, indice: number, campos: string[], extra?: (campo: string) => Partial<Nodo>): { ops: Operacion[]; seleccion: string | null; repetidos: string[] } {
  const ficha = dentroDeFormulario(pagina, contenedor);
  const ya = ficha ? camposDeFicha(ficha) : new Set<string>();
  const repetidos = campos.filter((c) => ya.has(c));
  const nuevos = campos.filter((c) => !ya.has(c));
  if (!nuevos.length) return { ops: [], seleccion: null, repetidos };
  const usados = new Set(idsOcupados(pagina));
  const nodos: Nodo[] = nuevos.map((c) => {
    const id = idLibre(`campo_${c.toLowerCase()}`, usados);
    usados.add(id);
    return { id, tipo: "campo", props: { campo: c }, ...(extra?.(c) ?? {}) };
  });
  const b = buscarNodo(pagina.raiz, contenedor);
  const enRejilla = b?.nodo.tipo === "layout" && ((b.nodo.props ?? {}) as { tipo?: string }).tipo === "rejilla";
  if (nodos.length > 1 && !enRejilla) {
    const id = idLibre("campos", usados);
    return { ops: [{ op: "insertarNodo", pagina: pagina.id, padre: contenedor, posicion: indice, nodo: { id, tipo: "layout", props: { tipo: "rejilla", columnas: 2 }, hijos: nodos } }], seleccion: id, repetidos };
  }
  return { ops: nodos.map((n, i): Operacion => ({ op: "insertarNodo", pagina: pagina.id, padre: contenedor, posicion: indice + i, nodo: n })), seleccion: nodos[nodos.length - 1]!.id, repetidos };
}
