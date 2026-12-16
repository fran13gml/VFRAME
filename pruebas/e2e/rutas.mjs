/** Carpetas y puertos de las pruebas de punta a punta (distintos de los de desarrollo para no chocar). */
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.VFRAME_E2E_DIR ?? join(tmpdir(), "vframe-e2e");
export const CARPETA_APPS = join(BASE, "apps");
export const CARPETA_PREFERENCIAS = join(BASE, "preferencias");
export const CARPETA_AUDITORIA = join(BASE, "auditoria");
export const PUERTO_SIMULADOR = Number(process.env.VFRAME_E2E_SIM ?? 8799);
export const PUERTO_RUNTIME = Number(process.env.VFRAME_E2E_RUNTIME ?? 3901);
export const PUERTO_EDITOR = Number(process.env.VFRAME_E2E_EDITOR ?? 3902);
export const CLAVE_SIMULADOR = "clave-de-pruebas";
export const URL_SIMULADOR = `http://127.0.0.1:${PUERTO_SIMULADOR}`;
export const URL_RUNTIME = `http://127.0.0.1:${PUERTO_RUNTIME}`;
export const URL_EDITOR = `http://127.0.0.1:${PUERTO_EDITOR}`;
