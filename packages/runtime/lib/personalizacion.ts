/** Contexto de personalización de una rejilla para un rol: lo calcula SIEMPRE el servidor (seguridad). */
import {
  consultaDeRejilla,
  paramVistaUsuario,
  VistaCompartida,
  type VistaUsuario,
  columnasEfectivas,
  controlPorTipo,
  camposAnadibles,
  clavePreferencias,
  PreferenciasRejilla,
  rolesEfectivos,
  rolPermitido,
  nivelPara,
  vistaActiva,
  type ColumnaDecl,
  type ConfigPersonalizacion,
  type NivelPersonalizacion,
  type Nodo,
  type Pagina,
  type PropsVistas,
} from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { tablaEsquema } from "./velneo";

export interface ContextoPersonalizacion {
  nivel: NivelPersonalizacion;
  tabla: string | null;
  fuente: string;
  declaradas: ColumnaDecl[];
  anadibles: string[];
}

export function contextoPersonalizacion(app: AppEnEjecucion, pagina: Pagina, nodo: Nodo, rol: string, query: Record<string, string>): ContextoPersonalizacion {
  const props = (nodo.props ?? {}) as unknown as PropsVistas & ConfigPersonalizacion & { columnas: (string | ColumnaDecl)[] };
  const fuente = vistaActiva(props, query, rol).fuente;
  const f = pagina.fuentes[fuente];
  const tabla = f && f.tipo !== "busqueda" ? f.tabla : (f?.tabla ?? null);
  const declaradas = (props.columnas ?? []).map((c) => (typeof c === "string" ? { campo: c } : c));
  const nivel = nivelPara(props, rol);
  // Permiso de lectura de la tabla en el perfil de la API del rol (sin datos de ese rol: no se ofrece nada).
  const puedeLeer = !!tabla && !!app.esquema?.roles[rol]?.tablas[tabla]?.includes("GET");
  const anadibles = camposAnadibles(tabla ? tablaEsquema(app, tabla) : undefined, props, declaradas.map((c) => c.campo), puedeLeer, rol);
  return { nivel, tabla, fuente, declaradas, anadibles };
}

/**
 * Campos añadidos por el usuario que hay que pedir a Velneo, por fuente (la de la vista activa de cada rejilla).
 * Solo los que el servidor permite AHORA (preferencias manipuladas o permisos retirados no cuentan).
 */
export function camposExtraDePagina(app: AppEnEjecucion, pagina: Pagina, query: Record<string, string>, rol: string, prefs: Record<string, unknown>): Map<string, Set<string>> {
  const res = new Map<string, Set<string>>();
  const visitar = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    if (!rolPermitido(roles, rol)) return;
    if (n.tipo === "rejilla") {
      const p = PreferenciasRejilla.safeParse(prefs[clavePreferencias(pagina.id, n.id)] ?? {});
      const cx = contextoPersonalizacion(app, pagina, n, rol, query);
      if (p.success && cx.nivel === "campos") {
        const s = res.get(cx.fuente) ?? new Set<string>();
        for (const c of p.data.anadidas ?? []) if (cx.anadibles.includes(c)) s.add(c);
        res.set(cx.fuente, s);
      }
      // Las reglas de resaltado necesitan el dato de su campo aunque no sea columna visible.
      if (p.success && cx.nivel !== "ninguna") {
        const s = res.get(cx.fuente) ?? new Set<string>();
        const validos = new Set([...cx.declaradas.map((c) => c.campo), ...(cx.nivel === "campos" ? cx.anadibles : [])]);
        for (const r of p.data.resaltados ?? []) if (validos.has(r.campo)) s.add(r.campo);
        res.set(cx.fuente, s);
      }
    }
    for (const h of n.hijos ?? []) visitar(h, roles);
  };
  visitar(pagina.raiz, pagina.roles);
  return res;
}

/** Fuentes de una rejilla: la principal y las de sus vistas. */
export function fuentesDeRejilla(nodo: Nodo): string[] {
  const p = (nodo.props ?? {}) as unknown as PropsVistas;
  return [p.fuente, ...(p.vistas ?? []).map((v) => v.fuente)];
}

/**
 * Columnas que el usuario VE y se pueden filtrar u ordenar (personalización): con la rejilla personalizable,
 * cualquier columna visible de tipo filtrable vale para el filtro de cabecera y el orden. Lo recalcula el
 * servidor, así que el navegador sigue sin poder filtrar por un campo que no ve.
 */
