/**
 * Pestañas (componente `pestanas` con hijos `pestana`): qué pestaña está abierta y qué datos hacen falta.
 * La abierta va en la URL (`<id de las pestañas>.t=<id de la pestaña>`); sin parámetro (o si el usuario no la
 * puede ver) se abre la primera visible. Con carga diferida (por defecto), lo que solo está dentro de las
 * pestañas cerradas no se pide a Velneo; si una pestaña cerrada muestra `fuentes.x.total` en su título o
 * contador, de esa fuente solo se pide el total.
 */
import type { Nodo, Pagina } from "./esquemas.js";
import { vistaActiva, type PropsVistas } from "./rejilla/vistas.js";
import { rolesEfectivos, rolPermitido } from "./visibilidad.js";

/** En la URL: la pestaña abierta, el elemento de la pila o las secciones abiertas del acordeón (separadas por comas; `-` = ninguna). */
export const paramPestana = (pestanas: string) => `${pestanas}.t`;

/** Contenedores con hijos que se abren y se cierran: los hijos de cada uno. */
export const HIJOS_ABRIBLES: Record<string, string> = { pestanas: "pestana", pila: "elementoPila", acordeon: "seccionAcordeon", pasos: "paso" };

/** Contenedores que nunca difieren datos: los pasos son un solo formulario (lo escrito en cada paso no se pierde). */
const NUNCA_DIFIEREN = new Set(["pasos"]);

/** Una fórmula que necesita datos (`#CAMPO` o `fuentes.x`) no se puede decidir antes de pedirlos. */
export const dependeDeDatos = (f: unknown) => typeof f === "string" && /#|\bfuentes\./.test(f);

export interface OpcionesActivas {
  /** Evalúa una fórmula con los valores de antes de pedir datos (param, sesión, entradas, filtros). */
  evaluar?: (formula: string) => unknown;
  /** Secciones de un acordeón que el usuario dejó abiertas (si recuerda). */
  recordado?: (acordeon: string) => string[] | undefined;
  /** Lienzo: acordeones desplegados y pilas con todos sus datos (se elige el elemento al diseñar). */
  todoAbierto?: boolean;
}

/** ¿Está abierto (se pinta) este hijo? Sin decisión (pila según datos), todos. */
export function hijoAbierto(activas: Map<string, string>, contenedor: Nodo, hijo: string): boolean {
  const v = activas.get(contenedor.id);
  if (v === undefined) return true;
  return contenedor.tipo === "acordeon" ? v.split(",").includes(hijo) : v === hijo;
}

/** Pestañas que ve el rol (y que pasan `visible`, p. ej. su «Visible si»). */
export function pestanasVisibles(n: Nodo, rol: string | null, heredados: string[] | undefined, visible: (n: Nodo) => boolean = () => true): Nodo[] {
  const roles = rolesEfectivos(n.roles, heredados);
  return (n.hijos ?? []).filter((h) => h.tipo === "pestana" && (rol === null || rolPermitido(rolesEfectivos(h.roles, roles), rol)) && visible(h));
}

/**
 * Pestaña abierta de cada componente Pestañas de la página: id de las pestañas → id de la pestaña.
 * Se calcula una vez por petición y lo usan igual la carga de datos y el dibujo (nunca discrepan).
 */
export function pestanasActivas(pagina: Pagina, query: Record<string, string>, rol: string | null, visible?: (n: Nodo) => boolean, opciones: OpcionesActivas = {}): Map<string, string> {
  const r = new Map<string, string>();
  const ver = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    if (rol !== null && !rolPermitido(roles, rol)) return;
    if (n.tipo === "pestanas" || n.tipo === "pasos") {
      const vis = n.tipo === "pestanas" ? pestanasVisibles(n, rol, heredados, visible) : (n.hijos ?? []).filter((h) => h.tipo === "paso" && (rol === null || rolPermitido(rolesEfectivos(h.roles, roles), rol)) && (!visible || visible(h)));
      const pedida = query[paramPestana(n.id)];
      const activa = vis.find((p) => p.id === pedida) ?? vis[0];
      if (activa) r.set(n.id, activa.id);
    }
    if (n.tipo === "pila" && !opciones.todoAbierto) {
      const els = (n.hijos ?? []).filter((h) => h.tipo === "elementoPila" && (rol === null || rolPermitido(rolesEfectivos(h.roles, roles), rol)) && (!visible || visible(h)));
      const pedida = query[paramPestana(n.id)];
      const segun = (n.props as { mostrarSegun?: string } | undefined)?.mostrarSegun;
      const porDefecto = () => els.find((e) => (e.props as { porDefecto?: boolean } | undefined)?.porDefecto);
      const pedido = els.find((e) => e.id === pedida);
      if (pedido) r.set(n.id, pedido.id);
      else if (!segun) {
        if (els[0]) r.set(n.id, els[0].id);
      } else if (!dependeDeDatos(segun) && opciones.evaluar && !els.some((e) => dependeDeDatos((e.props as { valor?: unknown } | undefined)?.valor))) {
        const v = opciones.evaluar(segun);
        const e = els.find((x) => igual(opciones.evaluar!(String((x.props as { valor?: unknown } | undefined)?.valor ?? "")), v)) ?? porDefecto();
        r.set(n.id, e?.id ?? "");
      }
      // Según datos (#CAMPO, fuentes.x): se decide al pintar y se piden los datos de todos.
    }
    if (n.tipo === "acordeon") {
      const pr = (n.props ?? {}) as { soloUna?: boolean };
      const secs = (n.hijos ?? []).filter((h) => h.tipo === "seccionAcordeon" && (rol === null || rolPermitido(rolesEfectivos(h.roles, roles), rol)) && (!visible || visible(h)));
      const ids = new Set(secs.map((s) => s.id));
      const pedida = query[paramPestana(n.id)];
      let abiertas =
        pedida !== undefined
          ? pedida.split(",").filter((x) => ids.has(x))
          : (opciones.recordado?.(n.id)?.filter((x) => ids.has(x)) ?? secs.filter((s) => (s.props as { abierta?: boolean } | undefined)?.abierta).map((s) => s.id));
      if (pr.soloUna) abiertas = abiertas.slice(0, 1);
      if (opciones.todoAbierto) abiertas = [...ids];
      r.set(n.id, abiertas.join(","));
    }
    for (const h of n.hijos ?? []) ver(h, roles);
  };
  ver(pagina.raiz, pagina.roles);
  return r;
}

