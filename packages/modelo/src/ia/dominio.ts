/**
 * Dominio de una solución Velneo (IA-APP-COMPLETA.md §4.4): con 283 tablas la IA no puede verlas todas. Aquí, sin IA
 * y siempre igual para el mismo esquema:
 *  - `rankingTablas`: maestras primero, por centralidad (quién apunta a ellas, plurales, si tienen nombre) y por
 *    cercanía a las palabras del plan (objetivo y tareas);
 *  - `verDominio`: una tabla con sus maestros, sus plurales y quién apunta a ella (un salto);
 *  - `propuestaPlan`: un plan de partida sin IA, un módulo por grupo de tablas relacionadas.
 * Solo estructura: nunca datos.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { idDeTitulo } from "../plantillas-pagina.js";
import { idLibre } from "../operaciones.js";
import type { ModuloPlan, PaginaPlan, PersonaPlan, PlanApp } from "../plan-esquema.js";
import { verTablas } from "./catalogo.js";

type Tabla = EsquemaLock["tablas"][number];

export interface PuntuacionTabla {
  id: string;
  nombre: string;
  puntos: number;
  /** Tablas que apuntan a esta (punteros de otras tablas). */
  entrantes: number;
  plurales: number;
  /** Es la tabla de un plural de otra (líneas): se edita dentro de la ficha de su padre. */
  esLineas: boolean;
  /** Palabras del plan que casan con la tabla. */
  coincidencias: string[];
}

const PALABRAS_VACIAS = new Set("de del la las el los y o a en con por para que un una unos unas al se su sus mis mi lo".split(" "));
/** Palabras normalizadas (minúsculas, sin acentos), sin las vacías ni las de menos de 3 letras; con una raíz corta para casar plurales. */
export function palabras(texto: string): string[] {
  return [
    ...new Set(
      texto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/)
        .filter((p) => p.length >= 3 && !PALABRAS_VACIAS.has(p))
        .map((p) => p.replace(/(es|s)$/, "")),
    ),
  ];
}

const tieneNombre = (t: Tabla) => t.campos.some((c) => c.id === "NAME" || c.id === "NOMBRE" || c.id === "NOM");

function grafo(e: EsquemaLock) {
  const ids = new Set(e.tablas.map((t) => t.id));
  const entrantes = new Map<string, Set<string>>();
  const salientes = new Map<string, Set<string>>();
  const lineas = new Set<string>();
  for (const t of e.tablas) {
    for (const c of t.campos) {
      const d = c.enlace?.tabla;
      if (!d || d === t.id || !ids.has(d) || c.enlace?.tipo === "estatica") continue;
      (salientes.get(t.id) ?? salientes.set(t.id, new Set()).get(t.id)!).add(d);
      (entrantes.get(d) ?? entrantes.set(d, new Set()).get(d)!).add(t.id);
    }
    for (const p of t.plurales ?? []) if (p.tabla !== t.id && ids.has(p.tabla)) lineas.add(p.tabla);
  }
  return { entrantes, salientes, lineas };
}

/** Las tablas del esquema ordenadas por importancia para una app (de más a menos). */
export function rankingTablas(e: EsquemaLock, contexto: { texto?: string } = {}): PuntuacionTabla[] {
  const g = grafo(e);
  const buscadas = palabras(contexto.texto ?? "");
  return e.tablas
    .map((t) => {
      const entrantes = g.entrantes.get(t.id)?.size ?? 0;
      const plurales = t.plurales?.length ?? 0;
      const esLineas = g.lineas.has(t.id);
      const propias = new Set(palabras(`${t.nombre} ${t.singular ?? ""} ${t.id.replace(/_[A-Z]$/, "")}`));
      const coincidencias = buscadas.filter((p) => propias.has(p) || [...propias].some((q) => q.length >= 4 && p.length >= 4 && (q.startsWith(p) || p.startsWith(q))));
      // Lo que dice el desarrollador manda: una palabra suya que casa pesa más que ser una tabla muy enlazada
      // (en un vERP, las más enlazadas son empresa, usuario, configuración… que no son el centro de ninguna app).
      let puntos = Math.min(entrantes, 15) * 2 + plurales * 3 + (tieneNombre(t) ? 2 : 0) + coincidencias.length * 30;
      if (t.tipoTabla === "maestra") puntos += 3;
      if (t.tipoTabla === "historica" || t.tipoTabla === "extension") puntos -= 2;
      if (esLineas) puntos -= 1;
      if (!t.tieneIndiceId) puntos -= 1;
      return { id: t.id, nombre: t.nombre, puntos, entrantes, plurales, esLineas, coincidencias };
    })
    .sort((a, b) => b.puntos - a.puntos || a.id.localeCompare(b.id));
}

