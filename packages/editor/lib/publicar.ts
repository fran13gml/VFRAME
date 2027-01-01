/**
 * Publicar desde el editor (PUBLICAR-Y-DESPLEGAR.md). Modo directo: el editor congela la versión, la firma con la
 * clave del espacio de trabajo y la envía al runtime de producción (destino) por HTTPS con su token. Todo se guarda
 * en el almacén; en modo ficheros, así:
 *
 *   carpeta de trabajo/
 *   ├─ .vframe-firma/privada.pem     clave privada del espacio (0600; nunca sale de aquí)
 *   └─ <app>/
 *      ├─ destinos.json              [{ id, nombre, url }]   (sin secretos: se puede subir a git)
 *      ├─ .env                       VFRAME_DESTINO_<ID>_TOKEN=…   (token de cada destino; nunca en git)
 *      └─ publicadas/0007.vframe.json  versiones congeladas (historial; para volver atrás aunque el servidor ya no la tenga)
 */
import "server-only";
import { componentesUsados, MAX_RECURSOS, validarApp, validarEstructura, VERSION_MODELO, VERSION_RUNTIME, ficheroDe, type PaqueteSinFirmar, type PaqueteVersion, type Problema } from "@velneo-builder/modelo";
import { firmarPaquete, huellaClave, publicaDe } from "@velneo-builder/modelo/servidor";
import { almacenes, type Destino } from "./almacenes";
import { autorEditor } from "./autor";
import { temaResueltoParaPublicar } from "./temas";

export type { Destino };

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

/** La clave pública (la que se pone en el servidor como VFRAME_CLAVE_PUBLICA) y su huella. */
export async function clavePublica(): Promise<{ publica: string; huella: string }> {
  const publica = publicaDe(await almacenes().clavePrivada());
  return { publica, huella: huellaClave(publica) };
}

// ---------------------------------------------------------------- destinos

export const leerDestinos = (id: string): Promise<Destino[]> => almacenes().app(id).destinos.leer();
const tokenDe = async (id: string, destino: string) => (await almacenes().app(id).secretos.leer())?.[variableToken(destino)];

/**
 * Nombres de la red interna del servidor a los que se puede publicar por http (VFRAME_DESTINOS_INTERNOS, separados
 * por comas). En la nube: «app», el runtime de producción del mismo compose; la versión no sale a internet.
 */
