/**
 * Lo que hace Velneo solo al grabar en una tabla (inspector 1.1, sondeo 11): triggers y actualizaciones.
 * Para la IA (resumen corto), para el editor y para no editar desde la web lo que calcula Velneo.
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import type { ValorFormula } from "./formulas/funciones.js";
import { evaluarValor, type ContextoValores } from "./valores.js";

const MOMENTO: Record<string, string> = { antes: "antes de", interno: "al grabar (antes de las actualizaciones)", despues: "después de" };
const OPERACION: Record<string, string> = { alta: "alta", modificacion: "modificación", baja: "baja" };

/** El campo lo escribe Velneo (calculado, actualización o trigger que lo rellena siempre): no se edita desde la web. */
export function escribeVelneo(c: Pick<CampoEsquema, "calculado" | "rellenaVelneo"> | undefined | null): boolean {
  return !!c && (c.calculado || !!c.rellenaVelneo);
}

/** Actualizaciones de otras tablas que cambian esta (de dónde salen sus acumulados). */
export function actualizacionesHacia(e: EsquemaLock | null, tabla: string) {
  if (!e) return [];
  return e.tablas.flatMap((t) => (t.actualizaciones ?? []).filter((a) => a.tabla === tabla).map((a) => ({ desde: t.id, ...a })));
}

/** Resumen para la IA: qué pasa al grabar en la tabla y qué campos llena Velneo. Vacío si no hay nada. */
export function resumenLogica(e: EsquemaLock | null, t: TablaEsquema): string {
  const l: string[] = [];
  for (const tr of t.triggers ?? []) {
    const que = tr.intencion.length ? tr.intencion.join("; ") : tr.lineas.slice(0, 3).map((x) => x.trim()).join(" / ");
    l.push(`  trigger ${MOMENTO[tr.cuando]} ${OPERACION[tr.operacion]}: ${que.slice(0, 220)}${tr.procesos.length ? ` [llama a ${tr.procesos.slice(0, 4).join(", ")}]` : ""}`);
  }
  for (const a of t.actualizaciones ?? []) {
    const comps = a.componentes.slice(0, 6).map((c) => `${c.campo} ${c.modo === "acumulado" ? "+=" : "="} ${c.formula}${c.condicion.trim() ? ` si ${c.condicion.trim()}` : ""}`);
    l.push(`  actualiza ${a.tabla ?? "?"} (por ${a.campoEnlazado}): ${comps.join("; ")}${a.componentes.length > 6 ? `; y ${a.componentes.length - 6} más` : ""}`);
  }
  const entrantes = actualizacionesHacia(e, t.id);
  if (entrantes.length) l.push(`  la actualizan: ${[...new Set(entrantes.map((a) => a.desde))].slice(0, 8).join(", ")}`);
  return l.length ? `  al grabar, Velneo hace solo:\n${l.slice(0, 14).join("\n")}` : "";
}

/**
 * Valores de una ficha nueva sacados del CONTENIDO INICIAL de cada campo en Velneo (p. ej. FCH = currentDate()).
 * Se evalúan con el lenguaje de fórmulas de Velella (sintaxis de Velneo); los textos "entre comillas dobles" de
 * Velneo se pasan a comillas simples. Lo que no se sabe evaluar (variables globales con proyecto, fun:…) se deja
 * vacío: lo pondrá Velneo si lo aplica al dar de alta. Nunca tumba la ficha.
 */
export function valoresIniciales(t: TablaEsquema | undefined, ctx: ContextoValores): Record<string, ValorFormula> {
  const r: Record<string, ValorFormula> = {};
  for (const c of t?.campos ?? []) {
    if (!c.contenidoInicial || c.calculado || c.rellenaVelneo) continue;
    const f = c.contenidoInicial.replace(/"([^"']*)"/g, "'$1'");
    try {
      const v = evaluarValor(f, ctx);
      if (v !== null && v !== "" && typeof v !== "object") r[c.id] = v;
    } catch {
      /* fórmula que Velella no sabe evaluar: se deja a Velneo */
    }
  }
  return r;
}
