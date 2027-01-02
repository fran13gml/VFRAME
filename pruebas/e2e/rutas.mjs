/** Carpetas y puertos de las pruebas de punta a punta (distintos de los de desarrollo para no chocar). */
import { createPrivateKey, createPublicKey } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.VFRAME_E2E_DIR ?? join(tmpdir(), "vframe-e2e");
export const CARPETA_APPS = join(BASE, "apps");
export const CARPETA_PREFERENCIAS = join(BASE, "preferencias");
export const CARPETA_AUDITORIA = join(BASE, "auditoria");
/** Correos de la app de pruebas: el cartero los deja aquí como .eml (CORREO_MODO=fichero), no los envía. */
export const CARPETA_CORREOS = join(BASE, "correos");
export const PUERTO_SIMULADOR = Number(process.env.VFRAME_E2E_SIM ?? 8799);
export const PUERTO_RUNTIME = Number(process.env.VFRAME_E2E_RUNTIME ?? 3901);
export const PUERTO_EDITOR = Number(process.env.VFRAME_E2E_EDITOR ?? 3902);
export const CLAVE_SIMULADOR = "clave-de-pruebas";
export const URL_SIMULADOR = `http://127.0.0.1:${PUERTO_SIMULADOR}`;
/** Impresor de pruebas (Gotenberg de mentira con el Chromium de Playwright). */
export const PUERTO_IMPRESOR = Number(process.env.VFRAME_E2E_IMPRESOR ?? 8798);
export const URL_IMPRESOR = `http://127.0.0.1:${PUERTO_IMPRESOR}`;
export const URL_RUNTIME = `http://127.0.0.1:${PUERTO_RUNTIME}`;
export const URL_EDITOR = `http://127.0.0.1:${PUERTO_EDITOR}`;

// Producción (PUBLICAR-Y-DESPLEGAR.md): un runtime en modo publicadas al que publica el editor.
export const PUERTO_PRODUCCION = Number(process.env.VFRAME_E2E_PRODUCCION ?? 3903);
export const URL_PRODUCCION = `http://127.0.0.1:${PUERTO_PRODUCCION}`;
export const CARPETA_PUBLICADAS = join(BASE, "produccion");
export const TOKEN_PUBLICAR = "token-de-publicar-pruebas";
// Clave de firma FIJA de las pruebas (semilla Ed25519 de 32 bytes): el editor firma con ella y producción la exige.
const SEMILLA = Buffer.alloc(32, 7);
const privada = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), SEMILLA]), format: "der", type: "pkcs8" });
export const FIRMA_PRIVADA_PEM = privada.export({ type: "pkcs8", format: "pem" }).toString();
export const FIRMA_PUBLICA = createPublicKey(privada).export({ type: "spki", format: "der" }).toString("base64");
