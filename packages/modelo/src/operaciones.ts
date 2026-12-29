/**
 * Operaciones de edición: el ÚNICO lenguaje de cambios de una app (claude/CONCEPTOS-Y-OPERACIONES.md §4, Z7.4).
 * Lo usan el editor, deshacer/rehacer, el historial y, más adelante, los conceptos, el chat con IA y el lienzo.
 *
 * - Puras: reciben una app y devuelven otra nueva (la original no se toca) más la operación INVERSA.
 * - Referencian nodos por id estable, nunca por posición en el JSON.
 * - No validan contra el esquema: eso lo hace `validarApp` sobre el resultado (el validador es el juez).
 *   Sí rechazan lo que rompería la estructura (id repetido, mover un nodo dentro de sí mismo, borrar la raíz…).
 *
 * Correspondencia con la lista del documento: cambiarPropiedad / cambiarCondicion / ponerAccion → `cambiarNodo`
 * (ruta `["props", …]`, `["visibleSi"]`, `["eventos", "alPulsar"]`); ponerFuente / quitarFuente / renombrar →
 * `cambiarPagina`; ponerEnMenu / quitarDelMenu → `cambiarApp(["navegacion", "menu"])`; duplicarNodo →
 * `duplicarNodo()` (devuelve un `insertarNodo` con ids nuevos).
 */
import type { AppCargada } from "./validar.js";
import type { Nodo, Pagina } from "./esquemas.js";

/** Ruta dentro de un objeto: ["props", "columnas", 2, "titulo"]. */
export type Ruta = readonly (string | number)[];

export type Operacion =
  | { op: "insertarNodo"; pagina: string; padre: string; posicion: number; nodo: Nodo }
  | { op: "borrarNodo"; pagina: string; nodo: string }
  | { op: "moverNodo"; pagina: string; nodo: string; padre: string; posicion: number }
  /** `valor: undefined` quita la propiedad. */
  | { op: "cambiarNodo"; pagina: string; nodo: string; ruta: Ruta; valor: unknown }
  | { op: "crearPagina"; pagina: Pagina; posicion?: number }
  | { op: "borrarPagina"; pagina: string }
  | { op: "cambiarPagina"; pagina: string; ruta: Ruta; valor: unknown }
  | { op: "cambiarApp"; ruta: Ruta; valor: unknown };

export class ErrorOperacion extends Error {
  override readonly name = "ErrorOperacion";
}

const clonar = <T>(x: T): T => structuredClone(x);
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- utilidades de árbol

export function buscarNodo(raiz: Nodo, id: string): { nodo: Nodo; padre: Nodo | null; posicion: number } | null {
  if (raiz.id === id) return { nodo: raiz, padre: null, posicion: 0 };
  const pila: Nodo[] = [raiz];
  while (pila.length) {
    const n = pila.pop()!;
    const hijos = n.hijos ?? [];
    for (let i = 0; i < hijos.length; i++) {
      if (hijos[i]!.id === id) return { nodo: hijos[i]!, padre: n, posicion: i };
      pila.push(hijos[i]!);
    }
  }
  return null;
}

/** Todos los ids de un subárbol (incluido el nodo). */
export function idsDe(nodo: Nodo): string[] {
  const out: string[] = [];
  const visitar = (n: Nodo) => {
    out.push(n.id);
    (n.hijos ?? []).forEach(visitar);
  };
  visitar(nodo);
  return out;
}

/** Un id libre en la página a partir de una base: "rejilla" → "rejilla", "rejilla_2", "rejilla_3"… */
export function idLibre(base: string, usados: Iterable<string>): string {
  const set = new Set(usados);
  const sinTildes = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const limpio = sinTildes.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^[^a-zA-Z]+/, "") || "n";
  const b = limpio.charAt(0).toLowerCase() + limpio.slice(1);
  if (!set.has(b)) return b;
  for (let i = 2; ; i++) if (!set.has(`${b}_${i}`)) return `${b}_${i}`;
}

function leerRuta(obj: unknown, ruta: Ruta): unknown {
  let x: unknown = obj;
  for (const k of ruta) {
    if (x === null || typeof x !== "object") return undefined;
    x = (x as Record<string | number, unknown>)[k];
  }
  return x;
}

