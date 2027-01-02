import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CLAVE_VELNEO, CORREOS, EDITOR, RUNTIME, SIMULADOR, expect, reiniciarVelneo, test } from "./apoyo";

/** Correos de las apps (COMUNICACIONES-APPS.md): bandeja de salida en Velneo, cartero del servidor y su .env. */
const api = (ruta: string, o: RequestInit = {}) => fetch(`${SIMULADOR}/fwk_api/${ruta}`, { ...o, headers: { authorization: `Bearer ${CLAVE_VELNEO}`, "content-type": "application/json", ...(o.headers ?? {}) } });
const cola = async () => ((await (await api("data/tables/FWK_CORREO_COLA/records?limit=50")).json()) as { records: Record<string, unknown>[] }).records;
const emls = () => (existsSync(CORREOS) ? readdirSync(CORREOS).filter((f) => f.endsWith(".eml")) : []);
const eml = (referencia: string) => {
  const f = emls().find((x) => x.includes(referencia));
  return f ? readFileSync(join(CORREOS, f), "utf8") : null;
};

test.describe("correos de la app", () => {
  // La vista previa del correo va en un marco sin scripts: Playwright, al mirar dentro, lo intenta y Chromium lo avisa.
  test.use({ ignorarErrores: [/Blocked script execution in 'about:srcdoc'/] });
  // El simulador reinicia sus ID: cada prueba empieza sin correos de las anteriores.
  test.beforeEach(() => rmSync(CORREOS, { recursive: true, force: true }));
  test("Velneo pone un correo con FWK_CORREO y el cartero lo envía por el servidor de la app", async () => {
    await reiniciarVelneo();
    // Lo que haría un trigger de Velneo: FWK_CORREO con la plantilla, el destinatario y los datos.
    const r = await api("data/processes/FWK_CORREO", { method: "POST", body: JSON.stringify({ arguments: { APP: "ejemplo-articulos", PLANTILLA: "aviso", PARA: "almacen@ejemplo.es", DATOS: '{"texto":"Stock bajo"}' } }) });
    const id = ((await r.json()) as { variables: { ID: string } }).variables.ID;
    await expect.poll(async () => (await cola()).find((f) => String(f.ID) === id)?.ESTADO, { timeout: 20_000 }).toBe("ENVIADO");
    const m = eml(`ejemplo-articulos-${id}`)!;
    for (const x of ["Subject: Aviso: Stock bajo", "To: almacen@ejemplo.es", 'From: Tienda de pruebas <tienda@ejemplo.es>']) expect(m).toContain(x);
    // Direcciones mal escritas: ERROR sin reintentos, con el motivo en la fila (no sale de casa del cliente).
    const mal = await api("data/processes/FWK_CORREO", { method: "POST", body: JSON.stringify({ arguments: { APP: "ejemplo-articulos", PLANTILLA: "aviso", PARA: "esto-no-es-un-correo" } }) });
    const idMal = ((await mal.json()) as { variables: { ID: string } }).variables.ID;
    await expect.poll(async () => (await cola()).find((f) => String(f.ID) === idMal)?.ESTADO, { timeout: 20_000 }).toBe("ERROR");
    expect((await cola()).find((f) => String(f.ID) === idMal)).toMatchObject({ INTENTOS: 1, ERROR: expect.stringMatching(/no es una dirección/) });
  });

  test("«Enviar correo» desde la web: fila WEB con el registro, la plantilla rellena y el informe en PDF", async ({ page }) => {
    await reiniciarVelneo();
    await page.goto(`${RUNTIME}/datos-prueba`);
    await page.getByRole("button", { name: "Enviar ficha por correo" }).click();
    await expect(page.getByText(/Correo en la bandeja: \d+/)).toBeVisible();
    const fila = (await cola()).at(-1)!;
    expect(fila).toMatchObject({ ORIGEN: "WEB", PLANTILLA: "ficha", TABLA: "ART_M", CLAVE: "1", PARA: "cliente@ejemplo.es", DATOS: '{"quien":"Ana"}' });
    await expect.poll(async () => (await cola()).find((f) => f.ID === fila.ID)?.ESTADO, { timeout: 30_000 }).toBe("ENVIADO");
    const m = eml(`ejemplo-articulos-${fila.ID}`)!;
    expect(m).toContain("Subject: =?UTF-8?Q?Art=C3=ADculo_1");
    expect(m).toContain('filename="Ficha 1.pdf"');
    expect(m).toContain("Content-Type: application/pdf");
  });

  test("editor: plantilla nueva con vista previa de muestra, problemas y el paso de «Preparar Velneo»", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Correos/ }).click();
    const vista = page.getByRole("region", { name: "Correos" });
    // La del ejemplo (abierta al entrar), con su vista previa: datos inventados del esquema, nunca de Velneo.
    const previa = vista.getByRole("region", { name: "Vista previa de ficha" });
    await expect(previa).toContainText("Asunto: Artículo 1234: Nombre de ejemplo");
    await expect(previa).toContainText("Ficha 1234.pdf");
    await expect(previa.frameLocator("iframe").locator("strong")).toHaveText("Nombre de ejemplo");
    // Una nueva, con un campo que no existe: el validador lo dice.
    await vista.getByLabel("Nombre de la plantilla nueva").fill("Pedido recibido");
    await vista.getByRole("button", { name: "Plantilla nueva" }).click();
    const nueva = vista.locator("details[data-plantilla='pedidoRecibido']");
    await nueva.getByLabel("Tabla del registro").selectOption("ART_M");
    await nueva.getByLabel("Asunto").fill("Pedido {{ #NOEXISTE }}");
    await nueva.getByLabel("Asunto").blur();
    await expect(vista.getByRole("list", { name: "Problemas de los correos" })).toContainText("ART_M.NOEXISTE no existe");
  });
});
