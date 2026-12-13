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

/** Columnas de una vista guardada (mismo formato que las preferencias). */
export const ColumnasVista = z
  .object({
    orden: z.array(idVelneo).max(400).optional(),
    ocultas: z.array(idVelneo).max(400).optional(),
    anadidas: z.array(idVelneo).max(100).optional(),
    anchos: z.record(idVelneo, z.number().int().min(40).max(1200)).optional(),
  })
  .strict();
export type ColumnasVista = z.infer<typeof ColumnasVista>;

/** Parámetros de la URL que pertenecen a la rejilla (filtros, orden, búsqueda, pestaña, variables). */
const Consulta = z.record(z.string().max(200).regex(/^[a-zA-Z][a-zA-Z0-9_]*\.[A-Za-z0-9_.]+$/), z.string().max(1000));

/** «Mis vistas» (PERSONALIZACION-REJILLA §3): columnas + estado de la URL con un nombre. */
export const VistaUsuario = z
  .object({
    id: z.string().regex(/^[a-z0-9]{4,24}$/),
    nombre: z.string().min(1).max(80),
    columnas: ColumnasVista.default({}),
    consulta: Consulta.default({}),
  })
  .strict();
export type VistaUsuario = z.infer<typeof VistaUsuario>;

/** Vista compartida: la publica un usuario con permiso para unos roles. */
export const VistaCompartida = VistaUsuario.extend({ autor: z.string().max(120), roles: z.array(z.string()).min(1) }).strict();
export type VistaCompartida = z.infer<typeof VistaCompartida>;

export const PreferenciasRejilla = z
  .object({
    version: z.literal(1).default(1),
    /** Vistas guardadas por el usuario. */
    misVistas: z.array(VistaUsuario).max(50).optional(),
    /** Vista (propia o compartida) que se aplica al abrir la página sin nada en la URL. */
    vistaPorDefecto: z.string().optional(),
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
  rolesCompartenVistas?: string[] | undefined;
  camposExcluidos?: string[] | undefined;
}

/** ¿Puede este rol publicar vistas para otros? */
export const puedeCompartir = (cfg: ConfigPersonalizacion, rol: string | null) => nivelPara(cfg, rol) !== "ninguna" && rol !== null && (cfg.rolesCompartenVistas ?? []).includes(rol);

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
  if (prefs.misVistas?.length) res.misVistas = prefs.misVistas.map((v) => ({ ...v, columnas: limpiarColumnas(v.columnas, declaradas, anadibles) }));
  if (prefs.vistaPorDefecto) res.vistaPorDefecto = prefs.vistaPorDefecto;
  return res;
}

/** Igual que limpiarPreferencias, para las columnas de una vista. */
export function limpiarColumnas(c: ColumnasVista, declaradas: string[], anadibles: readonly string[]): ColumnasVista {
  const { version: _v, ...r } = limpiarPreferencias({ version: 1, ...c }, declaradas, anadibles);
  return r;
}

/** Las columnas actuales de unas preferencias (para guardarlas en una vista). */
export function columnasDe(p: PreferenciasRejilla | null): ColumnasVista {
  const r: ColumnasVista = {};
  if (p?.orden) r.orden = p.orden;
  if (p?.ocultas) r.ocultas = p.ocultas;
  if (p?.anadidas) r.anadidas = p.anadidas;
  if (p?.anchos) r.anchos = p.anchos;
  return r;
}

/**
 * Parámetros de la URL que son de una rejilla: los de sus fuentes (principal y vistas) y el de su vista de
 * usuario, sin la página (`.p`). Es lo que se guarda en «Mis vistas» y lo único que se acepta al aplicarlas.
 */
export function consultaDeRejilla(query: Record<string, string>, fuentes: string[], nodo: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(query).filter(([k]) => !k.endsWith(".p") && k !== paramVistaUsuario(nodo) && fuentes.some((f) => k.startsWith(`${f}.`))),
  );
}

/** Vista de usuario activa (id, «-» = ninguna a propósito). */
export const paramVistaUsuario = (nodo: string) => `${nodo}.mv`;

/** Clave de las preferencias de una rejilla: página + id del nodo. */
export const clavePreferencias = (pagina: string, nodo: string) => `rejilla:${pagina}/${nodo}`;
