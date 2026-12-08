/**
 * Almacén de sesiones del agente (en memoria del servidor). El navegador solo guarda un identificador
 * aleatorio en una cookie httpOnly: ni el rol, ni el usuario, ni las variables de sesión salen de aquí.
 *
 * Deuda técnica: en memoria → un reinicio del agente obliga a entrar de nuevo. Cuando el agente tenga
 * versiones publicadas en disco (fase 3), guardar las sesiones también (fichero cifrado o similar).
 */
import { randomBytes } from "node:crypto";

export interface UsuarioSesion {
  id: string;
  nombre: string;
  /** Roles de la app que tiene el usuario. */
  roles: string[];
}

export interface Sesion {
  id: string;
  usuario: UsuarioSesion & { rol: string };
  /** Variables de sesión ($EMPRESA…), solo las declaradas en app.json. */
  variables: Record<string, unknown>;
  /** Carpeta de la app en la que se entró: una sesión no vale en otra app (el editor cambia de app en la vista previa). */
  app?: string;
  creada: number;
  ultimoUso: number;
  ultimaValidacion: number;
}

/** Usuario que ha acertado la contraseña pero aún no ha elegido rol. Caduca en 5 minutos. */
export interface Pendiente {
  id: string;
  usuario: UsuarioSesion;
  creada: number;
}

const MINUTO = 60_000;

export class AlmacenSesiones {
  private sesiones = new Map<string, Sesion>();
  private pendientes = new Map<string, Pendiente>();

  constructor(private readonly ahora: () => number = Date.now) {}

  static nuevoId(): string {
    return randomBytes(32).toString("base64url");
  }

  crear(usuario: Sesion["usuario"], variables: Record<string, unknown>, app?: string): Sesion {
    const t = this.ahora();
    const s: Sesion = { id: AlmacenSesiones.nuevoId(), usuario, variables, ...(app ? { app } : {}), creada: t, ultimoUso: t, ultimaValidacion: t };
    this.sesiones.set(s.id, s);
    return s;
  }

  /** Devuelve la sesión si existe y no ha caducado por falta de uso; la marca como usada. */
  obtener(id: string | undefined, caducidadHoras: number): Sesion | null {
    if (!id) return null;
    const s = this.sesiones.get(id);
    if (!s) return null;
    const t = this.ahora();
    if (t - s.ultimoUso > caducidadHoras * 60 * MINUTO) {
      this.sesiones.delete(id);
      return null;
    }
    s.ultimoUso = t;
    return s;
  }

  necesitaValidacion(s: Sesion, cadaMinutos: number): boolean {
    return this.ahora() - s.ultimaValidacion >= cadaMinutos * MINUTO;
  }

  validada(s: Sesion): void {
    s.ultimaValidacion = this.ahora();
  }

  borrar(id: string | undefined): void {
    if (id) this.sesiones.delete(id);
  }

  crearPendiente(usuario: UsuarioSesion): Pendiente {
    const p: Pendiente = { id: AlmacenSesiones.nuevoId(), usuario, creada: this.ahora() };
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
    for (const [id, s] of this.sesiones) if (t - s.ultimoUso > caducidadHoras * 60 * MINUTO) this.sesiones.delete(id);
    for (const [id, p] of this.pendientes) if (t - p.creada > 5 * MINUTO) this.pendientes.delete(id);
  }
}
