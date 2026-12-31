/**
 * Vista previa EN LA NUBE (N1.4, NUBE-MINIMA §9). Con VFRAME_VISTA_REMOTA=<url interna del editor> este runtime no lee
 * una carpeta de trabajo: cada persona que abre una app en el editor tiene SU vista, que el runtime pide al editor
 * por la red interna (con VFRAME_DISENO_SECRETO).
 *
 *   1. El editor crea la vista (sesión × app) y da al navegador un testigo de un solo uso (5 min).
 *   2. El iframe abre /vf-vista?t=<testigo>: aquí se canjea con el editor → identificador interno de la vista y su paquete.
 *   3. El navegador recibe una cookie propia (`vf_vista`, aleatoria): no es el identificador interno.
 *   4. Cada petición busca su vista por la cookie; si hace más de VFRAME_VISTA_COMPROBAR_MS (1,5 s) que no se mira,
 *      se pregunta al editor si ha cambiado (huella). Si la sesión del editor se cierra, la vista deja de servirse.
 *
 * Qué toca el disco: solo la DEFINICIÓN (estructura: app.json, páginas, esquema, recursos y temas), en una carpeta por
 * vista, para que el resto del runtime funcione igual que con ficheros. La conexión (VELNEO_URL y claves) vive SOLO
 * en memoria: nunca se escribe.
 */
import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { cargar, type ResultadoCarga } from "./app";

export const COOKIE_VISTA = "vf_vista";

export interface PaqueteVista {
  huella: string;
  appId: string;
  app: Record<string, unknown>;
  /** Páginas y formularios: `paginas/x.json`, `formularios/y.json`. */
  documentos: { fichero: string; datos: unknown }[];
  esquema: unknown | null;
  /** Ficheros de recursos/ en base64. */
  recursos: { ruta: string; base64: string }[];
  /** Sistemas de diseño del espacio. */
  temas: { id: string; datos: unknown }[];
  /** Conexión de desarrollo: SOLO memoria. */
  env: Record<string, string>;
}

export interface Vista {
  vistaId: string;
  appId: string;
  carpeta: string;
  /** Carpeta de la definición (app.json…) e identidad estable (sesiones, preferencias). */
  dir: string;
  identidad: string;
  esquema: unknown | null;
  huella: string;
  env: Record<string, string>;
  carga: ResultadoCarga;
  comprobada: number;
  usada: number;
}

const g = globalThis as typeof globalThis & { __vfVistas?: Map<string, Vista>; __vfCookiesVista?: Map<string, { vistaId: string; usada: number }> };
const vistas: Map<string, Vista> = (g.__vfVistas ??= new Map());
const cookies: Map<string, { vistaId: string; usada: number }> = (g.__vfCookiesVista ??= new Map());

const CADUCIDAD = 12 * 60 * 60 * 1000;
const MAXIMO = 200;

export const vistaRemota = () => !!process.env.VFRAME_VISTA_REMOTA;
const editor = () => process.env.VFRAME_VISTA_REMOTA!.replace(/\/$/, "");
const cadaCuanto = () => Number(process.env.VFRAME_VISTA_COMPROBAR_MS ?? 1500);
const raiz = () => resolve(process.env.VFRAME_VISTAS ?? join(tmpdir(), "vframe-vistas"));
const RE_ID = /^[a-f0-9]{32,64}$/;
const RE_FICHERO = /^(paginas|formularios)\/[A-Za-z0-9_-]+\.json$/;
const RE_RECURSO = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i;
const RE_TEMA = /^[a-z0-9][a-z0-9-]*$/;

export class FalloVista extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
  ) {
    super(mensaje);
  }
}

