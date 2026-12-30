import { EDITOR, expect, test } from "./apoyo";

test("selector de comandos por carpetas, como en vDevelop", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Eventos/ }).click();
  await page.getByRole("button", { name: /^Comando$/ }).first().click();
  const v = page.getByRole("dialog", { name: "Añadir comando" });
  const carpetas = v.getByRole("navigation", { name: "Carpetas de comandos" });
  await expect(carpetas.getByRole("button", { name: /Controles de flujo/ })).toBeVisible();
  await carpetas.getByRole("button", { name: /^Rejillas/ }).click();
  await expect(v.locator(".selector-comando-titulo")).toHaveText("Interfaz › Rejillas");
  const opciones = v.getByRole("option");
  expect(await opciones.count()).toBeGreaterThan(3);
  // Buscar mira en todas las carpetas y dice de cuál es cada uno.
  await v.getByLabel("Buscar un comando").fill("proceso");
  await expect(v.locator(".selector-comando-titulo")).toContainText("resultados para «proceso»");
  await expect(opciones.first()).toContainText(/proceso/i);
  await expect(v.locator(".selector-comando-ficha")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(v).toHaveCount(0);
});
