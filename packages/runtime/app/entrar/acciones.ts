"use server";
/**
 * Entrar y salir. La contraseña solo pasa por aquí de camino a Velneo (FWK_LOGIN): no se guarda ni se registra.
 */
import { mensajeError } from "@/lib/errores";
import { VelneoError } from "@velneo-builder/conector";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cargarApp, type AppEnEjecucion } from "@/lib/app";
import { comprobarCredenciales, destinoSeguro, variablesSesion, type UsuarioSesionLogin } from "@/lib/login";
import { almacen, COOKIE_PENDIENTE, COOKIE_SESION, opcionesCookie } from "@/lib/sesion";
import { direccionDe, limites, textoEspera } from "@/lib/limites";
import { llamarLogin } from "@/lib/velneo";

export type EstadoEntrada =
  | { paso: "credenciales"; mensaje?: string; usuario?: string }
  | { paso: "rol"; roles: { id: string; nombre: string }[]; mensaje?: string }
  | null;

const SIN_VELNEO = "No se puede conectar con Velneo. Inténtalo de nuevo en unos minutos";

/** Mensaje de error de conexión: en desarrollo, con la causa real (en producción, solo en el registro). */
function sinVelneo(e: unknown): string {
  // Al entrar, cualquier fallo es de conexión: mismo mensaje (con su diagnóstico en desarrollo).
  if (e instanceof VelneoError && !e.deConexion) console.error(`[vframe] login: ${e.message}`);
  const m = mensajeError(e, SIN_VELNEO);
  return e instanceof VelneoError && !e.deConexion ? SIN_VELNEO : m;
}

function inicio(app: AppEnEjecucion): string {
  return app.paginas.find((p) => p.id === app.app.inicio)?.ruta ?? "/";
}

async function abrirSesion(app: AppEnEjecucion, usuario: UsuarioSesionLogin, rol: string): Promise<void> {
  const variables = await variablesSesion(app.app, usuario.id, rol, llamarLogin(app));
  const c = await cookies();
  // Sesión nueva siempre (id nuevo): la anterior de este navegador, si la había, deja de valer.
  almacen.borrar(c.get(COOKIE_SESION)?.value);
  const s = almacen.crear({ ...usuario, rol }, variables, app.dir);
  c.set(COOKIE_SESION, s.id, opcionesCookie(app));
  almacen.limpiar(app.app.login?.caducidadHoras ?? 8);
}

export async function entrar(_previo: EstadoEntrada, datos: FormData): Promise<EstadoEntrada> {
  const carga = cargarApp();
  if (!carga.ok || !carga.app.app.login) redirect("/");
  const app = carga.app;
  const volver = destinoSeguro(datos.get("volver"), inicio(app));
  const almacenCookies = await cookies();

  // Paso 2: elegir rol (solo si el usuario tiene varios).
  const rolElegido = datos.get("rol");
  if (typeof rolElegido === "string") {
    const pendiente = almacen.tomarPendiente(almacenCookies.get(COOKIE_PENDIENTE)?.value);
    almacenCookies.delete(COOKIE_PENDIENTE);
    if (!pendiente) return { paso: "credenciales", mensaje: "Ha pasado demasiado tiempo. Vuelve a entrar" };
    if (!pendiente.usuario.roles.includes(rolElegido)) return { paso: "credenciales", mensaje: "Rol no válido. Vuelve a entrar" };
    try {
      await abrirSesion(app, pendiente.usuario, rolElegido);
    } catch (e) {
      return { paso: "credenciales", mensaje: sinVelneo(e) };
    }
    redirect(volver);
  }

  // Paso 1: usuario y contraseña.
  const usuario = String(datos.get("usuario") ?? "");
  const clave = String(datos.get("clave") ?? "");
  // Límite de intentos (lib/limites.ts): por usuario y por dirección, con espera creciente. Mismo mensaje exista
  // o no el usuario. Durante la espera ni se pregunta a Velneo.
  const llaveUsuario = `${app.app.id}|${usuario.trim().toLowerCase()}`;
  const llaveDireccion = `${app.app.id}|${direccionDe(await headers())}`;
  for (const p of [limites.loginUsuario.puede(llaveUsuario), limites.loginDireccion.puede(llaveDireccion)])
    if (!p.ok) return { paso: "credenciales", mensaje: `Demasiados intentos fallidos. Espera ${textoEspera(p.esperaSegundos)} y vuelve a intentarlo`, usuario };
  let r;
  try {
    r = await comprobarCredenciales(app.app, usuario, clave, llamarLogin(app));
  } catch (e) {
    return { paso: "credenciales", mensaje: sinVelneo(e), usuario };
  }
  if (!r.ok) {
    if (!usuario.trim() || !clave) return { paso: "credenciales", mensaje: r.mensaje, usuario };
    limites.loginUsuario.fallo(llaveUsuario);
    limites.loginDireccion.fallo(llaveDireccion);
    console.warn(`[vframe] login fallido (${llaveDireccion.split("|")[1]})`);
    return { paso: "credenciales", mensaje: r.mensaje, usuario };
  }
  limites.loginUsuario.acierto(llaveUsuario);

  if (r.usuario.roles.length === 1) {
    try {
      await abrirSesion(app, r.usuario, r.usuario.roles[0]!);
    } catch (e) {
      return { paso: "credenciales", mensaje: sinVelneo(e), usuario };
    }
    redirect(volver);
  }
  const pendiente = almacen.crearPendiente(r.usuario);
  almacenCookies.set(COOKIE_PENDIENTE, pendiente.id, { ...opcionesCookie(app), maxAge: 300 });
  return {
    paso: "rol",
    roles: r.usuario.roles.map((id) => ({ id, nombre: app.app.roles.find((x) => x.id === id)?.nombre ?? id })),
  };
}

/** Cerrar la sesión en todos los dispositivos de este usuario (en esta app). */
export async function salirDeTodo(): Promise<void> {
  const c = await cookies();
  const app = cargarApp();
  const id = c.get(COOKIE_SESION)?.value;
  const s = app.ok && app.app.app.login ? almacen.obtener(id, app.app.app.login.caducidadHoras) : null;
  if (s) almacen.borrarDeUsuario(s.usuario.id, s.app);
  else almacen.borrar(id);
  c.delete(COOKIE_SESION);
  redirect("/entrar");
}

export async function salir(): Promise<void> {
  const c = await cookies();
  almacen.borrar(c.get(COOKIE_SESION)?.value);
  c.delete(COOKIE_SESION);
  redirect("/entrar");
}
