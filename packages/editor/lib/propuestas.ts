/**
 * Almacén de propuestas de cambio (EQUIPO-Y-NEGOCIO.md §10). El editor solo habla con esta interfaz: hoy, ficheros
 * dentro de la app (`<app>/.vframe/propuestas/<id>.json`, viajan con git); mañana, las tablas de la nube
 * (propuestas y sus documentos), sin tocar el editor. Igual para los ajustes del equipo (`.vframe/equipo.json`).
 */
import "server-only";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Propuesta } from "@velneo-builder/modelo";
import { carpetaDe } from "./apps";

export interface AlmacenPropuestas {
  listar(): Promise<Propuesta[]>;
  leer(id: string): Promise<Propuesta | null>;
  guardar(p: Propuesta): Promise<void>;
}

/** Ajustes del flujo de trabajo del equipo: no son de la app (el runtime no los ve). */
export interface AjustesEquipo {
  /** Con la app protegida, los cambios van siempre en una propuesta. */
  proteger: boolean;
}

const ID = /^[a-z0-9-]{4,40}$/;

class PropuestasFicheros implements AlmacenPropuestas {
  constructor(readonly dir: string) {}
  private fichero(id: string) {
    if (!ID.test(id)) throw new Error(`Id de propuesta no válido: "${id}"`);
    return join(this.dir, `${id}.json`);
  }
  async listar(): Promise<Propuesta[]> {
    let ficheros: string[] = [];
    try {
      ficheros = (await readdir(this.dir)).filter((f) => f.endsWith(".json"));
    } catch {
      return [];
    }
    const out: Propuesta[] = [];
    for (const f of ficheros) {
      const p = await this.leer(f.slice(0, -5)).catch(() => null);
      if (p) out.push(p);
    }
    return out.sort((a, b) => b.actualizada.localeCompare(a.actualizada));
  }
  async leer(id: string): Promise<Propuesta | null> {
    try {
      const p = JSON.parse(await readFile(this.fichero(id), "utf8")) as Propuesta;
      return p?.v === 1 && p.id === id ? p : null;
    } catch {
      return null;
    }
  }
  async guardar(p: Propuesta): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const f = this.fichero(p.id);
    await writeFile(`${f}.tmp`, `${JSON.stringify(p, null, 2)}\n`, "utf8");
    await rename(`${f}.tmp`, f);
  }
}

export function almacenPropuestas(appId: string): AlmacenPropuestas {
  return new PropuestasFicheros(join(carpetaDe(appId), ".vframe", "propuestas"));
}

const ficheroEquipo = (appId: string) => join(carpetaDe(appId), ".vframe", "equipo.json");

export async function leerAjustesEquipo(appId: string): Promise<AjustesEquipo> {
  try {
    if (!existsSync(ficheroEquipo(appId))) return { proteger: false };
    const d = JSON.parse(await readFile(ficheroEquipo(appId), "utf8")) as Partial<AjustesEquipo>;
    return { proteger: d.proteger === true };
  } catch {
    return { proteger: false };
  }
}

export async function guardarAjustesEquipo(appId: string, a: AjustesEquipo): Promise<void> {
  await mkdir(join(carpetaDe(appId), ".vframe"), { recursive: true });
  await writeFile(ficheroEquipo(appId), `${JSON.stringify(a, null, 2)}\n`, "utf8");
}
