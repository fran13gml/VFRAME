import type { Page } from "@playwright/test";
import { EDITOR, expect, test } from "./apoyo";

/** Propuestas de cambio (EQUIPO-Y-NEGOCIO.md §10, E3a). */

const abrirBoton = async (page: Page) => {
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Diseño/ }).click();
  await page.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  return page.locator(".lado-der").getByRole("textbox", { name: /^Texto/ }).first();
};
const cambiarTexto = async (page: Page, texto: string) => {
  const t = await abrirBoton(page);
  await t.fill(texto);
  await t.press("Tab");
  await page.keyboard.press("Control+s");
  await expect(page.locator(".barra .mensaje")).toHaveText("Guardado");
};

test("propuesta: borrador propio, choque con la app, elegir y fusionar", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.getByRole("button", { name: /Propuestas de cambio/ }).click();
  await page.getByRole("button", { name: "Nueva propuesta" }).click();
  const d = page.getByRole("dialog", { name: "Nueva propuesta de cambio" });
  await d.getByLabel("Título de la propuesta").fill("Texto del alta");
  await d.getByRole("button", { name: "Crear y trabajar en ella" }).click();
  await expect(page).toHaveURL(/\?propuesta=/);
  await expect(page.locator("[data-modo-propuesta]")).toContainText("«Texto del alta»");

  // Lo que se guarda va a la propuesta: la app no cambia.
  await cambiarTexto(page, "+ Alta (propuesta)");
  await expect(page.frameLocator("iframe.lz-marco").getByRole("button", { name: "+ Alta (propuesta)" })).toBeVisible();
  // Al volver a abrir la propuesta, el lienzo la enseña (no la app principal).
  await page.reload();
  await page.getByRole("tab", { name: /Diseño/ }).click();
  await expect(page.frameLocator("iframe.lz-marco").getByRole("button", { name: "+ Alta (propuesta)" })).toBeVisible();
  await page.locator("[data-modo-propuesta]").getByRole("button", { name: "Volver a la app" }).click();
  await expect(page).not.toHaveURL(/propuesta=/);
  await expect(await abrirBoton(page)).toHaveValue("+ Nuevo artículo");

  // La app cambia lo mismo después: choque.
  await cambiarTexto(page, "+ Nuevo (app)");
  await page.getByRole("button", { name: /Propuestas de cambio/ }).click();
  await page.locator(".pc-item", { hasText: "Texto del alta" }).click();
  const rev = page.getByRole("region", { name: "Revisión de la propuesta Texto del alta" });
  const choques = rev.getByRole("region", { name: "Choques" });
  await expect(choques).toContainText("boton nuevo › texto");
  await expect(choques).not.toContainText("props");
  const fusionar = rev.getByRole("button", { name: "Fusionar en la app" });
  await expect(fusionar).toBeDisabled();
  await choques.getByLabel(/La propuesta/).check();
  // Revisión: qué cambia, tabla de propiedades y Salud.
  await expect(rev.getByRole("region", { name: "Qué cambia" })).toContainText("«+ Alta (propuesta)»");
  await expect(rev.locator(".pc-props")).toContainText("+ Nuevo (app)");
  await expect(rev).toContainText("Salud");
  await rev.getByRole("button", { name: "Ver antes y después" }).click();
  await expect(rev.locator(".pc-antes-despues iframe")).toHaveCount(2);
  await fusionar.click();

  // Fusionada: la app tiene el texto de la propuesta y la propuesta queda como fusionada.
  await expect(page).toHaveURL(/\/app\/art$/);
  await expect(await abrirBoton(page)).toHaveValue("+ Alta (propuesta)");
  await page.getByRole("button", { name: /Propuestas de cambio/ }).click();
  await expect(page.locator(".pc-item", { hasText: "Texto del alta" })).toHaveCount(0);
  await page.getByLabel("Ver fusionadas y descartadas").check();
  await expect(page.locator(".pc-item", { hasText: "Texto del alta" })).toContainText("fusionada por");

  // Dejar la app de pruebas como estaba.
  await page.goto(`${EDITOR}/app/art`);
  await cambiarTexto(page, "+ Nuevo artículo");
});

test("app protegida: guardar pide una propuesta con los cambios; descartar", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.getByRole("button", { name: /Propuestas de cambio/ }).click();
  await page.getByLabel("Proteger la app").click(); // recarga el editor
  await expect(page.locator(".banda-propuesta.protegida")).toBeVisible();

  const t = await abrirBoton(page);
  await t.fill("+ Nuevo (protegida)");
  await t.press("Tab");
  await page.keyboard.press("Control+s");
  const d = page.getByRole("dialog", { name: "Nueva propuesta de cambio" });
  await expect(d).toContainText("Guardar en una propuesta");
  await d.getByLabel("Título de la propuesta").fill("Cambio en app protegida");
  await d.getByRole("button", { name: "Guardar en la propuesta" }).click();
  await expect(page).toHaveURL(/\?propuesta=/);
  await expect(await abrirBoton(page)).toHaveValue("+ Nuevo (protegida)");

  // Descartar desde la revisión: vuelve a la app, que no cambió.
  await page.locator("[data-modo-propuesta]").getByRole("button", { name: "Revisar" }).click();
  page.once("dialog", (x) => void x.accept());
  await page.getByRole("region", { name: "Revisión de la propuesta Cambio en app protegida" }).getByRole("button", { name: "Descartar" }).click();
  await expect(page).toHaveURL(/\/app\/art$/);
  await expect(await abrirBoton(page)).toHaveValue("+ Nuevo artículo");

  // Quitar la protección.
  await page.getByRole("button", { name: /Propuestas de cambio/ }).click();
  await page.getByLabel("Proteger la app").click();
  await expect(page.locator(".banda-propuesta.protegida")).toHaveCount(0);
});
