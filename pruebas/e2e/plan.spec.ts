import { EDITOR, expect, test } from "./apoyo";

/** Plan de la app (IA-APP-COMPLETA.md §4): editarlo a mano y generar un módulo sin IA. */
test.describe("plan de la app", () => {
  test("crear el plan, tareas de un rol, un módulo con Lista + ficha y una página para la IA; generar y deshacer", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Plan/ }).click();
    await page.getByRole("button", { name: "Plan vacío" }).click();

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
    await expect(modulo).toContainText("Pedir 1 página a la IA");
    await expect(plan).toContainText("0 de 2 páginas hechas");

    // Generar: lista y ficha de familias, sin IA, en un paso.
    await modulo.getByRole("button", { name: "Generar 1 página" }).click();
    await expect(plan).toContainText("1 de 2 páginas hechas");
    await expect(modulo.locator("[data-pagina-plan=familias] .plan-accion-hecha")).toBeVisible();
    await expect(modulo.getByRole("button", { name: /^Generar/ })).toHaveCount(0);

    // Deshacer: las páginas desaparecen y el plan vuelve a «pendiente».
    await page.getByRole("button", { name: /^Deshacer: Generar el módulo Catálogo/ }).click();
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Plan/ }).click();
    await expect(plan).toContainText("0 de 2 páginas hechas");
  });

  test("empezar con preguntas (sin IA): objetivo, rol, dispositivo, tareas y tablas → propuesta automática", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Plan/ }).click();
    await page.getByRole("button", { name: "Empezar con unas preguntas" }).click();
    const chat = page.getByRole("region", { name: "Empezar el plan" });
    await chat.getByRole("radio", { name: "Controlar el almacén y el stock" }).click();
    await chat.getByRole("button", { name: "Siguiente" }).click();
    await chat.getByRole("checkbox").first().click();
    // Un rol que la app no tiene, escrito a mano: se crea al usar el plan.
    await chat.getByLabel("¿Quién la va a usar? (texto)").fill("Almacén");
    await chat.getByRole("button", { name: "Siguiente" }).click();
    await chat.getByRole("radio", { name: "En el móvil o la tablet" }).click();
    // El rol nuevo: dónde trabaja, escrito con sus palabras.
    await chat.getByLabel("¿Dónde trabaja Almacén? (texto)").fill("en la tablet");
    await chat.getByRole("button", { name: "Siguiente" }).click();
    await chat.getByLabel(/Qué tiene que poder hacer .* \(texto\)/).fill("Consultar artículos\nMantener familias");
    await chat.getByRole("button", { name: "Siguiente" }).click();
    await chat.getByRole("button", { name: "Saltar" }).click();
    await chat.getByRole("checkbox", { name: /Familias \(FAM_M\)/ }).click();
    await chat.getByRole("button", { name: "Siguiente" }).click();
    const propuesta = chat.getByLabel("Propuesta del plan");
    await expect(propuesta).toContainText("Familias");
    await expect(propuesta).toContainText("VELNEO_KEY_ALMACEN");
    await propuesta.getByRole("button", { name: "Usar este plan" }).click();
    const plan = page.getByRole("region", { name: "Plan de la app" });
    await expect(plan.getByLabel("Objetivo")).toHaveValue("Controlar el almacén y el stock");
    await expect(plan.locator("[data-pagina-plan]")).toHaveCount(1);
    await expect(plan.getByLabel(/^Tareas de /).first()).toHaveValue("Consultar artículos\nMantener familias");
  });

  test("la IA propone el plan (proponer_plan), se acepta y las páginas «para la IA» se le piden desde el plan", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("button", { name: "IA", exact: true }).click();
    const v = page.getByRole("dialog", { name: "Crear con IA" });
    await expect(v.getByText("IA simulada (pruebas)")).toBeVisible();
    await v.getByLabel("Petición a la IA").fill("proponer_plan mal, por favor");
    await v.getByLabel("Petición a la IA").press("Control+Enter");
    const card = v.getByLabel("Plan propuesto");
    await expect(card).toContainText("Resumen del catálogo");
    await card.getByRole("button", { name: "Usar este plan" }).click();
    await expect(card).toContainText("Plan guardado");
    await card.getByRole("button", { name: "Generar ahora las listas y fichas" }).click();
    await expect(v.locator(".ia-asistente").last()).toContainText("Hechas 2 páginas");
    await v.getByRole("button", { name: /^Cerrar/ }).click();

    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Plan/ }).click();
    const modulo = page.locator("[data-modulo=catalogo]");
    await expect(modulo.locator("[data-pagina-plan]")).toHaveCount(2);
    await modulo.getByRole("button", { name: "Pedir 1 página a la IA" }).click();
    const v2 = page.getByRole("dialog", { name: "Crear con IA" });
    await expect(v2.locator(".ia-usuario").last()).toContainText("id resumen_catalogo");
    await v2.locator("[data-propuesta]").last().getByRole("button", { name: /Aceptar/ }).click();
    await v2.getByRole("button", { name: /^Cerrar/ }).click();
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Plan/ }).click();
    await expect(page.locator("[data-pagina-plan=resumen_catalogo] .plan-accion-hecha")).toBeVisible();
  });
});

test.describe("revisión del conjunto", () => {
  test("hallazgos por grupo con la petición para la IA, y las tareas de Velneo de toda la app", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Plan/ }).click();
    await page.getByRole("button", { name: "Revisar la app" }).click();
    const v = page.getByRole("dialog", { name: "Revisión de la app" });
    await expect(v.getByRole("region", { name: "Hallazgos" })).toContainText("Buenas prácticas");
    await expect(v.getByRole("region", { name: "Tareas de Velneo de toda la app" })).toBeVisible();
    await v.getByRole("radio", { name: /^Mejoras/ }).click();
    const primero = v.locator("[data-hallazgo]").filter({ has: page.getByRole("button", { name: "Pedírselo a la IA" }) }).first();
    const texto = await primero.innerText();
    expect(texto.length).toBeGreaterThan(10);
    await primero.getByRole("button", { name: "Pedírselo a la IA" }).click();
    const ia = page.getByRole("dialog", { name: "Crear con IA" });
    await expect(ia.locator(".ia-usuario").first()).toContainText("En la página");
  });
});
