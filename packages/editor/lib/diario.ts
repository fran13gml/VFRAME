/**
 * Diario de la app (EQUIPO-Y-NEGOCIO.md §2.1), en modo ficheros: una línea JSON por guardado en
 * `<app>/.vframe/diario/<AAAA-MM>/<autor>.jsonl`. Va dentro de la carpeta de la app para que viaje con git, y en un
 * fichero por persona para que dos personas no choquen al subirlo. Fuera de la definición: el runtime no lo lee.
 * Solo estructura (qué componentes, qué eventos), nunca datos de negocio.
 */
import "server-only";
import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { EntradaDiario } from "@velneo-builder/modelo";
import { carpetaDe } from "./carpetas";
import { ficheroDeAutor } from "./autor";

export const diarioActivo = () => process.env.VFRAME_DIARIO !== "0";

const carpetaDiario = (appId: string) => join(carpetaDe(appId), ".vframe", "diario");

export async function anotarDiario(appId: string, e: EntradaDiario): Promise<void> {
  const c = join(carpetaDiario(appId), e.cuando.slice(0, 7));
  await mkdir(c, { recursive: true });
  await appendFile(join(c, `${ficheroDeAutor(e.autor)}.jsonl`), `${JSON.stringify(e)}\n`, "utf8");
}

/** Las entradas de los últimos `meses` meses, de todas las personas, en orden de fecha. */
export async function leerDiario(appId: string, meses = 3): Promise<EntradaDiario[]> {
  const base = carpetaDiario(appId);
  let carpetas: string[];
  try {
    carpetas = (await readdir(base)).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().slice(-meses);
  } catch {
    return [];
  }
  const out: EntradaDiario[] = [];
  for (const m of carpetas) {
    let ficheros: string[] = [];
    try {
      ficheros = (await readdir(join(base, m))).filter((f) => f.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const f of ficheros)
      for (const l of (await readFile(join(base, m, f), "utf8")).split("\n")) {
        if (!l.trim()) continue;
        try {
          const e = JSON.parse(l) as EntradaDiario;
          if (e && e.v === 1 && typeof e.cuando === "string" && Array.isArray(e.cambios)) out.push(e);
        } catch {
          /* línea rota (p. ej. un conflicto de git a medias): se ignora */
        }
      }
  }
  return out.sort((a, b) => a.cuando.localeCompare(b.cuando));
}
