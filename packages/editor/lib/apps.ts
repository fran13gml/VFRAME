/**
 * Carpeta de trabajo del editor: dónde viven las apps (una carpeta por app, separada del código de VFRAME).
 *
 *   VFRAME_APPS/               (por defecto C:\VFRAME-apps en Windows, ~/VFRAME-apps en el resto)
 *   ├─ .vframe-activa          app abierta en el editor: la vista previa (runtime) la sigue
 *   ├─ articulos/              app.json · paginas/ · esquema.lock.json · .env · .gitignore
 *   └─ gesgallus-web/
 *
 * Las claves solo se escriben en el .env de la app, en este ordenador. Nunca se devuelven al navegador.
 * En la versión en la nube, crear la conexión y guardar la clave lo hará el agente (ARQUITECTURA-AGENTE-NUBE).
 */
import "server-only";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { crearCliente, importarEsquema, leerOpenApi, VelneoError, type ClienteVelneo, type EsquemaLock } from "@velneo-builder/conector";
import { VERSION_MODELO } from "@velneo-builder/modelo";
import { paginasDePlantilla } from "./plantillas";

/** Mismo nombre que lee el runtime (runtime/lib/app.ts). */
export const FICHERO_ACTIVA = ".vframe-activa";
const ID_APP = /^[a-z0-9][a-z0-9-]*$/;

export function carpetaApps(): string {
  if (process.env.VFRAME_APPS) return resolve(process.env.VFRAME_APPS);
  return process.platform === "win32" ? "C:\\VFRAME-apps" : join(homedir(), "VFRAME-apps");
}

/** Carpeta de una app por su identificador (nunca una ruta que salga de la carpeta de trabajo). */
export function carpetaDe(id: string): string {
  if (!ID_APP.test(id)) throw new Error(`Identificador de app no válido: «${id}»`);
  return join(carpetaApps(), id);
}

export interface ResumenApp {
  id: string;
  nombre: string;
  paginas: number;
  /** Instancia a la que se conecta (del esquema), si se sabe. */
  instancia: string | null;
  conEsquema: boolean;
  conClave: boolean;
  modificada: string;
  activa: boolean;
}

export function listarApps(): ResumenApp[] {
  const base = carpetaApps();
  if (!existsSync(base)) return [];
  const activa = appActiva();
  const out: ResumenApp[] = [];
  for (const nombre of readdirSync(base)) {
    const dir = join(base, nombre);
    if (!ID_APP.test(nombre) || !existsSync(join(dir, "app.json"))) continue;
    try {
      const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")) as { nombre?: string };
      const dirPaginas = join(dir, "paginas");
      const paginas = existsSync(dirPaginas) ? readdirSync(dirPaginas).filter((f) => f.endsWith(".json")) : [];
      let instancia: string | null = null;
      if (existsSync(join(dir, "esquema.lock.json"))) {
        const e = JSON.parse(readFileSync(join(dir, "esquema.lock.json"), "utf8")) as EsquemaLock;
        instancia = e.origen?.titulo ?? e.origen?.url ?? null;
      }
      const mtimes = [join(dir, "app.json"), ...paginas.map((f) => join(dirPaginas, f))].map((f) => statSync(f).mtimeMs);
      out.push({
        id: nombre,
        nombre: app.nombre ?? nombre,
        paginas: paginas.length,
        instancia,
        conEsquema: instancia !== null,
        conClave: existsSync(join(dir, ".env")),
        modificada: new Date(Math.max(...mtimes)).toISOString(),
        activa: activa === nombre,
      });
    } catch {
      // Una app ilegible no impide ver las demás.
    }
  }
  return out.sort((a, b) => b.modificada.localeCompare(a.modificada));
}

export function appActiva(): string | null {
  const f = join(carpetaApps(), FICHERO_ACTIVA);
  return existsSync(f) ? readFileSync(f, "utf8").trim() || null : null;
}

