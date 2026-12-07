/**
 * Carga de la app (definición JSON) desde la carpeta indicada en VFRAME_APP.
 * La app vive FUERA del framework: el runtime solo la lee.
 *
 *   VFRAME_APP/
 *   ├─ app.json
 *   ├─ paginas/*.json
 *   ├─ esquema.lock.json   (velneo-esquema)
 *   └─ .env                (VELNEO_URL y claves; nunca en git)
 */
import "server-only";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { EsquemaLock } from "@velneo-builder/conector";
import { prepararApp, validarApp, type App, type Pagina, type Problema } from "@velneo-builder/modelo";

export interface AppEnEjecucion {
  dir: string;
  app: App;
  paginas: Pagina[];
  esquema: EsquemaLock | null;
  problemas: Problema[];
}

export type ResultadoCarga = { ok: true; app: AppEnEjecucion } | { ok: false; dir: string | null; problemas: Problema[] };

let cache: ResultadoCarga | null = null;
let envCargado = false;

function leerJson(ruta: string): unknown {
  return JSON.parse(readFileSync(ruta, "utf8"));
}

export function cargarApp(): ResultadoCarga {
  // En desarrollo se relee en cada petición: editas el JSON y recargas el navegador.
  if (cache && process.env.NODE_ENV === "production") return cache;
  cache = cargar();
  return cache;
}

function cargar(): ResultadoCarga {
  const raiz = process.env.VFRAME_APP;
  if (!raiz) {
    return { ok: false, dir: null, problemas: [{ nivel: "error", donde: "VFRAME_APP", mensaje: "Define la variable VFRAME_APP con la carpeta de la app (la que contiene app.json)" }] };
  }
  const dir = resolve(raiz);
  if (!existsSync(join(dir, "app.json"))) {
    return { ok: false, dir, problemas: [{ nivel: "error", donde: dir, mensaje: "No hay app.json en esa carpeta" }] };
  }

  const env = join(dir, ".env");
  if (!envCargado && existsSync(env)) {
    process.loadEnvFile(env);
    envCargado = true;
  }

  try {
    const dirPaginas = join(dir, "paginas");
    const ficheros = existsSync(dirPaginas) ? readdirSync(dirPaginas).filter((f) => f.endsWith(".json")).sort() : [];
    // Migra en memoria a la versión actual del formato y valida la estructura (VERSIONADO.md §4.2).
    const { cargada, problemas } = prepararApp({
      app: leerJson(join(dir, "app.json")) as Record<string, unknown>,
      paginas: ficheros.map((f) => ({ fichero: `paginas/${f}`, datos: leerJson(join(dirPaginas, f)) })),
    });
    if (!cargada) return { ok: false, dir, problemas };

    const rutaEsquema = join(dir, "esquema.lock.json");
    const esquema = existsSync(rutaEsquema) ? (leerJson(rutaEsquema) as EsquemaLock) : null;
    const todos = [...problemas, ...validarApp(cargada, esquema)];
    if (todos.some((p) => p.nivel === "error")) return { ok: false, dir, problemas: todos };
    return { ok: true, app: { dir, ...cargada, esquema, problemas: todos } };
  } catch (e) {
    return { ok: false, dir, problemas: [{ nivel: "error", donde: dir, mensaje: e instanceof Error ? e.message : String(e) }] };
  }
}

/** Busca la página cuya ruta encaja ("/articulos/:clave") y devuelve sus parámetros. */
export function buscarPagina(app: AppEnEjecucion, ruta: string): { pagina: Pagina; param: Record<string, string> } | null {
  const partes = ruta.split("/").filter(Boolean);
  for (const p of app.paginas) {
    const patron = p.ruta.split("/").filter(Boolean);
    if (patron.length !== partes.length) continue;
    const param: Record<string, string> = {};
    const encaja = patron.every((seg, i) => {
      if (seg.startsWith(":")) {
        param[seg.slice(1)] = decodeURIComponent(partes[i]!);
        return true;
      }
      return seg === partes[i];
    });
    if (encaja) return { pagina: p, param };
  }
  return null;
}
