/**
 * Personalización de rejillas por usuario (PERSONALIZACION-REJILLA.md), tanda A: columnas.
 *
 * Las preferencias guardan solo los CAMBIOS del usuario sobre la definición del desarrollador (orden, ocultas,
 * anchos, campos añadidos). Así, una columna nueva del desarrollador le llega igualmente, un campo que desaparece
 * del esquema se ignora y «Restablecer» es borrar las preferencias.
 *
 * Seguridad: lo que el usuario puede ver se recalcula SIEMPRE en el servidor con `camposAnadibles`; unas
 * preferencias manipuladas no dan acceso a nada que el rol no pueda leer.
 */
import { z } from "zod";
import type { TablaEsquema } from "@velneo-builder/conector";
const idVelneo = z.string().regex(/^[A-Za-z0-9_]+$/);

export const NIVELES_PERSONALIZACION = ["ninguna", "columnas", "campos"] as const;
export type NivelPersonalizacion = (typeof NIVELES_PERSONALIZACION)[number];

export const PreferenciasRejilla = z
  .object({
    version: z.literal(1).default(1),
    /** Orden de las columnas que ha elegido el usuario (las que no estén, en su sitio de la definición, al final). */
    orden: z.array(idVelneo).max(400).optional(),
    /** Columnas de la definición que el usuario ha ocultado. */
    ocultas: z.array(idVelneo).max(400).optional(),
    /** Campos de la tabla que el usuario ha añadido (solo con nivel «campos» y permiso). */
    anadidas: z.array(idVelneo).max(100).optional(),
    /** Anchos en píxeles. */
    anchos: z.record(idVelneo, z.number().int().min(40).max(1200)).optional(),
  })
  .strict();
export type PreferenciasRejilla = z.infer<typeof PreferenciasRejilla>;

export interface ColumnaDecl {
  campo: string;
  titulo?: string | undefined;
  ancho?: number | undefined;
}
export interface ColumnaEfectiva {
  campo: string;
  titulo: string | undefined;
  ancho: number | undefined;
  /** Añadida por el usuario (no está en la definición). */
  anadida: boolean;
}

export interface ConfigPersonalizacion {
  personalizacion?: NivelPersonalizacion | undefined;
  rolesPersonalizan?: string[] | undefined;
  camposExcluidos?: string[] | undefined;
}

/** Nivel efectivo para un rol: sin el rol, «ninguna». */
export function nivelPara(cfg: ConfigPersonalizacion, rol: string | null): NivelPersonalizacion {
  const nivel = cfg.personalizacion ?? "columnas";
  if (nivel === "ninguna") return nivel;
  if (cfg.rolesPersonalizan?.length && (rol === null || !cfg.rolesPersonalizan.includes(rol))) return "ninguna";
  return nivel;
}

/**
 * Campos que el usuario puede AÑADIR: los de la tabla que el rol puede leer (permiso de lectura de la tabla en
 * su perfil de la API), menos los excluidos por el desarrollador y los que ya son columnas.
 * [VALIDAR] permisos por campo del perfil (la API los aplica en escritura con forbiddenFields; en lectura, por ver).
 */
export function camposAnadibles(tabla: TablaEsquema | undefined, cfg: ConfigPersonalizacion, declaradas: string[], puedeLeerTabla: boolean, rol: string | null): string[] {
  if (!tabla || !puedeLeerTabla || nivelPara(cfg, rol) !== "campos") return [];
  const excl = new Set([...(cfg.camposExcluidos ?? []), ...declaradas]);
  return tabla.campos.filter((c) => !excl.has(c.id)).map((c) => c.id);
}

/** Columnas que ve el usuario: definición + sus cambios, filtrado por lo que puede ver ahora mismo. */
export function columnasEfectivas(declaradas: ColumnaDecl[], prefs: PreferenciasRejilla | null, anadibles: readonly string[], nivel: NivelPersonalizacion): ColumnaEfectiva[] {
  const base: ColumnaEfectiva[] = declaradas.map((c) => ({ campo: c.campo, titulo: c.titulo, ancho: c.ancho, anadida: false }));
  if (!prefs || nivel === "ninguna") return base;
  const ocultas = new Set(prefs.ocultas ?? []);
  const permitidas = new Set(anadibles);
  let cols = base.filter((c) => !ocultas.has(c.campo));
  if (nivel === "campos") {
    for (const a of prefs.anadidas ?? []) if (permitidas.has(a) && !cols.some((c) => c.campo === a)) cols.push({ campo: a, titulo: undefined, ancho: undefined, anadida: true });
  }
  if (prefs.orden?.length) {
    const pos = new Map(prefs.orden.map((c, i) => [c, i]));
    // Las que el usuario no ha ordenado (p. ej. nuevas del desarrollador) van detrás, en su orden.
    cols = cols.map((c, i) => ({ c, k: pos.get(c.campo) ?? prefs.orden!.length + i })).sort((a, b) => a.k - b.k).map((x) => x.c);
  }
  for (const c of cols) {
    const w = prefs.anchos?.[c.campo];
    if (w) c.ancho = w;
  }
  // Nunca se quedan sin columnas.
  return cols.length ? cols : base.slice(0, 1);
}

/** Quita de unas preferencias lo que no tiene sentido (campos que no existen o no permitidos): se guarda limpio. */
export function limpiarPreferencias(prefs: PreferenciasRejilla, declaradas: string[], anadibles: readonly string[]): PreferenciasRejilla {
  const validas = new Set([...declaradas, ...anadibles]);
  const res: PreferenciasRejilla = { version: 1 };
  const orden = prefs.orden?.filter((c) => validas.has(c));
  const ocultas = prefs.ocultas?.filter((c) => declaradas.includes(c));
  const anadidas = prefs.anadidas?.filter((c) => anadibles.includes(c));
  const anchos = prefs.anchos ? Object.fromEntries(Object.entries(prefs.anchos).filter(([c]) => validas.has(c))) : undefined;
  if (orden?.length) res.orden = [...new Set(orden)];
  if (ocultas?.length) res.ocultas = [...new Set(ocultas)];
  if (anadidas?.length) res.anadidas = [...new Set(anadidas)];
  if (anchos && Object.keys(anchos).length) res.anchos = anchos;
  return res;
}

/** Clave de las preferencias de una rejilla: página + id del nodo. */
export const clavePreferencias = (pagina: string, nodo: string) => `rejilla:${pagina}/${nodo}`;
