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
import { AlmacenSesiones, type Sesion } from "./sesiones";
import { llamarLogin } from "./velneo";

export const COOKIE_SESION = "vframe_sesion";
export const COOKIE_PENDIENTE = "vframe_pendiente";

// Un único almacén por proceso del servidor (globalThis: sobrevive a las recargas de `next dev`).
const g = globalThis as unknown as { __vframeSesiones?: AlmacenSesiones };
export const almacen: AlmacenSesiones = (g.__vframeSesiones ??= new AlmacenSesiones());

export interface SesionActual {
  usuario: { id: string; nombre: string; rol: string; roles: string[] };
  variables: Record<string, unknown>;
  /** false en modo desarrollo (app sin login). */
  conLogin: boolean;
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
    return { usuario: { id: "", nombre: "", rol: rol.id, roles: [rol.id] }, variables: {}, conLogin: false };
  }
  const id = (await cookies()).get(COOKIE_SESION)?.value;
  const s = almacen.obtener(id, login.caducidadHoras);
  if (!s || (s.app && s.app !== app.dir)) return null;
  if (almacen.necesitaValidacion(s, login.validarCadaMinutos)) {
    try {
      if (!(await sigueActiva(s.usuario.id, llamarLogin(app)))) {
        almacen.borrar(s.id);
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
  return { usuario: { ...s.usuario }, variables: { ...s.variables }, conLogin: true };
}