/** Como compara Velneo: números y textos numéricos iguales, sin distinguir tipo. */
function igual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return false;
  return String(a) === String(b);
}

const REF = /\bfuentes\.([A-Za-z_][A-Za-z0-9_]*)(?:\.([A-Za-z_][A-Za-z0-9_]*))?/g;

/** Fuentes que nombra un valor (props, fórmulas): `completas` las necesitan enteras; `totales`, solo el total. */
function referencias(v: unknown, fuentes: Set<string>, completas: Set<string>, totales: Set<string>, nombreDirecto = true) {
  if (typeof v === "string") {
    if (nombreDirecto && fuentes.has(v)) completas.add(v);
    for (const m of v.matchAll(REF)) {
      if (!fuentes.has(m[1]!)) continue;
      if (m[2] === "total" || m[2] === "hayMas") totales.add(m[1]!);
      else completas.add(m[1]!);
    }
  } else if (Array.isArray(v)) for (const x of v) referencias(x, fuentes, completas, totales, nombreDirecto);
  else if (v && typeof v === "object") for (const x of Object.values(v)) referencias(x, fuentes, completas, totales, nombreDirecto);
}

/**
 * Qué fuentes no se piden (`omitir`) y de cuáles solo el total (`soloTotal`): las de vistas de rejilla no
 * elegidas y las que solo usa el contenido de pestañas cerradas (con carga diferida). Una fuente que se usa en
 * cualquier otro sitio (otro componente, un manejador, una variable) se pide entera.
 */
export function fuentesDiferidas(pagina: Pagina, query: Record<string, string>, rol: string | null, activas: Map<string, string> = pestanasActivas(pagina, query, rol)): { omitir: Set<string>; soloTotal: Set<string> } {
  const fuentes = new Set(Object.keys(pagina.fuentes ?? {}));
  const candidatas = new Set<string>();
  const completas = new Set<string>();
  const totales = new Set<string>();
  const ver = (n: Nodo, cerrada: boolean, enFicha = false) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    // Lo que se dibuja de este nodo: en una pestaña cerrada solo cuenta para saber qué no pedir.
    const c = new Set<string>();
    const t = new Set<string>();
    if (n.tipo === "rejilla") {
      const p = pr as unknown as PropsVistas;
      const activa = vistaActiva(p, query, rol);
      for (const v of [p.fuente, ...(p.vistas ?? []).map((x) => x.fuente)]) if (v !== activa.fuente) candidatas.add(v);
      c.add(activa.fuente);
      const { fuente: _f, vistas: _v, ...resto } = pr;
      referencias(resto, fuentes, c, t);
    } else referencias(pr, fuentes, c, t);
    referencias([n.visibleSi, (n as { activoSi?: unknown }).activoSi], fuentes, c, t, false);
    if (cerrada) for (const f of [...c, ...t]) candidatas.add(f);
    else {
      for (const f of c) completas.add(f);
      for (const f of t) totales.add(f);
    }
    // Dentro de una ficha, pestañas, pilas y acordeones son el mismo registro: no difieren nada (ver Renderizador).
    const diferida = n.tipo in HIJOS_ABRIBLES && !NUNCA_DIFIEREN.has(n.tipo) && !enFicha && (pr.cargaDiferida ?? true) !== false;
    const ficha = enFicha || n.tipo === "formulario";
    for (const h of n.hijos ?? []) {
      // El título, contador y aviso de una pestaña (o sección) cerrada se ven; su contenido, no.
      if (diferida && h.tipo === HIJOS_ABRIBLES[n.tipo] && !hijoAbierto(activas, n, h.id)) {
        const pp = (h.props ?? {}) as Record<string, unknown>;
        referencias(pp, fuentes, completas, totales);
        referencias(h.visibleSi, fuentes, completas, totales, false);
        for (const x of h.hijos ?? []) ver(x, true, ficha);
      } else ver(h, cerrada, ficha);
    }
  };
  ver(pagina.raiz, false);
  // Manejadores y variables pueden leer cualquier fuente: esas se piden enteras.
  referencias([pagina.manejadores ?? {}, pagina.variables ?? {}], fuentes, completas, totales, false);
  const omitir = new Set<string>();
  const soloTotal = new Set<string>();
  for (const f of candidatas) {
    if (completas.has(f)) continue;
    if (totales.has(f)) soloTotal.add(f);
    else omitir.add(f);
  }
  return { omitir, soloTotal };
}
