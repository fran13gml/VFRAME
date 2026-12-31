/**
 * Carga de la app (definición JSON). La app vive FUERA del framework: el runtime solo la lee.
 *
 * Qué carpeta:
 *   · VFRAME_APP = carpeta de una app fija (agente en producción, pruebas).
 *   · Si no, VFRAME_APPS = carpeta de trabajo del editor: la app activa es la que dice `.vframe-activa`
 *     (la escribe el editor al abrir una app), para que la vista previa siga a la app que se edita.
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
import { parseEnv } from "node:util";
import type { EsquemaLock } from "@velneo-builder/conector";
import { carpetaPublicada } from "./publicadas-carpeta";
import { encajarRuta, esFormulario, expandirPagina, expandirPropios, formulariosDe, prepararApp, validarApp, type App, type AppCargada, type Pagina, type PaginaExpandida, type Problema } from "@velneo-builder/modelo";

export interface AppEnEjecucion {
  /** Identidad estable de la app (sesiones, preferencias). */
  dir: string;
  /** Carpeta de la definición en marcha (en producción, la de la versión publicada). */
  carpeta: string;
  /** Variables del .env de la app (VELNEO_URL, claves). Solo servidor; cada app las suyas. */
  env: Record<string, string>;
  app: App;
  /** Páginas y formularios con los usos de formularios reutilizables ya EXPANDIDOS (formularios.ts del modelo). */
  paginas: Pagina[];
  /** Variables de entrada de los formularios usados en cada página → fórmula del uso. */
  entradasIncluidas: Map<string, PaginaExpandida["entradas"]>;
  esquema: EsquemaLock | null;
  problemas: Problema[];
  /** Solo en el lienzo del editor (modo diseño): qué datos se ven. Fuera del lienzo, ausente. */
  diseno?: { datos: DatosDiseno };
}

/** Datos del lienzo: de muestra (sin llamar a Velneo), reales, sin registros o con un error de muestra. */
export type DatosDiseno = "muestra" | "reales" | "vacio" | "error";

export type ResultadoCarga = { ok: true; app: AppEnEjecucion } | { ok: false; dir: string | null; problemas: Problema[] };

let cache: ResultadoCarga | null = null;

/** Fichero de la carpeta de trabajo donde el editor anota qué app está abierta. */
export const FICHERO_ACTIVA = ".vframe-activa";

export interface CarpetaApp {
  /** Donde están app.json, paginas/, formularios/, recursos/ y esquema.lock.json. */
  dir: string;
  /** Identidad estable de la app (sesiones, preferencias): en producción, la carpeta base, no la de la versión. */
  identidad: string;
  /** El .env (VELNEO_URL y claves): en producción, el del servidor, nunca el de una versión. */
  env: string;
  /** Vista previa en la nube (vista-remota.ts): la conexión viene en memoria y no hay .env en disco. */
  envEnMemoria?: Record<string, string>;
}

/** Carpeta de la app que hay que servir, o el motivo por el que no hay ninguna. */
export function carpetaApp(): CarpetaApp | { problema: string } {
  // Producción (PUBLICAR-Y-DESPLEGAR.md): la versión publicada en marcha.
  const pub = carpetaPublicada();
  if (pub) return pub;
  if (process.env.VFRAME_APP) {
    const dir = resolve(process.env.VFRAME_APP);
    return { dir, identidad: dir, env: join(dir, ".env") };
  }
  const apps = process.env.VFRAME_APPS;
  if (!apps) return { problema: "Define VFRAME_APP (una app) o VFRAME_APPS (carpeta de trabajo del editor)" };
  const activa = join(resolve(apps), FICHERO_ACTIVA);
  if (!existsSync(activa)) return { problema: "Abre una app en el editor para verla aquí" };
  const nombre = readFileSync(activa, "utf8").trim();
  // Solo el nombre de una carpeta dentro de la de trabajo (nada de rutas que salgan de ella).
  if (!/^[a-z0-9][a-z0-9-]*$/.test(nombre)) return { problema: `${FICHERO_ACTIVA} no es válido` };
  const dir = join(resolve(apps), nombre);
  return { dir, identidad: dir, env: join(dir, ".env") };
}

