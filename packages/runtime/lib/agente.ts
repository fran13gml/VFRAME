/**
 * Agente de Velella (N2, NUBE-MINIMA.md §13; ARQUITECTURA-AGENTE-NUBE.md): el runtime junto al vServer del cliente,
 * con VARIAS apps. Cada petición se sirve con la app de su subdominio. Cada poco pregunta a la nube qué versión debe
 * servir de cada app (la conexión la abre siempre él: el cliente no abre puertos), la descarga, comprueba la firma
 * con la clave del espacio fijada al emparejar y la pone en marcha. Sin nube sigue sirviendo lo que tiene.
 *
 *   VFRAME_AGENTE/
 *   ├─ agente.json           credencial, espacio y clave pública (0600; lo escribe «emparejar»)
 *   ├─ hosts.json            subdominio → app (lo escribe la sincronización)
 *   └─ apps/<app>/
 *      ├─ .env               VELNEO_URL y claves de PRODUCCIÓN (lo escribe quien administra el servidor; nunca viaja)
 *      ├─ soporte.json       canal de «Ayuda» (lo da la nube)
 *      ├─ ACTUAL, APP
 *      └─ versiones/         paquetes firmados y su definición desplegada (como un runtime de una app)
 */
import "server-only";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { VERSION_RUNTIME } from "@velneo-builder/modelo";
import { cargar, type ResultadoCarga } from "./app";
import { activarEn, recibirEn, versionesGuardadasEn, type PonerEnMarcha } from "./publicadas";
import { carpetaVersion, versionActual } from "./publicadas-carpeta";
import { guardarSoporteEn } from "./soporte";
import { estadoCorreos } from "./cartero";

export const baseAgente = (): string | null => (process.env.VFRAME_AGENTE ? resolve(process.env.VFRAME_AGENTE) : null);
export const modoAgente = () => !!baseAgente();

export interface ConfAgente {
  agente: string;
  credencial: string;
  espacio: string;
  clavePublica: string;
  nube: string;
  nombre?: string;
}

const APP_VALIDA = /^[a-z0-9][a-z0-9-]{0,62}$/;
const HOST_VALIDO = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

