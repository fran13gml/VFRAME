/**
 * Prepara una ejecución de las pruebas de punta a punta: copia la app de pruebas a una carpeta temporal limpia
 * (las pruebas y el editor pueden modificarla) y la deja como app activa. Lo llama playwright.config antes de
 * arrancar el simulador, el runtime y el editor.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CARPETA_APPS, CARPETA_CORREOS, CARPETA_PREFERENCIAS, CARPETA_PUBLICADAS, CLAVE_SIMULADOR, FIRMA_PRIVADA_PEM, URL_SIMULADOR } from "./rutas.mjs";

const origen = fileURLToPath(new URL("../app-e2e/", import.meta.url));
rmSync(CARPETA_APPS, { recursive: true, force: true });
rmSync(CARPETA_PREFERENCIAS, { recursive: true, force: true });
mkdirSync(CARPETA_APPS, { recursive: true });
mkdirSync(CARPETA_PREFERENCIAS, { recursive: true });
cpSync(origen, `${CARPETA_APPS}/art`, { recursive: true });
writeFileSync(`${CARPETA_APPS}/.vframe-activa`, "art");
// La conexión de desarrollo de la app, como la tendría un desarrollador (la usa «Probar conexión» del editor).
// Y su servidor de correo: en las pruebas, «fichero» (cada correo, un .eml en CARPETA_CORREOS).
rmSync(CARPETA_CORREOS, { recursive: true, force: true });
writeFileSync(`${CARPETA_APPS}/art/.env`, `VELNEO_URL=${URL_SIMULADOR}/fwk_api\nVELNEO_KEY=${CLAVE_SIMULADOR}\nCORREO_MODO=fichero\nCORREO_CARPETA=${CARPETA_CORREOS}\nCORREO_DE=tienda@ejemplo.es\n`);
// Clave de firma del espacio de trabajo (la que exige el runtime de producción de las pruebas).
mkdirSync(`${CARPETA_APPS}/.vframe-firma`, { recursive: true });
writeFileSync(`${CARPETA_APPS}/.vframe-firma/privada.pem`, FIRMA_PRIVADA_PEM, { mode: 0o600 });
// Servidor de producción vacío, con su propio .env (las claves de producción solo viven aquí).
rmSync(CARPETA_PUBLICADAS, { recursive: true, force: true });
mkdirSync(CARPETA_PUBLICADAS, { recursive: true });
writeFileSync(`${CARPETA_PUBLICADAS}/.env`, `VELNEO_URL=${URL_SIMULADOR}/fwk_api/\nVELNEO_KEY=${CLAVE_SIMULADOR}\n`);
process.stderr.write(`App de pruebas en ${CARPETA_APPS}/art\n`);
