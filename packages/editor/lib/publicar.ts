/**
 * Publicar desde el editor (PUBLICAR-Y-DESPLEGAR.md). Modo directo: el editor congela la versión, la firma con la
 * clave del espacio de trabajo y la envía al runtime de producción (destino) por HTTPS con su token.
 *
 *   carpeta de trabajo/
 *   ├─ .vframe-firma/privada.pem     clave privada del espacio (0600; nunca sale de aquí)
 *   └─ <app>/
 *      ├─ destinos.json              [{ id, nombre, url }]   (sin secretos: se puede subir a git)
 *      ├─ .env                       VFRAME_DESTINO_<ID>_TOKEN=…   (token de cada destino; nunca en git)
 *      └─ publicadas/0007.vframe.json  versiones congeladas (historial; para volver atrás aunque el servidor ya no la tenga)
 */
import "server-only";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join, relative, sep } from "node:path";
import { componentesUsados, MAX_RECURSOS, nombreVersion, PaqueteVersion, validarApp, validarEstructura, VERSION_MODELO, VERSION_RUNTIME, ficheroDe, type PaqueteSinFirmar, type Problema } from "@velneo-builder/modelo";
import { firmarPaquete, generarClaves, huellaClave, publicaDe } from "@velneo-builder/modelo/servidor";
import { almacen } from "./almacen";
import { temaResueltoParaPublicar } from "./temas";
import { carpetaApps, carpetaDe } from "./apps";
import { leerEnv } from "./conexion";

export interface Destino {
  id: string;
  nombre: string;
  url: string;
}

export interface ResumenLocal {
  version: number;
  nota: string;
  publicada: string;
  por: string;
}

export interface EstadoDestino {
  id: string;
  ok: boolean;
  /** Versión en marcha en el servidor, runtime y versiones que guarda. */
  actual?: number | null;
  runtime?: string;
  guardadas?: number[];
  mensaje?: string;
  tieneToken: boolean;
}

const RE_DESTINO = /^[a-z][a-z0-9-]{0,30}$/;
const variableToken = (destino: string) => `VFRAME_DESTINO_${destino.toUpperCase().replace(/-/g, "_")}_TOKEN`;

// ---------------------------------------------------------------- clave del espacio de trabajo

function rutaClave() {
  return join(carpetaApps(), ".vframe-firma", "privada.pem");
}

/** La clave privada del espacio (se crea la primera vez). */
function clavePrivada(): string {
  const r = rutaClave();
  if (existsSync(r)) return readFileSync(r, "utf8");
  mkdirSync(join(carpetaApps(), ".vframe-firma"), { recursive: true, mode: 0o700 });
  const { privada } = generarClaves();
  writeFileSync(r, privada, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(r, 0o600);
  } catch {
    /* Windows */
  }
  return privada;
}

/** La clave pública (la que se pone en el servidor como VFRAME_CLAVE_PUBLICA) y su huella. */
export function clavePublica(): { publica: string; huella: string } {
  const publica = publicaDe(clavePrivada());
  return { publica, huella: huellaClave(publica) };
}

// ---------------------------------------------------------------- destinos

export function leerDestinos(id: string): Destino[] {
  const f = join(carpetaDe(id), "destinos.json");
  if (!existsSync(f)) return [];
  try {
    const d = JSON.parse(readFileSync(f, "utf8")) as Destino[];
    return Array.isArray(d) ? d.filter((x) => RE_DESTINO.test(x.id) && typeof x.url === "string") : [];
  } catch {
    return [];
  }
}

function envDe(id: string): Record<string, string> {
  const f = join(carpetaDe(id), ".env");
  return existsSync(f) ? leerEnv(readFileSync(f, "utf8")) : {};
}

