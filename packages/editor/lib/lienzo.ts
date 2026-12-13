/**
 * Lógica pura del lienzo (LIENZO.md, tanda 2): dónde cae lo que se arrastra, si puede caer ahí, envolver en un
 * layout, quitarlo y pegar con ids nuevos. Todo devuelve OPERACIONES normales (deshacer/rehacer incluidos).
 */
import { buscarNodo, declaracion, idLibre, idsDe, type Nodo, type Operacion, type Pagina, type TipoLayout } from "@velneo-builder/modelo";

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
  if (moviendo) {
    const m = buscarNodo(pagina.raiz, moviendo);
    if (m && idsDe(m.nodo).includes(padre)) return { ok: false, motivo: "No se puede meter un componente dentro de sí mismo" };
  }
  if (tipo === "campo" && !dentroDeFormulario(pagina, padre)) return { ok: false, motivo: "Un campo va dentro de un formulario (ficha): suéltalo dentro de una ficha" };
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
  const id = idLibre("layout", idsDe(pagina.raiz));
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
  const usados = new Set(idsDe(pagina.raiz));
  const nodo = JSON.parse(JSON.stringify(copia)) as Nodo;
  const renombrar = (n: Nodo) => {
    n.id = idLibre(n.id.replace(/_\d+$/, ""), usados);
    usados.add(n.id);
    (n.hijos ?? []).forEach(renombrar);
  };
  renombrar(nodo);
  return { op: { op: "insertarNodo", pagina: pagina.id, padre, posicion, nodo }, id: nodo.id };
}
