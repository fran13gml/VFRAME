/**
 * Registro de la IA (AGENTES-Y-MCP.md §1.6): una línea JSON por petición (y, con el generador por agentes, por
 * agente), con modelo, tokens, coste, tiempo y resultado. NUNCA la petición, la respuesta ni datos de negocio: solo
 * estructura y cifras. Va fuera de la definición de la app: `<apps>/.vframe-ia/<app>/<AAAA-MM-DD>.jsonl`.
 */
import "server-only";
import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { carpetaApps, carpetaDe } from "../apps";

export interface EntradaRegistroIA {
  /** ISO. */
  cuando: string;
  /** Qué agente o flujo: «generador», y con el generador por agentes «desglosar», «pagina:<id>», «rubrica:<id>»… */
  agente: string;
  /** Ámbito de la petición (IA-EN-CONTEXTO): app, pagina, manejador… Sin él, la app. */
  ambito?: string;
  /** «explicar» cuando solo se pidió una explicación. */
  modo?: string;
  modelo: string;
  llamadas: number;
  entrada: number;
  salida: number;
  cache: number;
  cacheEscrita: number;
  /** null: modelo sin precio conocido. */
  costeUSD: number | null;
  ms: number;
  resultado: "propuesta" | "plan" | "preguntas" | "texto" | "formula" | "error" | "tope" | "cancelada";
  /** Problemas que quedan en la propuesta (errores). */
  errores?: number;
  /** Vueltas de corrección. */
  vueltas?: number;
  /** Nota de la rúbrica (1–5), cuando la haya. */
  nota?: number;
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

function carpeta(appId: string): string {
  carpetaDe(appId); // valida el id
  return join(carpetaApps(), ".vframe-ia", appId);
}

export async function anotarIA(appId: string, e: EntradaRegistroIA): Promise<void> {
  const c = carpeta(appId);
  await mkdir(c, { recursive: true });
  await appendFile(join(c, `${dia(new Date(e.cuando))}.jsonl`), `${JSON.stringify(e)}\n`, "utf8");
}

/** Las entradas de los últimos `dias` días (la más reciente al final). */
export async function leerRegistroIA(appId: string, dias = 30): Promise<EntradaRegistroIA[]> {
  const c = carpeta(appId);
  let ficheros: string[];
  try {
    ficheros = (await readdir(c)).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).sort();
  } catch {
    return [];
  }
  const desde = dia(new Date(Date.now() - (dias - 1) * 86_400_000));
  const out: EntradaRegistroIA[] = [];
  for (const f of ficheros) {
    if (f.slice(0, 10) < desde) continue;
    const texto = await readFile(join(c, f), "utf8");
    for (const l of texto.split("\n")) {
      if (!l.trim()) continue;
      try {
        out.push(JSON.parse(l) as EntradaRegistroIA);
      } catch {
        /* línea rota: se ignora */
      }
    }
  }
  return out;
}

/** Lo gastado hoy (USD) en una app. */
export async function gastoDeHoyIA(appId: string): Promise<number> {
  const hoy = dia(new Date());
  return (await leerRegistroIA(appId, 1)).filter((e) => e.cuando.slice(0, 10) === hoy).reduce((s, e) => s + (e.costeUSD ?? 0), 0);
}