function escribirAtomico(ruta: string, contenido: string) {
  mkdirSync(dirname(ruta), { recursive: true });
  const tmp = `${ruta}.tmp-${process.pid}`;
  writeFileSync(tmp, contenido, { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, ruta);
}

function leerJson<T>(ruta: string): T | null {
  try {
    return JSON.parse(readFileSync(ruta, "utf8")) as T;
  } catch {
    return null;
  }
}

export function leerConfAgente(): ConfAgente | null {
  const b = baseAgente();
  if (!b) return null;
  const c = leerJson<Partial<ConfAgente>>(join(b, "agente.json"));
  return c?.agente && c.credencial && c.clavePublica && c.nube ? (c as ConfAgente) : null;
}

export function guardarConfAgente(c: ConfAgente) {
  const b = baseAgente();
  if (!b) throw new Error("Falta VFRAME_AGENTE");
  escribirAtomico(join(b, "agente.json"), JSON.stringify(c, null, 2));
}

/** El subdominio de una petición, sin puerto y en minúsculas. */
export const hostDe = (cabecera: string | null | undefined) => String(cabecera ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");

export function hostsAgente(): Record<string, string> {
  const b = baseAgente();
  return (b && leerJson<Record<string, string>>(join(b, "hosts.json"))) || {};
}

export const carpetaAppAgente = (app: string) => {
  if (!APP_VALIDA.test(app)) throw new Error(`Nombre de app no válido: ${app}`);
  return join(baseAgente()!, "apps", app);
};

// Una carga por versión y .env: la definición de una versión no cambia; si el administrador toca el .env, se relee.
const cargas = new Map<string, ResultadoCarga>();
const claveCarga = (dir: string, env: string) => `${dir}|${existsSync(env) ? statSync(env).mtimeMs : 0}`;

const sinApp = (mensaje: string): ResultadoCarga => ({ ok: false, dir: null, problemas: [{ nivel: "error", donde: "app", mensaje }] });

/** La app de un subdominio, en la versión que tiene en marcha. */
export function cargaDeHost(cabeceraHost: string | null | undefined): ResultadoCarga {
  const host = hostDe(cabeceraHost);
  const app = hostsAgente()[host];
  if (!app || !APP_VALIDA.test(app)) return sinApp(`Este servidor no sirve ninguna app en ${host || "esta dirección"}`);
  const base = carpetaAppAgente(app);
  const n = versionActual(base);
  if (!n) return sinApp("Esta app todavía no tiene ninguna versión en este servidor: el agente la descargará en cuanto se publique");
  const dir = carpetaVersion(base, n);
  const env = join(base, ".env");
  const k = claveCarga(dir, env);
  let c = cargas.get(k);
  if (!c) {
    c = cargar({ dir, identidad: base, env });
    cargas.set(k, c);
  }
  return c;
}

/** Cómo pone el agente en marcha una versión válida: a su caché por carpeta (la próxima petición ya la usa). */
const poner: PonerEnMarcha = (carga) => {
  if (!carga.ok) return { ok: false, problemas: carga.problemas };
  cargas.set(claveCarga(carga.app.carpeta, join(carga.app.dir, ".env")), carga);
  return { ok: true };
};

// ---------------------------------------------------------------- sincronizar con la nube

interface Despliegue {
  app: string;
  host: string;
  version: number | null;
  soporte?: { url: string; token: string; activo: boolean } | null;
}

export interface InformeApp {
  app: string;
  actual: number | null;
  guardadas: number[];
  /** Sin .env de producción: la app no puede hablar con Velneo. */
  sinEnv: boolean;
  error: string | null;
  /** Correos de la app desde que arrancó el agente: solo cifras y el TIPO del último error. */
  correos?: { enviados: number; errores: number; reintentos: number; ultimoError: string | null; sinServidor: boolean };
}

const errores = new Map<string, string | null>();
let ultima: { cuando: string; ok: boolean; mensaje: string } | null = null;
export const ultimaSincronizacion = () => ultima;

async function llamar(conf: ConfAgente, cuerpo: Record<string, unknown>, f: typeof fetch): Promise<{ status: number; datos: Record<string, unknown> }> {
  const r = await f(`${conf.nube.replace(/\/$/, "")}/api/agente`, {
    method: "POST",
    headers: { authorization: `Bearer ${conf.credencial}`, "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(120_000),
    redirect: "error",
  });
  return { status: r.status, datos: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}

export function informeApps(): InformeApp[] {
  const b = baseAgente();
  if (!b) return [];
  const dir = join(b, "apps");
  const apps = existsSync(dir) ? readdirSync(dir).filter((a) => APP_VALIDA.test(a)) : [];
  return apps.sort().map((app) => {
    const base = join(dir, app);
    const c = estadoCorreos(app);
    return {
      app,
      actual: versionActual(base),
      guardadas: versionesGuardadasEn(base),
      sinEnv: !existsSync(join(base, ".env")),
      error: errores.get(app) ?? null,
      ...(c ? { correos: { enviados: c.enviados, errores: c.errores, reintentos: c.reintentos, ultimoError: c.ultimoError, sinServidor: !!c.falta } } : {}),
    };
  });
}

/** Una vuelta: informa, recibe lo que debe servir y se pone al día. Nunca deja de servir lo que ya tenía. */
export async function sincronizar(f: typeof fetch = fetch): Promise<{ ok: boolean; mensaje: string }> {
  const conf = leerConfAgente();
  const fin = (ok: boolean, mensaje: string) => ((ultima = { cuando: new Date().toISOString(), ok, mensaje }), { ok, mensaje });
  if (!conf) return fin(false, "El agente no está emparejado: docker compose run --rm agente emparejar <CÓDIGO>");
  let r: { status: number; datos: Record<string, unknown> };
  try {
    r = await llamar(conf, { op: "estado", runtime: VERSION_RUNTIME, informe: informeApps() }, f);
  } catch (e) {
    return fin(false, `Sin conexión con la nube (${e instanceof Error ? e.message : String(e)}): se sigue sirviendo lo que hay`);
  }
  if (r.status === 401) return fin(false, "La nube no reconoce a este agente (¿lo han quitado?): se sigue sirviendo lo que hay. Vuelve a emparejarlo");
  if (r.status !== 200 || !Array.isArray(r.datos.despliegues)) return fin(false, `La nube responde ${r.status}: se sigue sirviendo lo que hay`);

  const hosts: Record<string, string> = {};
  for (const d of r.datos.despliegues as Despliegue[]) {
    if (!d || typeof d.app !== "string" || !APP_VALIDA.test(d.app) || typeof d.host !== "string" || !HOST_VALIDO.test(hostDe(d.host))) continue;
    hosts[hostDe(d.host)] = d.app;
    const base = carpetaAppAgente(d.app);
    mkdirSync(base, { recursive: true, mode: 0o700 });
    if (d.soporte && typeof d.soporte.url === "string" && typeof d.soporte.token === "string") guardarSoporteEn(base, d.soporte);
    const v = typeof d.version === "number" && Number.isInteger(d.version) && d.version > 0 ? d.version : null;
    if (!v || versionActual(base) === v) continue;
    try {
      let res;
      if (versionesGuardadasEn(base).includes(v)) res = activarEn(base, v, conf.clavePublica, poner);
      else {
        const p = await llamar(conf, { op: "version", app: d.app, version: v }, f);
        if (p.status !== 200 || !p.datos.paquete) {
          errores.set(d.app, `No se ha podido descargar la versión ${v} (${p.status})`);
          continue;
        }
        const paquete = p.datos.paquete as { app?: unknown };
        // La nube dice qué app va en cada sitio, pero una versión de otra app nunca entra en esta carpeta.
        if (paquete.app !== d.app) {
          errores.set(d.app, `La versión recibida es de otra app («${String(paquete.app)}»)`);
          continue;
        }
        res = recibirEn(base, paquete, conf.clavePublica, poner);
      }
      errores.set(d.app, res.ok ? null : res.mensaje);
      console.info(`[velella-agente] ${d.app}: ${res.ok ? res.mensaje : `no se pone la versión ${v}: ${res.mensaje}`}`);
    } catch (e) {
      errores.set(d.app, e instanceof Error ? e.message : String(e));
    }
  }
  escribirAtomico(join(baseAgente()!, "hosts.json"), JSON.stringify(hosts, null, 2));
  return fin(true, `${Object.keys(hosts).length} ${Object.keys(hosts).length === 1 ? "app" : "apps"}`);
}

const g = globalThis as typeof globalThis & { __velellaAgente?: ReturnType<typeof setInterval> };

/** Arranca las vueltas (una al empezar y luego cada VFRAME_AGENTE_CADA segundos, 30 por defecto). */
export function iniciarAgente() {
  if (!modoAgente() || g.__velellaAgente) return;
  const cada = Math.max(2, Number(process.env.VFRAME_AGENTE_CADA ?? 30)) * 1000;
  let enCurso = false;
  const vuelta = async () => {
    if (enCurso) return;
    enCurso = true;
    try {
      const r = await sincronizar();
      if (!r.ok) console.warn(`[velella-agente] ${r.mensaje}`);
    } finally {
      enCurso = false;
    }
  };
  g.__velellaAgente = setInterval(() => void vuelta(), cada);
  void vuelta();
}
