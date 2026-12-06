/**
 * Deriva de esquema: qué cambió entre dos esquema.lock.json.
 * El editor cruzará esta lista con la definición de la app para el informe de impacto.
 */
import type { EsquemaLock } from "./tipos.js";

export type GravedadCambio =
  /** Algo que la app podía estar usando ha desaparecido o cambiado de tipo. */
  | "rompe"
  /** Cambio que puede alterar el comportamiento (p. ej. un rol pierde un verbo). */
  | "aviso"
  /** Novedades: tablas, campos o permisos nuevos. */
  | "info";

export interface CambioEsquema {
  gravedad: GravedadCambio;
  /** "tabla", "campo", "indice", "proceso", "busqueda", "estatica", "permiso" */
  objeto: string;
  /** Ruta legible: "ART_M", "ART_M.NAME", "rol comercial → ART_M". */
  ruta: string;
  mensaje: string;
}

function porId<T extends { id: string }>(xs: readonly T[]): Map<string, T> {
  return new Map(xs.map((x) => [x.id, x]));
}

export function compararEsquemas(antes: EsquemaLock, despues: EsquemaLock): CambioEsquema[] {
  const out: CambioEsquema[] = [];
  if (antes.huella === despues.huella) return out;
  const add = (gravedad: GravedadCambio, objeto: string, ruta: string, mensaje: string) => out.push({ gravedad, objeto, ruta, mensaje });

  // Tablas, campos e índices
  const ta = porId(antes.tablas);
  const td = porId(despues.tablas);
  for (const [id, a] of ta) {
    const d = td.get(id);
    if (!d) {
      add("rompe", "tabla", id, "La tabla ya no existe o no es accesible");
      continue;
    }
    const ca = porId(a.campos);
    const cd = porId(d.campos);
    for (const [cid, c] of ca) {
      const c2 = cd.get(cid);
      if (!c2) add("rompe", "campo", `${id}.${cid}`, "El campo ya no existe");
      else if (c2.tipo !== c.tipo) add("rompe", "campo", `${id}.${cid}`, `Tipo cambiado: ${c.tipo} → ${c2.tipo}`);
      else if (c2.velneo.longitud < c.velneo.longitud) add("aviso", "campo", `${id}.${cid}`, `Longitud reducida: ${c.velneo.longitud} → ${c2.velneo.longitud}`);
    }
    for (const cid of cd.keys()) if (!ca.has(cid)) add("info", "campo", `${id}.${cid}`, "Campo nuevo");
    const ia = porId(a.indices);
    const id2 = porId(d.indices);
    for (const iid of ia.keys()) if (!id2.has(iid)) add("rompe", "indice", `${id}#${iid}`, "El índice ya no existe");
  }
  for (const id of td.keys()) if (!ta.has(id)) add("info", "tabla", id, "Tabla nueva");

  // Procesos y búsquedas (incluidas sus variables)
  for (const [objeto, xa, xd] of [
    ["proceso", antes.procesos, despues.procesos],
    ["busqueda", antes.busquedas, despues.busquedas],
  ] as const) {
    const ma = porId(xa);
    const md = porId(xd);
    for (const [id, p] of ma) {
      const p2 = md.get(id);
      if (!p2) {
        add("rompe", objeto, id, "Ya no existe o no tiene acceso web");
        continue;
      }
      const va = porId(p.variables);
      const vd = porId(p2.variables);
      for (const [vid, v] of va) {
        const v2 = vd.get(vid);
        if (!v2) add("rompe", objeto, `${id}.${vid}`, "La variable ya no existe o es privada");
        else if (v2.tipo !== v.tipo) add("aviso", objeto, `${id}.${vid}`, `Tipo de variable cambiado: ${v.tipo} → ${v2.tipo}`);
      }
    }
    for (const id of md.keys()) if (!ma.has(id)) add("info", objeto, id, "Nuevo");
  }

  // Tablas estáticas
  const ea = porId(antes.tablasEstaticas);
  const ed = porId(despues.tablasEstaticas);
  for (const [id, e] of ea) {
    const e2 = ed.get(id);
    if (!e2) add("rompe", "estatica", id, "La tabla estática ya no existe");
    else {
      const ia = new Set(e.items.map((i) => i.id));
      for (const i of ia) if (!e2.items.some((x) => x.id === i)) add("aviso", "estatica", `${id}.${i}`, "Ítem eliminado");
    }
  }

  // Permisos por rol
  for (const [rol, pa] of Object.entries(antes.roles)) {
    const pd = despues.roles[rol];
    if (!pd) {
      add("aviso", "permiso", `rol ${rol}`, "El rol ya no está en el esquema");
      continue;
    }
    for (const [t, verbos] of Object.entries(pa.tablas)) {
      const v2 = pd.tablas[t] ?? [];
      const perdidos = verbos.filter((v) => !v2.includes(v));
      if (perdidos.length) add("aviso", "permiso", `rol ${rol} → ${t}`, `Pierde: ${perdidos.join(", ")}`);
    }
    for (const p of pa.procesos) if (!pd.procesos.includes(p)) add("aviso", "permiso", `rol ${rol} → proceso ${p}`, "Ya no puede ejecutarlo");
    for (const b of pa.busquedas) if (!pd.busquedas.includes(b)) add("aviso", "permiso", `rol ${rol} → búsqueda ${b}`, "Ya no puede ejecutarla");
  }

  const peso: Record<GravedadCambio, number> = { rompe: 0, aviso: 1, info: 2 };
  return out.sort((a, b) => peso[a.gravedad] - peso[b.gravedad] || a.ruta.localeCompare(b.ruta));
}
