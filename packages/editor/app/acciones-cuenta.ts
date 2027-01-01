"use server";
/**
 * Cuentas en la nube (NUBE-MINIMA.md §8): entrar y salir, invitaciones, contraseñas, segundo factor, «Mi cuenta»,
 * miembros del espacio y cambiar de espacio. Las «publica» son solo las de entrar: no tocan ninguna app.
 * En modo ficheros no hay cuentas.
 */
import QRCode from "qrcode";
import * as cuentas from "@/lib/auth/cuentas";
import type { Miembro, Permiso } from "@/lib/auth/cuentas";
import { correoClave, correoInvitacion } from "@/lib/correo/avisos";
import { correoActivo } from "@/lib/correo/correo";
import { accion, contextoActual, enNube, origenPeticion, ponerCookieSesion, quitarCookieSesion, testigoDeCookie, urlPublica } from "@/lib/sesion";

const NOMBRE_PERMISO: Record<Permiso, string> = { propietario: "propietario", editor: "editor", lectura: "solo lectura" };
type Hecho<T = object> = ({ ok: true } & T) | { ok: false; mensaje: string };
const SIN_NUBE = { ok: false as const, mensaje: "Las cuentas solo existen en el editor en la nube" };
/** Quién está (lo ha comprobado `accion`). */
const yo = () => {
  const c = contextoActual();
  if (!c?.cuenta || !c.testigo) throw new Error("Sin sesión");
  return { cuenta: c.cuenta, testigo: c.testigo, espacio: c.espacio };
};

// ---------------------------------------------------------------- entrar

export const accionEntrar = accion("publica", async function accionEntrar(email: string, clave: string): Promise<Hecho<{ faltaCodigo: boolean }>> {
  if (!enNube()) return SIN_NUBE;
  const { ip, navegador } = await origenPeticion();
  const r = await cuentas.entrar(String(email ?? "").slice(0, 200), String(clave ?? "").slice(0, 200), ip, navegador);
  if (!r.ok) return r;
  await ponerCookieSesion(r.testigo);
  return { ok: true, faltaCodigo: r.faltaTotp };
});

export const accionCodigo = accion("publica", async function accionCodigo(codigo: string): Promise<Hecho> {
  if (!enNube()) return SIN_NUBE;
  const t = await testigoDeCookie();
  if (!t) return { ok: false, mensaje: "La sesión ha caducado: vuelve a entrar" };
  const { ip } = await origenPeticion();
  return cuentas.completarTotp(t, String(codigo ?? ""), ip);
});

export const accionSalir = accion("publica", async function accionSalir(): Promise<Hecho> {
  const t = await testigoDeCookie();
  if (t && enNube()) await cuentas.salir(t);
  await quitarCookieSesion();
  return { ok: true };
});

// ---------------------------------------------------------------- invitaciones y enlaces (sin haber entrado)

export const accionLeerInvitacion = accion("publica", async function accionLeerInvitacion(testigo: string): Promise<Hecho<{ espacio: string; permiso: Permiso; invita: string | null; yaDentro: string | null }>> {
  if (!enNube()) return SIN_NUBE;
  const inv = await cuentas.leerInvitacion(String(testigo ?? ""));
  if (!inv) return { ok: false, mensaje: "Esa invitación no existe" };
  if (inv.estado !== "valida") return { ok: false, mensaje: inv.estado === "usada" ? "Esa invitación ya se ha usado" : "Esa invitación ha caducado: pide otra" };
  const s = await cuentas.leerSesion(await testigoDeCookie());
  return { ok: true, espacio: inv.espacioNombre, permiso: inv.permiso, invita: inv.invita, yaDentro: s && !s.faltaTotp ? s.cuenta.nombre : null };
});

