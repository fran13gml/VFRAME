/**
 * Personalización de un informe por el usuario final (INFORMES-DISENO.md §8, entrega I5a). Como en las rejillas:
 * las preferencias guardan solo los CAMBIOS del usuario y se aplican sobre la definición, que no cambia nunca.
 * Solo lo que el desarrollador abre en `personalizable`. El servidor limpia SIEMPRE las preferencias contra lo
 * permitido; los valores de los filtros entran como datos (nunca como fórmulas escritas por el usuario).
 */
import { z } from "zod";
import type { Informe } from "./esquema.js";

const idVelneo = z.string().regex(/^[A-Za-z0-9_]+$/);
export const OPERADORES_PERSONALIZAR = ["eq", "ne", "gt", "gte", "lt", "lte", "contains"] as const;

export const PreferenciasInforme = z
  .object({
    version: z.literal(1).default(1),
    /** Columnas de la tabla, por su fórmula (`#NAME`): las que se quitan y el orden en que se ven. */
    ocultas: z.array(z.string().max(500)).max(40).optional(),
    orden: z.array(z.string().max(500)).max(40).optional(),
    filtros: z.array(z.object({ campo: idVelneo, op: z.enum(OPERADORES_PERSONALIZAR), valor: z.string().max(200) }).strict()).max(10).optional(),
    ordenarPor: z.object({ campo: idVelneo, desc: z.boolean().default(false) }).strict().optional(),
    /** Texto propio de los textos fijos que el desarrollador deja cambiar (por su id). */
    textos: z.record(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/), z.string().max(300)).optional(),
    sinLogo: z.boolean().optional(),
  })
  .strict();
export type PreferenciasInforme = z.infer<typeof PreferenciasInforme>;

/** Versión compartida: la publica un usuario con permiso para unos roles («*»: todos, la empresa). */
export const PersonalizacionCompartida = z
  .object({ autor: z.string().max(120), roles: z.array(z.string().max(60)).min(1).max(50), preferencias: PreferenciasInforme, fecha: z.string().max(40) })
  .strict();
export type PersonalizacionCompartida = z.infer<typeof PersonalizacionCompartida>;

export const clavePreferenciasInforme = (id: string) => `informe:${id}`;

/** ¿Se puede personalizar algo? */
export function esPersonalizable(inf: Informe): boolean {
  const p = inf.personalizable;
  return !!p && (!!p.columnas || !!p.filtros?.length || !!p.orden?.length || !!p.textos?.length || !!p.logo);
}

export const puedeCompartirInforme = (inf: Informe, rol: string) => !!inf.personalizable?.compartir?.includes(rol);

/** Lo que queda de unas preferencias al cruzarlas con lo que el informe permite ahora (lo demás se tira). */
export function limpiarPreferenciasInforme(inf: Informe, crudo: unknown): PreferenciasInforme | null {
  const r = PreferenciasInforme.safeParse(crudo);
  if (!r.success) return null;
  const p = r.data;
  const cfg = inf.personalizable ?? {};
  const columnas = new Set(inf.tabla?.columnas.map((c) => c.valor) ?? []);
  const textos = new Set(cfg.textos ?? []);
  const out: PreferenciasInforme = { version: 1 };
  if (cfg.columnas && inf.tabla) {
    const ocultas = (p.ocultas ?? []).filter((v) => columnas.has(v));
    // Nunca todas fuera: una tabla sin columnas no se puede pintar.
    if (ocultas.length && ocultas.length < columnas.size) out.ocultas = [...new Set(ocultas)];
    const orden = [...new Set((p.orden ?? []).filter((v) => columnas.has(v)))];
    if (orden.length) out.orden = orden;
  }
  const filtrables = new Set(cfg.filtros ?? []);
  const filtros = (p.filtros ?? []).filter((f) => filtrables.has(f.campo));
  if (filtros.length) out.filtros = filtros;
  if (p.ordenarPor && (cfg.orden ?? []).includes(p.ordenarPor.campo)) out.ordenarPor = p.ordenarPor;
  const t = Object.fromEntries(Object.entries(p.textos ?? {}).filter(([k]) => textos.has(k)));
  if (Object.keys(t).length) out.textos = t;
  if (cfg.logo && p.sinLogo) out.sinLogo = true;
  return Object.keys(out).length > 1 ? out : null;
}

/** Texto del usuario como un literal de fórmula (entre comillas, con \\ y ' escapados): nunca se evalúa como fórmula. */
export function literalFormula(v: string): string {
  return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/**
 * El informe con las preferencias (ya limpias) aplicadas. `tipos`: tipo de cada campo de la fuente que se recorre,
 * para pasar un valor de filtro a número o a booleano cuando toca.
 */
export function personalizarInforme(inf: Informe, p: PreferenciasInforme | null, tipos: Record<string, string> = {}): Informe {
  if (!p) return inf;
  const n = structuredClone(inf);
  if (n.tabla && (p.ocultas?.length || p.orden?.length)) {
    const fuera = new Set(p.ocultas ?? []);
    const pos = new Map((p.orden ?? []).map((v, i) => [v, i]));
    const cols = n.tabla.columnas.filter((c) => !fuera.has(c.valor));
    // Las que el usuario ordenó, en su orden; las demás (nuevas del desarrollador), detrás en el suyo.
    cols.sort((a, b) => (pos.get(a.valor) ?? 1e6) - (pos.get(b.valor) ?? 1e6));
    n.tabla.columnas = cols;
  }
  const f = n.recorre ? n.datos[n.recorre] : undefined;
  if (f && f.tipo === "lista") {
    for (const x of p.filtros ?? []) {
      const t = tipos[x.campo];
      const num = Number(x.valor.replace(",", "."));
      const valor = t === "numero" && x.valor.trim() !== "" && Number.isFinite(num) ? num : t === "booleano" ? /^(s[ií]|true|1)$/i.test(x.valor.trim()) : literalFormula(x.valor);
      f.filtros.push({ campo: x.campo, op: x.op, valor });
    }
    if (p.ordenarPor) f.orden = [`${p.ordenarPor.desc ? "-" : ""}${p.ordenarPor.campo}`, ...f.orden.filter((o) => o.replace(/^-/, "") !== p.ordenarPor!.campo)];
  }
  const cambiarBandas = (cb: (e: Informe["bandas"]["titulo"] & object) => void) => {
    const b = n.bandas;
    for (const x of [b.titulo, b.cabeceraPagina, b.piePagina, b.cabeceraColumnas, b.resumen, b.sinDatos, ...(b.detalle ?? []), ...n.grupos.flatMap((g) => [g.cabecera, g.pie])]) if (x) cb(x);
  };
  if (p.textos || p.sinLogo)
    cambiarBandas((banda) => {
      banda.elementos = banda.elementos
        .filter((e) => !(p.sinLogo && e.tipo === "imagen" && e.origen === "logo"))
        .map((e) => (e.tipo === "texto" && p.textos?.[e.id] !== undefined && e.valor === undefined ? { ...e, texto: p.textos[e.id]! } : e));
    });
  return n;
}
