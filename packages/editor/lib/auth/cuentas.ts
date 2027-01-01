/**
 * Cuentas, sesiones, miembros e invitaciones en PostgreSQL (NUBE-MINIMA.md §8). Solo existe con la nube: en modo
 * ficheros no hay cuentas (el editor escucha solo en tu ordenador).
 *
 * Reglas:
 * - De los testigos (sesión, invitación, enlace) solo se guarda la huella.
 * - Los mensajes de error al entrar no dicen si el email existe.
 * - Un espacio nunca se queda sin propietario.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { enContexto } from "../postgres/bd";
import { cifrar, descifrar } from "../postgres/cifrado";
import { claveAnticuada, claveValida, comprobarClave, hashClave, huellaTestigo, nuevoTestigo } from "./claves";
import { comprobarTotp, nuevoSecretoTotp, urlOtpauth } from "./totp";

export type Permiso = "propietario" | "editor" | "lectura";
export const PERMISOS: readonly Permiso[] = ["lectura", "editor", "propietario"];
/** ¿`tiene` alcanza para `hace falta`? */
export const alcanza = (tiene: Permiso, haceFalta: Permiso) => PERMISOS.indexOf(tiene) >= PERMISOS.indexOf(haceFalta);

export const HORAS_SIN_USO = 12;
export const DIAS_SESION = 30;
export const DIAS_INVITACION = 7;
export const MINUTOS_ENLACE = 60;
const MAX_FALLOS_EMAIL = 5;
const MAX_FALLOS_IP = 30;
const MINUTOS_INTENTOS = 15;

export interface Cuenta {
  id: string;
  email: string;
  nombre: string;
  totpActivo: boolean;
}

export interface Sesion {
  cuenta: Cuenta;
  /** Espacio en el que se trabaja (null: aún sin elegir, o ya no es miembro). */
  espacio: { id: string; nombre: string } | null;
  permiso: Permiso | null;
  faltaTotp: boolean;
}

const sin = <T>(fn: (c: pg.PoolClient) => Promise<T>) => enContexto({}, fn);
const normalizarEmail = (e: string) => String(e ?? "").trim().toLowerCase();
const sitioTotp = (cuenta: string) => `cuenta/${cuenta}/totp`;
const NO_ENTRA = "Email o contraseña incorrectos";

async function registrar(c: pg.PoolClient, espacio: string, cuenta: string | null, accion: string, detalle: Record<string, unknown> = {}) {
  await c.query("INSERT INTO registro (espacio, cuenta, accion, detalle) VALUES ($1, $2, $3, $4)", [espacio, cuenta, accion, JSON.stringify(detalle)]);
}

/** Anotar en la auditoría de un espacio desde fuera (publicar, proteger la app…). */
export async function anotarRegistro(espacio: string, cuenta: string | null, accion: string, detalle: Record<string, unknown> = {}) {
  await enContexto({ espacio }, (c) => registrar(c, espacio, cuenta, accion, detalle));
}

// ---------------------------------------------------------------- cuentas

/** La primera cuenta de un espacio (herramienta del servidor): sin contraseña, con un enlace para ponerla. */
export async function crearPropietario(email: string, nombre: string, espacio: string): Promise<{ cuenta: string; testigo: string }> {
  const e = normalizarEmail(email);
  const id = randomUUID();
  await enContexto({ espacio }, async (c) => {
    if (!(await c.query("SELECT 1 FROM espacios WHERE id = $1", [espacio])).rowCount) throw new Error("Ese espacio no existe");
    const ya = (await c.query<{ id: string }>("SELECT id FROM cuentas WHERE email = $1", [e])).rows[0];
    const cuenta = ya?.id ?? id;
    if (!ya) await c.query("INSERT INTO cuentas (id, email, nombre) VALUES ($1, $2, $3)", [cuenta, e, nombre.trim().slice(0, 80)]);
    await c.query("INSERT INTO miembros (espacio, cuenta, permiso) VALUES ($1, $2, 'propietario') ON CONFLICT (espacio, cuenta) DO UPDATE SET permiso = 'propietario'", [espacio, cuenta]);
    await registrar(c, espacio, cuenta, "propietario.creado", { email: e });
  });
  const cuenta = (await sin((c) => c.query<{ id: string }>("SELECT id FROM cuentas WHERE email = $1", [e]))).rows[0]!.id;
  return { cuenta, testigo: await crearEnlaceClave(cuenta, null) };
}

