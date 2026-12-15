/**
 * Almacén de definiciones (ALMACEN-Y-ORGANIZACION.md): el editor solo habla con esta interfaz.
 * Hoy: una carpeta por app dentro de la carpeta de trabajo (lib/apps.ts). Mañana: PostgreSQL de la nube, sin tocar el editor.
 *
 * Se guarda el JSON tal cual lo edita la persona (sin los valores por defecto que añadiría Zod), con formato
 * estable (2 espacios y salto final) para que los cambios se lean bien en git.
 */
import "server-only";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EsquemaLock } from "@velneo-builder/conector";
import { ficheroDe, migrarApp, rutaFormulario, type AppCruda } from "@velneo-builder/modelo";
import { carpetaDe } from "./apps";

export interface Definicion {
  /** Carpeta o identificador del almacén (para mostrarlo). */
  origen: string;
  /** JSON de la app ya migrado a la versión actual del formato. */
  app: Record<string, unknown>;
  paginas: Record<string, unknown>[];
  esquema: EsquemaLock | null;
  /** Avisos de la carga (migraciones aplicadas, ficheros ilegibles…). */
  avisos: string[];
}

export interface Almacen {
  cargar(): Promise<Definicion>;
  guardar(app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<void>;
}

export class AlmacenFicheros implements Almacen {
  constructor(readonly dir: string) {}

  async cargar(): Promise<Definicion> {
    const avisos: string[] = [];
    const leer = (f: string) => JSON.parse(readFileSync(join(this.dir, f), "utf8")) as unknown;
    if (!existsSync(join(this.dir, "app.json"))) throw new Error(`No hay app.json en ${this.dir}`);
    const carpeta = (c: string) => {
      const d = join(this.dir, c);
      const ficheros = existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).sort() : [];
      // Los formularios reutilizables llevan su tipo en memoria (y la ruta interna la pone la validación).
      return ficheros.map((f) => {
        const d = leer(join(c, f)) as Record<string, unknown>;
        return { fichero: `${c}/${f}`, datos: c === "formularios" ? { ...d, tipo: "formulario", ruta: rutaFormulario(String(d.id ?? ""), !!d.tabla) } : d };
      });
    };
    const cruda: AppCruda = {
      app: leer("app.json") as Record<string, unknown>,
      paginas: [...carpeta("paginas"), ...carpeta("formularios")],
    };
    const m = migrarApp(cruda);
    if (m.error) throw new Error(m.error);
    if (m.aplicadas.length) avisos.push(`Formato migrado (${m.aplicadas.join(", ")}): se guardará en la versión actual`, ...m.avisos);
    const rutaEsquema = join(this.dir, "esquema.lock.json");
    let esquema: EsquemaLock | null = null;
    if (existsSync(rutaEsquema)) esquema = leer("esquema.lock.json") as EsquemaLock;
    else avisos.push("Sin esquema.lock.json: no se comprueban tablas, campos ni procesos");
    return {
      origen: this.dir,
      app: m.app.app,
      paginas: m.app.paginas.map((p) => p.datos as Record<string, unknown>),
      esquema,
      avisos,
    };
  }

  async guardar(app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<void> {
    const escribir = (f: string, datos: unknown) => {
      const destino = join(this.dir, f);
      const tmp = `${destino}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(datos, null, 2)}\n`, "utf8");
      renameSync(tmp, destino); // sustitución atómica: el runtime nunca lee un fichero a medias
    };
    const nombres = new Set<string>();
    for (const c of ["paginas", "formularios"]) mkdirSync(join(this.dir, c), { recursive: true });
    for (const p of paginas) {
      const id = String(p.id ?? "");
      if (!/^[a-z][a-zA-Z0-9_]*$/.test(id)) throw new Error(`Id de página no válido: "${id}"`);
      const fichero = ficheroDe(p);
      nombres.add(fichero);
      // Un formulario no guarda su ruta (es interna: /_formulario/<id>).
      const { ruta: _r, ...sinRuta } = p;
      escribir(fichero, p.tipo === "formulario" ? sinRuta : p);
    }
    escribir("app.json", app);
    // Páginas y formularios borrados (o convertidos) en el editor.
    for (const c of ["paginas", "formularios"]) for (const f of readdirSync(join(this.dir, c))) if (f.endsWith(".json") && !nombres.has(`${c}/${f}`)) rmSync(join(this.dir, c, f));
  }
}

/** Almacén de una app de la carpeta de trabajo. */
export function almacen(id: string): Almacen {
  return new AlmacenFicheros(carpetaDe(id));
}
