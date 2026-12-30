/**
 * Registro de la IA (AGENTES-Y-MCP.md §1.6): una línea JSON por petición (y, con el generador por agentes, por
 * agente), con modelo, tokens, coste, tiempo y resultado. NUNCA la petición, la respuesta ni datos de negocio: solo
 * estructura y cifras. Va junto al diario, dentro de la carpeta de la app pero fuera de la definición:
 * `<app>/.vframe/ia/<AAAA-MM>/<autor>.jsonl` (viaja con git; un fichero por persona para no chocar). Antes iba en
 * `<apps>/.vframe-ia/<app>/<AAAA-MM-DD>.jsonl`: se sigue leyendo.
 */
import "server-only";
import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { carpetaApps, carpetaDe } from "../apps";
import { autorEditor, ficheroDeAutor } from "../autor";

export interface EntradaRegistroIA {
  /** ISO. */
  cuando: string;
  /** Quién la pidió (EQUIPO-Y-NEGOCIO: gasto por persona y día). Las antiguas no lo llevan. */
  autor?: string;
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

/** Donde iba antes (se sigue leyendo). */
function carpetaAntigua(appId: string): string {
  carpetaDe(appId); // valida el id
  return join(carpetaApps(), ".vframe-ia", appId);
}
const carpetaNueva = (appId: string) => join(carpetaDe(appId), ".vframe", "ia");

export async function anotarIA(appId: string, e: EntradaRegistroIA): Promise<void> {
  const conAutor = { ...e, autor: e.autor ?? autorEditor() };
  const c = join(carpetaNueva(appId), conAutor.cuando.slice(0, 7));
  await mkdir(c, { recursive: true });
  await appendFile(join(c, `${ficheroDeAutor(conAutor.autor)}.jsonl`), `${JSON.stringify(conAutor)}\n`, "utf8");
}

async function lineas(fichero: string, out: EntradaRegistroIA[], desde: string) {
  const texto = await readFile(fichero, "utf8");
  for (const l of texto.split("\n")) {
    if (!l.trim()) continue;
    try {
      const e = JSON.parse(l) as EntradaRegistroIA;
      if (e.cuando.slice(0, 10) >= desde) out.push(e);
    } catch {
      /* línea rota: se ignora */
    }
  }
}

/** Las entradas de los últimos `dias` días, de todas las personas (la más reciente al final). */
export async function leerRegistroIA(appId: string, dias = 30): Promise<EntradaRegistroIA[]> {
  const desde = dia(new Date(Date.now() - (dias - 1) * 86_400_000));
  const out: EntradaRegistroIA[] = [];
  // Antiguo: un fichero por día.
  try {
    const c = carpetaAntigua(appId);
    for (const f of (await readdir(c)).filter((x) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(x) && x.slice(0, 10) >= desde)) await lineas(join(c, f), out, desde);
  } catch {
    /* no hay */
  }
  // Nuevo: por mes y persona.
  try {
    const base = carpetaNueva(appId);
    for (const m of (await readdir(base)).filter((x) => /^\d{4}-\d{2}$/.test(x) && x >= desde.slice(0, 7))) for (const f of (await readdir(join(base, m))).filter((x) => x.endsWith(".jsonl"))) await lineas(join(base, m, f), out, desde);
  } catch {
    /* no hay */
  }
  return out.sort((a, b) => a.cuando.localeCompare(b.cuando));
}

/** Lo gastado hoy (USD) en una app. */
export async function gastoDeHoyIA(appId: string): Promise<number> {
  const hoy = dia(new Date());
  return (await leerRegistroIA(appId, 1)).filter((e) => e.cuando.slice(0, 10) === hoy).reduce((s, e) => s + (e.costeUSD ?? 0), 0);
}

/**
 * Lo gastado hoy (USD) por una persona, sumando todas las apps de la carpeta de trabajo (presupuesto por persona,
 * EQUIPO-Y-NEGOCIO E2). Solo cuenta lo que lleva autor (lo de antes no lo llevaba).
 */
export async function gastoDeHoyPersona(autor: string): Promise<number> {
  const hoy = dia(new Date());
  const fichero = `${ficheroDeAutor(autor)}.jsonl`;
  let apps: string[] = [];
  try {
    apps = (await readdir(carpetaApps(), { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name);
  } catch {
    return 0;
  }
  let total = 0;
  for (const a of apps) {
    let texto = "";
    try {
      texto = await readFile(join(carpetaApps(), a, ".vframe", "ia", hoy.slice(0, 7), fichero), "utf8");
    } catch {
      continue;
    }
    for (const l of texto.split("\n")) {
      if (!l.trim()) continue;
      try {
        const e = JSON.parse(l) as EntradaRegistroIA;
        if (e.cuando.slice(0, 10) === hoy && e.autor === autor) total += e.costeUSD ?? 0;
      } catch {
        /* línea rota */
      }
    }
  }
  return total;
}
