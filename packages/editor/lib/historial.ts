/**
 * Historial de documentos (EQUIPO-Y-NEGOCIO.md, E2), en modo ficheros: por cada guardado, cómo estaba y cómo queda
 * cada documento tocado, en `<app>/.vframe/historial/<AAAA-MM>/<autor>.jsonl`. Como el diario: viaja con git y va en
 * un fichero por persona. Solo la definición, nunca datos de negocio. Sirve para la máquina del tiempo y para
 * deshacer una sesión pasada.
 */
import "server-only";
import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { GuardadoHistorial } from "@velneo-builder/modelo";
import { carpetaDe } from "./apps";
import { ficheroDeAutor } from "./autor";

const base = (appId: string) => join(carpetaDe(appId), ".vframe", "historial");

export async function anotarHistorial(appId: string, g: GuardadoHistorial): Promise<void> {
  const c = join(base(appId), g.cuando.slice(0, 7));
  await mkdir(c, { recursive: true });
  await appendFile(join(c, `${ficheroDeAutor(g.autor)}.jsonl`), `${JSON.stringify(g)}\n`, "utf8");
}

/** Los guardados desde `desde` (ISO; vacío = todos), de todas las personas, en orden. */
export async function leerHistorial(appId: string, desde = ""): Promise<GuardadoHistorial[]> {
  let meses: string[];
  try {
    meses = (await readdir(base(appId))).filter((m) => /^\d{4}-\d{2}$/.test(m) && m >= desde.slice(0, 7)).sort();
  } catch {
    return [];
  }
  const out: GuardadoHistorial[] = [];
  for (const m of meses) {
    let ficheros: string[] = [];
    try {
      ficheros = (await readdir(join(base(appId), m))).filter((f) => f.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const f of ficheros)
      for (const l of (await readFile(join(base(appId), m, f), "utf8")).split("\n")) {
        if (!l.trim()) continue;
        try {
          const g = JSON.parse(l) as GuardadoHistorial;
          if (g?.v === 1 && Array.isArray(g.docs) && g.cuando >= desde) out.push(g);
        } catch {
          /* línea rota: se ignora */
        }
      }
  }
  return out.sort((a, b) => a.cuando.localeCompare(b.cuando));
}
