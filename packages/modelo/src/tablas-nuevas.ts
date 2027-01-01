/**
 * Tablas que el plan necesita y no existen en Velneo: cuáles son y cómo crearlas en vDevelop, paso a paso y con los
 * campos bien definidos (tipo de vDevelop, longitud, decimales, enlaces, contenido inicial, índices y plurales).
 * Cuando la tabla aparece en el esquema (el editor lo vigila), deja de estar pendiente y sus páginas se generan.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import type { CampoNuevoPlan, PlanApp, TablaNuevaPlan } from "./plan-esquema.js";

export interface TablaPendiente {
  id: string;
  /** Su definición en el plan (null = el plan la usa pero nadie la ha definido aún). */
  definicion: TablaNuevaPlan | null;
  /** Páginas del plan que la esperan. */
  paginas: string[];
}

/** Tablas que usa el plan (o define como nuevas) y no están en el esquema, en el orden en que hay que crearlas. */
export function tablasPendientes(plan: PlanApp | null | undefined, esquema: EsquemaLock | null): TablaPendiente[] {
  if (!plan || !esquema) return [];
  const existe = new Set(esquema.tablas.map((t) => t.id));
  const defs = new Map((plan.tablasNuevas ?? []).map((t) => [t.id, t]));
  const r = new Map<string, TablaPendiente>();
  for (const m of plan.modulos)
    for (const p of m.paginas)
      if (p.tabla && !existe.has(p.tabla)) {
        const x = r.get(p.tabla) ?? { id: p.tabla, definicion: defs.get(p.tabla) ?? null, paginas: [] };
        x.paginas.push(p.titulo);
        r.set(p.tabla, x);
      }
  for (const [id, d] of defs) if (!existe.has(id) && !r.has(id)) r.set(id, { id, definicion: d, paginas: [] });
  // Primero las maestras: una tabla que apunta a otra nueva va después de ella.
  const lista = [...r.values()];
  const orden: TablaPendiente[] = [];
  const visitar = (t: TablaPendiente, camino: Set<string>) => {
    if (orden.includes(t) || camino.has(t.id)) return;
    camino.add(t.id);
    for (const c of t.definicion?.campos ?? []) {
      const dep = c.tipo === "puntero" && c.tabla ? lista.find((x) => x.id === c.tabla) : undefined;
      if (dep) visitar(dep, camino);
    }
    orden.push(t);
  };
  for (const t of lista) visitar(t, new Set());
  return orden;
}

/** Tipo de vDevelop de un campo nuevo, en palabras. */
export function tipoVdevelop(c: CampoNuevoPlan): string {
  switch (c.tipo) {
    case "codigo":
      return "Numérico, sin decimales, autonumérico (es el código: índice ID de clave única)";
    case "alfa":
      return `Alfa 256, longitud ${c.longitud ?? 64}`;
    case "numero":
      return `Numérico${c.decimales ? `, ${c.decimales} decimales` : ", sin decimales"}`;
    case "fecha":
      return "Fecha";
    case "fechaHora":
      return "Tiempo (fecha y hora)";
    case "hora":
      return "Hora";
    case "booleano":
      return "Booleano";
    case "textoLargo":
      return "Objeto texto";
    case "imagen":
      return "Objeto dibujo (imagen)";
    case "binario":
      return "Objeto binario";
    case "puntero":
      return `Numérico, sin decimales, enlazado a la tabla maestra ${c.tabla ?? "?"} (propiedad «Tabla enlazada»: puntero a maestro)`;
    case "estatica":
      return `Alfa 40, enlazado a la tabla estática ${c.tabla ?? "?"}`;
  }
}

const TIPO_INDICE: Record<string, string> = { clave_unica: "Clave única", acepta_repetidas: "Acepta repetidas", palabras: "Palabras", trozos_palabras: "Trozos de palabras" };
const TIPO_TABLA: Record<string, string> = { maestra: "Maestra", submaestra: "Submaestra", historica: "Histórica", arbolada: "Arbolada" };

/** Pasos para crear la tabla en vDevelop (y darle permisos), uno por línea. */
export function pasosTablaNueva(t: TablaNuevaPlan, roles: readonly string[] = []): string[] {
  const campos = t.campos.some((c) => c.id === "ID") ? t.campos : [{ id: "ID", nombre: "Código", tipo: "codigo" as const }, ...t.campos];
  const indices = t.indices.some((i) => i.id === "ID") ? t.indices : [{ id: "ID", tipo: "clave_unica" as const, partes: ["ID"] }, ...t.indices];
  // Un puntero sin índice no deja buscar sus registros desde el maestro (ni hacer plurales): se añade uno.
  for (const c of campos)
    if (c.tipo === "puntero" && !indices.some((i) => i.partes[0] === c.id)) indices.push({ id: c.id, tipo: "acepta_repetidas", partes: [c.id] });
  return [
    `En vDevelop, en el proyecto de DATOS: nueva tabla ${t.id}. Nombre «${t.nombre}»${t.singular ? `, singular «${t.singular}»` : ""}. Tipo: ${TIPO_TABLA[t.tipo] ?? "Maestra"}. En disco (no en memoria).${t.para ? ` Para qué: ${t.para}` : ""}`,
    `Campos (${campos.length}):`,
    ...campos.map((c) => `  · ${c.id} — «${c.nombre}»: ${tipoVdevelop(c)}${c.contenidoInicial ? `. Contenido inicial: ${c.contenidoInicial}` : ""}${c.notas ? `. ${c.notas}` : ""}`),
    `Índices (${indices.length}):`,
    ...indices.map((i) => `  · ${i.id}: ${TIPO_INDICE[i.tipo] ?? i.tipo}, partes: ${i.partes.join(", ")}`),
    ...(t.plurales.length ? ["Plurales (las líneas de esta tabla):", ...t.plurales.map((p) => `  · ${p.id} «${p.nombre}»: tabla ${p.tabla}, por el índice ${p.indice} (su campo ${p.campo} apunta a ${t.id})`)] : []),
    "En la tabla, marca «Acceso web» (si no, la API no la publica)",
    `En vAdmin, ruta de la API: en el perfil de seguridad de ${roles.length ? `cada rol que la use (${roles.join(", ")})` : "cada rol que la use"}, permite leer, dar altas, modificar y eliminar en ${t.id}`,
    "Guarda el proyecto: el editor de Velella lo detecta solo (o «Actualizar ahora» en el indicador del esquema) y ya podrás generar sus páginas",
  ];
}
