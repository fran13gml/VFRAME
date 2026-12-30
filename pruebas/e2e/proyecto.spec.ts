import { EDITOR, expect, test } from "./apoyo";

test.describe("proyecto en la izquierda y buscador (U1)", () => {
  test("solo una página tiene pestañas; lo que se abre desde el proyecto ocupa el centro", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    const proyecto = page.getByRole("navigation", { name: "Proyecto" });
    await expect(proyecto.getByRole("button", { name: /^Listas/ })).toContainText("2");
    const pestanas = page.getByRole("tablist", { name: "Vistas de la página" });
    await expect(pestanas.getByRole("tab")).toHaveCount(3);
    await proyecto.getByRole("button", { name: /^Lógica de negocio/ }).click();
    await expect(pestanas).toHaveCount(0);
    await expect(page.locator(".centro-cabecera h2")).toHaveText("Lógica de negocio");
    // Volver a la página abierta.
    await page.locator(".centro-cabecera").getByRole("button").click();
    await expect(pestanas.getByRole("tab", { name: /Vista previa/ })).toHaveAttribute("aria-selected", "true");
  });

  test("Ctrl+K: ir a una página o a una lista escribiendo", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await expect(page.getByRole("navigation", { name: "Proyecto" })).toBeVisible();
    await page.keyboard.press("Control+k");
    const buscador = page.getByRole("dialog", { name: "Buscar o ir a" });
    await expect(buscador).toBeVisible();
    await buscador.getByRole("combobox").fill("contro");
    await expect(buscador.getByRole("option").first()).toContainText("Controles");
    await page.keyboard.press("Enter");
    await expect(buscador).toHaveCount(0);
    await expect(page.locator(".centro-ruta")).toHaveText("/controles");
    // Desde el botón de la barra, una lista reutilizable.
    await page.getByRole("button", { name: /Buscar o ir a/ }).click();
    await buscador.getByRole("combobox").fill("caros");
    await buscador.getByRole("option", { name: /Lista/ }).first().click();
    await expect(page.locator(".centro-cabecera h2")).toHaveText("Listas");
    // Esc cierra.
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Escape");
    await expect(buscador).toHaveCount(0);
  });
});