/** Cambia (o quita) una variable del .env de la app sin tocar el resto. */
function ponerEnEnv(id: string, nombre: string, valor: string | null) {
  const f = join(carpetaDe(id), ".env");
  const lineas = existsSync(f) ? readFileSync(f, "utf8").split(/\r?\n/) : [];
  const resto = lineas.filter((l) => !new RegExp(`^\\s*(export\\s+)?${nombre}\\s*=`).test(l));
  while (resto.length && resto.at(-1) === "") resto.pop();
  if (valor !== null) resto.push(`${nombre}=${valor}`);
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, `${resto.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, f);
}

/** La URL de un destino: HTTPS (o http solo a este ordenador, para pruebas). */
export function urlDestinoValida(url: string): string | null {
  try {
    const u = new URL(url.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
    if (u.username || u.password || u.search || u.hash) return null;
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function guardarDestino(id: string, d: { id: string; nombre: string; url: string; token?: string }): { ok: true } | { ok: false; mensaje: string } {
  if (!RE_DESTINO.test(d.id)) return { ok: false, mensaje: "Identificador: minúsculas, cifras y guiones (p. ej. produccion)" };
  const url = urlDestinoValida(d.url);
  if (!url) return { ok: false, mensaje: "La dirección tiene que ser https:// (http solo para localhost)" };
  const nombre = d.nombre.trim().slice(0, 60) || d.id;
  const lista = leerDestinos(id).filter((x) => x.id !== d.id);
  lista.push({ id: d.id, nombre, url });
  writeFileSync(join(carpetaDe(id), "destinos.json"), `${JSON.stringify(lista, null, 2)}\n`, "utf8");
  if (d.token?.trim()) ponerEnEnv(id, variableToken(d.id), d.token.trim());
  return { ok: true };
}

export function quitarDestino(id: string, destino: string) {
  writeFileSync(join(carpetaDe(id), "destinos.json"), `${JSON.stringify(leerDestinos(id).filter((x) => x.id !== destino), null, 2)}\n`, "utf8");
  ponerEnEnv(id, variableToken(destino), null);
}

// ---------------------------------------------------------------- versiones

const carpetaPublicadas = (id: string) => join(carpetaDe(id), "publicadas");

export function versionesLocales(id: string): ResumenLocal[] {
  const d = carpetaPublicadas(id);
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .filter((f) => /^\d{4,}\.vframe\.json$/.test(f))
    .flatMap((f) => {
      try {
        const p = JSON.parse(readFileSync(join(d, f), "utf8")) as PaqueteVersion;
        return [{ version: p.version, nota: p.nota, publicada: p.publicada, por: p.por }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.version - a.version);
}

function leerLocal(id: string, n: number): PaqueteVersion | null {
  const f = join(carpetaPublicadas(id), `${nombreVersion(n)}.vframe.json`);
  if (!existsSync(f)) return null;
  const r = PaqueteVersion.safeParse(JSON.parse(readFileSync(f, "utf8")));
  return r.success ? r.data : null;
}

/** Ficheros de recursos/ (solo imágenes, sin salir de la carpeta) en base64. */
function leerRecursos(dir: string): Record<string, string> {
  const raiz = join(dir, "recursos");
  const out: Record<string, string> = {};
  if (!existsSync(raiz)) return out;
  let total = 0;
  const ver = (d: string) => {
    for (const f of readdirSync(d)) {
      const r = join(d, f);
      const st = statSync(r);
      if (st.isDirectory()) ver(r);
      else {
        const rel = relative(raiz, r).split(sep).join("/");
        if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i.test(rel)) continue;
        total += st.size;
        if (total > MAX_RECURSOS) throw new Error("Los recursos de la app pasan de 20 MB");
        out[rel] = readFileSync(r).toString("base64");
      }
    }
  };
  ver(raiz);
  return out;
}

export type ResultadoCongelar = { ok: true; version: number } | { ok: false; mensaje: string; problemas?: Problema[] };

/**
 * Congela la versión GUARDADA de la app (lo que está en disco): valida (con errores no se publica), firma y la deja
 * en el historial. El número sigue al mayor conocido (aquí y en los destinos).
 */
export async function congelarVersion(id: string, nota: string, minimo = 0): Promise<ResultadoCongelar> {
  const d = await almacen(id).cargar();
  const r = validarEstructura(d.app, d.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  if (!r.cargada) return { ok: false, mensaje: "La app tiene la estructura rota", problemas: r.problemas };
  const problemas = [...r.problemas, ...validarApp(r.cargada, d.esquema)];
  const errores = problemas.filter((p) => p.nivel === "error");
  if (errores.length) return { ok: false, mensaje: `No se publica con errores (${errores.length}): corrígelos antes`, problemas: errores.slice(0, 50) };
  let recursos: Record<string, string>;
  try {
    recursos = leerRecursos(carpetaDe(id));
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
  const version = Math.max(minimo, ...versionesLocales(id).map((v) => v.version), 0) + 1;
  const esFormulario = (p: Record<string, unknown>) => p.tipo === "formulario";
  const p: PaqueteSinFirmar = {
    formato: "1",
    app: id,
    version,
    nota: nota.trim().slice(0, 500),
    publicada: new Date().toISOString(),
    por: (process.env.VFRAME_AUTOR || userInfo().username || "editor").slice(0, 100),
    modelo: VERSION_MODELO,
    runtimeMinimo: VERSION_RUNTIME,
    componentes: componentesUsados(r.cargada.paginas),
    esquemaHuella: d.esquema?.huella ?? null,
    definicion: {
      // El tema viaja resuelto (sistema de diseño + retoques): el servidor no necesita la carpeta de temas.
      app: d.app.tema ? { ...d.app, tema: temaResueltoParaPublicar(d.app.tema) } : d.app,
      paginas: d.paginas.filter((x) => !esFormulario(x)),
      formularios: d.paginas.filter(esFormulario).map(({ ruta: _r, tipo: _t, ...x }) => x),
      esquema: d.esquema ?? null,
      recursos,
    },
  };
  const firmado = firmarPaquete(p, clavePrivada());
  mkdirSync(carpetaPublicadas(id), { recursive: true });
  writeFileSync(join(carpetaPublicadas(id), `${nombreVersion(version)}.vframe.json`), JSON.stringify(firmado), "utf8");
  return { ok: true, version };
}

// ---------------------------------------------------------------- hablar con un destino

async function llamar(id: string, destino: string, ruta: string, init: RequestInit, f: typeof fetch): Promise<{ ok: boolean; status: number; datos: Record<string, unknown> }> {
  const d = leerDestinos(id).find((x) => x.id === destino);
  if (!d) return { ok: false, status: 0, datos: { error: `No hay ningún destino «${destino}»` } };
  const token = envDe(id)[variableToken(destino)];
  if (!token) return { ok: false, status: 0, datos: { error: `Falta el token del destino (${variableToken(destino)} en el .env de la app)` } };
  try {
    const r = await f(`${d.url}${ruta}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" }, signal: AbortSignal.timeout(120_000), redirect: "error" });
    const datos = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (r.status === 404 && !datos.error) datos.error = "Ese servidor no tiene la publicación activada (VFRAME_PUBLICADAS y VFRAME_TOKEN_PUBLICAR)";
    return { ok: r.ok, status: r.status, datos };
  } catch (e) {
    return { ok: false, status: 0, datos: { error: `No se puede hablar con ${d.url}: ${e instanceof Error ? e.message : String(e)}` } };
  }
}

