/**
 * Almacén de sesiones del agente. El navegador solo guarda un identificador aleatorio en una cookie httpOnly: ni el
 * rol, ni el usuario, ni las variables de sesión salen de aquí.
 *
 * AUDITORIA-PROPUESTAS §6:
 * · Caducidad por inactividad (login.caducidadHoras) y ABSOLUTA (VFRAME_SESION_MAXIMA_HORAS, 24 h por defecto).
 * · Persistencia opcional detrás de una interfaz: con VFRAME_SESIONES=<carpeta>, un fichero CIFRADO (AES-256-GCM)
 *   que sobrevive a reinicios y publicaciones. En él no está el identificador de la cookie, solo su huella
 *   (SHA-256): aunque alguien se llevara el fichero y la clave, no podría hacerse pasar por nadie.
 * · «Cerrar sesión en todos los dispositivos» (borrarDeUsuario).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface UsuarioSesion {
  id: string;
  nombre: string;
  /** Roles de la app que tiene el usuario. */
  roles: string[];
}

export interface Sesion {
  /** Identificador de la cookie: solo en memoria y solo al crearla (en disco va su huella). */
  id: string;
  huella: string;
  usuario: UsuarioSesion & { rol: string };
  /** Variables de sesión ($EMPRESA…), solo las declaradas en app.json. */
  variables: Record<string, unknown>;
  /** Empresas en las que puede trabajar (FWK_SESION_EMPRESAS) y la actual: para cambiar de empresa sin volver a entrar. */
  empresas?: { id: string; nombre: string }[];
  empresa?: string;
  /** Carpeta de la app en la que se entró: una sesión no vale en otra app (el editor cambia de app en la vista previa). */
  app?: string;
  creada: number;
  ultimoUso: number;
  ultimaValidacion: number;
}

/** Usuario que ha acertado la contraseña pero aún no ha elegido rol. Caduca en 5 minutos. Nunca va a disco. */
export interface Pendiente {
  id: string;
  usuario: UsuarioSesion;
  /** Ya elegido el rol, falta la empresa. */
  rol?: string;
  empresas?: { id: string; nombre: string }[];
  creada: number;
}

/** Dónde se guardan las sesiones entre reinicios. */
export interface PersistenciaSesiones {
  cargar(): Omit<Sesion, "id">[];
  guardar(sesiones: Omit<Sesion, "id">[]): void;
}

export interface OpcionesAlmacen {
  persistencia?: PersistenciaSesiones | null;
  /** Caducidad absoluta: ni con uso continuo dura más. */
  maximaHoras?: number;
}

const MINUTO = 60_000;
export const huellaDe = (id: string) => createHash("sha256").update(id).digest("hex");

