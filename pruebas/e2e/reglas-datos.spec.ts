import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { escrituras, expect, peticionesVelneo, RUNTIME, test } from "./apoyo";
// @ts-expect-error módulo .mjs sin tipos
import { CARPETA_APPS } from "./rutas.mjs";

/**
 * Reglas de datos (app.json › reglasDatos): la app de pruebas no las tiene; aquí se pone una el tiempo de la prueba.
 * Regla: ART_M solo de las familias que no son «SUM» (un registro de los cuatro queda fuera), y toda alta con EMP '777'.
 */
const fichero = join(CARPETA_APPS, "art", "app.json");
let original = "";
test.beforeEach(() => {
  original = readFileSync(fichero, "utf8");
  const app = JSON.parse(original);
  app.reglasDatos = { ART_M: { filtros: [{ campo: "FAM", op: "ne", valor: "'SUM'" }], alta: { EMP: "'777'" }, descripcion: "Prueba: sin suministros" } };
  writeFileSync(fichero, JSON.stringify(app, null, 2));
});
test.afterEach(() => writeFileSync(fichero, original));

test.describe("reglas de datos (aislamiento que ninguna página se salta)", () => {
  test("listas, fichas, exportar e imágenes solo ven lo que cumple la regla", async ({ page, request }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await expect(page.locator(".rejilla tbody tr")).toHaveCount(3);
    await expect(page.locator(".rejilla tbody")).not.toContainText("SUMINSR");
    // Velneo recibe el filtro de la regla en la petición
    expect((await peticionesVelneo()).some((x) => decodeURIComponent(x.ruta).includes("filter[FAM][ne]=SUM"))).toBe(true);

    // La ficha de un registro de fuera: como si no existiera
    await page.goto(`${RUNTIME}/articulo/4`);
    await expect(page.locator("body")).toContainText("El registro no existe o se ha eliminado");

    // Exportar: 3 filas (+ cabecera)
    await page.goto(`${RUNTIME}/articulos`);
    const href = await page.getAttribute("a.exportar", "href");
    const csv = await (await request.get(RUNTIME + href)).text();
    expect(csv.slice(1).trim().split(/\r?\n/)).toHaveLength(4);

    // La imagen de un registro de fuera no se descarga
    expect((await request.get(`${RUNTIME}/api/objeto/ART_M/4/IMG`)).status()).toBe(404);
  });

  test("un alta lleva los valores de la regla aunque el navegador mande otros", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo`);
    await page.locator("[data-nodo='c_name'] input").fill("Nuevo con regla");
    await page.click("button[type=submit]");
    await expect.poll(async () => (await escrituras()).length).toBe(1);
    expect((await escrituras())[0]!.cuerpo.fields).toMatchObject({ NAME: "Nuevo con regla", EMP: "777" });
  });
});
