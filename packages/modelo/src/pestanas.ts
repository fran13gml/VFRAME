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

export const paramPestana = (pestanas: string) => `${pestanas}.t`;

/** Pestañas que ve el rol (y que pasan `visible`, p. ej. su «Visible si»). */
export function pestanasVisibles(n: Nodo, rol: string | null, heredados: string[] | undefined, visible: (n: Nodo) => boolean = () => true): Nodo[] {
  const roles = rolesEfectivos(n.roles, heredados);
  return (n.hijos ?? []).filter((h) => h.tipo === "pestana" && (rol === null || rolPermitido(rolesEfectivos(h.roles, roles), rol)) && visible(h));
}

/**
 * Pestaña abierta de cada componente Pestañas de la página: id de las pestañas → id de la pestaña.
 * Se calcula una vez por petición y lo usan igual la carga de datos y el dibujo (nunca discrepan).
 */
export function pestanasActivas(pagina: Pagina, query: Record<string, string>, rol: string | null, visible?: (n: Nodo) => boolean): Map<string, string> {
  const r = new Map<string, string>();
  const ver = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    if (rol !== null && !rolPermitido(roles, rol)) return;
    if (n.tipo === "pestanas") {
      const vis = pestanasVisibles(n, rol, heredados, visible);
      const pedida = query[paramPestana(n.id)];
      const activa = vis.find((p) => p.id === pedida) ?? vis[0];
      if (activa) r.set(n.id, activa.id);
    }
    for (const h of n.hijos ?? []) ver(h, roles);
  };
  ver(pagina.raiz, pagina.roles);
  return r;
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
    // Dentro de una ficha, las pestañas son el mismo registro: no difieren nada (ver Renderizador).
    const diferida = n.tipo === "pestanas" && !enFicha && (pr.cargaDiferida ?? true) !== false;
    const ficha = enFicha || n.tipo === "formulario";
    for (const h of n.hijos ?? []) {
      // El título, contador y aviso de una pestaña cerrada se ven; su contenido, no.
      if (diferida && h.tipo === "pestana" && activas.get(n.id) !== h.id) {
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
