/**
 * Pruebas de punta a punta EN LA NUBE (pruebas/e2e-nube): el editor con PostgreSQL, cuentas, sesiones y permisos.
 *   VFRAME_PRUEBAS_PG=postgres://postgres:clave@localhost:5432/postgres npm run e2e:nube
 * Sin VFRAME_PRUEBAS_PG no hay nada que probar (lo dice y sale).
 */
import { defineConfig, devices } from "@playwright/test";
// @ts-expect-error módulo .mjs sin tipos
import { CARPETA, CARPETA_AGENTE, CLAVE_MAESTRA, CLAVE_SIMULADOR, CORREOS, PUERTO_AGENTE, URL_AGENTE, PUERTO, PUERTO_PRODUCCION, PUERTO_SIMULADOR, PUERTO_VISTA, SECRETO_VISTA, TOKEN_PRODUCCION, URL_PRODUCCION, URL_BD_EDITOR, URL_DUENO, URL_EDITOR, URL_SIMULADOR, URL_VISTA } from "./pruebas/e2e-nube/rutas.mjs";
import { join } from "node:path";

const ci = !!process.env.CI;
if (!URL_DUENO) throw new Error("Las pruebas en la nube necesitan VFRAME_PRUEBAS_PG (un PostgreSQL de pruebas)");

export default defineConfig({
  testDir: "pruebas/e2e-nube",
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: ci ? 1 : 0,
  reporter: ci ? [["github"], ["html", { open: "never", outputFolder: "playwright-report-nube" }]] : [["list"]],
  use: { ...devices["Desktop Chrome"], viewport: { width: 1300, height: 900 }, locale: "es-ES", timezoneId: "Europe/Madrid", trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: [
    {
      command: "node pruebas/simulador/simulador.mjs",
      url: `${URL_SIMULADOR}/__simulador/escrituras`,
      env: { VELNEO_SIM_PUERTO: String(PUERTO_SIMULADOR), VELNEO_SIM_CLAVE: CLAVE_SIMULADOR, VELNEO_SIM_SILENCIO: "1" },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // La vista previa de la nube: sin carpeta de trabajo; cada sesión pide su vista al editor (lib/vista-remota.ts).
      command: `npx next dev -H 127.0.0.1 -p ${PUERTO_VISTA}`,
      cwd: "packages/runtime",
      url: `${URL_VISTA}/api/salud`,
      env: {
        VFRAME_VISTA_REMOTA: URL_EDITOR,
        VFRAME_DISENO_SECRETO: SECRETO_VISTA,
        VFRAME_EDITOR_ORIGIN: URL_EDITOR,
        VFRAME_VISTAS: join(CARPETA, "vistas"),
        VFRAME_PREFERENCIAS: join(CARPETA, "preferencias"),
        VFRAME_AUDITORIA: join(CARPETA, "auditoria"),
        VFRAME_DIST_DIR: ".next-e2e-nube",
      },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
    },
    {
      // Agente (N2): varias apps por subdominio; se empareja en la prueba y pregunta a la nube cada 2 s.
      command: `npx next dev -H 127.0.0.1 -p ${PUERTO_AGENTE}`,
      cwd: "packages/runtime",
      url: `${URL_AGENTE}/api/salud`,
      env: {
        VFRAME_AGENTE: CARPETA_AGENTE,
        VFRAME_NUBE: URL_EDITOR,
        VFRAME_AGENTE_CADA: "2",
        VFRAME_PREFERENCIAS: join(CARPETA, "preferencias-agente"),
        VFRAME_AUDITORIA: join(CARPETA, "auditoria-agente"),
        VFRAME_DIST_DIR: ".next-e2e-nube-agente",
      },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
    },
    {
      // Producción en el mismo servidor (app.DOMINIO): publicar desde el editor de la nube y ver la app servida.
      command: `npx next dev -H 127.0.0.1 -p ${PUERTO_PRODUCCION}`,
      cwd: "packages/runtime",
      url: `${URL_PRODUCCION}/api/vf-publicacion`,
      env: {
        VFRAME_PUBLICADAS: join(CARPETA, "produccion"),
        VFRAME_TOKEN_PUBLICAR: TOKEN_PRODUCCION,
        VFRAME_CLAVE_PUBLICA_FICHERO: join(CARPETA, "clave-publica.txt"),
        VFRAME_PREFERENCIAS: join(CARPETA, "preferencias-produccion"),
        VFRAME_AUDITORIA: join(CARPETA, "auditoria-produccion"),
        VFRAME_DIST_DIR: ".next-e2e-nube-produccion",
      },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
    },
    {
    command: `node ../../pruebas/e2e-nube/preparar.mjs && npx next dev -H 127.0.0.1 -p ${PUERTO}`,
    cwd: "packages/editor",
    url: `${URL_EDITOR}/entrar`,
    env: {
      VFRAME_ALMACEN: "postgres",
      VFRAME_BD_URL: URL_BD_EDITOR,
      VFRAME_CLAVE_MAESTRA: CLAVE_MAESTRA,
      VFRAME_URL_PUBLICA: URL_EDITOR,
      // Las pruebas van por http://127.0.0.1: la cookie no puede llevar Secure (en producción, sí).
      VFRAME_COOKIE_SEGURA: "0",
      VFRAME_SCRYPT_LOGN: "12",
      VFRAME_URL_VISTA: URL_VISTA,
      VFRAME_RUNTIME_INTERNO: URL_VISTA,
      VFRAME_DISENO_SECRETO: SECRETO_VISTA,
      VFRAME_DIST_DIR: ".next-e2e-nube",
      VFRAME_IA: "simulado",
      VFRAME_CORREO: "fichero",
      VFRAME_CORREO_CARPETA: CORREOS,
      VFRAME_CORREO_DE: "Velella <avisos@pruebas.es>",
    },
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "ignore",
    },
  ],
});
