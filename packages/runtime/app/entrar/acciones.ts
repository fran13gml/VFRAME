"use server";
/**
 * Entrar y salir. La contraseña solo pasa por aquí de camino a Velneo (FWK_LOGIN): no se guarda ni se registra.
 */
import { appDeLaPeticion } from "@/lib/app-peticion";
import { mensajeError } from "@/lib/errores";
import { VelneoError } from "@velneo-builder/conector";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { type AppEnEjecucion } from "@/lib/app";
import { comprobarCredenciales, destinoSeguro, empresasDe, empresaValida, variablesSesion, type UsuarioSesionLogin } from "@/lib/login";
import { almacen, cambiarEmpresaSesion,
  cambiarRolSesion, COOKIE_PENDIENTE, COOKIE_SESION, opcionesCookie, sesionActual } from "@/lib/sesion";
import { construirRuta, inicioDe, type Empresa } from "@velneo-builder/modelo";
import { direccionDe, limites, textoEspera } from "@/lib/limites";
import { llamarLogin } from "@/lib/velneo";

export type EstadoEntrada =
  | { paso: "credenciales"; mensaje?: string; usuario?: string }
  | { paso: "rol"; roles: { id: string; nombre: string }[]; mensaje?: string }
  | { paso: "empresa"; empresas: Empresa[]; ultima?: string; mensaje?: string }
  | null;

/** Última empresa usada en este navegador (solo para preseleccionarla; no da acceso a nada). */
const cookieEmpresa = (app: AppEnEjecucion) => `vframe_empresa_${app.app.id.replace(/[^a-z0-9_-]/gi, "")}`;

const SIN_VELNEO = "No se puede conectar con Velneo. Inténtalo de nuevo en unos minutos";

/** Mensaje de error de conexión: en desarrollo, con la causa real (en producción, solo en el registro). */
function sinVelneo(e: unknown): string {
  // Al entrar, cualquier fallo es de conexión: mismo mensaje (con su diagnóstico en desarrollo).
  if (e instanceof VelneoError && !e.deConexion) console.error(`[vframe] login: ${e.message}`);
  const m = mensajeError(e, SIN_VELNEO);
  return e instanceof VelneoError && !e.deConexion ? SIN_VELNEO : m;
}

/** Inicio del rol (navegacion.inicioPorRol) o el de la app. */
function inicio(app: AppEnEjecucion, rol?: string): string {
  const id = rol ? inicioDe(app.app, rol, app.paginas) : app.app.inicio;
  const p = app.paginas.find((x) => x.id === id);
  return p ? construirRuta(p.ruta, {}) : "/";
}

async function abrirSesion(app: AppEnEjecucion, usuario: UsuarioSesionLogin, rol: string, empresas: Empresa[] | null, empresa?: Empresa): Promise<void> {
  const variables = await variablesSesion(app.app, usuario.id, rol, llamarLogin(app), empresa?.id);
  const c = await cookies();
  // Sesión nueva siempre (id nuevo): la anterior de este navegador, si la había, deja de valer.
  almacen.borrar(c.get(COOKIE_SESION)?.value);
  const s = almacen.crear({ ...usuario, rol }, variables, app.dir, empresas ? { lista: empresas, ...(empresa ? { actual: empresa.id } : {}) } : undefined);
  c.set(COOKIE_SESION, s.id, opcionesCookie(app));
  if (empresa) c.set(cookieEmpresa(app), empresa.id, { ...opcionesCookie(app), maxAge: 365 * 24 * 3600 });
  almacen.limpiar(app.app.login?.caducidadHoras ?? 8);
}

/**
 * Con el rol ya decidido: si la app trabaja con empresas, Velneo dice en cuáles puede entrar. Una → directa; varias
 * → paso «empresa» (la última usada, preseleccionada); ninguna → no puede entrar. Devuelve el estado o null si ya
 * ha abierto la sesión.
 */
async function conRol(app: AppEnEjecucion, usuario: UsuarioSesionLogin, rol: string): Promise<EstadoEntrada> {
  const empresas = await empresasDe(app.app, usuario.id, rol, llamarLogin(app));
  if (empresas && empresas.length === 0) return { paso: "credenciales", mensaje: "Tu usuario no tiene acceso a ninguna empresa" };
  if (!empresas || empresas.length === 1) {
    await abrirSesion(app, usuario, rol, empresas, empresas?.[0]);
    return null;
  }
  const c = await cookies();
  const pendiente = almacen.crearPendiente(usuario, { rol, empresas });
  c.set(COOKIE_PENDIENTE, pendiente.id, { ...opcionesCookie(app), maxAge: 300 });
  const ultima = empresaValida(empresas, c.get(cookieEmpresa(app))?.value)?.id;
  return { paso: "empresa", empresas, ...(ultima ? { ultima } : {}) };
}

