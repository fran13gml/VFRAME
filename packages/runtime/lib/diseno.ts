/**
 * Modo diseño (LIENZO.md §7): el lienzo del editor es esta misma app, pintada con el BORRADOR que se está
 * editando (cambios sin guardar incluidos). El editor manda el borrador al servidor y el lienzo lo pinta en un
 * iframe. Así lo que se diseña coincide con la app por construcción.
 *
 * Seguridad:
 *   · Solo existe en desarrollo, o si VFRAME_DISENO=1. En producción el agente no lo sirve.
 *   · Con VFRAME_DISENO_SECRETO, el borrador solo se acepta con esa cabecera (el editor la pone desde su servidor).
 *   · El borrador es definición (estructura), nunca datos. Los datos de muestra no salen de Velneo.
 *   · Un token aleatorio por lienzo; caduca a las 2 horas sin uso. Máximo 50 borradores en memoria.
 */
import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { basename } from "node:path";
import { prepararApp, validarApp } from "@velneo-builder/modelo";
import type { EsquemaLock } from "@velneo-builder/conector";
import { baseApp, expandirApp, type AppEnEjecucion, type DatosDiseno } from "./app";
import { FalloVista, vistaAlDia, vistaRemota } from "./vista-remota";

/** En la nube, la conexión y el esquema salen de la vista del borrador (su sesión × app), no de una carpeta activa. */
async function baseDeVista(b: Borrador): Promise<{ ok: true; dir: string; env: Record<string, string>; esquema: EsquemaLock | null } | { ok: false; problema: string }> {
  if (!b.vistaId) return { ok: false, problema: "Borrador sin vista previa: vuelve a abrir la app en el editor" };
  try {
    const v = await vistaAlDia(b.vistaId);
    if (!v) return { ok: false, problema: "La vista previa se ha cerrado: vuelve a abrir la app en el editor" };
    // El nombre de la carpeta es el id de la app: la comprobación de abajo funciona igual.
    return { ok: true, dir: v.dir, env: v.env, esquema: v.esquema as EsquemaLock | null };
  } catch (e) {
    return { ok: false, problema: e instanceof FalloVista ? e.message : "No se puede preparar la vista previa" };
  }
}

interface Borrador {
  appId: string;
  /** Vista previa en la nube: de qué vista (sesión × app) toma la conexión y el esquema. */
  vistaId?: string;
  app: Record<string, unknown>;
  paginas: Record<string, unknown>[];
  usado: number;
}

const CADUCIDAD = 2 * 60 * 60 * 1000;
const MAXIMO = 50;
const g = globalThis as { __vfBorradores?: Map<string, Borrador> };
const borradores: Map<string, Borrador> = (g.__vfBorradores ??= new Map<string, Borrador>());

export const disenoActivo = () => process.env.NODE_ENV !== "production" || process.env.VFRAME_DISENO === "1";
export const tokenValido = (t: string) => /^[a-f0-9]{32}$/.test(t);

export function secretoValido(cabecera: string | null): boolean {
  const s = process.env.VFRAME_DISENO_SECRETO;
  if (!s) return process.env.NODE_ENV !== "production";
  if (!cabecera) return false;
  const a = Buffer.from(cabecera);
  const b = Buffer.from(s);
  return a.length === b.length && timingSafeEqual(a, b);
}

function limpiar() {
  const ahora = Date.now();
  for (const [k, v] of borradores) if (ahora - v.usado > CADUCIDAD) borradores.delete(k);
  while (borradores.size > MAXIMO) borradores.delete(borradores.keys().next().value!);
}

/** Guarda (o sustituye) el borrador de un lienzo. Devuelve su token. */
export function guardarBorrador(token: string | null, b: Omit<Borrador, "usado">): string {
  limpiar();
  const t = token && tokenValido(token) && borradores.has(token) ? token : randomBytes(16).toString("hex");
  borradores.delete(t); // al final del orden (el más reciente)
  borradores.set(t, { ...b, usado: Date.now() });
  return t;
}

/** La app del borrador, con el .env y el esquema de la app abierta en el editor. */
export async function appDeBorrador(token: string, datos: DatosDiseno): Promise<{ ok: true; app: AppEnEjecucion } | { ok: false; mensaje: string }> {
  const b = tokenValido(token) ? borradores.get(token) : undefined;
  if (!b) return { ok: false, mensaje: "El borrador ha caducado: vuelve a abrir la pestaña Diseño" };
  b.usado = Date.now();
  const base = vistaRemota() ? await baseDeVista(b) : baseApp();
  if (!base.ok) return { ok: false, mensaje: base.problema };
  // El borrador tiene que ser de la app que tiene abierta el runtime (la carpeta activa del editor).
  if (basename(base.dir) !== b.appId) return { ok: false, mensaje: `El runtime tiene abierta otra app (${basename(base.dir)}); abre «${b.appId}» en el editor` };
  const { cargada, problemas } = prepararApp({ app: b.app, paginas: b.paginas.map((p) => ({ fichero: `${p.tipo === "formulario" ? "formularios" : "paginas"}/${String(p.id)}.json`, datos: p })) });
  if (!cargada) return { ok: false, mensaje: problemas.map((p: { donde: string; mensaje: string }) => `${p.donde}: ${p.mensaje}`).join(" · ") };
  // Con errores de esquema se pinta igual (el editor ya los enseña en Problemas): es un borrador.
  return { ok: true, app: { dir: base.dir, carpeta: base.dir, env: base.env, ...cargada, ...expandirApp(cargada), esquema: base.esquema, problemas: [...problemas, ...validarApp(cargada, base.esquema)], diseno: { datos } } };
}
