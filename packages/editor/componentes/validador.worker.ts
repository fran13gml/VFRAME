/// <reference lib="webworker" />
/**
 * Validador en segundo plano (AUDITORIA-PROPUESTAS §10): con apps grandes, validar en cada cambio bloqueaba la
 * pantalla (≈120 ms con 220 páginas en un servidor; más en un portátil). Aquí no bloquea nada.
 */
import { crearValidador, type PeticionValidar } from "../lib/validar";

const validar = crearValidador();
self.onmessage = (e: MessageEvent<PeticionValidar>) => {
  try {
    self.postMessage(validar(e.data));
  } catch (err) {
    self.postMessage({ version: e.data.version, error: err instanceof Error ? err.message : String(err) });
  }
};