/** Anota la app abierta: el runtime (vista previa) pasa a servir esa. */
export function marcarActiva(id: string): void {
  carpetaDe(id);
  mkdirSync(carpetaApps(), { recursive: true });
  const destino = join(carpetaApps(), FICHERO_ACTIVA);
  writeFileSync(`${destino}.tmp`, `${id}\n`, "utf8");
  renameSync(`${destino}.tmp`, destino);
}

/** "Gestión de pedidos" → "gestion-de-pedidos". */
export function idDeNombre(nombre: string): string {
  return (
    nombre
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "app"
  );
}

export function idLibreApp(nombre: string): string {
  const base = idDeNombre(nombre);
  let id = base;
  for (let n = 2; existsSync(join(carpetaApps(), id)); n++) id = `${base}-${n}`;
  return id;
}

// ---------------------------------------------------------------- conexión

export interface DatosConexion {
  url: string;
  clave: string;
  /** El vServer usa su certificado propio (autofirmado): no comprobarlo. Solo pruebas. */
  certificadoPropio: boolean;
}

export type ResultadoConexion =
  | { ok: true; instancia: string | null; version: string | null; tablas: number; procesos: number; busquedas: number }
  | { ok: false; mensaje: string; detalle?: string };

export function normalizarUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function cliente(d: DatosConexion, f?: typeof fetch, timeoutMs = 20_000): ClienteVelneo {
  // Certificado propio del vServer (solo pruebas): afecta al proceso del editor. Deuda: por cliente (dispatcher de undici).
  if (d.certificadoPropio) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  return crearCliente({ url: normalizarUrl(d.url), credencial: d.clave.trim(), timeoutMs, reintentos: 0, ...(f ? { fetch: f } : {}) });
}

/** Explica un fallo de conexión en palabras de desarrollador Velneo. */
export function explicarFallo(e: unknown, certificadoPropio: boolean): { mensaje: string; detalle: string } {
  const detalle = e instanceof VelneoError ? `${e.status} ${e.mensaje}` : e instanceof Error ? `${e.message}${e.cause instanceof Error ? ` (${e.cause.message})` : ""}` : String(e);
  if (e instanceof VelneoError) {
    if (e.status === 401 || e.status === 403) return { mensaje: "Velneo rechaza la clave. Revisa la API Key del perfil de seguridad.", detalle };
    if (e.status === 404) return { mensaje: "No hay una ruta «Apirest instancia» en esa dirección. Revisa la última parte (p. ej. /fwk_api).", detalle };
    if (e.status === 503) return { mensaje: "Velneo responde, pero no hay licencias de ejecución libres (503). Cierra enganches en vAdmin y vuelve a probar.", detalle };
    return { mensaje: `Velneo responde con un error (${e.status}).`, detalle };
  }
  if (/certificate|self.signed|CERT_|UNABLE_TO_VERIFY/i.test(detalle) && !certificadoPropio)
    return { mensaje: "El vServer usa un certificado propio. Marca «Certificado propio del vServer» (solo para pruebas).", detalle };
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|timeout|aborted/i.test(detalle)) return { mensaje: "No se llega al servidor. Revisa la dirección y el puerto, y que vServer esté en marcha.", detalle };
  return { mensaje: "No se ha podido conectar.", detalle };
}