export async function buscarCuenta(email: string): Promise<Cuenta | null> {
  const r = (await sin((c) => c.query<{ id: string; email: string; nombre: string; totp_activo: boolean }>("SELECT id, email, nombre, totp_activo FROM cuentas WHERE email = $1 AND desactivada IS NULL", [normalizarEmail(email)]))).rows[0];
  return r ? { id: r.id, email: r.email, nombre: r.nombre, totpActivo: r.totp_activo } : null;
}

// ---------------------------------------------------------------- entrar y sesiones

async function demasiadosIntentos(c: pg.PoolClient, email: string, ip: string): Promise<boolean> {
  await c.query("DELETE FROM intentos WHERE cuando < now() - interval '1 day'");
  const r = await c.query<{ clave: string; n: number }>(
    `SELECT clave, count(*)::int AS n FROM intentos WHERE clave = ANY($1) AND NOT bien AND cuando > now() - make_interval(mins => $2) GROUP BY clave`,
    [[`email:${email}`, `ip:${ip}`], MINUTOS_INTENTOS],
  );
  const n = (k: string) => r.rows.find((x) => x.clave === k)?.n ?? 0;
  return n(`email:${email}`) >= MAX_FALLOS_EMAIL || n(`ip:${ip}`) >= MAX_FALLOS_IP;
}

async function anotarIntento(email: string, ip: string, bien: boolean) {
  await sin((c) => c.query("INSERT INTO intentos (clave, bien) VALUES ($1, $3), ($2, $3)", [`email:${email}`, `ip:${ip}`, bien]));
}

async function nuevaSesion(c: pg.PoolClient, cuenta: string, faltaTotp: boolean, navegador: string): Promise<string> {
  const testigo = nuevoTestigo();
  // El espacio inicial: el último en el que trabajó, o el primero del que es miembro.
  const espacio = (
    await c.query<{ espacio: string }>(
      `SELECT m.espacio FROM miembros m LEFT JOIN sesiones s ON s.cuenta = m.cuenta AND s.espacio = m.espacio
       WHERE m.cuenta = $1 GROUP BY m.espacio ORDER BY max(s.usada) DESC NULLS LAST, min(m.desde) LIMIT 1`,
      [cuenta],
    )
  ).rows[0]?.espacio;
  await c.query("INSERT INTO sesiones (huella, cuenta, espacio, falta_totp, caduca, navegador) VALUES ($1, $2, $3, $4, now() + make_interval(days => $5), $6)", [
    huellaTestigo(testigo),
    cuenta,
    espacio ?? null,
    faltaTotp,
    DIAS_SESION,
    navegador.slice(0, 120),
  ]);
  return testigo;
}

export type ResultadoEntrar = { ok: true; testigo: string; faltaTotp: boolean } | { ok: false; mensaje: string };

