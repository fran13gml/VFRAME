import { expect, RUNTIME, test } from "./apoyo";

type Page = import("@playwright/test").Page;
const aviso = (p: Page, texto: string | RegExp) => expect(p.locator(".notificacion", { hasText: texto }).first()).toBeVisible();
const ventana = (p: Page) => p.frameLocator("dialog[open] iframe").last();

test.describe("objetos: ventanas, paneles, procesos y búsquedas", () => {
  test("ventana modal: entrada, Aceptar devuelve, × y «atrás» cancelan", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    const antes = page.url();
    await page.click("text=Abrir ventana");
    await expect(page.locator("dialog.vf-ventana-ventana[open] iframe")).toBeVisible();
    await expect(ventana(page).locator(".vf-aviso")).toBeVisible();
    await ventana(page).locator("text=Elegir A7").click();
    await aviso(page, "Elegido");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await page.waitForFunction(() => !history.state?.vfVentana);

    await page.click("text=Abrir ventana");
    await expect(ventana(page).locator(".vf-aviso")).toBeVisible();
    await page.click("dialog[open] .vf-ventana-cerrar");
    await aviso(page, "Cancelado");
    // Al cerrar, la ventana quita su entrada del historial (history.back, asíncrono).
    await page.waitForFunction(() => !history.state?.vfVentana);

    await page.click("text=Abrir ventana");
    await expect(ventana(page).locator(".vf-aviso")).toBeVisible();
    // La ventana añade una entrada al historial: «atrás» la cierra sin salir de la página.
    await page.waitForFunction(() => !!history.state?.vfVentana);
    await page.goBack();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    expect(page.url()).toBe(antes);
  });

  test("panel no modal: emitir sin cerrar, «Antes de cerrar» impide cerrar con cambios", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await page.click("text=Abrir panel");
    await expect(page.locator("dialog.vf-ventana-panel[open] iframe")).toBeVisible();
    await expect(ventana(page).locator(".vf-aviso")).toBeVisible();
    await ventana(page).locator("text=Emitir B2").click();
    await aviso(page, "Llega");
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await page.click("text=Proceso objeto", { trial: true, timeout: 3000 }); // la página de debajo sigue usable
    await page.click("dialog[open] .vf-ventana-cerrar");
    await page.waitForTimeout(800);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await ventana(page).locator("text=Cancelar").click();
    await aviso(page, "Panel cerrado");
  });

  test("proceso, búsqueda y manejador Velneo como objetos; token falso se ignora", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await page.click("text=Proceso objeto");
    await aviso(page, "Proceso:");
    await page.click("text=Búsqueda objeto");
    await aviso(page, "úsqueda");
    await page.click("text=Manejador Velneo");
    await expect(ventana(page).locator(".vf-aviso")).toBeVisible();
    await ventana(page).locator("text=Elegir A7").click();
    await aviso(page, "OK=");
    await page.goto(`${RUNTIME}/elegir?_o=${"0".repeat(32)}&_v=abcdef1`);
    await expect(page.locator(".vf-aviso")).toBeVisible();
  });
});
