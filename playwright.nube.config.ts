/**
 * Pruebas de punta a punta EN LA NUBE (pruebas/e2e-nube): el editor con PostgreSQL, cuentas, sesiones y permisos.
 *   VFRAME_PRUEBAS_PG=postgres://postgres:clave@localhost:5432/postgres npm run e2e:nube
 * Sin VFRAME_PRUEBAS_PG no hay nada que probar (lo dice y sale).
 */
import { defineConfig, devices } from "@playwright/test";
// @ts-expect-error módulo .mjs sin tipos
import { CLAVE_MAESTRA, PUERTO, URL_BD_EDITOR, URL_DUENO, URL_EDITOR } from "./pruebas/e2e-nube/rutas.mjs";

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
  webServer: {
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
      VFRAME_RUNTIME_URL: "http://127.0.0.1:9",
      VFRAME_DIST_DIR: ".next-e2e-nube",
      VFRAME_IA: "simulado",
    },
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "ignore",
  },
});
