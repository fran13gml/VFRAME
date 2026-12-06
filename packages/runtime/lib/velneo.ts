/**
 * Acceso a Velneo desde el servidor (BFF). Las credenciales nunca salen de aquí.
 *
 * v0 SIN LOGIN: se usa siempre el PRIMER rol de app.json. Deuda técnica consciente: el login
 * (usuario → rol → credencial) está pendiente de decisión (MODELO-APLICACION §10).
 */
import "server-only";
import { crearCliente, type ClienteVelneo, type TablaEsquema } from "@velneo-builder/conector";
import type { AppEnEjecucion } from "./app";

const clientes = new Map<string, ClienteVelneo>();

export function rolActual(app: AppEnEjecucion) {
  return app.app.roles[0]!;
}

export function clienteVelneo(app: AppEnEjecucion): ClienteVelneo {
  const rol = rolActual(app);
  const url = process.env.VELNEO_URL;
  const credencial = process.env[rol.apiKeyEnv];
  if (!url) throw new Error("Falta VELNEO_URL (en el .env de la app o en el entorno)");
  if (!credencial) throw new Error(`Falta la variable ${rol.apiKeyEnv} con la clave del rol "${rol.id}"`);
  const clave = `${url}|${rol.apiKeyEnv}`;
  let c = clientes.get(clave);
  if (!c) {
    c = crearCliente({
      url,
      credencial,
      alPeticion: process.env.NODE_ENV === "production" ? undefined : (t) => console.log(`[velneo] ${t.metodo} ${t.ruta} → ${t.status} (${t.ms} ms)`),
    } as Parameters<typeof crearCliente>[0]);
    clientes.set(clave, c);
  }
  return c;
}

export function tablaEsquema(app: AppEnEjecucion, tabla: string): TablaEsquema | undefined {
  return app.esquema?.tablas.find((t) => t.id === tabla);
}

/**
 * Campo con el que identificar registros de forma durable.
 * v0: si la tabla tiene índice ID y campo ID, se usa ID (convención vERP). Sin inspector no conocemos
 * las partes de los índices; el resto de casos usa _dir (válido solo en la sesión). [VALIDAR] con el inspector.
 */
export function campoClave(t: TablaEsquema | undefined): string | null {
  if (t?.tieneIndiceId && t.campos.some((c) => c.id === "ID")) return "ID";
  return null;
}
