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
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { alcanza, leerSesion, type Permiso } from "./auth/cuentas";

/** Sesión de los DESARROLLADORES en Velella (cuentas en PostgreSQL). La de los usuarios de las apps es otra: «vf_app_sesion». */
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
export function accion<A extends unknown[], R>(permiso: Permiso | "cuenta" | "publica", fn: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return async (...a: A): Promise<R> => {
    // «publica»: solo las de entrar (entrar, invitación, restablecer). Sin espacio: no pueden tocar ninguna app.
    if (permiso === "publica") return almacen.run({ ...FICHEROS, modo: enNube() ? "nube" : "ficheros", permiso: "lectura" }, () => fn(...a));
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

/**
 * Para las páginas: sin sesión, a /entrar (o a elegir espacio, o al segundo factor). «cuenta»: basta con haber
 * entrado (Mi cuenta, elegir espacio).
 */
export async function exigirPagina<T>(permiso: Permiso | "cuenta", fn: (ctx: Contexto) => Promise<T>): Promise<T> {
  const r = await comprobarPeticion();
  if ("fallo" in r) {
    if (permiso === "cuenta" && r.fallo === "sin-espacio" && r.ctx) return almacen.run(r.ctx, () => fn(r.ctx!));
    redirect(r.fallo === "falta-totp" ? "/entrar?paso=codigo" : r.fallo === "sin-espacio" ? "/espacios" : "/entrar");
  }
  if (permiso !== "cuenta" && !alcanza(r.permiso, permiso)) redirect("/");
  return almacen.run(r, () => fn(r));
}

/** Lo que el navegador puede saber de la sesión (para el menú de la cuenta). Null en modo ficheros. */
export async function infoSesion(ctx: Contexto): Promise<{ nombre: string; email: string; espacio: string; permiso: Permiso; variosEspacios: boolean; soporte: number } | null> {
  if (ctx.modo !== "nube" || !ctx.cuenta || !ctx.espacio) return null;
  const [{ espaciosDe }, { pendientesDe }] = await Promise.all([import("./auth/cuentas"), import("./soporte/almacen")]);
  const [espacios, soporte] = await Promise.all([espaciosDe(ctx.cuenta.id), pendientesDe(ctx.espacio.id).catch(() => 0)]);
  return { nombre: ctx.cuenta.nombre, email: ctx.cuenta.email, espacio: ctx.espacio.nombre, permiso: ctx.permiso, variosEspacios: espacios.length > 1, soporte };
}

// ---------------------------------------------------------------- cookie de sesión y direcciones

/** La cookie de sesión: HttpOnly, SameSite=Lax y Secure (salvo en http://localhost, para probar). */
export async function ponerCookieSesion(testigo: string) {
  const segura = process.env.VFRAME_COOKIE_SEGURA !== "0";
  (await cookies()).set(COOKIE_SESION, testigo, { httpOnly: true, secure: segura, sameSite: "lax", path: "/", maxAge: 30 * 86_400 });
}

export async function quitarCookieSesion() {
  (await cookies()).delete(COOKIE_SESION);
}

export async function testigoDeCookie(): Promise<string | null> {
  return (await cookies()).get(COOKIE_SESION)?.value ?? null;
}

/** Desde dónde llega la petición (para limitar intentos) y con qué navegador (para «Mis sesiones»). */
export async function origenPeticion(): Promise<{ ip: string; navegador: string }> {
  const h = await headers();
  // Detrás del proxy de HTTPS (N1.4) la IP real llega en X-Forwarded-For; sin proxy, «local».
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || h.get("x-real-ip") || "local";
  const ua = h.get("user-agent") ?? "";
  const navegador = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const sistema = /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return { ip: ip.slice(0, 60), navegador: sistema ? `${navegador} en ${sistema}` : navegador };
}

/** Dirección pública del editor, para los enlaces de invitación y de contraseña (VFRAME_URL_PUBLICA o la petición). */
export async function urlPublica(ruta: string): Promise<string> {
  const fija = process.env.VFRAME_URL_PUBLICA?.replace(/\/$/, "");
  if (fija) return `${fija}${ruta}`;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}${ruta}`;
}

/** Para las rutas (API): 401 sin sesión, 403 sin permiso. */
export async function exigirRuta(permiso: Permiso, fn: () => Promise<Response>): Promise<Response> {
  const r = await comprobarPeticion();
  if ("fallo" in r) return Response.json({ error: MENSAJES[r.fallo] }, { status: 401 });
  if (!alcanza(r.permiso, permiso)) return Response.json({ error: "No tienes permiso para esto" }, { status: 403 });
  return almacen.run(r, fn);
}