const destinosInternos = () =>
  (process.env.VFRAME_DESTINOS_INTERNOS ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter((x) => /^[a-z][a-z0-9-]{0,62}$/.test(x));

/** La URL de un destino: HTTPS (o http a este ordenador o a un nombre interno declarado por el servidor). */
export function urlDestinoValida(url: string): string | null {
  try {
    const u = new URL(url.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) || destinosInternos().includes(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
    if (u.username || u.password || u.search || u.hash) return null;
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export async function guardarDestino(id: string, d: { id: string; nombre: string; url: string; token?: string }): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  if (!RE_DESTINO.test(d.id)) return { ok: false, mensaje: "Identificador: minúsculas, cifras y guiones (p. ej. produccion)" };
  const url = urlDestinoValida(d.url);
  if (!url) return { ok: false, mensaje: `La dirección tiene que ser https:// (http solo para localhost${destinosInternos().length ? ` o ${destinosInternos().map((x) => `http://${x}:3000`).join(", ")}` : ""})` };
  const nombre = d.nombre.trim().slice(0, 60) || d.id;
  const a = almacenes().app(id);
  const lista = (await a.destinos.leer()).filter((x) => x.id !== d.id);
  lista.push({ id: d.id, nombre, url });
  await a.destinos.guardar(lista);
  if (d.token?.trim()) await a.secretos.poner(variableToken(d.id), d.token.trim());
  return { ok: true };
}

export async function quitarDestino(id: string, destino: string) {
  const a = almacenes().app(id);
  await a.destinos.guardar((await a.destinos.leer()).filter((x) => x.id !== destino));
  await a.secretos.poner(variableToken(destino), null);
}

// ---------------------------------------------------------------- versiones

export async function versionesLocales(id: string): Promise<ResumenLocal[]> {
  return (await almacenes().app(id).versiones.listar()).map((p) => ({ version: p.version, nota: p.nota, publicada: p.publicada, por: p.por }));
}

const leerLocal = (id: string, n: number): Promise<PaqueteVersion | null> => almacenes().app(id).versiones.leer(n);

/** Las imágenes de la app en base64 (como mucho MAX_RECURSOS en total). */
export async function leerRecursos(id: string): Promise<Record<string, string>> {
  const r = almacenes().app(id).recursos;
  const lista = await r.listar();
  if (lista.reduce((t, x) => t + x.bytes, 0) > MAX_RECURSOS) throw new Error("Los recursos de la app pasan de 20 MB");
  const out: Record<string, string> = {};
  for (const x of lista) {
    const b = await r.leer(x.ruta);
    if (b) out[x.ruta] = b.toString("base64");
  }
  return out;
}

export type ResultadoCongelar = { ok: true; version: number } | { ok: false; mensaje: string; problemas?: Problema[] };

/**
 * Congela la versión GUARDADA de la app (lo que está en disco): valida (con errores no se publica), firma y la deja
 * en el historial. El número sigue al mayor conocido (aquí y en los destinos).
 */
export async function congelarVersion(id: string, nota: string, minimo = 0): Promise<ResultadoCongelar> {
  const a = almacenes().app(id);
  const d = await a.definicion.cargar();
  const r = validarEstructura(d.app, d.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  if (!r.cargada) return { ok: false, mensaje: "La app tiene la estructura rota", problemas: r.problemas };
  const problemas = [...r.problemas, ...validarApp(r.cargada, d.esquema)];
  const errores = problemas.filter((p) => p.nivel === "error");
  if (errores.length) return { ok: false, mensaje: `No se publica con errores (${errores.length}): corrígelos antes`, problemas: errores.slice(0, 50) };
  let recursos: Record<string, string>;
  try {
    recursos = await leerRecursos(id);
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
  const version = Math.max(minimo, ...(await versionesLocales(id)).map((v) => v.version), 0) + 1;
  const esFormulario = (p: Record<string, unknown>) => p.tipo === "formulario";
  const p: PaqueteSinFirmar = {
    formato: "1",
    app: id,
    version,
    nota: nota.trim().slice(0, 500),
    publicada: new Date().toISOString(),
    por: autorEditor(),
    modelo: VERSION_MODELO,
    runtimeMinimo: VERSION_RUNTIME,
    componentes: componentesUsados(r.cargada.paginas),
    esquemaHuella: d.esquema?.huella ?? null,
    definicion: {
      // El tema viaja resuelto (sistema de diseño + retoques): el servidor no necesita la carpeta de temas.
      app: d.app.tema ? { ...d.app, tema: await temaResueltoParaPublicar(d.app.tema) } : d.app,
      paginas: d.paginas.filter((x) => !esFormulario(x)),
      formularios: d.paginas.filter(esFormulario).map(({ ruta: _r, tipo: _t, ...x }) => x),
      esquema: d.esquema ?? null,
      recursos,
    },
  };
  const firmado = firmarPaquete(p, await almacenes().clavePrivada());
  await a.versiones.guardar(firmado as PaqueteVersion);
  return { ok: true, version };
}

// ---------------------------------------------------------------- hablar con un destino

async function llamar(id: string, destino: string, ruta: string, init: RequestInit, f: typeof fetch): Promise<{ ok: boolean; status: number; datos: Record<string, unknown> }> {
  const d = (await leerDestinos(id)).find((x) => x.id === destino);
  if (!d) return { ok: false, status: 0, datos: { error: `No hay ningún destino «${destino}»` } };
  const token = await tokenDe(id, destino);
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

/**
 * Soporte (E4): le dice al runtime de un destino a qué dirección de la nube mandar las incidencias, con qué token y
 * si el botón «Ayuda» está encendido. Va por el canal de publicar (ya autenticado): nadie lo configura a mano.
 */
export async function enviarSoporte(id: string, destino: string, conf: { url: string; token: string; activo: boolean }, f: typeof fetch = fetch): Promise<{ ok: boolean; mensaje: string }> {
  const r = await llamar(id, destino, "/api/vf-publicacion/soporte", { method: "POST", body: JSON.stringify(conf) }, f);
  return { ok: r.ok, mensaje: String(r.ok ? "Soporte listo" : (r.datos.error ?? `Error ${r.status}`)) };
}

/**
 * La dirección de la nube que usará el runtime de un destino: por la red interna si el destino es interno (el mismo
 * servidor, VFRAME_URL_SOPORTE_INTERNA) y, si no, la pública del editor (VFRAME_URL_PUBLICA).
 */
export async function urlSoporteDe(id: string, destino: string): Promise<string | null> {
  const d = (await leerDestinos(id)).find((x) => x.id === destino);
  if (!d) return null;
  let host = "";
  try {
    host = new URL(d.url).hostname;
  } catch {
    return null;
  }
  const interno = ["localhost", "127.0.0.1", "[::1]"].includes(host) || destinosInternos().includes(host);
  const url = (interno ? process.env.VFRAME_URL_SOPORTE_INTERNA : undefined) ?? process.env.VFRAME_URL_PUBLICA;
  return url ? url.replace(/\/$/, "") : null;
}

export async function estadoDestino(id: string, destino: string, f: typeof fetch = fetch): Promise<EstadoDestino> {
  const tieneToken = !!(await tokenDe(id, destino));
  const r = await llamar(id, destino, "/api/vf-publicacion", { method: "GET" }, f);
  if (!r.ok) return { id: destino, ok: false, tieneToken, mensaje: String(r.datos.error ?? `Error ${r.status}`) };
  const versiones = Array.isArray(r.datos.versiones) ? (r.datos.versiones as { version: number }[]) : [];
  if (r.datos.app && r.datos.app !== id) return { id: destino, ok: false, tieneToken, mensaje: `Ese servidor sirve otra app («${String(r.datos.app)}»)` };
  return { id: destino, ok: true, tieneToken, actual: (r.datos.actual as number | null) ?? null, runtime: String(r.datos.runtime ?? "?"), guardadas: versiones.map((v) => v.version) };
}

export type ResultadoEnvio = { destino: string; ok: boolean; mensaje: string; problemas?: Problema[] };

/** Envía una versión del historial a un destino (y la pone en marcha). */
export async function enviarVersion(id: string, destino: string, version: number, f: typeof fetch = fetch): Promise<ResultadoEnvio> {
  const p = await leerLocal(id, version);
  if (!p) return { destino, ok: false, mensaje: `No está la versión ${version} en el historial` };
  const r = await llamar(id, destino, "/api/vf-publicacion", { method: "POST", body: JSON.stringify(p) }, f);
  return { destino, ok: r.ok, mensaje: String(r.ok ? r.datos.mensaje : r.datos.error), ...(Array.isArray(r.datos.problemas) ? { problemas: r.datos.problemas as Problema[] } : {}) };
}

/** Poner en marcha una versión en un destino: si el servidor ya no la guarda, se le envía de nuevo. */
export async function activarEnDestino(id: string, destino: string, version: number, f: typeof fetch = fetch): Promise<ResultadoEnvio> {
  const r = await llamar(id, destino, "/api/vf-publicacion/activar", { method: "POST", body: JSON.stringify({ version }) }, f);
  if (r.status === 404 && (await leerLocal(id, version))) return enviarVersion(id, destino, version, f);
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