export async function entrar(email: string, clave: string, ip: string, navegador = ""): Promise<ResultadoEntrar> {
  const e = normalizarEmail(email);
  if (await sin((c) => demasiadosIntentos(c, e, ip))) return { ok: false, mensaje: "Demasiados intentos. Espera unos minutos y vuelve a probar" };
  const fila = (await sin((c) => c.query<{ id: string; clave: string | null; totp_activo: boolean }>("SELECT id, clave, totp_activo FROM cuentas WHERE email = $1 AND desactivada IS NULL", [e]))).rows[0];
  const bien = await comprobarClave(String(clave ?? ""), fila?.clave ?? null);
  await anotarIntento(e, ip, bien);
  if (!fila || !bien) return { ok: false, mensaje: NO_ENTRA };
  if (fila.clave && claveAnticuada(fila.clave)) {
    const h = await hashClave(clave);
    await sin((c) => c.query("UPDATE cuentas SET clave = $2 WHERE id = $1", [fila.id, h]));
  }
  const testigo = await enContexto({ cuenta: fila.id }, async (c) => {
    const t = await nuevaSesion(c, fila.id, fila.totp_activo, navegador);
    const esp = (await c.query<{ espacio: string | null }>("SELECT espacio FROM sesiones WHERE huella = $1", [huellaTestigo(t)])).rows[0]?.espacio;
    if (esp) await enContexto({ espacio: esp }, (c2) => registrar(c2, esp, fila.id, "entra", { ip, segundoFactor: fila.totp_activo }));
    return t;
  });
  return { ok: true, testigo, faltaTotp: fila.totp_activo };
}

/** Segundo paso al entrar: el código de la app. */
export async function completarTotp(testigo: string, codigo: string, ip: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const h = huellaTestigo(testigo);
  const f = (
    await sin((c) => c.query<{ cuenta: string; email: string; totp: Buffer | null; totp_ultimo: string | null }>("SELECT s.cuenta, c.email, c.totp, c.totp_ultimo FROM sesiones s JOIN cuentas c ON c.id = s.cuenta WHERE s.huella = $1 AND s.falta_totp AND s.caduca > now()", [h]))
  ).rows[0];
  if (!f || !f.totp) return { ok: false, mensaje: "La sesión ha caducado: vuelve a entrar" };
  if (await sin((c) => demasiadosIntentos(c, f.email, ip))) return { ok: false, mensaje: "Demasiados intentos. Espera unos minutos y vuelve a probar" };
  const periodo = comprobarTotp(descifrar(f.totp, sitioTotp(f.cuenta)), codigo);
  const repetido = periodo !== null && f.totp_ultimo !== null && periodo <= Number(f.totp_ultimo);
  await anotarIntento(f.email, ip, periodo !== null && !repetido);
  if (periodo === null || repetido) return { ok: false, mensaje: "Código incorrecto" };
  await sin(async (c) => {
    await c.query("UPDATE cuentas SET totp_ultimo = $2 WHERE id = $1", [f.cuenta, periodo]);
    await c.query("UPDATE sesiones SET falta_totp = false, usada = now() WHERE huella = $1", [h]);
  });
  return { ok: true };
}

/**
 * La sesión de un testigo, o null si no vale: caducada (12 h sin uso o 30 días), cerrada o de una cuenta
 * desactivada. Si el espacio activo ya no es suyo, vuelve sin espacio.
 */
export async function leerSesion(testigo: string | undefined | null): Promise<Sesion | null> {
  if (!testigo || testigo.length < 20 || testigo.length > 100) return null;
  const h = huellaTestigo(testigo);
  return sin(async (c) => {
    const f = (
      await c.query<{ cuenta: string; email: string; nombre: string; totp_activo: boolean; espacio: string | null; falta_totp: boolean; usada: Date }>(
        `SELECT s.cuenta, c.email, c.nombre, c.totp_activo, s.espacio, s.falta_totp, s.usada
         FROM sesiones s JOIN cuentas c ON c.id = s.cuenta
         WHERE s.huella = $1 AND s.caduca > now() AND s.usada > now() - make_interval(hours => $2) AND c.desactivada IS NULL`,
        [h, HORAS_SIN_USO],
      )
    ).rows[0];
    if (!f) return null;
    // Marcar el uso como mucho una vez por minuto (no escribir en cada clic).
    if (Date.now() - new Date(f.usada).getTime() > 60_000) await c.query("UPDATE sesiones SET usada = now() WHERE huella = $1", [h]);
    let espacio: Sesion["espacio"] = null;
    let permiso: Permiso | null = null;
    if (f.espacio) {
      await c.query("SELECT set_config('vframe.espacio', $1, true)", [f.espacio]);
      const m = (await c.query<{ permiso: Permiso; nombre: string }>("SELECT m.permiso, e.nombre FROM miembros m JOIN espacios e ON e.id = m.espacio WHERE m.espacio = $1 AND m.cuenta = $2", [f.espacio, f.cuenta])).rows[0];
      if (m) {
        espacio = { id: f.espacio, nombre: m.nombre };
        permiso = m.permiso;
      }
    }
    return { cuenta: { id: f.cuenta, email: f.email, nombre: f.nombre, totpActivo: f.totp_activo }, espacio, permiso, faltaTotp: f.falta_totp };
  });
}

