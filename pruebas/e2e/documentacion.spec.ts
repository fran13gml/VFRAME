import { EDITOR, RUNTIME, expect, test } from "./apoyo";

/** D1: documentación técnica generada de la definición y del esquema, en el editor. */
test.describe("documentación de la app", () => {
  // El marco de la documentación no deja ejecutar scripts (sandbox): Playwright, al mirar dentro, lo intenta y Chromium lo avisa.
  test.use({ ignorarErrores: [/Blocked script execution in 'about:srcdoc'/] });
  test("técnica: secciones, matriz de roles, datos de Velneo, eventos con comandos e informes; imprimir y descargar", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Documentación/ }).click();
    const vista = page.getByRole("region", { name: "Documentación" });
    const doc = page.frameLocator('iframe[title="Documento de la app"]');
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

  test("app: «Ayuda» enseña la guía de la página y las del rol (solo lo revisado), con enlaces a las páginas", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await page.getByRole("button", { name: /Ayuda/ }).click();
    const ayuda = page.getByRole("dialog", { name: "Ayuda" });
    const deLaPagina = ayuda.getByRole("region", { name: "Ayuda de esta página" });
    await expect(deLaPagina.locator("h3")).toHaveText("Artículos");
    await expect(deLaPagina.locator("strong").first()).toHaveText("todos los artículos");
    await expect(deLaPagina).toContainText("La lista: se puede ordenar por cualquier columna.");
    const tareas = ayuda.getByRole("region", { name: "Cómo hacer las tareas" });
    await expect(tareas.getByRole("button", { name: /Buscar un artículo/ })).toBeVisible();
    await expect(tareas).not.toContainText("Guía sin revisar"); // borrador de la IA: no llega al usuario
    await tareas.getByRole("button", { name: /Buscar un artículo/ }).click();
    await expect(tareas.locator(".vf-ayuda-pasos li").first()).toContainText("Abre Artículos (ir a Artículos)");
    await tareas.getByRole("link", { name: "(ir a Artículos)" }).click();
    await expect(page).toHaveURL(/\/articulos$/);
    await expect(ayuda).toHaveCount(0);
  });

  test("editor: ayuda de la página con borrador de la IA y revisión; guías a mano y con IA; guía de usuario por rol", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
    await page.locator(".arbol-fila.nivel-0[title^='Propiedades de la página']").click();
    const ayuda = page.getByRole("group", { name: "Ayuda para el usuario" });
    await expect(ayuda.getByLabel("Para qué sirve y cómo se usa")).toHaveValue(/todos los artículos/);
    // Borrador de la IA: sustituye el texto y queda sin revisar; el juez quitó la nota del componente inventado.
    await ayuda.getByRole("button", { name: "Borrador de la IA" }).click();
    await expect(ayuda.getByLabel("Para qué sirve y cómo se usa")).toHaveValue(/Esta pantalla \(articulos\)/);
    await expect(ayuda.getByRole("status")).toContainText("Borrador de la IA sin revisar");
    await expect(ayuda.getByLabel(/Nota de Rejilla.*\(rejilla\)/)).toHaveValue("La lista: pulsa una fila para abrirla.");
    await expect(ayuda.getByLabel(/\(inventado\)/)).toHaveCount(0);
    await ayuda.getByRole("button", { name: "Marcar como revisada" }).click();
    await expect(ayuda.getByText("Borrador de la IA sin revisar")).toHaveCount(0);

    // Documentación: la guía de usuario de Administración, con la ayuda y sus guías.
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Documentación/ }).click();
    const vista = page.getByRole("region", { name: "Documentación" });
    await vista.getByLabel("Documento").selectOption({ label: "Guía de usuario · Administración" });
    const doc = page.frameLocator('iframe[title="Documento de la app"]');
    await expect(doc.locator("h1")).toContainText("Guía de usuario");
    await expect(doc.locator("#guias")).toContainText("Buscar un artículo");
    await expect(doc.locator("#guias")).toContainText("Guía sin revisar"); // en el editor sí, marcada
    await expect(doc.locator("#guias .aviso").first()).toContainText("Borrador de la IA sin revisar");
    await expect(doc.locator("#paginas")).toContainText("Esta pantalla (articulos)");

    // Una guía con la IA: con «mal» propone primero una página inventada; el juez se lo devuelve y corrige.
    await vista.getByLabel("Tarea de la guía").fill("empezar, aunque lo pida mal");
    await vista.getByRole("button", { name: "Borrador de la IA" }).click();
    await expect(vista.getByRole("status")).toContainText("Guía «Guía de la IA» creada como borrador");
    const nueva = vista.locator("details.guia", { hasText: "Guía de la IA" });
    await nueva.locator("summary").click();
    await expect(nueva.locator(".etiqueta-aviso")).toHaveText("borrador de la IA");
    await nueva.getByRole("button", { name: "Marcar como revisada" }).click();
    await expect(nueva.locator(".etiqueta-aviso")).toHaveCount(0);
    // A mano: una guía nueva con un paso más.
    await vista.getByRole("button", { name: "Guía nueva" }).click();
    const mano = vista.locator("details.guia", { hasText: "Nueva guía" });
    await mano.locator("summary").click();
    await mano.getByRole("button", { name: "Paso", exact: true }).click();
    await expect(mano.locator(".guia-pasos li")).toHaveCount(2);
  });
});
