/**
 * El «director de orquesta» (COHERENCIA-APP.md): comprobaciones de la app COMO UN TODO, sin IA, que se ejecutan en
 * cada cambio. Cada problema dice dónde está y, si tiene arreglo claro, trae las operaciones para arreglarlo.
 *
 * 1. El contexto viaja: si una página mira una tabla con un contexto y abre la ficha de esa tabla, la ficha lleva el
 *    mismo contexto (si no, en la ficha se podría ver o guardar un registro de fuera).
 * 2. La lógica de negocio se cumple en toda la app: fichas, listas y líneas de su tabla.
 * 3. Una nota de coherencia (0–100) con la lista completa.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { contextosDePagina, cumplimientoRegla } from "./contextos.js";
import { subramasDe } from "./eventos/catalogo.js";
import type { Instruccion } from "./eventos/tipos.js";
import type { Pagina } from "./esquemas.js";
import type { Operacion } from "./operaciones.js";
import { expandirPropios } from "./propios.js";
import type { AppCargada } from "./validar.js";

export interface ProblemaCoherencia {
  tipo: "contextoPerdido" | "contextoChoca" | "reglaIncumplida";
  nivel: "error" | "aviso";
  donde: string;
  pagina?: string;
  mensaje: string;
  /** Arreglo claro (si lo hay): operaciones normales, con deshacer. */
  arreglo?: { texto: string; operaciones: Operacion[] };
}

export interface Coherencia {
  /** 100 = sin nada que arreglar. Cada error resta 10 y cada aviso 3 (mínimo 0). */
  nota: number;
  problemas: ProblemaCoherencia[];
}

/** Tabla de la que una página es ficha (su fuente «registro» principal), si la tiene. */
function tablaFicha(p: Pagina): string | null {
  for (const f of Object.values(p.fuentes ?? {})) if (f.tipo === "registro") return f.tabla;
  return null;
}

/** Páginas a las que navega una página (todos sus manejadores, también los que ponen sus listas al expandirse). */
function destinos(p: Pagina): string[] {
  const out = new Set<string>();
  const ver = (l: readonly Instruccion[]) =>
    l.forEach((i) => {
      if (i.desactivada) return;
      if (i.cmd === "navegar" && typeof i.pagina === "string" && i.pagina) out.add(i.pagina);
      subramasDe(i).forEach((s) => ver(s.lista));
    });
  for (const m of Object.values(p.manejadores ?? {})) ver(m.instrucciones);
  return [...out];
}

/** Tablas que una página lista o lee (fuentes de lista, búsqueda o registro). */
function tablasDe(p: Pagina): Set<string> {
  const t = new Set<string>();
  for (const f of Object.values(p.fuentes ?? {})) if ("tabla" in f && typeof f.tabla === "string") t.add(f.tabla);
  return t;
}

export function coherenciaApp(c: AppCargada, _esquema: EsquemaLock | null): Coherencia {
  const problemas: ProblemaCoherencia[] = [];
  const ctxs = c.app.contextos ?? {};
  const porId = new Map(c.paginas.map((p) => [p.id, p]));

  // 1. El contexto viaja de una página a la ficha que abre.
  if (Object.keys(ctxs).length) {
    for (const p0 of c.paginas) {
      const p = p0.tipo === "formulario" ? p0 : expandirPropios(p0, c.app).pagina;
      const suyos = contextosDePagina(c.app, p);
      if (!suyos.length) continue;
      const tablas = tablasDe(p);
      for (const destino of destinos(p)) {
        const q = porId.get(destino);
        if (!q || q.id === p0.id) continue;
        const t = tablaFicha(q);
        if (!t || !tablas.has(t)) continue;
        const idCtx = suyos.find((id) => ctxs[id]?.tabla === t);
        if (!idCtx) continue;
        const deQ = contextosDePagina(c.app, q);
        if (deQ.includes(idCtx)) continue;
        const otro = deQ.find((id) => ctxs[id]?.tabla === t);
        const ctx = ctxs[idCtx]!;
        const donde = `paginas/${q.id}.json › contextos`;
        if (otro)
          problemas.push({
            tipo: "contextoChoca",
            nivel: "error",
            donde,
            pagina: q.id,
            mensaje: `«${p0.titulo ?? p0.id}» abre esta ficha con «${ctx.nombre}», pero la ficha mira ${t} con «${ctxs[otro]!.nombre}»: usa una ficha para cada contexto`,
          });
        else
          problemas.push({
            tipo: "contextoPerdido",
            nivel: "error",
            donde,
            pagina: q.id,
            mensaje: `«${p0.titulo ?? p0.id}» enseña «${ctx.nombre}» y abre esta ficha, que no tiene ese contexto: en ella se podría ver o guardar un registro de fuera`,
            arreglo: { texto: `Poner «${ctx.nombre}» en la ficha`, operaciones: [{ op: "cambiarPagina", pagina: q.id, ruta: ["contextos"], valor: [...(q.contextos ?? []), idCtx] }] },
          });
      }
    }
  }

  // 2. La lógica de negocio, en toda la app (fichas, listas y líneas de su tabla).
  for (const r of c.app.logica ?? []) {
    for (const x of cumplimientoRegla(r, c.app, c.paginas))
      if (!x.cumple) problemas.push({ tipo: "reglaIncumplida", nivel: "aviso", donde: x.pagina.startsWith("listas/") ? `app.json › ${x.pagina.replace("/", " › ")}` : `paginas/${x.pagina}.json`, ...(x.pagina.startsWith("listas/") ? {} : { pagina: x.pagina }), mensaje: `No cumple «${r.texto}»: ${x.detalle}` });
  }

  // Sin duplicados (dos listas que abren la misma ficha dan el mismo problema).
  const vistos = new Set<string>();
  const unicos = problemas.filter((x) => {
    const k = `${x.tipo}|${x.donde}|${x.mensaje}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
  const nota = Math.max(0, 100 - unicos.reduce((s, x) => s + (x.nivel === "error" ? 10 : 3), 0));
  return { nota, problemas: unicos };
}

/** Para el validador: los problemas de coherencia como problemas normales. */
export function problemasDeCoherencia(c: AppCargada, esquema: EsquemaLock | null): { donde: string; mensaje: string; nivel: "error" | "aviso" }[] {
  return coherenciaApp(c, esquema).problemas.map((x) => ({ donde: x.donde, mensaje: x.mensaje, nivel: x.nivel }));
}