export const accionAceptarInvitacion = accion("publica", async function accionAceptarInvitacion(testigo: string, datos: { email?: string; nombre?: string; clave?: string }): Promise<Hecho> {
  if (!enNube()) return SIN_NUBE;
  const s = await cuentas.leerSesion(await testigoDeCookie());
  const { navegador } = await origenPeticion();
  const r = await cuentas.aceptarInvitacion(String(testigo ?? ""), s && !s.faltaTotp ? { cuentaYa: s.cuenta.id } : { email: datos?.email, nombre: datos?.nombre, clave: datos?.clave }, navegador);
  if (!r.ok) return r;
  if (r.testigo) await ponerCookieSesion(r.testigo);
  // Entra en el espacio al que le han invitado.
  const t = r.testigo ?? (await testigoDeCookie());
  const cuenta = s?.cuenta.id ?? (await cuentas.leerSesion(t))?.cuenta.id;
  if (t && cuenta) await cuentas.elegirEspacio(t, cuenta, r.espacio);
  return { ok: true };
});

export const accionLeerEnlaceClave = accion("publica", async function accionLeerEnlaceClave(testigo: string): Promise<Hecho<{ email: string; nombre: string }>> {
  if (!enNube()) return SIN_NUBE;
  const r = await cuentas.leerEnlaceClave(String(testigo ?? ""));
  return r ? { ok: true, ...r } : { ok: false, mensaje: "El enlace ha caducado o ya se ha usado: pide otro" };
});

export const accionUsarEnlaceClave = accion("publica", async function accionUsarEnlaceClave(testigo: string, clave: string): Promise<Hecho<{ email: string }>> {
  if (!enNube()) return SIN_NUBE;
  return cuentas.usarEnlaceClave(String(testigo ?? ""), String(clave ?? ""));
});

// ---------------------------------------------------------------- mi cuenta

export interface MiCuenta {
  nombre: string;
  email: string;
  totpActivo: boolean;
  espacio: { id: string; nombre: string } | null;
  permiso: Permiso | null;
  espacios: { id: string; nombre: string; permiso: Permiso }[];
  /** Avisos de soporte por correo (null: el correo está apagado en este servidor). */
  avisosSoporte: boolean | null;
}

export const accionMiCuenta = accion("cuenta", async function accionMiCuenta(): Promise<MiCuenta> {
  const { cuenta } = yo();
  const c = contextoActual()!;
  return { nombre: cuenta.nombre, email: cuenta.email, totpActivo: cuenta.totpActivo, espacio: c.espacio, permiso: c.espacio ? c.permiso : null, espacios: await cuentas.espaciosDe(cuenta.id), avisosSoporte: correoActivo() ? await cuentas.avisosSoporte(cuenta.id) : null };
});

export const accionElegirEspacio = accion("cuenta", async function accionElegirEspacio(espacio: string): Promise<Hecho> {
  const { cuenta, testigo } = yo();
  return (await cuentas.elegirEspacio(testigo, cuenta.id, String(espacio ?? ""))) ? { ok: true } : { ok: false, mensaje: "No eres miembro de ese espacio" };
});

export const accionCambiarClave = accion("cuenta", async function accionCambiarClave(actual: string, nueva: string): Promise<Hecho> {
  const { cuenta, testigo } = yo();
  return cuentas.cambiarClave(cuenta.id, testigo, String(actual ?? ""), String(nueva ?? ""));
});

export const accionCerrarOtras = accion("cuenta", async function accionCerrarOtras(): Promise<Hecho<{ cerradas: number }>> {
  const { cuenta, testigo } = yo();
  return { ok: true, cerradas: await cuentas.cerrarOtras(cuenta.id, testigo) };
});

/** Empieza a activar el segundo factor: la clave para la app y su QR (en SVG, sin pedir nada fuera). */
export const accionIniciarTotp = accion("cuenta", async function accionIniciarTotp(): Promise<Hecho<{ secreto: string; qr: string }>> {
  const { cuenta } = yo();
  if (cuenta.totpActivo) return { ok: false, mensaje: "El segundo factor ya está activo" };
  const { secreto, url } = await cuentas.iniciarTotp(cuenta.id, cuenta.email);
  const qr = await QRCode.toString(url, { type: "svg", margin: 1, width: 200, errorCorrectionLevel: "M" });
  return { ok: true, secreto: secreto.replace(/(.{4})/g, "$1 ").trim(), qr };
});

