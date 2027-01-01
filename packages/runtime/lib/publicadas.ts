/**
 * Recibir, guardar, activar y volver atrás versiones publicadas (PUBLICAR-Y-DESPLEGAR.md). Solo en producción
 * (VFRAME_PUBLICADAS). Una versión solo se acepta si:
 *   · viene con el token del servidor (lo comprueba la ruta) y FIRMADA con la clave del espacio de trabajo
 *     (VFRAME_CLAVE_PUBLICA): con el token robado no basta;
 *   · este runtime es lo bastante nuevo (runtimeMinimo) y es de la app de este servidor;
 *   · carga y valida aquí, con el .env de producción, sin errores.
 * Cambiar de versión es atómico (ACTUAL se reescribe de una vez) y no corta sesiones; si la nueva no arranca,
 * sigue la anterior.
 */
import "server-only";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compararVersiones, MAX_RECURSOS, bytesRecursos, nombreVersion, PaqueteVersion, VERSION_RUNTIME, type Problema } from "@velneo-builder/modelo";
import { verificarPaquete } from "@velneo-builder/modelo/servidor";
import { cargar, ponerEnMarcha, type ResultadoCarga } from "./app";
import { basePublicadas, carpetaVersion, versionActual } from "./publicadas-carpeta";

/** Versiones que se guardan (además de la que está en marcha). */
const GUARDAR = 10;

export type ResultadoPublicacion = { ok: true; version: number; mensaje: string } | { ok: false; estado: number; mensaje: string; problemas?: Problema[] };

export interface ResumenVersion {
  version: number;
  nota: string;
  publicada: string;
  por: string;
}

export interface EstadoPublicadas {
  app: string | null;
  actual: number | null;
  runtime: string;
  versiones: ResumenVersion[];
}

function escribirAtomico(ruta: string, contenido: string) {
  mkdirSync(dirname(ruta), { recursive: true });
  const tmp = `${ruta}.tmp-${process.pid}`;
  writeFileSync(tmp, contenido, { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, ruta);
}

const ficheroPaquete = (base: string, n: number) => join(base, "versiones", `${nombreVersion(n)}.vframe.json`);

function leerPaquete(base: string, n: number): PaqueteVersion | null {
  try {
    return PaqueteVersion.parse(JSON.parse(readFileSync(ficheroPaquete(base, n), "utf8")));
  } catch {
    return null;
  }
}

function numerosGuardados(base: string): number[] {
  const d = join(base, "versiones");
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .map((f) => /^(\d{4,})\.vframe\.json$/.exec(f)?.[1])
    .filter((x): x is string => !!x)
    .map(Number)
    .sort((a, b) => a - b);
}

export function estadoPublicadas(): EstadoPublicadas {
  const base = basePublicadas();
  if (!base) return { app: null, actual: null, runtime: VERSION_RUNTIME, versiones: [] };
  const versiones = numerosGuardados(base)
    .map((n) => leerPaquete(base, n))
    .filter((p): p is PaqueteVersion => !!p)
    .map((p) => ({ version: p.version, nota: p.nota, publicada: p.publicada, por: p.por }))
    .reverse();
  const app = existsSync(join(base, "APP")) ? readFileSync(join(base, "APP"), "utf8").trim() : null;
  return { app, actual: versionActual(base), runtime: VERSION_RUNTIME, versiones };
}

/** Despliega la definición de un paquete en su carpeta (app.json, paginas/, formularios/, recursos/, esquema). */
function desplegar(p: PaqueteVersion, destino: string) {
  rmSync(destino, { recursive: true, force: true });
  mkdirSync(join(destino, "paginas"), { recursive: true });
  mkdirSync(join(destino, "formularios"), { recursive: true });
  const json = (f: string, v: unknown) => writeFileSync(join(destino, f), `${JSON.stringify(v, null, 2)}\n`, "utf8");
  json("app.json", p.definicion.app);
  const nombre = (x: Record<string, unknown>) => {
    const id = String(x.id ?? "");
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(id)) throw new Error(`id de página no válido: ${id}`);
    return `${id}.json`;
  };
  for (const pg of p.definicion.paginas) json(join("paginas", nombre(pg)), pg);
  // Los formularios viajan con su tipo y ruta en memoria; en disco van sin ellos (como los guarda el editor).
  for (const f of p.definicion.formularios) {
    const { tipo: _t, ruta: _r, ...resto } = f;
    json(join("formularios", nombre(f)), resto);
  }
  if (p.definicion.esquema) json("esquema.lock.json", p.definicion.esquema);
  for (const [ruta, b64] of Object.entries(p.definicion.recursos)) {
    const f = join(destino, "recursos", ruta);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, Buffer.from(b64, "base64"));
  }
}