export async function entrar(_previo: EstadoEntrada, datos: FormData): Promise<EstadoEntrada> {
  const carga = await appDeLaPeticion();
  if (!carga.ok || !carga.app.app.login) redirect("/");
  const app = carga.app;
  const almacenCookies = await cookies();

  // Paso 3: elegir empresa (solo si puede entrar en varias).
  const empresaElegida = datos.get("empresa");
  if (typeof empresaElegida === "string") {
    const pendiente = almacen.tomarPendiente(almacenCookies.get(COOKIE_PENDIENTE)?.value);
    almacenCookies.delete(COOKIE_PENDIENTE);
    if (!pendiente?.rol || !pendiente.empresas) return { paso: "credenciales", mensaje: "Ha pasado demasiado tiempo. Vuelve a entrar" };
    const empresa = empresaValida(pendiente.empresas, empresaElegida);
    if (!empresa) return { paso: "credenciales", mensaje: "Empresa no válida. Vuelve a entrar" };
    try {
      await abrirSesion(app, pendiente.usuario, pendiente.rol, pendiente.empresas, empresa);
    } catch (e) {
      return { paso: "credenciales", mensaje: sinVelneo(e) };
    }
    redirect(destinoSeguro(datos.get("volver"), inicio(app, pendiente.rol)));
  }

  // Paso 2: elegir rol (solo si el usuario tiene varios).
  const rolElegido = datos.get("rol");
  if (typeof rolElegido === "string") {
    const pendiente = almacen.tomarPendiente(almacenCookies.get(COOKIE_PENDIENTE)?.value);
    almacenCookies.delete(COOKIE_PENDIENTE);
    if (!pendiente || pendiente.rol) return { paso: "credenciales", mensaje: "Ha pasado demasiado tiempo. Vuelve a entrar" };
    if (!pendiente.usuario.roles.includes(rolElegido)) return { paso: "credenciales", mensaje: "Rol no válido. Vuelve a entrar" };
    let estado: EstadoEntrada;
    try {
      estado = await conRol(app, pendiente.usuario, rolElegido);
    } catch (e) {
      return { paso: "credenciales", mensaje: sinVelneo(e) };
    }
    if (estado) return estado;
    redirect(destinoSeguro(datos.get("volver"), inicio(app, rolElegido)));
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
    const rol = r.usuario.roles[0]!;
    let estado: EstadoEntrada;
    try {
      estado = await conRol(app, r.usuario, rol);
    } catch (e) {
      return { paso: "credenciales", mensaje: sinVelneo(e), usuario };
    }
    if (estado) return estado.paso === "credenciales" ? { ...estado, usuario } : estado;
    redirect(destinoSeguro(datos.get("volver"), inicio(app, rol)));
  }
  const pendiente = almacen.crearPendiente(r.usuario);
  almacenCookies.set(COOKIE_PENDIENTE, pendiente.id, { ...opcionesCookie(app), maxAge: 300 });
  return {
    paso: "rol",
    roles: r.usuario.roles.map((id) => ({ id, nombre: app.app.roles.find((x) => x.id === id)?.nombre ?? id })),
  };
}

/** Cambiar de empresa (cabecera): solo a una de las suyas; Velneo recalcula las variables de sesión. */
export async function cambiarEmpresa(datos: FormData): Promise<void> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) redirect("/");
  const app = carga.app;
  const id = String(datos.get("empresa") ?? "");
  const actual = await sesionActual(app);
  if (!actual) redirect("/entrar");
  let ok = false;
  try {
    ok = await cambiarEmpresaSesion(app, id, (s) => variablesSesion(app.app, s.usuario.id, s.usuario.rol, llamarLogin(app), id));
  } catch (e) {
    // Velneo no responde: se queda en la empresa en la que estaba.
    console.error(`[vframe] cambiar de empresa: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (ok) (await cookies()).set(cookieEmpresa(app), id, { ...opcionesCookie(app), maxAge: 365 * 24 * 3600 });
  // Al inicio: la página en la que estaba puede tener datos de la otra empresa.
  redirect(inicio(app, actual.usuario.rol));
}

/** «Cambiar de rol»: a otro de los roles del usuario (FWK_ROLES); se recalcula la sesión y se va a su inicio. */
export async function cambiarRol(datos: FormData): Promise<void> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) redirect("/");
  const app = carga.app;
  const rol = String(datos.get("rol") ?? "").slice(0, 64);
  const actual = await sesionActual(app);
  if (!actual) redirect("/entrar");
  let ok = false;
  try {
    ok = await cambiarRolSesion(app, rol, (s) => variablesSesion(app.app, s.usuario.id, s.usuario.rol, llamarLogin(app), s.empresa));
  } catch (e) {
    console.error(`[vframe] cambiar de rol: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!ok) throw new Error("Ese rol no es tuyo o no se ha podido cambiar");
  const nuevo = (await sesionActual(app))?.usuario.rol ?? actual.usuario.rol;
  redirect(inicio(app, nuevo));
}

/** Cerrar la sesión en todos los dispositivos de este usuario (en esta app). */
export async function salirDeTodo(): Promise<void> {
  const c = await cookies();
  const app = await appDeLaPeticion();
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
