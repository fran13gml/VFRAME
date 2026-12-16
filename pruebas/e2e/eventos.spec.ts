import { escrituras, expect, RUNTIME, test } from "./apoyo";

test.describe("eventos de la página", () => {
  test("acción de fila con proceso de Velneo, navegar a la ficha y guardar sin cambios", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await page.locator("tr", { hasText: "Artículo Ejemplo" }).getByText("Probar proceso").click();
    await expect(page.locator(".notificacion", { hasText: "Velneo devolvió" }).first()).toBeVisible();
    await page.locator("tr", { hasText: "Artículo Ejemplo" }).getByText("Editar").click();
    await page.waitForURL(/articulo\//);
    await expect(page.locator(".ficha-form")).toBeVisible();
    await page.click("button[type=submit]");
    await expect(page.locator(".notificacion").last()).toContainText(/Guardado|No hay cambios/);
    expect(await escrituras()).toEqual([]);
  });
});
