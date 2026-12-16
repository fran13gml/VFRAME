/**
 * Prepara una ejecución de las pruebas de punta a punta: copia la app de pruebas a una carpeta temporal limpia
 * (las pruebas y el editor pueden modificarla) y la deja como app activa. Lo llama playwright.config antes de
 * arrancar el simulador, el runtime y el editor.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CARPETA_APPS, CARPETA_PREFERENCIAS, CLAVE_SIMULADOR, URL_SIMULADOR } from "./rutas.mjs";

const origen = fileURLToPath(new URL("../app-e2e/", import.meta.url));
rmSync(CARPETA_APPS, { recursive: true, force: true });
rmSync(CARPETA_PREFERENCIAS, { recursive: true, force: true });
mkdirSync(CARPETA_APPS, { recursive: true });
mkdirSync(CARPETA_PREFERENCIAS, { recursive: true });
cpSync(origen, `${CARPETA_APPS}/art`, { recursive: true });
writeFileSync(`${CARPETA_APPS}/.vframe-activa`, "art");
// La conexión de desarrollo de la app, como la tendría un desarrollador (la usa «Probar conexión» del editor).
writeFileSync(`${CARPETA_APPS}/art/.env`, `VELNEO_URL=${URL_SIMULADOR}/fwk_api\nVELNEO_KEY=${CLAVE_SIMULADOR}\n`);
process.stderr.write(`App de pruebas en ${CARPETA_APPS}/art\n`);