export async function salir(testigo: string) {
  await sin((c) => c.query("DELETE FROM sesiones WHERE huella = $1", [huellaTestigo(testigo)]));
}

/** Cierra todas las sesiones de la cuenta menos la de este testigo. */
export async function cerrarOtras(cuenta: string, testigo: string): Promise<number> {
  return (await sin((c) => c.query("DELETE FROM sesiones WHERE cuenta = $1 AND huella <> $2", [cuenta, huellaTestigo(testigo)]))).rowCount ?? 0;
}

export async function espaciosDe(cuenta: string): Promise<{ id: string; nombre: string; permiso: Permiso }[]> {
  return (await enContexto({ cuenta }, (c) => c.query<{ id: string; nombre: string; permiso: Permiso }>("SELECT e.id, e.nombre, m.permiso FROM miembros m JOIN espacios e ON e.id = m.espacio WHERE m.cuenta = $1 ORDER BY e.nombre", [cuenta]))).rows;
}

export async function elegirEspacio(testigo: string, cuenta: string, espacio: string): Promise<boolean> {
  const es = (await espaciosDe(cuenta)).some((e) => e.id === espacio);
  if (!es) return false;
  await sin((c) => c.query("UPDATE sesiones SET espacio = $2 WHERE huella = $1 AND cuenta = $3", [huellaTestigo(testigo), espacio, cuenta]));
  return true;
}

// ---------------------------------------------------------------- miembros (los gestiona el propietario)

export interface Miembro {
  cuenta: string;
  email: string;
  nombre: string;
  permiso: Permiso;
  desde: string;
  totpActivo: boolean;
}

export async function miembrosDe(espacio: string): Promise<Miembro[]> {
  const filas = (
    await enContexto({ espacio }, (c) =>
      c.query<{ cuenta: string; email: string; nombre: string; permiso: Permiso; desde: Date; totp_activo: boolean }>(
        "SELECT m.cuenta, c.email, c.nombre, m.permiso, m.desde, c.totp_activo FROM miembros m JOIN cuentas c ON c.id = m.cuenta WHERE m.espacio = $1 ORDER BY c.nombre",
        [espacio],
      ),
    )
  ).rows;
  return filas.map((f) => ({ cuenta: f.cuenta, email: f.email, nombre: f.nombre, permiso: f.permiso, desde: new Date(f.desde).toISOString(), totpActivo: f.totp_activo }));
}

async function quedaPropietario(c: pg.PoolClient, espacio: string, sinContar: string): Promise<boolean> {
  return !!(await c.query("SELECT 1 FROM miembros WHERE espacio = $1 AND permiso = 'propietario' AND cuenta <> $2", [espacio, sinContar])).rowCount;
}

