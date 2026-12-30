import { EDITOR, expect, test } from "./apoyo";

/** Bloques como en un editor de código y nombres de Velneo (decisión de Frankie, 2026-12-30). */
test("If / Else: lo siguiente entra dentro, Else al nivel del If, Tab y Mayús+Tab; Intro elige lo resaltado", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Eventos/ }).click();
  await page.locator(".ev-lista").getByText("NUEVO_AL_PULSAR").first().click();
  const lineas = page.getByRole("listbox", { name: "Código de NUEVO_AL_PULSAR" });
  const anadir = async (busca: string, resaltado: string) => {
    await page.getByRole("button", { name: /^Comando$/ }).click();
    await page.getByLabel("Buscar un comando").fill(busca);
    // Lo resaltado es lo que entra con Intro (antes, el ratón quieto encima de la lista cambiaba lo elegido).
    await expect(page.locator(".selector-comando-item.marcado .selector-comando-nombre")).toHaveText(new RegExp(`^${resaltado}`));
    await page.keyboard.press("Enter");
  };
  const nivel = async (n: number) => Number.parseInt(await lineas.getByRole("option").nth(n).locator(".ev-texto").evaluate((e) => (e as HTMLElement).style.paddingLeft), 10) / 18;

  await lineas.getByRole("option").first().click();
  await anadir("si", "If"); // por su nombre de antes
  // El If vacío enseña su hueco, y es lo elegido.
  await expect(lineas.locator(".ev-linea-hueco.activa")).toHaveText("vacío · añade aquí (Insert)");
  await anadir("mensaje", "Mensaje");
  await anadir("else", "Else");
  await anadir("notific", "Notificación");
  await expect(lineas.locator(".ev-num")).toHaveText(["1", "2", "3", "4", "5"]);
  await expect(lineas.getByRole("option").nth(1)).toContainText("If (");
  await expect(lineas.getByRole("option").nth(3)).toContainText("Else");
  expect([await nivel(0), await nivel(1), await nivel(2), await nivel(3), await nivel(4)]).toEqual([0, 0, 1, 0, 1]);
  // La Salud no se abre sola con los errores nuevos (el If sin condición).
  await expect(page.getByRole("dialog", { name: "Salud de la app" })).toHaveCount(0);

  // Mayús+Tab saca la notificación del Else; Tab la vuelve a meter.
  await lineas.getByRole("option").nth(4).click();
  await page.keyboard.press("Shift+Tab");
  // Ahora el Else, vacío, enseña su hueco; la notificación es la última fila, al primer nivel.
  await expect(lineas.locator(".ev-linea-hueco")).toHaveCount(1);
  expect(await nivel(5)).toBe(0);
  await page.keyboard.press("Tab");
  expect(await nivel(4)).toBe(1);
  await expect(lineas.locator(".ev-linea-hueco")).toHaveCount(0);
  // For como en Velneo: variable, valor inicial, condición e incremento (1 por defecto).
  await lineas.getByRole("option").first().click();
  await anadir("for", "For");
  await expect(lineas.getByRole("option").nth(1)).toContainText("For ( , , , 1 )");
  await expect(page.locator(".ev-params")).toContainText("mientras se cumpla la condición");
  await lineas.getByRole("option").nth(1).click();
  await expect(page.locator(".ev-params")).toContainText("Variable numérica");
  await expect(page.locator(".ev-params")).toContainText("Valor inicial");
  await expect(page.locator(".ev-params")).toContainText("Condición");
  await expect(page.locator(".ev-params")).toContainText("Incremento");
  // En el texto Velneo, igual que vDevelop.
  await page.getByRole("tab", { name: "Texto Velneo" }).click();
  await expect(page.locator(".ev-texto-vista")).toContainText("If (");
});