/** Escribe (o quita, con undefined) en la ruta, creando objetos intermedios. */
function escribirRuta(obj: Record<string, unknown>, ruta: Ruta, valor: unknown): void {
  if (ruta.length === 0) throw new ErrorOperacion("Ruta vacía");
  let x: Record<string | number, unknown> = obj;
  for (let i = 0; i < ruta.length - 1; i++) {
    const k = ruta[i]!;
    const sig = x[k];
    if (sig === null || typeof sig !== "object") {
      if (valor === undefined) return; // quitar algo que no existe: nada que hacer
      x[k] = typeof ruta[i + 1] === "number" ? [] : {};
    }
    x = x[k] as Record<string | number, unknown>;
  }
  const ultima = ruta[ruta.length - 1]!;
  if (valor === undefined) {
    // Quitar un elemento suelto de una lista no tiene inversa exacta: se cambia la lista entera.
    if (Array.isArray(x)) throw new ErrorOperacion("Para quitar un elemento de una lista, cambia la lista entera");
    delete x[ultima];
  } else x[ultima] = clonar(valor);
}

/** Claves de nodo que la operación genérica no puede tocar (tienen operaciones propias). */
const RUTAS_PROTEGIDAS = new Set(["id", "hijos"]);

// ---------------------------------------------------------------- aplicar

export interface ResultadoOperacion {
  app: AppCargada;
  /** Operación que deshace esta. */
  inversa: Operacion;
}

function paginaDe(app: AppCargada, id: string): { pagina: Pagina; indice: number } {
  const indice = app.paginas.findIndex((p) => p.id === id);
  if (indice < 0) throw new ErrorOperacion(`La página "${id}" no existe`);
  return { pagina: app.paginas[indice]!, indice };
}

/** Copia la app y la página indicada (el resto se comparte: nunca se modifica). */
function conPaginaCopiada(app: AppCargada, id: string): { app: AppCargada; pagina: Pagina } {
  const { indice } = paginaDe(app, id);
  const paginas = [...app.paginas];
  const pagina = clonar(paginas[indice]!);
  paginas[indice] = pagina;
  return { app: { ...app, paginas }, pagina };
}