/** Cómo se pone en marcha una carga válida: el runtime de una app (la caché única) o el agente (una por app). */
export type PonerEnMarcha = (carga: ResultadoCarga) => { ok: true } | { ok: false; problemas: Problema[] };

/** Cambia la versión en marcha (atómico); si no arranca, vuelve a la que había. */
function activar(base: string, n: number, poner: PonerEnMarcha = ponerEnMarcha): ResultadoPublicacion {
  const previa = versionActual(base);
  const dir = carpetaVersion(base, n);
  const carga = cargar({ dir, identidad: base, env: join(base, ".env") });
  if (!carga.ok) return { ok: false, estado: 422, mensaje: `La versión ${n} no arranca en este servidor`, problemas: carga.problemas.filter((p) => p.nivel === "error").slice(0, 50) };
  escribirAtomico(join(base, "ACTUAL"), `${n}\n`);
  const r = poner(carga);
  if (!r.ok) {
    if (previa) escribirAtomico(join(base, "ACTUAL"), `${previa}\n`);
    return { ok: false, estado: 422, mensaje: `La versión ${n} no arranca: sigue la ${previa ?? "anterior"}`, problemas: r.problemas };
  }
  console.info(`[vframe] versión ${n} en marcha${previa ? ` (antes, la ${previa})` : ""}`);
  return { ok: true, version: n, mensaje: `Versión ${n} en marcha` };
}

/** Quita las versiones viejas (nunca la que está en marcha). */
function podar(base: string) {
  const actual = versionActual(base);
  const todas = numerosGuardados(base).filter((n) => n !== actual);
  for (const n of todas.slice(0, Math.max(0, todas.length - GUARDAR))) {
    rmSync(ficheroPaquete(base, n), { force: true });
    rmSync(carpetaVersion(base, n), { recursive: true, force: true });
  }
}

/**
 * La clave pública de firma del espacio: VFRAME_CLAVE_PUBLICA, o el fichero de VFRAME_CLAVE_PUBLICA_FICHERO (se lee
 * en cada publicación: se puede poner después de arrancar el servidor, sin reiniciarlo).
 */