/**
 * Expande los usos de formularios reutilizables de todas las páginas (y formularios): su contenido pasa a ser
 * parte de la página que lo usa, así datos, fichas, eventos, permisos y acciones funcionan como siempre.
 */
export function expandirApp(c: AppCargada): Pick<AppEnEjecucion, "paginas" | "entradasIncluidas"> {
  const formularios = formulariosDe(c.paginas.map((p) => expandirPropios(p, c.app).pagina));
  const entradasIncluidas = new Map<string, PaginaExpandida["entradas"]>();
  const paginas = c.paginas.map((p) => {
    // Primero los componentes y comandos propios (propios.ts); después, los formularios reutilizables.
    const e = expandirPagina(expandirPropios(p, c.app).pagina, formularios);
    if (Object.keys(e.entradas).length) entradasIncluidas.set(p.id, e.entradas);
    return e.pagina;
  });
  return { paginas, entradasIncluidas };
}

/** Lee los JSON de una carpeta de la app (paginas/ o formularios/). */
function leerCarpeta(dir: string, carpeta: string): { fichero: string; datos: unknown }[] {
  const d = join(dir, carpeta);
  const ficheros = existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).sort() : [];
  return ficheros.map((f) => ({ fichero: `${carpeta}/${f}`, datos: leerJson(join(d, f)) }));
}

function leerJson(ruta: string): unknown {
  return JSON.parse(readFileSync(ruta, "utf8"));
}

let firmaCache = "";

/** Firma barata de la definición: fecha de cambio de app.json, las páginas, los formularios y el esquema. */
function firma(): string {
  const c = carpetaApp();
  if (!("dir" in c)) return c.problema;
  const dir = c.dir;
  const partes: string[] = [dir];
  for (const r of [join(dir, "app.json"), join(dir, "esquema.lock.json"), c.env]) if (existsSync(r)) partes.push(`${r}:${statSync(r).mtimeMs}`);
  // Páginas y formularios reutilizables: un cambio en cualquiera invalida la caché.
  for (const carpeta of ["paginas", "formularios"]) {
    const d = join(dir, carpeta);
    if (existsSync(d)) for (const f of readdirSync(d).sort()) partes.push(`${carpeta}/${f}:${statSync(join(d, f)).mtimeMs}`);
  }
  return partes.join("|");
}

/**
 * Versión fija (AUDITORIA-PROPUESTAS §7, con VFRAME_VERSION_FIJA=1; la pondrá el agente en producción): la app se
 * carga UNA vez y no se mira el disco en cada petición (más rápido, y un fichero a medio copiar no rompe nada).
 * Cambia solo al publicar: `recargarApp()` (o la señal SIGHUP al proceso), y solo si la versión nueva es válida;
 * si no, se sigue sirviendo la anterior y se avisa. Las sesiones no se pierden: no hace falta reiniciar.
 */
const versionFija = () => process.env.VFRAME_VERSION_FIJA === "1" || !!process.env.VFRAME_PUBLICADAS;

export function cargarApp(): ResultadoCarga {
  if (versionFija() && cache) return cache;
  // Se relee solo si cambió algún fichero (lo guarda el editor o se edita a mano): la vista previa del editor
  // ve los cambios al instante, también con `next start`.
  const f = firma();
  if (cache && f === firmaCache) return cache;
  cache = cargar();
  firmaCache = f;
  return cache;
}

/** Publicar con versión fija: carga la definición del disco y la pone en marcha si es válida. */
export function recargarApp(): { ok: true } | { ok: false; problemas: Problema[] } {
  const nueva = cargar();
  return ponerEnMarcha(nueva);
}

/** Pone en marcha una carga si es válida (si no, sigue la anterior). */
export function ponerEnMarcha(nueva: ResultadoCarga): { ok: true } | { ok: false; problemas: Problema[] } {
  if (!nueva.ok) {
    const n = nueva.problemas.filter((p) => p.nivel === "error").length;
    console.error(`[vframe] la versión nueva tiene ${n} ${n === 1 ? "error" : "errores"}: se sigue sirviendo la anterior`);
    if (!cache) cache = nueva;
    return { ok: false, problemas: nueva.problemas };
  }
  cache = nueva;
  firmaCache = firma();
  console.info(`[vframe] versión nueva en marcha (${nueva.app.app.id})`);
  return { ok: true };
}

