/**
 * Historial de documentos (EQUIPO-Y-NEGOCIO.md, E2), en modo ficheros: por cada guardado, cómo estaba y cómo queda
 * cada documento tocado, en `<app>/.vframe/historial/<AAAA-MM>/<autor>.jsonl`. Como el diario: viaja con git y va en
 * un fichero por persona. Solo la definición, nunca datos de negocio. Sirve para la máquina del tiempo y para
 * deshacer una sesión pasada.
 *
 * Rendimiento (que el historial no cueste al trabajar):
 * - guardar es añadir una línea; el «antes» sale de la comparación que el almacén ya hace al escribir;
 * - solo se guardan los documentos que cambian;
 * - los meses cerrados se comprimen (`.jsonl.gz`, unas 10-20 veces menos) la primera vez que se guarda en un mes nuevo,
 *   después de responder; un mes cerrado ya no cambia, así que en git no crece;
 * - al leer, solo los meses necesarios;
 * - `VFRAME_HISTORIAL_MESES` (opcional) borra los meses más antiguos; por defecto se guarda todo.
 */
import "server-only";
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import type { GuardadoHistorial } from "@velneo-builder/modelo";
import { carpetaDe } from "./carpetas";
import { ficheroDeAutor } from "./autor";

const comprimir = promisify(gzip);
const descomprimir = promisify(gunzip);
const base = (appId: string) => join(carpetaDe(appId), ".vframe", "historial");
const MES = /^\d{4}-\d{2}$/;

/** Apps cuyo mantenimiento ya se hizo este mes en este proceso (para no repetirlo en cada guardado). */
const mantenidas = new Set<string>();

export async function anotarHistorial(appId: string, g: GuardadoHistorial): Promise<void> {
  const mes = g.cuando.slice(0, 7);
  const c = join(base(appId), mes);
  await mkdir(c, { recursive: true });
  await appendFile(join(c, `${ficheroDeAutor(g.autor)}.jsonl`), `${JSON.stringify(g)}\n`, "utf8");
  const clave = `${appId}|${mes}`;
  if (!mantenidas.has(clave)) {
    mantenidas.add(clave);
    // Sin esperar: el guardado ya respondió lo suyo.
    void mantenerHistorial(appId, mes).catch(() => mantenidas.delete(clave));
  }
}

/** Mantenimientos en curso por app: se hacen de uno en uno (dos a la vez chocarían al comprimir). */
const enCola = new Map<string, Promise<void>>();

/** Comprime los meses anteriores a `mesActual` y, si hay límite, borra los que se pasan. */
export function mantenerHistorial(appId: string, mesActual: string, maxMeses = Number(process.env.VFRAME_HISTORIAL_MESES ?? 0)): Promise<void> {
  const siguiente = (enCola.get(appId) ?? Promise.resolve()).catch(() => undefined).then(() => mantener(appId, mesActual, maxMeses));
  enCola.set(appId, siguiente);
  return siguiente;
}

async function mantener(appId: string, mesActual: string, maxMeses: number): Promise<void> {
  const meses = await mesesDe(appId);
  for (const m of meses.filter((x) => x < mesActual)) {
    const dir = join(base(appId), m);
    for (const f of (await readdir(dir)).filter((x) => x.endsWith(".jsonl"))) {
      const datos = await readFile(join(dir, f));
      const gz = join(dir, `${f}.gz`);
      // Si ya había uno comprimido (otra persona lo comprimió y llegó por git), se juntan.
      let previo = Buffer.alloc(0);
      try {
        previo = await descomprimir(await readFile(gz));
      } catch {
        /* no había */
      }
      await writeFile(`${gz}.tmp`, await comprimir(Buffer.concat([previo, datos]), { level: 9 }));
      await rename(`${gz}.tmp`, gz); // atómico: nunca queda un .gz a medias
      await rm(join(dir, f));
    }
  }
  if (Number.isInteger(maxMeses) && maxMeses > 0) {
    const limite = new Date(`${mesActual}-01T00:00:00Z`);
    limite.setUTCMonth(limite.getUTCMonth() - maxMeses + 1);
    const desde = limite.toISOString().slice(0, 7);
    for (const m of meses.filter((x) => x < desde)) await rm(join(base(appId), m), { recursive: true, force: true });
  }
}

async function mesesDe(appId: string): Promise<string[]> {
  try {
    return (await readdir(base(appId))).filter((m) => MES.test(m)).sort();
  } catch {
    return [];
  }
}

async function guardadosDe(dir: string, desde: string, out: GuardadoHistorial[]): Promise<void> {
  let ficheros: string[] = [];
  try {
    ficheros = (await readdir(dir)).filter((f) => f.endsWith(".jsonl") || f.endsWith(".jsonl.gz"));
  } catch {
    return;
  }
  for (const f of ficheros) {
    let texto: string;
    try {
      const b = await readFile(join(dir, f));
      texto = (f.endsWith(".gz") ? await descomprimir(b) : b).toString("utf8");
    } catch {
      continue;
    }
    for (const l of texto.split("\n")) {
      if (!l.trim()) continue;
      try {
        const g = JSON.parse(l) as GuardadoHistorial;
        if (g?.v === 1 && Array.isArray(g.docs) && g.cuando >= desde) out.push(g);
      } catch {
        /* línea rota: se ignora */
      }
    }
  }
}

/** Los guardados desde `desde` (ISO; vacío = todos), de todas las personas, en orden. Solo lee los meses necesarios. */
export async function leerHistorial(appId: string, desde = ""): Promise<GuardadoHistorial[]> {
  const out: GuardadoHistorial[] = [];
  for (const m of (await mesesDe(appId)).filter((x) => x >= desde.slice(0, 7))) await guardadosDe(join(base(appId), m), desde, out);
  return out.sort((a, b) => a.cuando.localeCompare(b.cuando));
}

/** Cuándo empieza el historial (o null si no hay): solo lee el mes más antiguo. */
export async function inicioHistorial(appId: string): Promise<string | null> {
  for (const m of await mesesDe(appId)) {
    const out: GuardadoHistorial[] = [];
    await guardadosDe(join(base(appId), m), "", out);
    if (out.length) return out.reduce((a, g) => (g.cuando < a ? g.cuando : a), out[0]!.cuando);
  }
  return null;
}