export function columnasVisiblesFiltrables(app: AppEnEjecucion, pagina: Pagina, nodo: Nodo, rol: string, query: Record<string, string>, prefs: Record<string, unknown>): string[] {
  const cx = contextoPersonalizacion(app, pagina, nodo, rol, query);
  if (cx.nivel === "ninguna" || !cx.tabla) return [];
  const p = PreferenciasRejilla.safeParse(prefs[clavePreferencias(pagina.id, nodo.id)] ?? null);
  const t = tablaEsquema(app, cx.tabla);
  return columnasEfectivas(cx.declaradas, p.success ? p.data : null, cx.anadibles, cx.nivel)
    .map((c) => c.campo)
    .filter((c) => {
      const def = t?.campos.find((x) => x.id === c);
      return !!def && controlPorTipo(def.tipo) !== null;
    });
}

/** Usuario «técnico» del almacén donde viven las vistas compartidas. */
export const USUARIO_COMPARTIDAS = "_vistas-compartidas";

/** Vistas que puede usar un rol en una rejilla: las suyas y las compartidas con su rol. */
export function vistasDisponibles(clave: string, prefs: Record<string, unknown>, compartidas: Record<string, unknown>, rol: string): { mias: VistaUsuario[]; compartidas: VistaCompartida[]; porDefecto: string | null } {
  const p = PreferenciasRejilla.safeParse(prefs[clave] ?? null);
  const lista = Array.isArray(compartidas[clave]) ? (compartidas[clave] as unknown[]) : [];
  const comp = lista.flatMap((x) => {
    const v = VistaCompartida.safeParse(x);
    return v.success && v.data.roles.includes(rol) ? [v.data] : [];
  });
  return { mias: p.success ? (p.data.misVistas ?? []) : [], compartidas: comp, porDefecto: p.success ? (p.data.vistaPorDefecto ?? null) : null };
}

/**
 * Vista por defecto: si la URL no trae nada de una rejilla (ni su vista de usuario), se aplica la consulta de su
 * vista por defecto. Devuelve la consulta nueva o null si no hay que cambiar nada.
 */
export function consultaConVistaPorDefecto(app: AppEnEjecucion, pagina: Pagina, query: Record<string, string>, rol: string, prefs: Record<string, unknown>, compartidas: Record<string, unknown>): Record<string, string> | null {
  let cambiada: Record<string, string> | null = null;
  const visitar = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    if (!rolPermitido(roles, rol)) return;
    if (n.tipo === "rejilla" && nivelPara((n.props ?? {}) as ConfigPersonalizacion, rol) !== "ninguna") {
      const fuentes = fuentesDeRejilla(n);
      const q = cambiada ?? query;
      const tocada = paramVistaUsuario(n.id) in q || Object.keys(q).some((k) => fuentes.some((f) => k.startsWith(`${f}.`)));
      if (!tocada) {
        const d = vistasDisponibles(clavePreferencias(pagina.id, n.id), prefs, compartidas, rol);
        const v = d.porDefecto ? [...d.mias, ...d.compartidas].find((x) => x.id === d.porDefecto) : undefined;
        if (v) cambiada = { ...q, ...consultaDeRejilla(v.consulta, fuentes, n.id), [paramVistaUsuario(n.id)]: v.id };
      }
    }
    for (const h of n.hijos ?? []) visitar(h, roles);
  };
  visitar(pagina.raiz, pagina.roles);
  return cambiada;
}

/** Filas por página que ha elegido el usuario en cada rejilla (fuente de la vista activa → límite). */
export function limitesDePagina(app: AppEnEjecucion, pagina: Pagina, query: Record<string, string>, rol: string, prefs: Record<string, unknown>): Map<string, number> {
  const res = new Map<string, number>();
  const visitar = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    if (!rolPermitido(roles, rol)) return;
    if (n.tipo === "rejilla") {
      const p = PreferenciasRejilla.safeParse(prefs[clavePreferencias(pagina.id, n.id)] ?? null);
      const cx = contextoPersonalizacion(app, pagina, n, rol, query);
      if (p.success && p.data.porPagina && cx.nivel !== "ninguna") res.set(cx.fuente, p.data.porPagina);
    }
    for (const h of n.hijos ?? []) visitar(h, roles);
  };
  visitar(pagina.raiz, pagina.roles);
  return res;
}