export const accionActivarTotp = accion("cuenta", async function accionActivarTotp(codigo: string): Promise<Hecho> {
  return cuentas.activarTotp(yo().cuenta.id, String(codigo ?? ""));
});

export const accionQuitarTotp = accion("cuenta", async function accionQuitarTotp(clave: string): Promise<Hecho> {
  return cuentas.quitarTotp(yo().cuenta.id, String(clave ?? ""));
});

// ---------------------------------------------------------------- miembros del espacio (propietario)

export const accionMiembros = accion("propietario", async function accionMiembros(): Promise<{ miembros: Miembro[]; yo: string }> {
  const { cuenta, espacio } = yo();
  return { miembros: await cuentas.miembrosDe(espacio!.id), yo: cuenta.id };
});

/** Con `email` y el correo encendido, la invitación le llega por correo; el enlace se enseña igualmente. */
export const accionInvitar = accion("propietario", async function accionInvitar(permiso: Permiso, nota: string, email = ""): Promise<Hecho<{ enlace: string; dias: number; enviada: boolean }>> {
  const { cuenta, espacio } = yo();
  if (!cuentas.PERMISOS.includes(permiso)) return { ok: false, mensaje: "Permiso no válido" };
  const para = String(email ?? "").trim().toLowerCase().slice(0, 200);
  if (para && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(para)) return { ok: false, mensaje: "Ese email no es válido" };
  const t = await cuentas.crearInvitacion(espacio!.id, cuenta.id, permiso, String(nota ?? "") || para);
  const enlace = await urlPublica(`/invitacion/${t}`);
  const enviada = para ? await correoInvitacion(para, espacio!.nombre, cuenta.nombre, NOMBRE_PERMISO[permiso], enlace, cuentas.DIAS_INVITACION) : false;
  return { ok: true, enlace, dias: cuentas.DIAS_INVITACION, enviada };
});

/** «¿Has olvidado tu contraseña?» (con el correo encendido). Responde siempre lo mismo: no dice si el email tiene cuenta. */
export const accionOlvideClave = accion("publica", async function accionOlvideClave(email: string): Promise<Hecho> {
  if (!enNube() || !correoActivo()) return { ok: false, mensaje: "Pide al propietario de tu espacio un enlace para poner una contraseña nueva" };
  const { ip } = await origenPeticion();
  const r = await cuentas.pedirEnlaceClave(String(email ?? ""), ip);
  if (r) await correoClave(r.email, r.nombre, await urlPublica(`/restablecer/${r.testigo}`), cuentas.MINUTOS_ENLACE);
  return { ok: true };
});

export const accionAvisosSoporte = accion("cuenta", async function accionAvisosSoporte(si: boolean): Promise<Hecho> {
  await cuentas.ponerAvisosSoporte(yo().cuenta.id, !!si);
  return { ok: true };
});

export const accionCambiarPermiso = accion("propietario", async function accionCambiarPermiso(miembro: string, permiso: Permiso): Promise<Hecho> {
  const { cuenta, espacio } = yo();
  return cuentas.cambiarPermiso(espacio!.id, cuenta.id, String(miembro ?? ""), permiso);
});

export const accionQuitarMiembro = accion("propietario", async function accionQuitarMiembro(miembro: string): Promise<Hecho> {
  const { cuenta, espacio } = yo();
  return cuentas.quitarMiembro(espacio!.id, cuenta.id, String(miembro ?? ""));
});

export const accionEnlaceClave = accion("propietario", async function accionEnlaceClave(miembro: string): Promise<Hecho<{ enlace: string; minutos: number }>> {
  const { cuenta, espacio } = yo();
  const r = await cuentas.crearEnlaceClaveEnEspacio(espacio!.id, cuenta.id, String(miembro ?? ""));
  return r.ok ? { ok: true, enlace: await urlPublica(`/restablecer/${r.testigo}`), minutos: cuentas.MINUTOS_ENLACE } : r;
});