/** Prueba rápida: lista de tablas y openapi.json (dos peticiones). No guarda nada. */
export async function probarConexion(d: DatosConexion, f?: typeof fetch): Promise<ResultadoConexion> {
  const url = normalizarUrl(d.url);
  if (!/^https?:\/\//i.test(url)) return { ok: false, mensaje: `La dirección tiene que empezar por https:// (o http://). Ahora empieza por «${url.split("/")[0] || url}».` };
  if (!/^https?:\/\/[^/]+\/.+/i.test(url)) return { ok: false, mensaje: "Falta el nombre de la ruta al final, p. ej. https://servidor:puerto/fwk_api" };
  if (!d.clave.trim()) return { ok: false, mensaje: "Pega la clave (API Key) del perfil de seguridad" };
  try {
    const c = cliente(d, f);
    const tablas = await c.tablas.catalogo();
    const doc = await c.http.json<Parameters<typeof leerOpenApi>[0]>("GET", "openapi.json");
    const r = leerOpenApi(doc);
    return { ok: true, instancia: doc.info?.title ?? null, version: doc.info?.version ?? null, tablas: tablas.length, procesos: r.procesos.length, busquedas: r.busquedas.length };
  } catch (e) {
    return { ok: false, ...explicarFallo(e, d.certificadoPropio) };
  }
}

// ---------------------------------------------------------------- crear

export interface DatosNuevaApp extends DatosConexion {
  nombre: string;
}

/** Contenido del .env de una app nueva. */
export function contenidoEnv(d: DatosConexion): string {
  return [
    "# Conexión de DESARROLLO de esta app (la usa la vista previa del editor). No se sube a git.",
    `VELNEO_URL=${normalizarUrl(d.url)}`,
    `VELNEO_KEY=${d.clave.trim()}`,
    ...(d.certificadoPropio ? ["# Certificado propio del vServer: solo para pruebas, NUNCA en producción.", "NODE_TLS_REJECT_UNAUTHORIZED=0"] : []),
    "",
  ].join("\n");
}

/**
 * Crea la app: carpeta, app.json, página «Inicio» en blanco, .env, .gitignore y esquema de la instancia.
 * Si algo falla, no deja una carpeta a medias.
 */
export async function crearApp(d: DatosNuevaApp, f?: typeof fetch): Promise<{ ok: true; id: string; avisos: number } | { ok: false; mensaje: string; detalle?: string }> {
  const nombre = d.nombre.trim();
  if (!nombre) return { ok: false, mensaje: "Escribe el nombre de la app" };
  const id = idLibreApp(nombre);
  const dir = carpetaDe(id);
  const tmp = join(carpetaApps(), `.creando-${id}`);
  try {
    const c = cliente(d, f, 60_000);
    const esquema = await importarEsquema({ diseno: c, roles: { admin: c } });
    mkdirSync(join(tmp, "paginas"), { recursive: true });
    const escribir = (fich: string, datos: unknown) => writeFileSync(join(tmp, fich), typeof datos === "string" ? datos : `${JSON.stringify(datos, null, 2)}\n`, "utf8");
    escribir("app.json", {
      modelo: VERSION_MODELO,
      id,
      nombre,
      version: "0.1.0",
      inicio: "inicio",
      roles: [{ id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" }],
    });
    const [inicio] = paginasDePlantilla({ tipo: "blanco", titulo: "Inicio", id: "inicio", ruta: "/inicio" }, []);
    escribir("paginas/inicio.json", inicio);
    escribir("esquema.lock.json", esquema);
    escribir(".env", contenidoEnv(d));
    escribir(".gitignore", ".env\n");
    renameSync(tmp, dir);
    return { ok: true, id, avisos: esquema.avisos.length };
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    return { ok: false, ...explicarFallo(e, d.certificadoPropio) };
  }
}

/** Copia a la carpeta de trabajo una app que ya existe en otra carpeta (p. ej. C:\VFRAME\ejemplos\articulos). */
export function copiarApp(origen: string): { ok: true; id: string } | { ok: false; mensaje: string } {
  const dirOrigen = resolve(origen.trim().replace(/^"|"$/g, ""));
  if (!existsSync(join(dirOrigen, "app.json"))) return { ok: false, mensaje: `No hay app.json en ${dirOrigen}` };
  if (dirOrigen.startsWith(carpetaApps())) return { ok: false, mensaje: "Esa app ya está en la carpeta de trabajo" };
  const id = idLibreApp(basename(dirOrigen));
  mkdirSync(carpetaApps(), { recursive: true });
  cpSync(dirOrigen, carpetaDe(id), { recursive: true, filter: (s) => !/node_modules|\.git$/.test(s) });
  return { ok: true, id };
}
