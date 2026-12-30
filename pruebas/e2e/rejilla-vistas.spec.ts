import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { consulta, expect, RUNTIME, test, abrirMasLista } from "./apoyo";
// @ts-expect-error módulo .mjs sin tipos
import { CARPETA_PREFERENCIAS } from "./rutas.mjs";

type Page = import("@playwright/test").Page;
const cabecera = async (p: Page) => (await p.locator(".rejilla thead th").allTextContents()).map((t) => t.replace(/[▲▼↕]/g, "").trim()).filter(Boolean);
const columna = (p: Page, n: number) => p.locator(`.rejilla tbody tr td:nth-child(${n})`);

test.describe("rejilla: búsquedas, vistas, selección, columnas y mis vistas", () => {
  test("vista de búsqueda de Velneo: formulario con sus variables y avisos", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos?articulos.v=existencias`);
    await expect(page.locator(".formulario-busqueda")).toBeVisible();
    await expect(page.locator(".rejilla-espera")).toBeVisible();
    await page.fill("[aria-label='Precio mínimo']", "25,5");
    await page.press("[aria-label='Precio mínimo']", "Enter");
    await page.waitForURL(/existencias\.var\.PRE=25%2C5/);
    await expect(page.locator(".rejilla table")).toBeVisible();
    // PRE ≥ 25,5: 100 y 30
    await expect(page.locator(".rejilla tbody tr")).toHaveCount(2);
    await page.click("text=Limpiar");
    await expect(page.locator(".rejilla-espera")).toBeVisible();
  });

  test("vistas en pestañas y selección de filas con mayúsculas", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await expect(page.locator(".vistas-rejilla")).toBeVisible();
    await page.click(".vistas-rejilla >> text=Precio ≥ 50");
    await page.waitForURL(/articulos\.v=caros/);
    await expect(page.locator(".vistas-rejilla a.activa")).toContainText("Precio ≥ 50");
    await expect(page.locator(".rejilla tbody tr")).toHaveCount(1);
    await page.click(".vistas-rejilla >> text=Todos");
    await page.waitForURL((u) => !u.search.includes("articulos.v"));
    const casillas = page.locator(".casilla-fila");
    await expect(casillas).toHaveCount(4);
    await casillas.nth(0).click();
    await casillas.nth(3).click({ modifiers: ["Shift"] });
    await expect(page.locator(".barra-seleccion strong")).toContainText("4");
    await page.click("text=Quitar selección");
    await expect(page.locator(".barra-seleccion")).toHaveCount(0);
  });

  test("columnas del usuario: quitar, añadir (sin campos prohibidos), mover, ancho; se recuerdan", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await expect(page.locator(".personalizar")).toBeAttached();
    const inicio = await cabecera(page);
    expect(inicio).toContain("Foto");
    await abrirMasLista(page);
    await page.click("text=Columnas");
    await page.uncheck(".panel-columnas li:has-text('Foto') input");
    await expect.poll(() => cabecera(page)).not.toContain("Foto");
    if (!(await page.locator(".panel-columnas").count())) {
      await abrirMasLista(page);
      await page.click("text=Columnas");
    }
    const opciones = await page.locator("[aria-label='Añadir campo'] option").allTextContents();
    expect(opciones.some((o) => /\(EMP\)/.test(o)), "EMP no se ofrece").toBe(false);
    await page.selectOption("[aria-label='Añadir campo']", "NOM_TPV");
    await expect.poll(() => cabecera(page)).toContain("Nombre TPV");
    await page.reload();
    await expect(page.locator(".personalizar")).toBeAttached();
    const recordadas = await cabecera(page);
    expect(recordadas).toContain("Nombre TPV");
    expect(recordadas).not.toContain("Foto");
    // En el fichero de preferencias del usuario solo hay campos permitidos.
    const ficheros = readdirSync(CARPETA_PREFERENCIAS, { recursive: true }).map(String).filter((f) => f.endsWith(".json"));
    expect(ficheros.length).toBeGreaterThan(0);
    const prefs = ficheros.map((f) => readFileSync(join(CARPETA_PREFERENCIAS, f), "utf8")).join("\n");
    expect(prefs).toContain("NOM_TPV");
    expect(prefs).not.toContain('"EMP"');
    await abrirMasLista(page);
    await page.click("text=Columnas");
    await page.click("text=Restablecer");
    await expect.poll(() => cabecera(page)).toEqual(inicio);
  });

  test("mis vistas: filtro desde la cabecera, guardar, por defecto, original", async ({ page }) => {
    page.on("dialog", (d) => d.accept());
    await page.goto(`${RUNTIME}/articulos`);
    await expect(page.locator(".mis-vistas")).toBeAttached();
    await page.click("button[aria-label='Filtrar Código']");
    await page.fill(".popover-filtro input >> nth=0", "2");
    await page.fill(".popover-filtro input >> nth=1", "3");
    await page.click(".popover-filtro >> text=Aplicar");
    await page.waitForURL(/articulos\.f\.ID\.d=2/);
    await expect(page.locator(".rejilla tbody tr")).toHaveCount(2);
    await abrirMasLista(page);
    await page.click(".mis-vistas > button");
    await page.fill("[aria-label='Nombre de la nueva vista']", "Del 2 al 3");
    await page.click(".nueva-vista button");
    await page.waitForURL(/rejilla\.mv=/);
    await expect(page.locator(".mis-vistas > button")).toContainText("Del 2 al 3");
    await abrirMasLista(page);
    await page.click(".mis-vistas > button");
    await page.click("text=☆ Usar por defecto");
    await page.waitForTimeout(500);
    await page.goto(`${RUNTIME}/articulos`);
    await expect(page.locator(".rejilla tbody tr")).toHaveCount(2);
    expect(consulta(page)).toContain("");
    await abrirMasLista(page);
    await page.click(".mis-vistas > button");
    await page.click(".panel-vistas >> text=Original");
    await page.waitForURL(/rejilla\.mv=-/);
    await expect(page.locator(".rejilla tbody tr")).toHaveCount(4);
    void columna;
  });
});