export async function estadoDestino(id: string, destino: string, f: typeof fetch = fetch): Promise<EstadoDestino> {
  const tieneToken = !!envDe(id)[variableToken(destino)];
  const r = await llamar(id, destino, "/api/vf-publicacion", { method: "GET" }, f);
  if (!r.ok) return { id: destino, ok: false, tieneToken, mensaje: String(r.datos.error ?? `Error ${r.status}`) };
  const versiones = Array.isArray(r.datos.versiones) ? (r.datos.versiones as { version: number }[]) : [];
  if (r.datos.app && r.datos.app !== id) return { id: destino, ok: false, tieneToken, mensaje: `Ese servidor sirve otra app («${String(r.datos.app)}»)` };
  return { id: destino, ok: true, tieneToken, actual: (r.datos.actual as number | null) ?? null, runtime: String(r.datos.runtime ?? "?"), guardadas: versiones.map((v) => v.version) };
}

export type ResultadoEnvio = { destino: string; ok: boolean; mensaje: string; problemas?: Problema[] };

/** Envía una versión del historial a un destino (y la pone en marcha). */
export async function enviarVersion(id: string, destino: string, version: number, f: typeof fetch = fetch): Promise<ResultadoEnvio> {
  const p = leerLocal(id, version);
  if (!p) return { destino, ok: false, mensaje: `No está la versión ${version} en el historial` };
  const r = await llamar(id, destino, "/api/vf-publicacion", { method: "POST", body: JSON.stringify(p) }, f);
  return { destino, ok: r.ok, mensaje: String(r.ok ? r.datos.mensaje : r.datos.error), ...(Array.isArray(r.datos.problemas) ? { problemas: r.datos.problemas as Problema[] } : {}) };
}

/** Poner en marcha una versión en un destino: si el servidor ya no la guarda, se le envía de nuevo. */
export async function activarEnDestino(id: string, destino: string, version: number, f: typeof fetch = fetch): Promise<ResultadoEnvio> {
  const r = await llamar(id, destino, "/api/vf-publicacion/activar", { method: "POST", body: JSON.stringify({ version }) }, f);
  if (r.status === 404 && leerLocal(id, version)) return enviarVersion(id, destino, version, f);
  return { destino, ok: r.ok, mensaje: String(r.ok ? r.datos.mensaje : r.datos.error), ...(Array.isArray(r.datos.problemas) ? { problemas: r.datos.problemas as Problema[] } : {}) };
}

/** Publicar: congela la versión y la envía a los destinos elegidos. */
export async function publicar(id: string, nota: string, destinos: string[], f: typeof fetch = fetch): Promise<{ ok: boolean; version?: number; mensaje: string; problemas?: Problema[]; envios: ResultadoEnvio[] }> {
  if (!nota.trim()) return { ok: false, mensaje: "Escribe una nota (qué cambia en esta versión)", envios: [] };
  // El número tiene que ser mayor que lo que ya tengan los servidores.
  const estados = await Promise.all(destinos.map((d) => estadoDestino(id, d, f)));
  const caidos = estados.filter((e) => !e.ok);
  if (caidos.length) return { ok: false, mensaje: caidos.map((e) => `${e.id}: ${e.mensaje}`).join(" · "), envios: [] };
  const minimo = Math.max(0, ...estados.flatMap((e) => [e.actual ?? 0, ...(e.guardadas ?? [])]));
  const c = await congelarVersion(id, nota, minimo);
  if (!c.ok) return { ok: false, mensaje: c.mensaje, ...(c.problemas ? { problemas: c.problemas } : {}), envios: [] };
  const envios = await Promise.all(destinos.map((d) => enviarVersion(id, d, c.version, f)));
  const mal = envios.filter((e) => !e.ok);
  return { ok: !mal.length, version: c.version, mensaje: mal.length ? `Versión ${c.version} congelada; no se pudo poner en: ${mal.map((e) => e.destino).join(", ")}` : `Versión ${c.version} en marcha${destinos.length ? ` en ${destinos.join(", ")}` : ""}`, envios };
}
