import { EDITOR, expect, test } from "./apoyo";

/** Plan de la app (IA-APP-COMPLETA.md §4): editarlo a mano y generar un módulo sin IA. */
test.describe("plan de la app", () => {
  test("crear el plan, tareas de un rol, un módulo con Lista + ficha y una página para la IA; generar y deshacer", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("tab", { name: "Plan" }).click();
    await page.getByRole("button", { name: "Crear el plan" }).click();

    const plan = page.getByRole("region", { name: "Plan de la app" });
    await plan.getByLabel("Objetivo").fill("Catálogo de artículos y familias");
    await plan.getByLabel("Objetivo").blur();
    await plan.getByLabel(/^Tareas de /).first().fill("Mantener familias\nConsultar artículos");
    await plan.getByLabel(/^Tareas de /).first().blur();

    await plan.getByRole("button", { name: "Módulo" }).click();
    const modulo = plan.locator("[data-modulo]").first();
    await modulo.getByLabel("Título del módulo").fill("Catálogo");
    await modulo.getByLabel("Título del módulo").press("Enter");

    await modulo.getByRole("button", { name: "Añadir página" }).click();
    await modulo.getByLabel("Título de la página").fill("Familias");
    await modulo.getByLabel("Tipo de página").selectOption("listaFicha");
    await modulo.getByLabel("Tabla").selectOption("FAM_M");
    await modulo.getByRole("button", { name: "Añadir", exact: true }).click();

    await modulo.getByRole("button", { name: "Añadir página" }).click();
    await modulo.getByLabel("Título de la página").fill("Resumen del catálogo");
    await modulo.getByLabel("Tipo de página").selectOption("panel");
    await modulo.getByLabel("Para qué es").fill("Artículos por familia y los últimos dados de alta");
    await modulo.getByRole("button", { name: "Añadir", exact: true }).click();

    await expect(modulo.locator("[data-pagina-plan]")).toHaveCount(2);
    await expect(modulo).toContainText("1 página es para la IA");
    await expect(plan).toContainText("0 de 2 páginas hechas");

    // Generar: lista y ficha de familias, sin IA, en un paso.
    await modulo.getByRole("button", { name: "Generar 1 página" }).click();
    await expect(plan).toContainText("1 de 2 páginas hechas");
    await expect(modulo.locator("[data-pagina-plan=familias] .enlace")).toBeVisible();
    await expect(modulo.getByRole("button", { name: "Nada que generar" })).toBeDisabled();

    // Deshacer: las páginas desaparecen y el plan vuelve a «pendiente».
    await page.getByRole("button", { name: /^Deshacer: Generar el módulo Catálogo/ }).click();
    await page.getByRole("tab", { name: "Plan" }).click();
    await expect(plan).toContainText("0 de 2 páginas hechas");
  });
});