async function pedir(ruta: string, cuerpo: unknown): Promise<Response> {
  const secreto = process.env.VFRAME_DISENO_SECRETO;
  if (!secreto) throw new FalloVista("Falta VFRAME_DISENO_SECRETO (el secreto compartido con el editor)", 500);
  try {
    return await fetch(`${editor()}${ruta}`, { method: "POST", headers: { "content-type": "application/json", "x-vframe-diseno": secreto }, body: JSON.stringify(cuerpo), cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new FalloVista("No se puede hablar con el editor", 502);
  }
}

function limpiar() {
  const ahora = Date.now();
  for (const [k, v] of vistas)
    if (ahora - v.usada > CADUCIDAD) {
      vistas.delete(k);
      rmSync(v.carpeta, { recursive: true, force: true });
    }
  for (const [k, v] of cookies) if (ahora - v.usada > CADUCIDAD || !vistas.has(v.vistaId)) cookies.delete(k);
  while (vistas.size > MAXIMO) {
    const [k, v] = vistas.entries().next().value!;
    vistas.delete(k);
    rmSync(v.carpeta, { recursive: true, force: true });
  }
}

/** Escribe la definición en la carpeta de la vista (nunca la conexión) y la carga con la conexión en memoria. */
function poner(vistaId: string, p: PaqueteVista): Vista {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(p.appId)) throw new FalloVista("Paquete de vista no válido", 502);
  // La carpeta no lleva el identificador interno (es una credencial), sino su huella.
  const base = join(raiz(), createHash("sha256").update(vistaId).digest("hex").slice(0, 24));
  const nueva = join(base, `v-${randomBytes(4).toString("hex")}`);
  const dir = join(nueva, p.appId);
  const escribir = (rel: string, datos: string | Buffer) => {
    const f = resolve(dir, rel);
    if (!f.startsWith(dir + sep)) throw new FalloVista("Ruta no válida en el paquete", 502);
    mkdirSync(dirname(f), { recursive: true, mode: 0o700 });
    writeFileSync(f, datos, { mode: 0o600 });
  };
  escribir("app.json", JSON.stringify(p.app));
  for (const d of p.documentos) if (RE_FICHERO.test(d.fichero)) escribir(d.fichero, JSON.stringify(d.datos));
  if (p.esquema) escribir("esquema.lock.json", JSON.stringify(p.esquema));
  for (const r of p.recursos) if (RE_RECURSO.test(r.ruta)) escribir(`recursos/${r.ruta}`, Buffer.from(r.base64, "base64"));
  // Temas junto a la identidad de la app (lib/tema.ts › carpetaTemas = dirname(identidad)/temas).
  rmSync(join(base, "temas"), { recursive: true, force: true });
  for (const t of p.temas)
    if (RE_TEMA.test(t.id)) {
      mkdirSync(join(base, "temas"), { recursive: true, mode: 0o700 });
      writeFileSync(join(base, "temas", `${t.id}.json`), JSON.stringify(t.datos), { mode: 0o600 });
    }
  const carga = cargar({ dir, identidad: join(base, p.appId), env: "", envEnMemoria: p.env });
  const anterior = vistas.get(vistaId);
  if (anterior) rmSync(anterior.carpeta, { recursive: true, force: true });
  const v: Vista = { vistaId, appId: p.appId, carpeta: nueva, dir, identidad: join(base, p.appId), esquema: p.esquema, huella: p.huella, env: p.env, carga, comprobada: Date.now(), usada: Date.now() };
  vistas.delete(vistaId);
  vistas.set(vistaId, v);
  return v;
}

/** Canjea el testigo del iframe: crea la vista y devuelve el valor de la cookie del navegador. */
export async function canjearTestigo(testigo: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(testigo)) throw new FalloVista("Enlace de vista previa no válido", 400);
  const r = await pedir("/api/interna/vista/canjear", { testigo });
  if (r.status === 404 || r.status === 410) throw new FalloVista("El enlace de la vista previa ha caducado: vuelve a abrir la app en el editor", 410);
  if (!r.ok) throw new FalloVista(`El editor respondió ${r.status}`, 502);
  const d = (await r.json()) as { vistaId?: unknown; paquete?: PaqueteVista };
  if (typeof d.vistaId !== "string" || !RE_ID.test(d.vistaId) || !d.paquete) throw new FalloVista("Respuesta del editor no válida", 502);
  limpiar();
  poner(d.vistaId, d.paquete);
  const cookie = randomBytes(24).toString("hex");
  cookies.set(cookie, { vistaId: d.vistaId, usada: Date.now() });
  return cookie;
}

/** La vista de un identificador interno, al día (se pregunta al editor si hace rato que no). null = ya no existe. */
export async function vistaAlDia(vistaId: string): Promise<Vista | null> {
  let v = vistas.get(vistaId);
  if (v && Date.now() - v.comprobada < cadaCuanto()) {
    v.usada = Date.now();
    return v;
  }
  const r = await pedir("/api/interna/vista/paquete", { vistaId, huella: v?.huella ?? null });
  if (r.status === 204 && v) {
    v.comprobada = v.usada = Date.now();
    return v;
  }
  if (r.status === 404 || r.status === 410) {
    // Sesión del editor cerrada, sin permiso o vista caducada: se olvida.
    if (v) rmSync(v.carpeta, { recursive: true, force: true });
    vistas.delete(vistaId);
    return null;
  }
  if (!r.ok) {
    if (v) return v; // el editor no contesta: se sigue con lo último que se tenía
    throw new FalloVista(`El editor respondió ${r.status}`, 502);
  }
  const d = (await r.json()) as { paquete?: PaqueteVista };
  if (!d.paquete) throw new FalloVista("Respuesta del editor no válida", 502);
  v = poner(vistaId, d.paquete);
  return v;
}

/** La vista de la cookie del navegador. */
export async function vistaDeCookie(valor: string | undefined): Promise<Vista | null> {
  if (!valor) return null;
  const c = cookies.get(valor);
  if (!c) return null;
  c.usada = Date.now();
  return vistaAlDia(c.vistaId);
}

/** Compara el secreto de forma segura (para las rutas internas que llama el editor). */
export function mismoSecreto(a: string | null, b: string | undefined): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Solo pruebas. */
export function olvidarVistas() {
  for (const v of vistas.values()) rmSync(v.carpeta, { recursive: true, force: true });
  vistas.clear();
  cookies.clear();
}
