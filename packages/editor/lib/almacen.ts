/**
 * Almacén de definiciones (ALMACEN-Y-ORGANIZACION.md): el editor solo habla con esta interfaz.
 * Esta es la definición de UNA app (app.json y páginas); el resto de lo que se guarda está en `almacenes.ts`.
 * Aquí, la implementación en ficheros (una carpeta por app); con la nube, PostgreSQL detrás de la misma interfaz.
 *
 * Se guarda el JSON tal cual lo edita la persona (sin los valores por defecto que añadiría Zod), con formato
 * estable (2 espacios y salto final) para que los cambios se lean bien en git.
 */
import "server-only";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EsquemaLock } from "@velneo-builder/conector";
import { ficheroDe, migrarApp, rutaFormulario, type AppCruda } from "@velneo-builder/modelo";

export interface Definicion {
  /** Carpeta o identificador del almacén (para mostrarlo). */
  origen: string;
  /** JSON de la app ya migrado a la versión actual del formato. */
  app: Record<string, unknown>;
  paginas: Record<string, unknown>[];
  esquema: EsquemaLock | null;
  /** Avisos de la carga (migraciones aplicadas, ficheros ilegibles…). */
  avisos: string[];
  /**
   * Revisión de cada documento («app», «pagina:<id>») al cargar, para la concurrencia optimista (NUBE-MINIMA.md
   * §7.4). Ausente en modo ficheros (ahí manda git).
   */
  revisiones?: Record<string, number>;
}

/** Al guardar: otra persona guardó estos documentos después de que los cargaras. No se ha escrito nada. */
export class ConflictoGuardado extends Error {
  constructor(
    readonly docs: string[],
    readonly autores: Record<string, string | null> = {},
  ) {
    super(`Otra persona ha guardado ${docs.length === 1 ? "un documento" : `${docs.length} documentos`} mientras lo editabas: ${docs.join(", ")}`);
    this.name = "ConflictoGuardado";
  }
}

export interface OpcionesGuardar {
  /** Las revisiones sobre las que se trabajó (las de `cargar`). Si alguna ya no es la actual: ConflictoGuardado. */
  revisiones?: Record<string, number>;
  /** Quién guarda (queda en el documento). */
  autor?: string;
}

/** Lo que había antes de guardar (para el diario y el historial) y cuántos ficheros se escribieron. */
export interface ResultadoAlmacen {
  /** La app como estaba en el almacén (ya migrada), o null si no se pudo saber. */
  antes: { app: Record<string, unknown>; paginas: Record<string, unknown>[] } | null;
  /** Documentos escritos o borrados: solo los que cambian. */
  escritos: number;
  /** Las revisiones después de guardar (para el siguiente guardado). Ausente en modo ficheros. */
  revisiones?: Record<string, number>;
}

export interface Almacen {
  cargar(): Promise<Definicion>;
  guardar(app: Record<string, unknown>, paginas: Record<string, unknown>[], o?: OpcionesGuardar): Promise<ResultadoAlmacen>;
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

  /**
   * Guarda solo los documentos que cambian: cada fichero se compara con el que hay en disco y se escribe si su texto
   * es distinto. Esa misma lectura da «cómo estaba» para el diario y el historial, sin volver a cargar la app entera.
   */
  async guardar(app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<ResultadoAlmacen> {
    const texto = (datos: unknown) => `${JSON.stringify(datos, null, 2)}\n`;
    const previo = (f: string): string | null => {
      try {
        return readFileSync(join(this.dir, f), "utf8");
      } catch {
        return null;
      }
    };
    let escritos = 0;
    const escribir = (f: string, datos: unknown, anterior: string | null) => {
      const t = texto(datos);
      if (t === anterior) return;
      const destino = join(this.dir, f);
      const tmp = `${destino}.tmp`;
      writeFileSync(tmp, t, "utf8");
      renameSync(tmp, destino); // sustitución atómica: el runtime nunca lee un fichero a medias
      escritos++;
    };
    // Lo que había en disco: los ficheros que se van a escribir y los que se van a borrar.
    const viejos = new Map<string, string>();
    for (const c of ["paginas", "formularios"]) {
      mkdirSync(join(this.dir, c), { recursive: true });
      for (const f of readdirSync(join(this.dir, c))) if (f.endsWith(".json")) viejos.set(`${c}/${f}`, previo(`${c}/${f}`) ?? "");
    }
    const appAntes = previo("app.json");
    const nombres = new Set<string>();
    for (const p of paginas) {
      const id = String(p.id ?? "");
      if (!/^[a-z][a-zA-Z0-9_]*$/.test(id)) throw new Error(`Id de página no válido: "${id}"`);
      const fichero = ficheroDe(p);
      nombres.add(fichero);
      // Un formulario no guarda su ruta (es interna: /_formulario/<id>).
      const { ruta: _r, ...sinRuta } = p;
      escribir(fichero, p.tipo === "formulario" ? sinRuta : p, viejos.get(fichero) ?? null);
    }
    escribir("app.json", app, appAntes);
    // Páginas y formularios borrados (o convertidos) en el editor.
    for (const f of viejos.keys())
      if (!nombres.has(f)) {
        rmSync(join(this.dir, f));
        escritos++;
      }
    return { antes: reconstruirAntes(appAntes, viejos), escritos };
  }
}

/** La app como estaba, a partir del texto de los ficheros leídos al guardar (migrada como al cargarla). */
function reconstruirAntes(appTexto: string | null, viejos: Map<string, string>): ResultadoAlmacen["antes"] {
  if (appTexto === null) return null;
  try {
    const paginas = [...viejos].sort(([a], [b]) => a.localeCompare(b)).map(([fichero, t]) => {
      const d = JSON.parse(t) as Record<string, unknown>;
      return { fichero, datos: fichero.startsWith("formularios/") ? { ...d, tipo: "formulario", ruta: rutaFormulario(String(d.id ?? ""), !!d.tabla) } : d };
    });
    const m = migrarApp({ app: JSON.parse(appTexto) as Record<string, unknown>, paginas });
    if (m.error) return null;
    return { app: m.app.app, paginas: m.app.paginas.map((p) => p.datos as Record<string, unknown>) };
  } catch {
    return null;
  }
}

