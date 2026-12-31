/**
 * Quién hace cada petición y en qué espacio (NUBE-MINIMA.md §8.4). Todas las acciones del servidor, las páginas y
 * las rutas pasan por aquí:
 *
 *   export const guardarDefinicion = accion("editor", async function guardarDefinicion(…) { … });
 *
 * - En modo ficheros no hay cuentas: el editor solo escucha en tu ordenador y tienes permiso de propietario.
 * - En la nube, se lee la cookie de sesión, se comprueban la sesión, el segundo factor, el espacio y el permiso
 *   ANTES de ejecutar nada. La función corre con ese contexto: `almacenes()` toma de aquí el espacio y, fuera de
 *   un contexto comprobado, no hay espacio (falla).
 */
import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { alcanza, leerSesion, type Permiso } from "./auth/cuentas";

export const COOKIE_SESION = "vframe_sesion";

export interface Contexto {
  modo: "ficheros" | "nube";
  /** En la nube, la cuenta que ha entrado. */
  cuenta: { id: string; email: string; nombre: string; totpActivo: boolean } | null;
  espacio: { id: string; nombre: string } | null;
  permiso: Permiso;
  /** El testigo de la sesión (para salir o cerrar las otras); nunca sale del servidor. */
  testigo: string | null;
}

export type FalloSesion = "sin-sesion" | "falta-totp" | "sin-espacio";

const almacen = new AsyncLocalStorage<Contexto>();

export const enNube = () => (process.env.VFRAME_ALMACEN ?? "ficheros") === "postgres";

/** El contexto de la petición en curso (si ya se ha comprobado). */
export const contextoActual = (): Contexto | undefined => almacen.getStore();

/** Ejecutar con un contexto ya comprobado (herramientas y pruebas). */
export const conContexto = <T>(ctx: Contexto, fn: () => T): T => almacen.run(ctx, fn);

const FICHEROS: Contexto = { modo: "ficheros", cuenta: null, espacio: null, permiso: "propietario", testigo: null };

/** Lee y comprueba la sesión de la petición. */
export async function comprobarPeticion(): Promise<Contexto | { fallo: FalloSesion; ctx?: Contexto }> {
  if (!enNube()) return FICHEROS;
  const testigo = (await cookies()).get(COOKIE_SESION)?.value ?? null;
  const s = await leerSesion(testigo);
  if (!s) return { fallo: "sin-sesion" };
  const ctx: Contexto = { modo: "nube", cuenta: s.cuenta, espacio: s.espacio, permiso: s.permiso ?? "lectura", testigo };
  if (s.faltaTotp) return { fallo: "falta-totp", ctx };
  if (!s.espacio || !s.permiso) return { fallo: "sin-espacio", ctx };
  return ctx;
}

const MENSAJES: Record<FalloSesion, string> = {
  "sin-sesion": "Tu sesión ha caducado: vuelve a entrar",
  "falta-totp": "Falta el código del segundo factor",
  "sin-espacio": "No estás en ningún espacio de trabajo",
};

/** Error de una acción sin sesión o sin permiso. El navegador lo enseña tal cual. */
export class SinPermiso extends Error {
  constructor(
    mensaje: string,
    readonly fallo: FalloSesion | "permiso",
  ) {
    super(mensaje);
    this.name = "SinPermiso";
  }
}

/**
 * Una acción del servidor con su permiso mínimo. No se ejecuta nada si la sesión, el segundo factor, el espacio o el
 * permiso no valen. Las acciones de la cuenta misma (cambiar contraseña, elegir espacio) usan «cuenta»: basta con
 * haber entrado, aunque no se esté en ningún espacio.
 */
export function accion<A extends unknown[], R>(permiso: Permiso | "cuenta", fn: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return async (...a: A): Promise<R> => {
    const r = await comprobarPeticion();
    let ctx: Contexto;
    if ("fallo" in r) {
      if (permiso === "cuenta" && r.fallo === "sin-espacio" && r.ctx) ctx = r.ctx;
      else throw new SinPermiso(MENSAJES[r.fallo], r.fallo);
    } else ctx = r;
    if (permiso !== "cuenta" && !alcanza(ctx.permiso, permiso)) throw new SinPermiso(permiso === "propietario" ? "Solo el propietario del espacio puede hacer esto" : "Tu permiso en este espacio es de solo lectura", "permiso");
    return almacen.run(ctx, () => fn(...a));
  };
}

/** Para las páginas: sin sesión, a /entrar (o a elegir espacio, o al segundo factor). */
export async function exigirPagina<T>(permiso: Permiso, fn: (ctx: Contexto) => Promise<T>): Promise<T> {
  const r = await comprobarPeticion();
  if ("fallo" in r) redirect(r.fallo === "falta-totp" ? "/entrar?paso=codigo" : r.fallo === "sin-espacio" ? "/espacios" : "/entrar");
  if (!alcanza(r.permiso, permiso)) redirect("/");
  return almacen.run(r, () => fn(r));
}

/** Para las rutas (API): 401 sin sesión, 403 sin permiso. */
export async function exigirRuta(permiso: Permiso, fn: () => Promise<Response>): Promise<Response> {
  const r = await comprobarPeticion();
  if ("fallo" in r) return Response.json({ error: MENSAJES[r.fallo] }, { status: 401 });
  if (!alcanza(r.permiso, permiso)) return Response.json({ error: "No tienes permiso para esto" }, { status: 403 });
  return almacen.run(r, fn);
}