export function aplicarOperacion(app: AppCargada, o: Operacion): ResultadoOperacion {
  switch (o.op) {
    case "insertarNodo": {
      const r = conPaginaCopiada(app, o.pagina);
      const padre = buscarNodo(r.pagina.raiz, o.padre);
      if (!padre) throw new ErrorOperacion(`El nodo "${o.padre}" no existe`);
      const existentes = new Set(idsDe(r.pagina.raiz));
      const repetido = idsDe(o.nodo).find((id) => existentes.has(id));
      if (repetido) throw new ErrorOperacion(`Ya hay un nodo "${repetido}" en la página`);
      const hijos = (padre.nodo.hijos ??= []);
      const pos = Math.max(0, Math.min(o.posicion, hijos.length));
      hijos.splice(pos, 0, clonar(o.nodo));
      return { app: r.app, inversa: { op: "borrarNodo", pagina: o.pagina, nodo: o.nodo.id } };
    }
    case "borrarNodo": {
      const r = conPaginaCopiada(app, o.pagina);
      const b = buscarNodo(r.pagina.raiz, o.nodo);
      if (!b) throw new ErrorOperacion(`El nodo "${o.nodo}" no existe`);
      if (!b.padre) throw new ErrorOperacion("La raíz de la página no se puede borrar");
      b.padre.hijos!.splice(b.posicion, 1);
      if (b.padre.hijos!.length === 0) delete b.padre.hijos;
      return { app: r.app, inversa: { op: "insertarNodo", pagina: o.pagina, padre: b.padre.id, posicion: b.posicion, nodo: b.nodo } };
    }
    case "moverNodo": {
      const r = conPaginaCopiada(app, o.pagina);
      const b = buscarNodo(r.pagina.raiz, o.nodo);
      if (!b) throw new ErrorOperacion(`El nodo "${o.nodo}" no existe`);
      if (!b.padre) throw new ErrorOperacion("La raíz de la página no se puede mover");
      if (idsDe(b.nodo).includes(o.padre)) throw new ErrorOperacion("Un nodo no se puede mover dentro de sí mismo");
      const destino = buscarNodo(r.pagina.raiz, o.padre);
      if (!destino) throw new ErrorOperacion(`El nodo "${o.padre}" no existe`);
      b.padre.hijos!.splice(b.posicion, 1);
      const hijos = (destino.nodo.hijos ??= []);
      const pos = Math.max(0, Math.min(o.posicion, hijos.length));
      hijos.splice(pos, 0, b.nodo);
      if (b.padre.hijos!.length === 0 && b.padre !== destino.nodo) delete b.padre.hijos;
      return { app: r.app, inversa: { op: "moverNodo", pagina: o.pagina, nodo: o.nodo, padre: b.padre.id, posicion: b.posicion } };
    }
    case "cambiarNodo": {
      if (o.ruta.length === 0 || RUTAS_PROTEGIDAS.has(String(o.ruta[0]))) {
        throw new ErrorOperacion(`"${o.ruta.join(".")}" no se cambia así (usa insertar, mover o borrar nodo)`);
      }
      const r = conPaginaCopiada(app, o.pagina);
      const b = buscarNodo(r.pagina.raiz, o.nodo);
      if (!b) throw new ErrorOperacion(`El nodo "${o.nodo}" no existe`);
      const anterior = clonar(leerRuta(b.nodo, o.ruta));
      escribirRuta(b.nodo as unknown as Record<string, unknown>, o.ruta, o.valor);
      return { app: r.app, inversa: { op: "cambiarNodo", pagina: o.pagina, nodo: o.nodo, ruta: o.ruta, valor: anterior } };
    }
    case "crearPagina": {
      if (app.paginas.some((p) => p.id === o.pagina.id)) throw new ErrorOperacion(`Ya hay una página "${o.pagina.id}"`);
      const paginas = [...app.paginas];
      paginas.splice(Math.max(0, Math.min(o.posicion ?? paginas.length, paginas.length)), 0, clonar(o.pagina));
      return { app: { ...app, paginas }, inversa: { op: "borrarPagina", pagina: o.pagina.id } };
    }
    case "borrarPagina": {
      const { pagina, indice } = paginaDe(app, o.pagina);
      const paginas = app.paginas.filter((p) => p.id !== o.pagina);
      return { app: { ...app, paginas }, inversa: { op: "crearPagina", pagina, posicion: indice } };
    }
    case "cambiarPagina": {
      if (o.ruta.length === 0 || o.ruta[0] === "raiz" || o.ruta[0] === "id") {
        throw new ErrorOperacion(`"${o.ruta.join(".")}" no se cambia así`);
      }
      const r = conPaginaCopiada(app, o.pagina);
      const anterior = clonar(leerRuta(r.pagina, o.ruta));
      escribirRuta(r.pagina as unknown as Record<string, unknown>, o.ruta, o.valor);
      return { app: r.app, inversa: { op: "cambiarPagina", pagina: o.pagina, ruta: o.ruta, valor: anterior } };
    }
    case "cambiarApp": {
      if (o.ruta.length === 0) throw new ErrorOperacion("Ruta vacía");
      const nueva = clonar(app.app) as unknown as Record<string, unknown>;
      const anterior = clonar(leerRuta(nueva, o.ruta));
      escribirRuta(nueva, o.ruta, o.valor);
      return { app: { ...app, app: nueva as unknown as AppCargada["app"] }, inversa: { op: "cambiarApp", ruta: o.ruta, valor: anterior } };
    }
  }
}

/** Aplica varias operaciones como un bloque: si una falla, no se aplica ninguna. Inversas en orden de deshacer. */
export function aplicarOperaciones(app: AppCargada, ops: readonly Operacion[]): { app: AppCargada; inversas: Operacion[] } {
  let actual = app;
  const inversas: Operacion[] = [];
  for (const o of ops) {
    const r = aplicarOperacion(actual, o);
    actual = r.app;
    inversas.unshift(r.inversa);
  }
  return { app: actual, inversas };
}

