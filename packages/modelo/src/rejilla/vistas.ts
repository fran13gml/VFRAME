/**
 * Vistas de una rejilla (FILTROS-REJILLA §3, capa 1): pestañas sobre la rejilla, cada una con su fuente.
 * La vista elegida va en la URL (`<fuente principal>.v=<id>`). Solo se cargan los datos de la vista elegida,
 * y una vista sin el rol no existe para ese usuario (ni pestaña ni datos).
 */
import type { Pagina } from "../esquemas.js";
import { fuentesDiferidas } from "../pestanas.js";

export interface VistaDecl {
  id: string;
  texto: string;
  fuente: string;
  roles?: string[];
  mostrando?: string;
}
export interface PropsVistas {
  fuente: string;
  textoVistaPrincipal?: string;
  vistas?: VistaDecl[];
}
export interface VistaResuelta {
  /** "" = la fuente principal. */
  id: string;
  texto: string;
  fuente: string;
  /** «Mostrando: …» de la vista (listas reutilizables). */
  mostrando?: string;
}

export const paramVista = (fuentePrincipal: string) => `${fuentePrincipal}.v`;

/** Vistas que ve el rol, empezando por la principal. */
export function vistasVisibles(p: PropsVistas, rol: string | null): VistaResuelta[] {
  const principal: VistaResuelta = { id: "", texto: p.textoVistaPrincipal || "Todos", fuente: p.fuente };
  const extra = (p.vistas ?? []).filter((v) => !v.roles?.length || (rol !== null && v.roles.includes(rol)));
  return [principal, ...extra.map((v) => ({ id: v.id, texto: v.texto, fuente: v.fuente, ...(v.mostrando ? { mostrando: v.mostrando } : {}) }))];
}

/** Vista elegida en la URL (la principal si no hay o no es válida para el rol). */
export function vistaActiva(p: PropsVistas, query: Record<string, string>, rol: string | null): VistaResuelta {
  const visibles = vistasVisibles(p, rol);
  const id = query[paramVista(p.fuente)] ?? "";
  return visibles.find((v) => v.id === id) ?? visibles[0]!;
}

/**
 * Fuentes que NO hay que cargar: las de vistas no elegidas (o sin rol) y las que solo usan pestañas cerradas,
 * salvo que otra cosa de la página las use. Ver `fuentesDiferidas` (pestanas.ts), que además dice de cuáles
 * basta con el total.
 */
export function fuentesNoCargadas(pagina: Pagina, query: Record<string, string>, rol: string | null): Set<string> {
  return fuentesDiferidas(pagina, query, rol).omitir;
}