export class AlmacenSesiones {
  private sesiones = new Map<string, Sesion>();
  private pendientes = new Map<string, Pendiente>();
  private readonly persistencia: PersistenciaSesiones | null;
  private readonly maximaHoras: number;
  private sucio = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly ahora: () => number = Date.now,
    op: OpcionesAlmacen = {},
  ) {
    this.persistencia = op.persistencia ?? null;
    this.maximaHoras = op.maximaHoras ?? 24;
    if (this.persistencia) {
      try {
        for (const s of this.persistencia.cargar()) this.sesiones.set(s.huella, { ...s, id: "" });
      } catch (e) {
        console.warn(`[vframe] sesiones: no se han podido recuperar (${e instanceof Error ? e.message : String(e)}); se empieza sin ninguna`);
      }
    }
  }

  static nuevoId(): string {
    return randomBytes(32).toString("base64url");
  }

  crear(usuario: Sesion["usuario"], variables: Record<string, unknown>, app?: string, empresas?: { lista: { id: string; nombre: string }[]; actual?: string }): Sesion {
    const t = this.ahora();
    const id = AlmacenSesiones.nuevoId();
    const s: Sesion = {
      id,
      huella: huellaDe(id),
      usuario,
      variables,
      ...(empresas ? { empresas: empresas.lista, ...(empresas.actual !== undefined ? { empresa: empresas.actual } : {}) } : {}),
      ...(app ? { app } : {}),
      creada: t,
      ultimoUso: t,
      ultimaValidacion: t,
    };
    this.sesiones.set(s.huella, s);
    this.cambio(true);
    return s;
  }

  private caducada(s: Sesion, caducidadHoras: number, t: number): boolean {
    return t - s.ultimoUso > caducidadHoras * 60 * MINUTO || t - s.creada > this.maximaHoras * 60 * MINUTO;
  }

  /** Devuelve la sesión si existe y no ha caducado (por falta de uso o por edad); la marca como usada. */
  obtener(id: string | undefined, caducidadHoras: number): Sesion | null {
    if (!id) return null;
    const h = huellaDe(id);
    const s = this.sesiones.get(h);
    if (!s) return null;
    const t = this.ahora();
    if (this.caducada(s, caducidadHoras, t)) {
      this.sesiones.delete(h);
      this.cambio(true);
      return null;
    }
    s.ultimoUso = t;
    this.cambio(false);
    return s;
  }

  necesitaValidacion(s: Sesion, cadaMinutos: number): boolean {
    return this.ahora() - s.ultimaValidacion >= cadaMinutos * MINUTO;
  }

  validada(s: Sesion): void {
    s.ultimaValidacion = this.ahora();
    this.cambio(false);
  }

  /** La sesión ha cambiado (variables de sesión): que se guarde. */
  actualizada(): void {
    this.cambio(true);
  }

  borrar(id: string | undefined): void {
    if (id && this.sesiones.delete(huellaDe(id))) this.cambio(true);
  }

  borrarSesion(s: Sesion): void {
    if (this.sesiones.delete(s.huella)) this.cambio(true);
  }

  /** Cierra todas las sesiones de un usuario en una app (todos sus dispositivos). Devuelve cuántas. */
  borrarDeUsuario(usuarioId: string, app?: string): number {
    let n = 0;
    for (const [h, s] of this.sesiones)
      if (s.usuario.id === usuarioId && (!app || s.app === app)) {
        this.sesiones.delete(h);
        n++;
      }
    if (n) this.cambio(true);
    return n;
  }

  crearPendiente(usuario: UsuarioSesion, extra: { rol?: string; empresas?: { id: string; nombre: string }[] } = {}): Pendiente {
    const p: Pendiente = { id: AlmacenSesiones.nuevoId(), usuario, ...extra, creada: this.ahora() };
    this.pendientes.set(p.id, p);
    return p;
  }

  /** Recoge (y elimina) un pendiente: solo se puede usar una vez. */
  tomarPendiente(id: string | undefined): Pendiente | null {
    if (!id) return null;
    const p = this.pendientes.get(id);
    this.pendientes.delete(id);
    if (!p || this.ahora() - p.creada > 5 * MINUTO) return null;
    return p;
  }

  /** Limpia lo caducado (se llama de vez en cuando). */
  limpiar(caducidadHoras: number): void {
    const t = this.ahora();
    let n = 0;
    for (const [h, s] of this.sesiones)
      if (this.caducada(s, caducidadHoras, t)) {
        this.sesiones.delete(h);
        n++;
      }
    for (const [id, p] of this.pendientes) if (t - p.creada > 5 * MINUTO) this.pendientes.delete(id);
    if (n) this.cambio(true);
  }

  /** Escribe ya lo pendiente (al parar el proceso). */
  guardarYa(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
    if (!this.persistencia || !this.sucio) return;
    this.sucio = false;
    try {
      this.persistencia.guardar([...this.sesiones.values()].map(({ id: _id, ...resto }) => resto));
    } catch (e) {
      console.error(`[vframe] sesiones: no se han podido guardar (${e instanceof Error ? e.message : String(e)})`);
    }
  }

  /**
   * Entrar, salir y caducar se guardan en un segundo; el último uso (cada petición) solo marca y va con el
   * siguiente guardado, o como mucho al minuto: no se escribe en disco en cada clic.
   */
  private cambio(importante: boolean): void {
    if (!this.persistencia) return;
    this.sucio = true;
    if (this.temporizador && !importante) return;
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.guardarYa(), importante ? 1000 : 60_000);
    this.temporizador.unref?.();
  }
}

/**
 * Fichero cifrado con AES-256-GCM (autenticado: un fichero manipulado no se carga). Se escribe entero en un
 * temporal y se renombra (nunca queda a medias), con permisos solo para el usuario del agente.
 */
export class PersistenciaCifrada implements PersistenciaSesiones {
  constructor(
    private readonly fichero: string,
    private readonly clave: Buffer,
  ) {
    if (clave.length !== 32) throw new Error("La clave de las sesiones tiene que tener 32 bytes");
  }

  cargar(): Omit<Sesion, "id">[] {
    if (!existsSync(this.fichero)) return [];
    const f = JSON.parse(readFileSync(this.fichero, "utf8")) as { v: number; iv: string; tag: string; datos: string };
    if (f.v !== 1) throw new Error(`formato ${f.v} desconocido`);
    const d = createDecipheriv("aes-256-gcm", this.clave, Buffer.from(f.iv, "base64"));
    d.setAuthTag(Buffer.from(f.tag, "base64"));
    const texto = Buffer.concat([d.update(Buffer.from(f.datos, "base64")), d.final()]).toString("utf8");
    return JSON.parse(texto) as Omit<Sesion, "id">[];
  }

  guardar(sesiones: Omit<Sesion, "id">[]): void {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.clave, iv);
    const datos = Buffer.concat([c.update(JSON.stringify(sesiones), "utf8"), c.final()]);
    const contenido = JSON.stringify({ v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), datos: datos.toString("base64") });
    mkdirSync(dirname(this.fichero), { recursive: true, mode: 0o700 });
    const tmp = `${this.fichero}.${process.pid}.tmp`;
    writeFileSync(tmp, contenido, { mode: 0o600 });
    renameSync(tmp, this.fichero);
  }
}

/**
 * Clave de las sesiones: VFRAME_CLAVE_SESIONES (32 bytes en base64) o, si no, una aleatoria guardada junto a las
 * sesiones (permisos 0600) la primera vez.
 */
export function claveSesiones(dir: string, env: string | undefined = process.env.VFRAME_CLAVE_SESIONES): Buffer {
  if (env) {
    const b = Buffer.from(env, "base64");
    if (b.length !== 32) throw new Error("VFRAME_CLAVE_SESIONES tiene que ser 32 bytes en base64 (openssl rand -base64 32)");
    return b;
  }
  const f = join(dir, "clave");
  if (existsSync(f)) return Buffer.from(readFileSync(f, "utf8").trim(), "base64");
  const k = randomBytes(32);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(f, k.toString("base64"), { mode: 0o600 });
  return k;
}