/** Operación que inserta una copia del nodo (con ids nuevos) justo detrás del original. */
export function duplicarNodo(app: AppCargada, pagina: string, nodo: string): Operacion {
  const p = paginaDe(app, pagina).pagina;
  const b = buscarNodo(p.raiz, nodo);
  if (!b || !b.padre) throw new ErrorOperacion("Ese nodo no se puede duplicar");
  const usados = new Set(idsDe(p.raiz));
  const copia = clonar(b.nodo);
  const renombrar = (n: Nodo) => {
    n.id = idLibre(n.id.replace(/_\d+$/, ""), usados);
    usados.add(n.id);
    (n.hijos ?? []).forEach(renombrar);
  };
  renombrar(copia);
  return { op: "insertarNodo", pagina, padre: b.padre.id, posicion: b.posicion + 1, nodo: copia };
}

// ---------------------------------------------------------------- historial (deshacer / rehacer)

export interface EntradaHistorial {
  /** Texto para el usuario: "Cambiar título", "Añadir rejilla"… */
  etiqueta: string;
  hechas: Operacion[];
  inversas: Operacion[];
}

/**
 * Deshacer / rehacer sobre operaciones. Inmutable: cada método devuelve un historial nuevo y la app resultante.
 * Cambios seguidos de la misma propiedad (teclear en un campo) se agrupan en una sola entrada.
 */
export class Historial {
  constructor(
    readonly pasado: readonly EntradaHistorial[] = [],
    readonly futuro: readonly EntradaHistorial[] = [],
    readonly limite = 200,
  ) {}

  get puedeDeshacer(): boolean {
    return this.pasado.length > 0;
  }

  get puedeRehacer(): boolean {
    return this.futuro.length > 0;
  }

  hacer(app: AppCargada, ops: readonly Operacion[], etiqueta: string): { app: AppCargada; historial: Historial } {
    const r = aplicarOperaciones(app, ops);
    const ultima = this.pasado.at(-1);
    let pasado: EntradaHistorial[];
    // Solo se agrupa lo que es «seguir tecleando» en el mismo sitio: misma propiedad y misma etiqueta (crear un rol y
    // luego borrarlo tocan la misma propiedad, pero son dos pasos distintos).
    if (ultima && ops.length === 1 && ultima.hechas.length === 1 && ultima.etiqueta === etiqueta && mismaPropiedad(ultima.hechas[0]!, ops[0]!)) {
      // Agrupar: se conserva la inversa original (deshacer vuelve al valor de antes de empezar a teclear).
      pasado = [...this.pasado.slice(0, -1), { etiqueta: ultima.etiqueta, hechas: [ops[0]!], inversas: ultima.inversas }];
    } else {
      pasado = [...this.pasado, { etiqueta, hechas: [...ops], inversas: r.inversas }].slice(-this.limite);
    }
    return { app: r.app, historial: new Historial(pasado, [], this.limite) };
  }

  deshacer(app: AppCargada): { app: AppCargada; historial: Historial; etiqueta: string } | null {
    const e = this.pasado.at(-1);
    if (!e) return null;
    const r = aplicarOperaciones(app, e.inversas);
    return { app: r.app, historial: new Historial(this.pasado.slice(0, -1), [e, ...this.futuro], this.limite), etiqueta: e.etiqueta };
  }

  rehacer(app: AppCargada): { app: AppCargada; historial: Historial; etiqueta: string } | null {
    const e = this.futuro[0];
    if (!e) return null;
    const r = aplicarOperaciones(app, e.hechas);
    return { app: r.app, historial: new Historial([...this.pasado, { ...e, inversas: r.inversas }], this.futuro.slice(1), this.limite), etiqueta: e.etiqueta };
  }
}

function mismaPropiedad(a: Operacion, b: Operacion): boolean {
  if (a.op !== b.op) return false;
  if (a.op === "cambiarNodo" && b.op === "cambiarNodo") return a.pagina === b.pagina && a.nodo === b.nodo && igual(a.ruta, b.ruta);
  if (a.op === "cambiarPagina" && b.op === "cambiarPagina") return a.pagina === b.pagina && igual(a.ruta, b.ruta);
  if (a.op === "cambiarApp" && b.op === "cambiarApp") return igual(a.ruta, b.ruta);
  return false;
}
