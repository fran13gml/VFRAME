/**
 * Pruebas de punta a punta (pruebas/e2e): simulador de Velneo + runtime + editor, en puertos propios.
 *   npm run e2e                 → todas
 *   npm run e2e -- pasos        → las que coincidan
 * La app de pruebas (pruebas/app-e2e) se copia a una carpeta temporal en cada ejecución.
 */
import { defineConfig, devices } from "@playwright/test";
// @ts-expect-error módulo .mjs sin tipos
import { CARPETA_APPS, CARPETA_PREFERENCIAS, CARPETA_AUDITORIA, CARPETA_PUBLICADAS, CLAVE_SIMULADOR, FIRMA_PUBLICA, PUERTO_EDITOR, PUERTO_PRODUCCION, PUERTO_RUNTIME, PUERTO_IMPRESOR, PUERTO_SIMULADOR, TOKEN_PUBLICAR, URL_IMPRESOR, URL_EDITOR, URL_PRODUCCION, URL_RUNTIME, URL_SIMULADOR } from "./pruebas/e2e/rutas.mjs";

const ci = !!process.env.CI;
const reutilizar = !ci && process.env.VFRAME_E2E_REUTILIZAR === "1";

export default defineConfig({
  testDir: "pruebas/e2e",
  // Un solo trabajador: comparten simulador, preferencias y app.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: ci ? 1 : 0,
  reporter: ci ? [["github"], ["html", { open: "never", outputFolder: "playwright-report" }]] : [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1400, height: 950 },
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: `node pruebas/e2e/preparar.mjs && node pruebas/simulador/simulador.mjs`,
      url: `${URL_SIMULADOR}/__simulador/escrituras`,
      env: { VELNEO_SIM_PUERTO: String(PUERTO_SIMULADOR), VELNEO_SIM_CLAVE: CLAVE_SIMULADOR, VELNEO_SIM_SILENCIO: "1" },
      reuseExistingServer: reutilizar,
      timeout: 30_000,
    },
    {
      // Impresor de pruebas: Gotenberg de mentira con el Chromium de Playwright (solo deja abrir el runtime).
      command: `node pruebas/impresor/impresor-falso.mjs`,
      url: `${URL_IMPRESOR}/health`,
      env: { IMPRESOR_PUERTO: String(PUERTO_IMPRESOR), IMPRESOR_PERMITIDO: `^http://127\\.0\\.0\\.1:${PUERTO_RUNTIME}/`, IMPRESOR_SILENCIO: "1" },
      reuseExistingServer: reutilizar,
      timeout: 30_000,
    },
    {
      command: `npx next dev -H 127.0.0.1 -p ${PUERTO_RUNTIME}`,
      cwd: "packages/runtime",
      url: `${URL_RUNTIME}/api/salud`,
      env: {
        VFRAME_APPS: CARPETA_APPS,
        VFRAME_PREFERENCIAS: CARPETA_PREFERENCIAS,
        VFRAME_AUDITORIA: CARPETA_AUDITORIA,
        VFRAME_EDITOR_ORIGIN: URL_EDITOR,
        VELNEO_URL: `${URL_SIMULADOR}/fwk_api/`,
        VELNEO_KEY: CLAVE_SIMULADOR,
        VFRAME_DIST_DIR: ".next-e2e",
        // Plazos cortos para que las pruebas de Velneo lento o caído no tarden.
        VFRAME_PLAZO_PAGINA_MS: "3000",
        VFRAME_CORTACIRCUITOS_ESPERA_MS: "1500",
        VFRAME_IMPRESOR: URL_IMPRESOR,
        VFRAME_URL_IMPRESION: URL_RUNTIME,
        // El cartero de los correos, también en desarrollo y con vueltas de un segundo.
        VFRAME_CARTERO: "1",
        VFRAME_CARTERO_CADA: "1",
      },
      reuseExistingServer: reutilizar,
      timeout: 180_000,
      stdout: "ignore",
    },
    {
      command: `npx next dev -H 127.0.0.1 -p ${PUERTO_EDITOR}`,
      cwd: "packages/editor",
      url: URL_EDITOR,
      env: { VFRAME_APPS: CARPETA_APPS, VFRAME_RUNTIME_URL: URL_RUNTIME, VFRAME_DIST_DIR: ".next-e2e", VFRAME_IA: "simulado", VFRAME_AUTOR: "pruebas" },
      reuseExistingServer: reutilizar,
      timeout: 180_000,
      stdout: "ignore",
    },
    {
      // Producción (PUBLICAR-Y-DESPLEGAR.md): sirve solo lo publicado desde el editor.
      command: `npx next dev -H 127.0.0.1 -p ${PUERTO_PRODUCCION}`,
      cwd: "packages/runtime",
      url: `${URL_PRODUCCION}/api/vf-publicacion`,
      env: {
        VFRAME_PUBLICADAS: CARPETA_PUBLICADAS,
        VFRAME_TOKEN_PUBLICAR: TOKEN_PUBLICAR,
        VFRAME_CLAVE_PUBLICA: FIRMA_PUBLICA,
        VFRAME_PREFERENCIAS: `${CARPETA_PREFERENCIAS}-produccion`,
        VFRAME_AUDITORIA: `${CARPETA_AUDITORIA}-produccion`,
        VFRAME_DIST_DIR: ".next-e2e-produccion",
      },
      reuseExistingServer: reutilizar,
      timeout: 180_000,
      stdout: "ignore",
    },
  ],
});
