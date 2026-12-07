/**
 * Lógica del login (método Velneo), sin Next: se prueba con un Velneo falso.
 * Contrato de procesos: claude/VISION-PRODUCTO.md §11 y claude/VELNEO-LOGIN-PROCESOS.md.
 */
import type { App } from "@velneo-builder/modelo";
import type { UsuarioSesion } from "./sesiones";

/** Ejecuta un proceso con la clave de login y devuelve sus variables. */
export type LlamarProceso = (proceso: string, argumentos: Record<string, string | number | boolean | null>) => Promise<Record<string, unknown>>;

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const verdadero = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";

/** Roles del texto "admin, almacen" que existen en la app (los demás se ignoran). */
export function rolesDeApp(app: App, rolesTexto: string): string[] {
  // Sin distinguir mayúsculas: "ADMIN" en Velneo es el rol "admin" de app.json.
  const porNombre = new Map(app.roles.map((r) => [r.id.toLowerCase(), r.id]));
  const ids = rolesTexto
    .split(/[,;\s]+/)
    .map((r) => porNombre.get(r.trim().toLowerCase()))
    .filter((r): r is string => r !== undefined);
  return [...new Set(ids)];
}

export type UsuarioSesionLogin = UsuarioSesion;
export type ResultadoCredenciales = { ok: true; usuario: UsuarioSesion } | { ok: false; mensaje: string };

const GENERICO = "Usuario o contraseña incorrectos";

export async function comprobarCredenciales(app: App, usuario: string, clave: string, llamar: LlamarProceso): Promise<ResultadoCredenciales> {
  const u = usuario.trim();
  if (!u || !clave) return { ok: false, mensaje: "Escribe tu usuario y tu contraseña" };

  const inicio = await llamar("FWK_LOGIN_INICIO", { USUARIO: u });
  // Sin distinguir mayúsculas ni espacios: muchos campos alfabéticos de Velneo guardan en mayúsculas.
  const metodo = texto(inicio.METODO).trim().toLowerCase() || "velneo";
  if (metodo !== "velneo") return { ok: false, mensaje: `Tu usuario entra con ${metodo}, que todavía no está disponible en esta app` };

  const r = await llamar("FWK_LOGIN", { USUARIO: u, CLAVE: clave });
  if (!verdadero(r.OK)) return { ok: false, mensaje: texto(r.MENSAJE) || GENERICO };

  const id = texto(r.ID_USUARIO);
  if (!id) return { ok: false, mensaje: "Velneo no ha devuelto el usuario (revisa FWK_LOGIN: ID_USUARIO)" };
  const roles = rolesDeApp(app, texto(r.ROLES));
  if (roles.length === 0) return { ok: false, mensaje: "Tu usuario no tiene ningún rol de esta app" };
  return { ok: true, usuario: { id, nombre: texto(r.NOMBRE) || id, roles } };
}

/** Valores iniciales de las variables de sesión declaradas en app.json (solo esas). */
export async function variablesSesion(app: App, idUsuario: string, rol: string, llamar: LlamarProceso): Promise<Record<string, unknown>> {
  const declaradas = app.sesion?.variables ?? {};
  if (Object.keys(declaradas).length === 0) return {};
  const r = await llamar(app.sesion!.inicio, { ID_USUARIO: idUsuario, ROL: rol });
  return Object.fromEntries(Object.keys(declaradas).map((k) => [k, r[k] ?? null]));
}

/** ¿El usuario sigue pudiendo entrar? (FWK_SESION_VALIDA) */
export async function sigueActiva(idUsuario: string, llamar: LlamarProceso): Promise<boolean> {
  const r = await llamar("FWK_SESION_VALIDA", { ID_USUARIO: idUsuario });
  return verdadero(r.OK);
}

/** Solo rutas locales como destino tras entrar (evita redirecciones a otros sitios). */
export function destinoSeguro(volver: unknown, porDefecto: string): string {
  const v = typeof volver === "string" ? volver : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") && !v.startsWith("/entrar") ? v : porDefecto;
}
