/**
 * Apoyo común de las pruebas de punta a punta:
 *   · antes de cada prueba, el simulador vuelve a sus datos de partida y se borran las preferencias de usuario
 *     (columnas, vistas, acordeones…): cada prueba empieza igual, se ejecute sola o con las demás;
 *   · cada página recoge los errores de consola y de JavaScript, y la prueba falla si hay alguno inesperado;
 *   · `escrituras()` devuelve lo que la app ha grabado en Velneo (el simulador lo registra).
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
// @ts-expect-error módulo .mjs sin tipos
import { CARPETA_AUDITORIA, CARPETA_CORREOS, CARPETA_PREFERENCIAS, CLAVE_SIMULADOR, URL_EDITOR, URL_IMPRESOR, URL_RUNTIME, URL_SIMULADOR } from "./rutas.mjs";

export { expect };
export const RUNTIME = URL_RUNTIME as string;
export const EDITOR = URL_EDITOR as string;
/** Impresor de pruebas (pruebas/impresor/impresor-falso.mjs). */
export const IMPRESOR = URL_IMPRESOR as string;
/** Carpeta del registro de auditoría del runtime de pruebas. */
export const AUDITORIA = CARPETA_AUDITORIA as string;
/** Donde el cartero de la app de pruebas deja los correos (.eml). */
export const CORREOS = CARPETA_CORREOS as string;
export const SIMULADOR = URL_SIMULADOR as string;
export const CLAVE_VELNEO = CLAVE_SIMULADOR as string;

/** Mensajes de consola que no son fallos (recursos que faltan a propósito, avisos de desarrollo de Next). */
const IGNORAR = [/Failed to load resource/, /WebSocket/, /favicon/, /hydrat/i, /Download the React DevTools/];

export interface Escritura {
  metodo: "POST" | "PATCH" | "DELETE";
  ruta: string;
  cuerpo: { fields?: Record<string, unknown> } & Record<string, unknown>;
}

export async function escrituras(): Promise<Escritura[]> {
  return (await (await fetch(`${URL_SIMULADOR}/__simulador/escrituras`)).json()) as Escritura[];
}
/** «Otra persona» cambia un registro directamente en Velneo (para probar la concurrencia). */
export async function cambiarEnVelneo(dir: number, campos: Record<string, unknown>): Promise<void> {
  const r = await fetch(`${URL_SIMULADOR}/fwk_api/data/tables/ART_M/records/${dir}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${CLAVE_SIMULADOR}`, "content-type": "application/json" },
    body: JSON.stringify({ fields: campos }),
  });
  if (!r.ok) throw new Error(`El simulador no aceptó el cambio: ${r.status}`);
}

/** «Otra persona» elimina un registro directamente en Velneo. */
export async function eliminarEnVelneo(dir: number): Promise<void> {
  const r = await fetch(`${URL_SIMULADOR}/fwk_api/data/tables/ART_M/records/${dir}`, { method: "DELETE", headers: { authorization: `Bearer ${CLAVE_SIMULADOR}` } });
  if (!r.ok) throw new Error(`El simulador no aceptó la baja: ${r.status}`);
}

/** Velneo lento o caído hasta el siguiente reinicio del simulador (ver simulador.mjs › /__simulador/fallos). */
export async function fallarVelneo(f: { retrasoMs?: number; estado?: number; cuerpoVacio?: boolean; ruta?: string }): Promise<void> {
  await fetch(`${URL_SIMULADOR}/__simulador/fallos`, { method: "POST", body: JSON.stringify(f) });
}

/** Velneo vuelve a la normalidad (datos de partida, sin fallos). */
export async function reiniciarVelneo(): Promise<void> {
  await fetch(`${URL_SIMULADOR}/__simulador/reiniciar`, { method: "POST" });
}

export async function peticionesVelneo(): Promise<{ metodo: string; ruta: string }[]> {
  // Sin las vueltas del cartero de los correos (lee la bandeja cada segundo en las pruebas): no son de la página.
  return ((await (await fetch(`${URL_SIMULADOR}/__simulador/peticiones`)).json()) as { metodo: string; ruta: string }[]).filter((p) => !p.ruta.includes("/FWK_CORREO_COLA/"));
}

export const test = base.extend<{ errores: string[]; ignorarErrores: RegExp[]; limpio: void }>({
  ignorarErrores: [[], { option: true }],
  // Automático en todas las pruebas (un test.beforeEach en un módulo compartido solo se registraría en el primer fichero).
  limpio: [
    async ({}, usar) => {
      await fetch(`${URL_SIMULADOR}/__simulador/reiniciar`, { method: "POST" });
      // El runtime puede estar escribiendo una preferencia justo ahora (ENOTEMPTY al borrar): se aparta la carpeta con
      // un nombre nuevo (atómico) y se borra después; si algo se resiste, se queda en /tmp y no estorba.
      try {
        renameSync(CARPETA_PREFERENCIAS, `${CARPETA_PREFERENCIAS}-vieja-${randomUUID()}`);
      } catch {
        /* no existía */
      }
      for (const n of readdirSync(dirname(CARPETA_PREFERENCIAS)).filter((x) => x.startsWith(`${basename(CARPETA_PREFERENCIAS)}-vieja-`)))
        try {
          rmSync(join(dirname(CARPETA_PREFERENCIAS), n), { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
        } catch {
          /* se intentará en la siguiente prueba */
        }
      mkdirSync(CARPETA_PREFERENCIAS, { recursive: true });
      await usar();
    },
    { auto: true },
  ],
  // Automático: toda prueba falla si la página da errores de consola o de JavaScript.
  errores: [async ({ page, ignorarErrores }, usar) => {
    const errores: string[] = [];
    const vigilar = (p: Page) => {
      p.on("pageerror", (e) => errores.push(`pageerror: ${e.message}`));
      p.on("console", (m) => {
        if (m.type() !== "error") return;
        const t = m.text();
        if ([...IGNORAR, ...ignorarErrores].some((r) => r.test(t))) return;
        errores.push(`console: ${t.slice(0, 300)}`);
      });
    };
    vigilar(page);
    page.context().on("page", vigilar);
    await usar(errores);
    expect(errores, "errores de consola o de JavaScript").toEqual([]);
  }, { auto: true }],
});

/** Texto de la URL actual, decodificado (para comprobar parámetros). */
export const consulta = (p: Page) => decodeURIComponent(new URL(p.url()).search);

/** Las opciones de la lista (vistas, columnas, exportar) van en «⋯» (U4). */
export async function abrirMasLista(p: import("@playwright/test").Page): Promise<void> {
  const b = p.locator(".lista-mas-boton").first();
  await b.waitFor();
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
}
