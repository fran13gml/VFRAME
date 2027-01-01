/**
 * Correcciones del esbozo sin rehacerlo entero (más rápido y más barato):
 * - `autoCorregir`: Velella arregla solo los nombres de campo o tabla mal escritos cuando hay UN candidato claro
 *   (mayúsculas, una letra de diferencia, o el nombre en vez del id).
 * - `conPistas`: a los errores que quedan les añade los candidatos del esquema, para que la IA no tenga que consultar.
 * - `aplicarReemplazos`: la IA manda solo los cambios («buscar» → «poner») sobre su último esbozo.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import type { Problema } from "../validar.js";

type Tabla = EsquemaLock["tablas"][number];

const RE_CAMPO = /^([A-Z][A-Z0-9_]*)\.([A-Za-z0-9_]+) no existe/;
const RE_TABLA = /^La tabla ([A-Za-z0-9_]+) no existe/;

function distancia(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Candidatos para un id que no existe, del más al menos parecido. */
function parecidos(mal: string, opciones: { id: string; nombre?: string }[]): string[] {
  const m = normal(mal);
  const puntos = opciones.map((o) => {
    const id = normal(o.id);
    const nombre = normal(o.nombre ?? "");
    const p = id === m || nombre === m ? 0 : distancia(id, m) <= 1 ? 1 : id.includes(m) || m.includes(id) || (nombre && (nombre.includes(m) || m.includes(nombre))) ? 2 : distancia(id, m) === 2 ? 3 : 9;
    return { id: o.id, p };
  });
  return puntos
    .filter((x) => x.p < 9)
    .sort((a, b) => a.p - b.p)
    .map((x) => x.id);
}

/** El candidato seguro (único con el parecido máximo, y ese parecido es 0 o 1), o null. */
function seguro(mal: string, opciones: { id: string; nombre?: string }[]): string | null {
  const m = normal(mal);
  const fuertes = opciones.filter((o) => normal(o.id) === m || normal(o.nombre ?? "") === m);
  if (fuertes.length === 1) return fuertes[0]!.id;
  if (fuertes.length > 1) return null;
  if (m.length < 4) return null;
  const cerca = opciones.filter((o) => distancia(normal(o.id), m) <= 1);
  return cerca.length === 1 ? cerca[0]!.id : null;
}

interface Fallo {
  tipo: "campo" | "tabla";
  tabla?: Tabla;
  mal: string;
}

function fallo(p: Problema, e: EsquemaLock): Fallo | null {
  const c = RE_CAMPO.exec(p.mensaje);
  if (c) {
    const t = e.tablas.find((x) => x.id === c[1]);
    return t ? { tipo: "campo", tabla: t, mal: c[2]! } : null;
  }
  const t = RE_TABLA.exec(p.mensaje);
  return t ? { tipo: "tabla", mal: t[1]! } : null;
}

const opcionesDe = (f: Fallo, e: EsquemaLock) => (f.tipo === "campo" ? f.tabla!.campos.map((c) => ({ id: c.id, nombre: c.nombre })) : e.tablas.map((t) => ({ id: t.id, nombre: t.nombre })));

/** Los errores con los candidatos del esquema al final del mensaje. */
export function conPistas(ps: Problema[], e: EsquemaLock | null): Problema[] {
  if (!e) return ps;
  return ps.map((p) => {
    const f = fallo(p, e);
    if (!f) return p;
    const c = parecidos(f.mal, opcionesDe(f, e)).slice(0, 6);
    return c.length ? { ...p, mensaje: `${p.mensaje} (¿quizá ${c.join(", ")}?)` } : p;
  });
}

/** Sustituye el id mal escrito por el bueno en todo el esbozo: como valor exacto y en fórmulas (`#CAMPO`). */
function sustituir(texto: string, mal: string, bien: string, tipo: Fallo["tipo"]): string {
  const esc = mal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let r = texto.replace(new RegExp(`"${esc}"`, "g"), JSON.stringify(bien));
  if (tipo === "campo") r = r.replace(new RegExp(`#${esc}(?![A-Za-z0-9_])`, "g"), `#${bien}`);
  return r;
}

/** Arregla sin IA lo que tiene un candidato claro. Devuelve el esbozo nuevo y qué ha cambiado (vacío si nada). */
export function autoCorregir(esbozo: unknown, ps: Problema[], e: EsquemaLock | null): { esbozo: unknown; cambios: string[] } {
  if (!e || esbozo == null) return { esbozo, cambios: [] };
  let texto = JSON.stringify(esbozo);
  const cambios: string[] = [];
  const hechos = new Set<string>();
  for (const p of ps) {
    const f = fallo(p, e);
    if (!f) continue;
    const clave = `${f.tabla?.id ?? ""}.${f.mal}`;
    if (hechos.has(clave)) continue;
    hechos.add(clave);
    const bien = seguro(f.mal, opcionesDe(f, e));
    if (!bien || bien === f.mal) continue;
    // Un campo solo se cambia si el bueno no choca con otro de otra tabla con el mismo id mal escrito (raro): se acepta.
    const nuevo = sustituir(texto, f.mal, bien, f.tipo);
    if (nuevo !== texto) {
      texto = nuevo;
      cambios.push(f.tipo === "campo" ? `${f.tabla!.id}.${f.mal} → ${bien}` : `tabla ${f.mal} → ${bien}`);
    }
  }
  return cambios.length ? { esbozo: JSON.parse(texto) as unknown, cambios } : { esbozo, cambios };
}

export interface Reemplazo {
  buscar: string;
  poner: string;
  /** Si «buscar» sale varias veces, cambiarlas todas (si no, tiene que salir una sola vez). */
  todas?: boolean;
}

/**
 * Aplica los cambios de la IA sobre el JSON de su último esbozo (compacto, como se le devolvió).
 * Cada «buscar» es un trozo de ese JSON y tiene que aparecer (una vez, salvo `todas`).
 */
export function aplicarReemplazos(esbozo: unknown, cambios: unknown): { esbozo?: unknown; error?: string } {
  if (esbozo == null) return { error: "No hay esbozo anterior que corregir: llama a «proponer» con el esbozo completo." };
  if (!Array.isArray(cambios) || !cambios.length) return { error: "«cambios» tiene que ser una lista de {buscar, poner}." };
  let texto = JSON.stringify(esbozo);
  for (const [i, c] of cambios.entries()) {
    const r = c as Partial<Reemplazo>;
    if (typeof r.buscar !== "string" || !r.buscar || typeof r.poner !== "string") return { error: `Cambio ${i + 1}: falta «buscar» o «poner» (textos).` };
    const veces = texto.split(r.buscar).length - 1;
    if (!veces) return { error: `Cambio ${i + 1}: no encuentro «${r.buscar.slice(0, 120)}» en tu último esbozo (cópialo tal cual del JSON compacto).` };
    if (veces > 1 && !r.todas) return { error: `Cambio ${i + 1}: «${r.buscar.slice(0, 120)}» sale ${veces} veces; alarga el trozo para que sea único o pon "todas": true.` };
    texto = r.todas ? texto.split(r.buscar).join(r.poner) : texto.replace(r.buscar, () => r.poner!);
  }
  try {
    return { esbozo: JSON.parse(texto) as unknown };
  } catch (e) {
    return { error: `Tras los cambios el esbozo no es JSON válido (${e instanceof Error ? e.message : String(e)}). Revisa comillas y comas.` };
  }
}
