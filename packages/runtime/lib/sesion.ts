/**
 * Sesión de la petición en curso (Server Components, acciones de servidor y rutas).
 *
 * - App sin `login` en app.json: modo desarrollo, sin pantalla de entrada, con el primer rol.
 * - App con `login`: cookie httpOnly con un id aleatorio → sesión en el almacén del servidor.
 *   Cada `validarCadaMinutos` se pregunta a Velneo (FWK_SESION_VALIDA) si el usuario sigue activo.
 */
import "server-only";
import { cookies } from "next/headers";
import type { AppEnEjecucion } from "./app";
import { sigueActiva } from "./login";
import { join } from "node:path";
import { AlmacenSesiones, claveSesiones, PersistenciaCifrada, type Sesion } from "./sesiones";
import { llamarLogin } from "./velneo";

/**
 * Sesión de los usuarios de la APP (login contra la tabla de usuarios de Velneo). No es la del editor: los
 * desarrolladores entran en Velella con su cuenta de PostgreSQL y su cookie es otra («vframe_sesion»). Nombres
 * distintos para que nunca se pisen, ni en el mismo host (pruebas, localhost).
 */
export const COOKIE_SESION = "vf_app_sesion";
export const COOKIE_PENDIENTE = "vf_app_pendiente";

// Un único almacén por proceso del servidor (globalThis: sobrevive a las recargas de `next dev`).
const g = globalThis as unknown as { __vframeSesiones?: AlmacenSesiones; __vframeVariablesDev?: Map<string, Record<string, unknown>> };
export const almacen: AlmacenSesiones = (g.__vframeSesiones ??= crearAlmacen());

/** Con VFRAME_SESIONES=<carpeta>, las sesiones sobreviven a reinicios (fichero cifrado); si no, en memoria. */
function crearAlmacen(): AlmacenSesiones {
  const maxima = Number(process.env.VFRAME_SESION_MAXIMA_HORAS);
  const maximaHoras = Number.isFinite(maxima) && maxima > 0 ? maxima : 24;
  const dir = process.env.VFRAME_SESIONES;
  if (!dir) return new AlmacenSesiones(Date.now, { maximaHoras });
  const a = new AlmacenSesiones(Date.now, { maximaHoras, persistencia: new PersistenciaCifrada(join(dir, "sesiones.json"), claveSesiones(dir)) });
  // Al parar el proceso se escribe lo pendiente (el último uso de cada sesión).
  process.once("exit", () => a.guardarYa());
  return a;
}
/** Sin login (modo desarrollo) las variables de sesión viven por app mientras dure el servidor. */
const variablesDev = (g.__vframeVariablesDev ??= new Map());

export interface SesionActual {
  usuario: { id: string; nombre: string; rol: string; roles: string[] };
  variables: Record<string, unknown>;
  /** false en modo desarrollo (app sin login). */
  conLogin: boolean;
  /** Empresas del usuario y la actual (apps con `sesion.empresas`). */
  empresas?: { id: string; nombre: string }[];
  empresa?: string;
}

export function opcionesCookie(app: AppEnEjecucion) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.round((app.app.login?.caducidadHoras ?? 8) * 3600),
  };
}

/** Sesión de la petición, o null si hay que entrar. */
export async function sesionActual(app: AppEnEjecucion): Promise<SesionActual | null> {
  const login = app.app.login;
  if (!login) {
    const rol = app.app.roles[0]!;
    return { usuario: { id: "", nombre: "", rol: rol.id, roles: [rol.id] }, variables: { ...(variablesDev.get(app.dir) ?? {}) }, conLogin: false };
  }
  const id = (await cookies()).get(COOKIE_SESION)?.value;
  const s = almacen.obtener(id, login.caducidadHoras);
  if (!s || (s.app && s.app !== app.dir)) return null;
  if (almacen.necesitaValidacion(s, login.validarCadaMinutos)) {
    try {
      if (!(await sigueActiva(s.usuario.id, llamarLogin(app)))) {
        almacen.borrarSesion(s);
        return null;
      }
      almacen.validada(s);
    } catch {
      // Velneo no responde: se mantiene la sesión (los datos tampoco se podrán leer) y se reintenta luego.
    }
  }
  return aActual(s);
}

function aActual(s: Sesion): SesionActual {
  return {
    usuario: { ...s.usuario },
    variables: { ...s.variables },
    conLogin: true,
    ...(s.empresas ? { empresas: s.empresas.map((e) => ({ ...e })), ...(s.empresa !== undefined ? { empresa: s.empresa } : {}) } : {}),
  };
}

/**
 * Cambiar de empresa sin volver a entrar: solo a una de la lista que dio Velneo al entrar; las variables de sesión
 * se vuelven a pedir a FWK_SESION_INICIO con la nueva. Devuelve false si no se puede.
 */
export async function cambiarEmpresaSesion(app: AppEnEjecucion, empresa: string, recalcular: (s: Sesion) => Promise<Record<string, unknown>>): Promise<boolean> {
  if (!app.app.login || !app.app.sesion?.empresas) return false;
  const s = almacen.obtener((await cookies()).get(COOKIE_SESION)?.value, app.app.login.caducidadHoras);
  if (!s || (s.app && s.app !== app.dir) || !s.empresas?.some((e) => e.id === empresa)) return false;
  const variables = await recalcular({ ...s, empresa });
  s.variables = variables;
  s.empresa = empresa;
  almacen.actualizada();
  return true;
}

/** «Cambiar de rol»: solo a uno de los roles del usuario; las variables de sesión se recalculan con él. */
export async function cambiarRolSesion(app: AppEnEjecucion, rol: string, recalcular: (s: Sesion) => Promise<Record<string, unknown>>): Promise<boolean> {
  if (!app.app.login) return false;
  const s = almacen.obtener((await cookies()).get(COOKIE_SESION)?.value, app.app.login.caducidadHoras);
  if (!s || (s.app && s.app !== app.dir)) return false;
  const propio = s.usuario.roles.find((r) => r.toLowerCase() === rol.toLowerCase());
  if (!propio || !app.app.roles.some((r) => r.id === propio)) return false;
  const nueva = { ...s, usuario: { ...s.usuario, rol: propio } };
  s.variables = await recalcular(nueva);
  s.usuario = nueva.usuario;
  almacen.actualizada();
  return true;
}

/** «Modificar variable global»: cambia una variable declarada para el resto de la sesión. */
export async function cambiarVariableSesion(app: AppEnEjecucion, nombre: string, valor: unknown): Promise<boolean> {
  if (!app.app.sesion?.variables[nombre]) return false;
  if (!app.app.login) {
    const clave = app.dir;
    variablesDev.set(clave, { ...(variablesDev.get(clave) ?? {}), [nombre]: valor });
    return true;
  }
  const s = almacen.obtener((await cookies()).get(COOKIE_SESION)?.value, app.app.login.caducidadHoras);
  if (!s || (s.app && s.app !== app.dir)) return false;
  s.variables = { ...s.variables, [nombre]: valor };
  almacen.actualizada();
  return true;
}