export function clavePublicaServidor(): string | undefined {
  const directa = process.env.VFRAME_CLAVE_PUBLICA?.trim();
  if (directa) return directa;
  const f = process.env.VFRAME_CLAVE_PUBLICA_FICHERO;
  if (!f) return undefined;
  try {
    return readFileSync(f, "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}

export function recibirVersion(crudo: unknown): ResultadoPublicacion {
  const base = basePublicadas();
  if (!base) return { ok: false, estado: 404, mensaje: "Este runtime no está en modo producción (VFRAME_PUBLICADAS)" };
  const clave = clavePublicaServidor();
  if (!clave) return { ok: false, estado: 503, mensaje: "El servidor no tiene la clave pública de firma (VFRAME_CLAVE_PUBLICA o VFRAME_CLAVE_PUBLICA_FICHERO)" };
  return recibirEn(base, crudo, clave);
}

/**
 * Recibe una versión en la carpeta de una app: comprueba la firma con `clave`, la despliega y la pone en marcha con
 * `poner`. La usan el runtime de una app (recibirVersion) y el agente, una carpeta por app (agente.ts).
 */
export function recibirEn(base: string, crudo: unknown, clave: string, poner: PonerEnMarcha = ponerEnMarcha): ResultadoPublicacion {
  const r = PaqueteVersion.safeParse(crudo);
  if (!r.success) return { ok: false, estado: 400, mensaje: `No es una versión publicada válida: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}` };
  const p = r.data;
  if (!verificarPaquete(p, clave)) return { ok: false, estado: 403, mensaje: "La firma no es válida: la versión no viene del editor de este espacio de trabajo o se ha modificado" };
  if (compararVersiones(VERSION_RUNTIME, p.runtimeMinimo) < 0) return { ok: false, estado: 409, mensaje: `Esta versión necesita el runtime ${p.runtimeMinimo} y el servidor tiene el ${VERSION_RUNTIME}: actualiza el servidor antes de publicar` };
  if (bytesRecursos(p.definicion.recursos) > MAX_RECURSOS) return { ok: false, estado: 413, mensaje: "Los recursos pasan de 20 MB" };
  const fichApp = join(base, "APP");
  const app = existsSync(fichApp) ? readFileSync(fichApp, "utf8").trim() : null;
  if (app && app !== p.app) return { ok: false, estado: 409, mensaje: `Este servidor sirve la app «${app}», no «${p.app}»` };
  const previo = leerPaquete(base, p.version);
  if (previo) {
    // Reintento de la misma publicación (se cortó la respuesta): se da por buena; otra con el mismo número, no.
    if (previo.firma.valor !== p.firma.valor) return { ok: false, estado: 409, mensaje: `Ya hay una versión ${p.version} distinta en el servidor` };
    return versionActual(base) === p.version ? { ok: true, version: p.version, mensaje: `La versión ${p.version} ya estaba en marcha` } : activar(base, p.version, poner);
  }
  const destino = carpetaVersion(base, p.version);
  try {
    desplegar(p, destino);
  } catch (e) {
    rmSync(destino, { recursive: true, force: true });
    return { ok: false, estado: 400, mensaje: e instanceof Error ? e.message : String(e) };
  }
  const res = activar(base, p.version, poner);
  if (!res.ok) {
    rmSync(destino, { recursive: true, force: true });
    return res;
  }
  escribirAtomico(ficheroPaquete(base, p.version), JSON.stringify(p));
  if (!app) escribirAtomico(fichApp, `${p.app}\n`);
  podar(base);
  return res;
}

/** Volver atrás (o adelante) a una versión que ya está en el servidor. */
export function activarVersion(n: number): ResultadoPublicacion {
  const base = basePublicadas();
  if (!base) return { ok: false, estado: 404, mensaje: "Este runtime no está en modo producción" };
  return activarEn(base, n, clavePublicaServidor());
}

/** Volver a una versión ya guardada en la carpeta de una app (también el agente). */
export function activarEn(base: string, n: number, clave: string | undefined, poner: PonerEnMarcha = ponerEnMarcha): ResultadoPublicacion {
  const p = leerPaquete(base, n);
  if (!p || !existsSync(carpetaVersion(base, n))) return { ok: false, estado: 404, mensaje: `La versión ${n} no está en el servidor: vuelve a publicarla desde el editor` };
  // Se vuelve a comprobar la firma: lo guardado en disco también podría haberse tocado.
  if (!clave || !verificarPaquete(p, clave)) return { ok: false, estado: 403, mensaje: `La versión ${n} guardada no pasa la firma` };
  // Se despliega de nuevo desde el paquete: la carpeta podría haberse tocado a mano.
  desplegar(p, carpetaVersion(base, n));
  return activar(base, n, poner);
}

/** Números de las versiones guardadas en la carpeta de una app (para el informe del agente). */
export const versionesGuardadasEn = (base: string) => numerosGuardados(base);