export async function cambiarPermiso(espacio: string, por: string, cuenta: string, permiso: Permiso): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  if (!PERMISOS.includes(permiso)) return { ok: false, mensaje: "Permiso no válido" };
  return enContexto({ espacio }, async (c) => {
    if (permiso !== "propietario" && !(await quedaPropietario(c, espacio, cuenta))) return { ok: false as const, mensaje: "El espacio se quedaría sin propietario" };
    const r = await c.query("UPDATE miembros SET permiso = $3 WHERE espacio = $1 AND cuenta = $2", [espacio, cuenta, permiso]);
    if (!r.rowCount) return { ok: false as const, mensaje: "Esa persona no es miembro del espacio" };
    await registrar(c, espacio, por, "miembro.permiso", { cuenta, permiso });
    return { ok: true as const };
  });
}

export async function quitarMiembro(espacio: string, por: string, cuenta: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  return enContexto({ espacio }, async (c) => {
    if (!(await quedaPropietario(c, espacio, cuenta))) return { ok: false as const, mensaje: "El espacio se quedaría sin propietario" };
    const r = await c.query("DELETE FROM miembros WHERE espacio = $1 AND cuenta = $2", [espacio, cuenta]);
    if (!r.rowCount) return { ok: false as const, mensaje: "Esa persona no es miembro del espacio" };
    // Sus sesiones en este espacio dejan de valer al momento.
    await c.query("UPDATE sesiones SET espacio = NULL WHERE cuenta = $1 AND espacio = $2", [cuenta, espacio]);
    await registrar(c, espacio, por, "miembro.quitado", { cuenta });
    return { ok: true as const };
  });
}

// ---------------------------------------------------------------- invitaciones

export async function crearInvitacion(espacio: string, por: string, permiso: Permiso, nota = ""): Promise<string> {
  if (!PERMISOS.includes(permiso)) throw new Error("Permiso no válido");
  const testigo = nuevoTestigo();
  await enContexto({ espacio }, async (c) => {
    await c.query("INSERT INTO invitaciones (huella, espacio, permiso, nota, por, caduca) VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6))", [huellaTestigo(testigo), espacio, permiso, nota.slice(0, 200) || null, por, DIAS_INVITACION]);
    await registrar(c, espacio, por, "invitacion.creada", { permiso, nota: nota.slice(0, 200) });
  });
  return testigo;
}

export interface Invitacion {
  espacio: string;
  espacioNombre: string;
  permiso: Permiso;
  invita: string | null;
  estado: "valida" | "caducada" | "usada";
}

export async function leerInvitacion(testigo: string): Promise<Invitacion | null> {
  const f = (
    await sin((c) =>
      c.query<{ espacio: string; permiso: Permiso; caduca: Date; usada: Date | null; invita: string | null }>(
        "SELECT i.espacio, i.permiso, i.caduca, i.usada, c.nombre AS invita FROM invitaciones i LEFT JOIN cuentas c ON c.id = i.por WHERE i.huella = $1",
        [huellaTestigo(testigo)],
      ),
    )
  ).rows[0];
  if (!f) return null;
  const nombre = (await enContexto({ espacio: f.espacio }, (c) => c.query<{ nombre: string }>("SELECT nombre FROM espacios WHERE id = $1", [f.espacio]))).rows[0]?.nombre ?? "";
  return { espacio: f.espacio, espacioNombre: nombre, permiso: f.permiso, invita: f.invita, estado: f.usada ? "usada" : new Date(f.caduca) < new Date() ? "caducada" : "valida" };
}

/**
 * Usar una invitación. Con `cuentaYa` (alguien que ya ha entrado), solo le añade al espacio. Si no, crea la cuenta;
 * si ese email ya tiene cuenta, hay que entrar primero.
 */
