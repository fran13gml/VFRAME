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

export const COLORES_RESALTADO = ["rojo", "ambar", "verde", "azul", "gris"] as const;
export const OPERADORES_RESALTADO = ["eq", "ne", "gt", "gte", "lt", "lte", "contains", "empty", "notEmpty"] as const;

/** Regla de resaltado de filas: «Precio > 100 en rojo». La evalúa el servidor con los datos de la fila. */
export const Resaltado = z
  .object({
    campo: idVelneo,
    op: z.enum(OPERADORES_RESALTADO),
    valor: z.string().max(200).optional(),
    color: z.enum(COLORES_RESALTADO),
  })
  .strict();
export type Resaltado = z.infer<typeof Resaltado>;

export const FormatoColumna = z
  .object({
    decimales: z.number().int().min(0).max(6).optional(),
    fecha: z.enum(["corta", "larga", "iso"]).optional(),
  })
  .strict();
export type FormatoColumna = z.infer<typeof FormatoColumna>;

/** Cómo ve el usuario la rejilla: columnas y aspecto. Es lo que guardan las preferencias y las vistas. */
const presentacion = {
  orden: z.array(idVelneo).max(400).optional(),
  ocultas: z.array(idVelneo).max(400).optional(),
  anadidas: z.array(idVelneo).max(100).optional(),
  anchos: z.record(idVelneo, z.number().int().min(40).max(1200)).optional(),
  /** Título propio de una columna. */
  titulos: z.record(idVelneo, z.string().min(1).max(60)).optional(),
  formatos: z.record(idVelneo, FormatoColumna).optional(),
  /** Columnas cuyo texto se ajusta en varias líneas. */
  ajustar: z.array(idVelneo).max(100).optional(),
  /** Columnas numéricas con total al pie (de la página). */
  totales: z.array(idVelneo).max(100).optional(),
  densidad: z.enum(["compacta", "normal", "comoda"]).optional(),
  porPagina: z.number().int().min(5).max(500).optional(),
  /** Cuántas columnas quedan fijas a la izquierda al desplazar. */
  fijas: z.number().int().min(0).max(5).optional(),
  resaltados: z.array(Resaltado).max(10).optional(),
};
const CLAVES_PRESENTACION = Object.keys(presentacion) as (keyof typeof presentacion)[];

/** Columnas y aspecto de una vista guardada (mismo formato que las preferencias). */
export const ColumnasVista = z.object(presentacion).strict();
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
    ...presentacion,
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
  formato?: FormatoColumna;
  ajustar?: boolean;
  total?: boolean;
}

export interface ConfigPersonalizacion {
  personalizacion?: NivelPersonalizacion | undefined;
  rolesPersonalizan?: string[] | undefined;
  rolesCompartenVistas?: string[] | undefined;
  rolesExportan?: string[] | undefined;
  exportar?: boolean | undefined;
  camposExcluidos?: string[] | undefined;
}

/** ¿Puede este rol exportar? Por defecto sí (exporta solo lo que ve); el desarrollador lo limita por rol. */
export const puedeExportar = (cfg: ConfigPersonalizacion, rol: string | null) => cfg.exportar !== false && (!cfg.rolesExportan?.length || (rol !== null && cfg.rolesExportan.includes(rol)));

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
    const t = prefs.titulos?.[c.campo];
    if (t) c.titulo = t;
    const f = prefs.formatos?.[c.campo];
    if (f) c.formato = f;
    if (prefs.ajustar?.includes(c.campo)) c.ajustar = true;
    if (prefs.totales?.includes(c.campo)) c.total = true;
  }
  // Nunca se quedan sin columnas.
  return cols.length ? cols : base.slice(0, 1);
}

/** Quita de unas preferencias lo que no tiene sentido (campos que no existen o no permitidos): se guarda limpio. */
export function limpiarPreferencias(prefs: PreferenciasRejilla, declaradas: string[], anadibles: readonly string[]): PreferenciasRejilla {
  const validas = new Set([...declaradas, ...anadibles]);
  const res: PreferenciasRejilla = { version: 1 };
  const lista = (l: string[] | undefined, ok: (c: string) => boolean) => {
    const r = [...new Set((l ?? []).filter(ok))];
    return r.length ? r : undefined;
  };
  const mapa = <T>(m: Record<string, T> | undefined) => {
    const r = Object.fromEntries(Object.entries(m ?? {}).filter(([c]) => validas.has(c)));
    return Object.keys(r).length ? r : undefined;
  };
  const poner = <K extends keyof PreferenciasRejilla>(k: K, v: PreferenciasRejilla[K] | undefined) => {
    if (v !== undefined) res[k] = v;
  };
  poner("orden", lista(prefs.orden, (c) => validas.has(c)));
  poner("ocultas", lista(prefs.ocultas, (c) => declaradas.includes(c)));
  poner("anadidas", lista(prefs.anadidas, (c) => anadibles.includes(c)));
  poner("anchos", mapa(prefs.anchos));
  poner("titulos", mapa(prefs.titulos));
  poner("formatos", mapa(prefs.formatos));
  poner("ajustar", lista(prefs.ajustar, (c) => validas.has(c)));
  poner("totales", lista(prefs.totales, (c) => validas.has(c)));
  poner("densidad", prefs.densidad);
  poner("porPagina", prefs.porPagina);
  poner("fijas", prefs.fijas);
  const res2 = prefs.resaltados?.filter((r) => validas.has(r.campo));
  poner("resaltados", res2?.length ? res2 : undefined);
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
  const r: Record<string, unknown> = {};
  for (const k of CLAVES_PRESENTACION) if (p?.[k] !== undefined) r[k] = p[k];
  return r as ColumnasVista;
}

/** Quita de unas preferencias todo lo de presentación (para aplicar las de una vista). */
export function sinPresentacion(p: PreferenciasRejilla): PreferenciasRejilla {
  const r: Record<string, unknown> = { ...p };
  for (const k of CLAVES_PRESENTACION) delete r[k];
  return r as PreferenciasRejilla;
}

/** ¿Cumple la fila la regla de resaltado? Comparación numérica si los dos lados son números. */
export function cumpleResaltado(r: Resaltado, fila: Record<string, unknown>): boolean {
  const v = fila[r.campo];
  const vacio = v === null || v === undefined || v === "" || v === 0 || v === false;
  if (r.op === "empty") return vacio;
  if (r.op === "notEmpty") return !vacio;
  const objetivo = r.valor ?? "";
  const a = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  const b = Number(objetivo.replace(",", "."));
  const numeros = v !== null && v !== undefined && v !== "" && objetivo !== "" && !Number.isNaN(a) && !Number.isNaN(b);
  const ta = String(v ?? "").toLowerCase();
  const tb = objetivo.toLowerCase();
  const cmp = numeros ? a - b : ta.localeCompare(tb, "es");
  switch (r.op) {
    case "eq":
      return numeros ? a === b : ta === tb;
    case "ne":
      return numeros ? a !== b : ta !== tb;
    case "gt":
      return cmp > 0;
    case "gte":
      return cmp >= 0;
    case "lt":
      return cmp < 0;
    case "lte":
      return cmp <= 0;
    case "contains":
      return ta.includes(tb);
  }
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
