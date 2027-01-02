import { EDITOR, expect, test } from "./apoyo";

/** D1: documentación técnica generada de la definición y del esquema, en el editor. */
test.describe("documentación de la app", () => {
  // El marco de la documentación no deja ejecutar scripts (sandbox): Playwright, al mirar dentro, lo intenta y Chromium lo avisa.
  test.use({ ignorarErrores: [/Blocked script execution in 'about:srcdoc'/] });
  test("técnica: secciones, matriz de roles, datos de Velneo, eventos con comandos e informes; imprimir y descargar", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Documentación/ }).click();
    const vista = page.getByRole("region", { name: "Documentación" });
    const doc = page.frameLocator('iframe[title="Documentación técnica de la app"]');
    await expect(doc.locator("h1")).toContainText("Documentación técnica");
    await expect(doc.getByRole("navigation", { name: "Índice" })).toContainText("Roles y permisos");
    for (const s of ["Resumen", "Páginas y navegación", "Roles y permisos", "Datos de Velneo", "Eventos", "Informes", "Piezas de Velneo que hay que instalar", "Historial de versiones"]) await expect(doc.locator("h2", { hasText: s })).toHaveCount(1);
    // Matriz de roles: una columna por rol.
    await expect(doc.locator("#roles table").first().locator("th")).toContainText(["Página", "Administración", "Otro"]);
    // Datos: la tabla de artículos con sus campos; eventos con sus comandos escritos como en Velneo.
    await expect(doc.locator("#datos")).toContainText("ART_M");
    await expect(doc.locator("#eventos pre").first()).not.toBeEmpty();
    await expect(doc.locator("#informes")).toContainText("Artículos por familia (articulos)");
    // Sin datos de negocio: ningún nombre de artículo del simulador.
    await expect(doc.locator("body")).not.toContainText("Artículo Ejemplo");

    // Descargar el HTML.
    const [descarga] = await Promise.all([page.waitForEvent("download"), vista.getByRole("button", { name: "Descargar HTML" }).click()]);
    expect(descarga.suggestedFilename()).toMatch(/-documentacion-tecnica\.html$/);
    const ruta = await descarga.path();
    const { readFileSync } = await import("node:fs");
    const html = readFileSync(ruta, "utf8");
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).not.toContain("<script");
    await expect(vista.getByRole("button", { name: "Imprimir o guardar en PDF" })).toBeEnabled();
  });
});