export async function aceptarInvitacion(
  testigo: string,
  datos: { cuentaYa?: string; email?: string; nombre?: string; clave?: string },
  navegador = "",
): Promise<{ ok: true; testigo?: string; espacio: string } | { ok: false; mensaje: string }> {
  const h = huellaTestigo(testigo);
  const inv = await leerInvitacion(testigo);
  if (!inv) return { ok: false, mensaje: "Esa invitación no existe" };
  if (inv.estado !== "valida") return { ok: false, mensaje: inv.estado === "usada" ? "Esa invitación ya se ha usado" : "Esa invitación ha caducado: pide otra" };
  let cuenta = datos.cuentaYa;
  if (!cuenta) {
    const email = normalizarEmail(datos.email ?? "");
    const nombre = String(datos.nombre ?? "").trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, mensaje: "Escribe un email válido" };
    if (!nombre) return { ok: false, mensaje: "Escribe tu nombre" };
    const mal = claveValida(datos.clave ?? "");
    if (mal) return { ok: false, mensaje: mal };
    if (await buscarCuenta(email)) return { ok: false, mensaje: "Ya hay una cuenta con ese email: entra primero y vuelve a abrir el enlace" };
    cuenta = randomUUID();
    const hash = await hashClave(datos.clave!);
    await sin((c) => c.query("INSERT INTO cuentas (id, email, nombre, clave) VALUES ($1, $2, $3, $4)", [cuenta, email, nombre.slice(0, 80), hash]));
  }
  const usada = await enContexto({ espacio: inv.espacio }, async (c) => {
    // Marcarla usada y añadir al miembro a la vez: si dos la usan a la vez, solo entra uno.
    const r = await c.query("UPDATE invitaciones SET usada = now(), usada_por = $2 WHERE huella = $1 AND usada IS NULL AND caduca > now()", [h, cuenta]);
    if (!r.rowCount) return false;
    await c.query("INSERT INTO miembros (espacio, cuenta, permiso) VALUES ($1, $2, $3) ON CONFLICT (espacio, cuenta) DO NOTHING", [inv.espacio, cuenta, inv.permiso]);
    await registrar(c, inv.espacio, cuenta!, "invitacion.usada", { permiso: inv.permiso });
    return true;
  });
  if (!usada) return { ok: false, mensaje: "Esa invitación ya se ha usado" };
  if (datos.cuentaYa) return { ok: true, espacio: inv.espacio };
  const nuevo = await enContexto({ cuenta: cuenta! }, (c) => nuevaSesion(c, cuenta!, false, navegador));
  return { ok: true, testigo: nuevo, espacio: inv.espacio };
}

// ---------------------------------------------------------------- contraseñas

/** Enlace de un solo uso para poner una contraseña nueva (1 hora). `por`: el propietario que lo genera (o null). */
export async function crearEnlaceClave(cuenta: string, por: string | null): Promise<string> {
  const testigo = nuevoTestigo();
  await sin(async (c) => {
    // Un enlace nuevo anula los anteriores.
    await c.query("DELETE FROM enlaces_clave WHERE cuenta = $1 AND usado IS NULL", [cuenta]);
    await c.query("INSERT INTO enlaces_clave (huella, cuenta, por, caduca) VALUES ($1, $2, $3, now() + make_interval(mins => $4))", [huellaTestigo(testigo), cuenta, por, MINUTOS_ENLACE]);
  });
  return testigo;
}

/** Para el propietario: solo a miembros de su espacio. */
export async function crearEnlaceClaveEnEspacio(espacio: string, por: string, cuenta: string): Promise<{ ok: true; testigo: string } | { ok: false; mensaje: string }> {
  const es = (await miembrosDe(espacio)).some((m) => m.cuenta === cuenta);
  if (!es) return { ok: false, mensaje: "Esa persona no es miembro del espacio" };
  const testigo = await crearEnlaceClave(cuenta, por);
  await anotarRegistro(espacio, por, "clave.enlace", { cuenta });
  return { ok: true, testigo };
}

export async function leerEnlaceClave(testigo: string): Promise<{ email: string; nombre: string } | null> {
  return (
    (
      await sin((c) =>
        c.query<{ email: string; nombre: string }>("SELECT c.email, c.nombre FROM enlaces_clave e JOIN cuentas c ON c.id = e.cuenta WHERE e.huella = $1 AND e.usado IS NULL AND e.caduca > now() AND c.desactivada IS NULL", [huellaTestigo(testigo)]),
      )
    ).rows[0] ?? null
  );
}