const g = globalThis as typeof globalThis & { __vframeSighup?: boolean };
if (!g.__vframeSighup && typeof process !== "undefined" && typeof process.on === "function") {
  g.__vframeSighup = true;
  try {
    process.on("SIGHUP", () => {
      if (versionFija()) recargarApp();
    });
  } catch {
    /* sin señales (Windows sin consola): el agente llamará a recargarApp */
  }
}

/** Lo que una app tiene en disco además de su definición: carpeta, .env y esquema. */
export function baseApp(): { ok: true; dir: string; env: Record<string, string>; esquema: EsquemaLock | null } | { ok: false; problema: string } {
  const c = carpetaApp();
  if (!("dir" in c)) return { ok: false, problema: c.problema };
  const rutaEnv = c.env;
  const env = existsSync(rutaEnv) ? (parseEnv(readFileSync(rutaEnv, "utf8")) as Record<string, string>) : {};
  const rutaEsquema = join(c.dir, "esquema.lock.json");
  const esquema = existsSync(rutaEsquema) ? (leerJson(rutaEsquema) as EsquemaLock) : null;
  return { ok: true, dir: c.dir, env, esquema };
}

/** Carga y valida la app de una carpeta (la que toca, o la que se indique: p. ej. una versión antes de activarla). */
export function cargar(c: CarpetaApp | { problema: string } = carpetaApp()): ResultadoCarga {
  if (!("dir" in c)) return { ok: false, dir: null, problemas: [{ nivel: "error", donde: "app", mensaje: c.problema }] };
  const dir = c.dir;
  if (!existsSync(join(dir, "app.json"))) {
    return { ok: false, dir, problemas: [{ nivel: "error", donde: dir, mensaje: "No hay app.json en esa carpeta" }] };
  }

  // El .env de cada app se lee aparte: al cambiar de app no se mezclan direcciones ni claves.
  const rutaEnv = c.env;
  const env = c.envEnMemoria ?? (rutaEnv && existsSync(rutaEnv) ? (parseEnv(readFileSync(rutaEnv, "utf8")) as Record<string, string>) : {});
  // El certificado del vServer (VELNEO_CA o «sin comprobar») se aplica al crear el cliente de esta app (velneo.ts), no al proceso.

  try {
    // Migra en memoria a la versión actual del formato y valida la estructura (VERSIONADO.md §4.2).
    const { cargada, problemas } = prepararApp({
      app: leerJson(join(dir, "app.json")) as Record<string, unknown>,
      paginas: [...leerCarpeta(dir, "paginas"), ...leerCarpeta(dir, "formularios")],
    });
    if (!cargada) return { ok: false, dir, problemas };

    const rutaEsquema = join(dir, "esquema.lock.json");
    const esquema = existsSync(rutaEsquema) ? (leerJson(rutaEsquema) as EsquemaLock) : null;
    const todos = [...problemas, ...validarApp(cargada, esquema)];
    if (todos.some((p) => p.nivel === "error")) return { ok: false, dir, problemas: todos };
    return { ok: true, app: { dir: c.identidad, carpeta: dir, env, ...cargada, ...expandirApp(cargada), esquema, problemas: todos } };
  } catch (e) {
    return { ok: false, dir, problemas: [{ nivel: "error", donde: dir, mensaje: e instanceof Error ? e.message : String(e) }] };
  }
}

/** Busca la página cuya ruta encaja ("/articulos/:clave", "/articulo/:clave?") y devuelve sus parámetros. */
export function buscarPagina(app: AppEnEjecucion, ruta: string): { pagina: Pagina; param: Record<string, string> } | null {
  // Los formularios reutilizables (/_formulario/…) también encajan: quien llama decide si se pueden servir.
  for (const p of app.paginas) {
    const param = encajarRuta(p.ruta, ruta);
    if (param) return { pagina: p, param };
  }
  return null;
}