/** Una tabla con su vecindad (un salto): maestros, plurales y quién apunta a ella. Para la herramienta `ver_dominio`. */
export function verDominio(e: EsquemaLock | null, id: string): string {
  if (!e) return "Sin esquema.";
  const t = e.tablas.find((x) => x.id === id);
  if (!t) return `${id}: no existe. Tablas parecidas: ${e.tablas.filter((x) => x.id.includes(id.slice(0, 3))).map((x) => x.id).slice(0, 8).join(", ") || "—"}`;
  const g = grafo(e);
  const nombre = (x: string) => `${x} «${e.tablas.find((y) => y.id === x)?.nombre ?? "?"}»`;
  const maestros = t.campos.filter((c) => c.enlace && c.enlace.tipo !== "estatica" && c.enlace.tabla !== t.id).map((c) => `${c.id}→${nombre(c.enlace!.tabla)}`);
  const estaticas = t.campos.filter((c) => c.enlace?.tipo === "estatica").map((c) => `${c.id}→${c.enlace!.tabla}`);
  const plurales = (t.plurales ?? []).map((p) => `${p.id} «${p.nombre}» → ${nombre(p.tabla)} por ${p.indice}`);
  const padres = e.tablas.filter((x) => (x.plurales ?? []).some((p) => p.tabla === t.id)).map((x) => nombre(x.id));
  const entrantes = [...(g.entrantes.get(t.id) ?? [])].sort();
  return [
    `${t.id} «${t.nombre}»${t.tipoTabla ? ` (${t.tipoTabla})` : ""}${t.tieneIndiceId ? "" : " [sin índice ID]"}`,
    `  maestros (sus punteros): ${maestros.join(", ") || "—"}`,
    estaticas.length ? `  tablas estáticas: ${estaticas.join(", ")}` : "",
    `  plurales (sus líneas): ${plurales.join("; ") || "—"}`,
    padres.length ? `  es líneas de: ${padres.join(", ")} (se edita dentro de la ficha del padre)` : "",
    `  apuntan a ella (${entrantes.length}): ${entrantes.slice(0, 30).map(nombre).join(", ") || "—"}${entrantes.length > 30 ? ` … y ${entrantes.length - 30} más` : ""}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Tablas que una petición va a necesitar, para dárselas a la IA de entrada y ahorrar viajes de «ver_tablas»:
 * las que nombra (por id), sus líneas (plurales), de quién son líneas y sus maestros (primero los de las nombradas,
 * luego los de las líneas). Sin esquema o sin tablas nombradas, ninguna.
 */
export function tablasDePeticion(e: EsquemaLock | null, texto: string, max = 12): string[] {
  if (!e || !texto) return [];
  const existe = new Map(e.tablas.map((t) => [t.id, t]));
  const nombradas = [...new Set(texto.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) ?? [])].filter((id) => existe.has(id));
  if (!nombradas.length) return [];
  const r: string[] = [];
  const poner = (id: string | undefined) => {
    if (id && existe.has(id) && !r.includes(id) && r.length < max) r.push(id);
  };
  nombradas.forEach(poner);
  const lineas = nombradas.flatMap((id) => (existe.get(id)!.plurales ?? []).map((p) => p.tabla));
  lineas.forEach(poner);
  for (const t of e.tablas) if ((t.plurales ?? []).some((p) => nombradas.includes(p.tabla))) poner(t.id);
  const maestros = (ids: string[]) => ids.flatMap((id) => (existe.get(id)?.campos ?? []).filter((c) => c.enlace && c.enlace.tipo !== "estatica" && c.enlace.tabla !== id).map((c) => c.enlace!.tabla));
  maestros(nombradas).forEach(poner);
  maestros(lineas).forEach(poner);
  return r;
}

/** Lo que se le da a la IA de entrada para una petición: la estructura de las tablas que va a necesitar. */
export function contextoDePeticion(e: EsquemaLock | null, texto: string): string {
  const ids = tablasDePeticion(e, texto);
  if (!ids.length) return "";
  const nombradas = ids.filter((id) => new RegExp(`\\b${id}\\b`).test(texto)).slice(0, 4);
  return `# TABLAS YA CONSULTADAS PARA ESTA PETICIÓN (no las pidas con ver_tablas ni ver_dominio; consulta solo otras si de verdad te faltan)\n${verTablas(e, ids)}\n\n## Su vecindad\n${nombradas.map((id) => verDominio(e, id)).join("\n")}`;
}

/** Resumen de las tablas para el sistema de la IA: todas si son pocas; si no, las `max` primeras del ranking. */
export function resumenTablas(e: EsquemaLock, contexto: { texto?: string } = {}, max = 60): string {
  if (e.tablas.length <= max) return `Tablas (${e.tablas.length}): ${e.tablas.map((t) => `${t.id} «${t.nombre}»`).join(", ")}`;
  const r = rankingTablas(e, contexto).slice(0, max);
  return `Tablas: ${e.tablas.length}. Las ${max} más importantes para esta app (maestras y centrales primero): ${r.map((t) => `${t.id} «${t.nombre}»`).join(", ")}. El resto existe: búscalas con ver_dominio (vecindad de una tabla) o ver_tablas.`;
}

// ---------------------------------------------------------------- propuesta de plan sin IA

const ICONOS: [RegExp, string][] = [
  [/compra|proveedor|suministr/, "shopping-cart"],
  [/venta|cliente|pedido|factura|albaran/, "receipt"],
  [/articulo|producto|almacen|stock|existencia|lote/, "package"],
  [/empleado|persona|trabajador|usuario|operario/, "users"],
  [/mantenimiento|averia|orden|maquina|equipo|activo/, "wrench"],
  [/documento|fichero|archivo/, "folder-open"],
  [/agenda|cita|calendario|tarea/, "calendar"],
];
const icono = (texto: string) => ICONOS.find(([r]) => r.test(palabras(texto).join(" ")))?.[1] ?? "layout-grid";

export interface OpcionesPropuesta {
  objetivo?: string;
  personas?: PersonaPlan[];
  /** Tablas que el desarrollador ha elegido como centro de la app (si no, las del ranking). */
  tablas?: string[];
  maxModulos?: number;
}

/**
 * Plan de partida sin IA: las tablas centrales (las elegidas o las primeras del ranking que no son líneas) se agrupan
 * por sus punteros, sin contar los maestros comunes a casi todo (empresa, usuario…), que van a «Maestros». Cada tabla
 * sale como «Lista + ficha»; sus líneas (plurales) van dentro de la ficha, no como página.
 */
export function propuestaPlan(e: EsquemaLock, o: OpcionesPropuesta = {}): PlanApp {
  const personas = o.personas ?? [];
  const texto = [o.objetivo ?? "", ...personas.flatMap((p) => p.tareas)].join(" ");
  const ranking = rankingTablas(e, { texto });
  // Sin tablas elegidas: las que casan con lo contado (objetivo, tareas); si no casa ninguna, las más centrales.
  const casan = ranking.filter((t) => !t.esLineas && t.coincidencias.length > 0);
  const elegidas = (o.tablas?.length ? o.tablas.filter((id) => e.tablas.some((t) => t.id === id)) : (casan.length ? casan.slice(0, 12) : ranking.filter((t) => !t.esLineas && t.puntos > 0).slice(0, 18)).map((t) => t.id)).slice(0, 30);
  const g = grafo(e);
  // Maestros comunes: los apuntan más de un tercio de las elegidas (o de las tablas, si hay pocas elegidas).
  const umbral = Math.max(3, Math.ceil(elegidas.length / 3));
  const comunes = new Set(elegidas.filter((id) => [...(g.entrantes.get(id) ?? [])].filter((x) => elegidas.includes(x)).length >= umbral));
  const resto = elegidas.filter((id) => !comunes.has(id));
  // Grupos: componentes conexos entre las elegidas no comunes (punteros en los dos sentidos).
  const grupoDe = new Map<string, number>();
  const grupos: string[][] = [];
  for (const id of resto) {
    if (grupoDe.has(id)) continue;
    const g0: string[] = [];
    const pila = [id];
    grupoDe.set(id, grupos.length);
    while (pila.length) {
      const x = pila.pop()!;
      g0.push(x);
      for (const y of [...(g.salientes.get(x) ?? []), ...(g.entrantes.get(x) ?? [])])
        if (resto.includes(y) && !grupoDe.has(y)) {
          grupoDe.set(y, grupos.length);
          pila.push(y);
        }
    }
    grupos.push(g0);
  }
  const orden = (ids: string[]) => [...ids].sort((a, b) => ranking.findIndex((t) => t.id === a) - ranking.findIndex((t) => t.id === b));
  const max = o.maxModulos ?? 8;
  // Los grupos sueltos de una sola tabla se juntan en «Otros» si hay demasiados módulos.
  const grandes = grupos.filter((x) => x.length > 1).map(orden);
  const sueltas = orden(grupos.filter((x) => x.length === 1).flat());
  const conjuntos: { titulo?: string; ids: string[] }[] = grandes.map((ids) => ({ ids }));
  for (const id of sueltas) conjuntos.length < max - (comunes.size ? 1 : 0) ? conjuntos.push({ ids: [id] }) : (conjuntos.at(-1)?.titulo === "Otros" ? conjuntos.at(-1)!.ids.push(id) : conjuntos.push({ titulo: "Otros", ids: [id] }));
  if (comunes.size) conjuntos.push({ titulo: "Maestros", ids: orden([...comunes]) });

  const idsModulo: string[] = [];
  const idsPagina: string[] = [];
  const modulos: ModuloPlan[] = conjuntos.slice(0, max + 1).map((c) => {
    const principal = e.tablas.find((t) => t.id === c.ids[0])!;
    const titulo = c.titulo ?? principal.nombre;
    const id = idLibre(idDeTitulo(titulo), idsModulo);
    idsModulo.push(id);
    const paginas: PaginaPlan[] = c.ids.slice(0, 8).map((tid) => {
      const t = e.tablas.find((x) => x.id === tid)!;
      const pid = idLibre(idDeTitulo(t.nombre), idsPagina);
      idsPagina.push(pid, `ficha_${pid}`);
      return { id: pid, titulo: t.nombre, tipo: "listaFicha", tabla: t.id };
    });
    return { id, titulo, icono: icono(`${titulo} ${c.ids.join(" ")}`), roles: [], paginas };
  });
  return { ...(o.objetivo ? { objetivo: o.objetivo } : {}), personas, modulos, origen: { tipo: "cero", detalle: "Propuesta automática por relaciones entre tablas" } };
}