/** Poner la contraseña con un enlace. Cierra todas las sesiones de la cuenta. */
export async function usarEnlaceClave(testigo: string, clave: string): Promise<{ ok: true; email: string } | { ok: false; mensaje: string }> {
  const mal = claveValida(clave);
  if (mal) return { ok: false, mensaje: mal };
  const hash = await hashClave(clave);
  return sin(async (c) => {
    const f = (await c.query<{ cuenta: string; email: string }>("UPDATE enlaces_clave e SET usado = now() FROM cuentas c WHERE e.huella = $1 AND e.usado IS NULL AND e.caduca > now() AND c.id = e.cuenta RETURNING e.cuenta, c.email", [huellaTestigo(testigo)])).rows[0];
    if (!f) return { ok: false as const, mensaje: "El enlace ha caducado o ya se ha usado: pide otro" };
    await c.query("UPDATE cuentas SET clave = $2 WHERE id = $1", [f.cuenta, hash]);
    await c.query("DELETE FROM sesiones WHERE cuenta = $1", [f.cuenta]);
    return { ok: true as const, email: f.email };
  });
}

export async function cambiarClave(cuenta: string, testigo: string, actual: string, nueva: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const f = (await sin((c) => c.query<{ clave: string | null }>("SELECT clave FROM cuentas WHERE id = $1", [cuenta]))).rows[0];
  if (!f || !(await comprobarClave(actual, f.clave))) return { ok: false, mensaje: "La contraseña actual no es esa" };
  const mal = claveValida(nueva);
  if (mal) return { ok: false, mensaje: mal };
  const hash = await hashClave(nueva);
  await sin(async (c) => {
    await c.query("UPDATE cuentas SET clave = $2 WHERE id = $1", [cuenta, hash]);
    // Las demás sesiones se cierran (si alguien la sabía, deja de entrar).
    await c.query("DELETE FROM sesiones WHERE cuenta = $1 AND huella <> $2", [cuenta, huellaTestigo(testigo)]);
  });
  return { ok: true };
}

// ---------------------------------------------------------------- segundo factor

/** Empieza a activarlo: guarda un secreto nuevo (cifrado, aún sin activar) y da lo que hay que meter en la app. */
export async function iniciarTotp(cuenta: string, email: string): Promise<{ secreto: string; url: string }> {
  const secreto = nuevoSecretoTotp();
  await sin((c) => c.query("UPDATE cuentas SET totp = $2 WHERE id = $1 AND NOT totp_activo", [cuenta, cifrar(secreto, sitioTotp(cuenta))]));
  return { secreto, url: urlOtpauth(secreto, email) };
}

/** Lo activa si el código de la app es correcto (prueba de que la app lo tiene bien). */
export async function activarTotp(cuenta: string, codigo: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const f = (await sin((c) => c.query<{ totp: Buffer | null; totp_activo: boolean }>("SELECT totp, totp_activo FROM cuentas WHERE id = $1", [cuenta]))).rows[0];
  if (!f?.totp) return { ok: false, mensaje: "Empieza de nuevo: no hay ninguna clave pendiente" };
  if (f.totp_activo) return { ok: false, mensaje: "Ya está activo" };
  const periodo = comprobarTotp(descifrar(f.totp, sitioTotp(cuenta)), codigo);
  if (periodo === null) return { ok: false, mensaje: "Código incorrecto: comprueba la hora del móvil y vuelve a probar" };
  await sin((c) => c.query("UPDATE cuentas SET totp_activo = true, totp_ultimo = $2 WHERE id = $1", [cuenta, periodo]));
  return { ok: true };
}

