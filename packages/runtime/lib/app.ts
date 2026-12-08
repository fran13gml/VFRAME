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
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { EsquemaLock } from "@velneo-builder/conector";
import { encajarRuta, prepararApp, validarApp, type App, type Pagina, type Problema } from "@velneo-builder/modelo";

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

let firmaCache = "";

/** Firma barata de la definición: fecha de cambio de app.json, las páginas y el esquema. */
function firma(): string {
  const raiz = process.env.VFRAME_APP;
  if (!raiz) return "";
  const dir = resolve(raiz);
  const partes: string[] = [];
  for (const f of ["app.json", "esquema.lock.json"]) {
    const r = join(dir, f);
    if (existsSync(r)) partes.push(`${f}:${statSync(r).mtimeMs}`);
  }
  const paginas = join(dir, "paginas");
  if (existsSync(paginas)) for (const f of readdirSync(paginas).sort()) partes.push(`${f}:${statSync(join(paginas, f)).mtimeMs}`);
  return partes.join("|");
}

export function cargarApp(): ResultadoCarga {
  // Se relee solo si cambió algún fichero (lo guarda el editor o se edita a mano): la vista previa del editor
  // ve los cambios al instante, también con `next start`.
  const f = firma();
  if (cache && f === firmaCache) return cache;
  cache = cargar();
  firmaCache = f;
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

/** Busca la página cuya ruta encaja ("/articulos/:clave", "/articulo/:clave?") y devuelve sus parámetros. */
export function buscarPagina(app: AppEnEjecucion, ruta: string): { pagina: Pagina; param: Record<string, string> } | null {
  for (const p of app.paginas) {
    const param = encajarRuta(p.ruta, ruta);
    if (param) return { pagina: p, param };
  }
  return null;
}