/** Quitarlo pide la contraseña. */
export async function quitarTotp(cuenta: string, clave: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const f = (await sin((c) => c.query<{ clave: string | null }>("SELECT clave FROM cuentas WHERE id = $1", [cuenta]))).rows[0];
  if (!f || !(await comprobarClave(clave, f.clave))) return { ok: false, mensaje: "La contraseña no es esa" };
  await sin((c) => c.query("UPDATE cuentas SET totp = NULL, totp_activo = false, totp_ultimo = NULL WHERE id = $1", [cuenta]));
  return { ok: true };
}

// ---------------------------------------------------------------- registro (auditoría)

export interface EntradaRegistro {
  cuando: string;
  quien: string | null;
  accion: string;
  detalle: Record<string, unknown>;
}

/** Lo último del registro del espacio (solo lo ve el propietario). Solo estructura: nunca valores ni claves. */
export async function registroDe(espacio: string, limite = 300): Promise<EntradaRegistro[]> {
  const filas = (
    await enContexto({ espacio }, (c) =>
      c.query<{ cuando: Date; nombre: string | null; email: string | null; accion: string; detalle: Record<string, unknown> }>(
        "SELECT r.cuando, c.nombre, c.email, r.accion, r.detalle FROM registro r LEFT JOIN cuentas c ON c.id = r.cuenta WHERE r.espacio = $1 ORDER BY r.n DESC LIMIT $2",
        [espacio, Math.min(Math.max(limite, 1), 1000)],
      ),
    )
  ).rows;
  return filas.map((f) => ({ cuando: new Date(f.cuando).toISOString(), quien: f.nombre ? `${f.nombre} (${f.email})` : null, accion: f.accion, detalle: f.detalle ?? {} }));
}

// ---------------------------------------------------------------- correo (NUBE-MINIMA.md §11)

/**
 * «¿Has olvidado tu contraseña?»: enlace de un solo uso para esa cuenta, si existe. Cuenta como intento (el mismo
 * límite que entrar, por email y por IP): nadie puede inundar un buzón ni averiguar qué emails tienen cuenta, porque
 * quien lo pide ve siempre la misma respuesta.
 */
export async function pedirEnlaceClave(email: string, ip: string): Promise<{ email: string; nombre: string; testigo: string } | null> {
  const e = normalizarEmail(email).slice(0, 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return null;
  if (await sin((c) => demasiadosIntentos(c, e, ip))) return null;
  await anotarIntento(e, ip, false);
  const cuenta = await buscarCuenta(e);
  if (!cuenta) return null;
  return { email: cuenta.email, nombre: cuenta.nombre, testigo: await crearEnlaceClave(cuenta.id, null) };
}

export async function avisosSoporte(cuenta: string): Promise<boolean> {
  return !!(await sin((c) => c.query<{ a: boolean }>("SELECT avisos_soporte AS a FROM cuentas WHERE id = $1", [cuenta]))).rows[0]?.a;
}

export async function ponerAvisosSoporte(cuenta: string, si: boolean): Promise<void> {
  await sin((c) => c.query("UPDATE cuentas SET avisos_soporte = $2 WHERE id = $1", [cuenta, si]));
}

/**
 * A quién avisar de una incidencia: los miembros que pueden trabajarla (editor o propietario) y quieren avisos.
 * Con `solo`, únicamente esa cuenta (la persona asignada), si sigue siéndolo y los quiere.
 */
export async function destinatariosSoporte(espacio: string, solo?: string | null): Promise<{ email: string; nombre: string }[]> {
  const r = await enContexto({ espacio }, (c) =>
    c.query<{ email: string; nombre: string }>(
      `SELECT c.email, c.nombre FROM miembros m JOIN cuentas c ON c.id = m.cuenta
       WHERE m.espacio = $1 AND m.permiso IN ('editor', 'propietario') AND c.desactivada IS NULL AND c.avisos_soporte
         AND ($2::uuid IS NULL OR c.id = $2::uuid)
       ORDER BY c.nombre`,
      [espacio, solo ?? null],
    ),
  );
  return r.rows;
}
