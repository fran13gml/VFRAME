import { EDITOR, RUNTIME, expect, peticionesVelneo, reiniciarVelneo, test } from "./apoyo";

/** Informes de la app (INFORMES-DISENO.md, I1): parámetros, grupos con maestro, totales, paginador y la pestaña del editor. */
test.describe("informes de la app", () => {
  test("pide el parámetro que falta, agrupa por familia con totales y pagina", async ({ page }) => {
    await page.goto(`${RUNTIME}/vf-informe/articulos`);
    await expect(page.getByRole("heading", { name: "Artículos por familia" })).toBeVisible();
    // El formulario de parámetros manda a la misma dirección con el valor.
    await page.getByLabel(/Desde el artículo/).fill("1");
    await page.getByRole("button", { name: "Ver informe" }).click();
    await expect(page.locator(".vf-informe")).toHaveAttribute("data-paginas", "1");
    // Un número no válido que llega por la URL lo rechaza el servidor.
    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=abc`);
    await expect(page.getByText("No es un número")).toBeVisible();

    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=1`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-paginas", "1");
    const pagina = informe.locator(".vf-inf-pagina").first();
    // Orden por familia (1, SUM, VTA), nombre del maestro, totales por grupo y final, «Página X de Y».
    await expect(pagina).toContainText("Familia General");
    await expect(pagina).toContainText("Familia Suministros");
    await expect(pagina).toContainText("Familia Venta");
    const textos = await pagina.locator(".vf-inf-t").allInnerTexts();
    const i = (t: string) => textos.indexOf(t);
    expect(i("Familia General")).toBeLessThan(i("Familia Suministros"));
    expect(i("Familia Suministros")).toBeLessThan(i("Familia Venta"));
    expect(textos).toEqual(expect.arrayContaining(["Código", "Artículo", "PVP", "Total Familia", "100,00", "30,00", "40,00", "Total", "170,00", "Página 1 de 1"]));
    await expect(page.getByRole("button", { name: "Imprimir" })).toBeEnabled();

    // El filtro con el parámetro llega a Velneo: desde el 2, sin el artículo 1.
    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=2`);
    await expect(informe).toHaveAttribute("data-paginas", "1");
    await expect(informe).not.toContainText("Familia General");
    await expect(informe).toContainText("70,00");
  });

  test("varias fuentes: cada artículo con los de su familia (vinculada) y una lista suelta en el resumen", async ({ page }) => {
    await reiniciarVelneo();
    await page.goto(`${RUNTIME}/vf-informe/familias`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-paginas", "1");
    const textos = await informe.locator(".vf-inf-t").allInnerTexts();
    expect(textos).toEqual([
      "Artículo Artículo Ejemplo",
      "De su familia",
      "Nombre",
      "PVP",
      "Artículo Ejemplo / ",
      "100,00",
      "Total",
      "100,00",
      "Artículo POLLO1",
      "De su familia",
      "Nombre",
      "PVP",
      "POLLO1 / VTA1111",
      "20,00",
      "POLLO2 / VTA1111",
      "20,00",
      "Total",
      "40,00",
      "Catálogo completo",
      "Artículo",
      "Cuántos",
      "Artículo Ejemplo",
      "1",
      "POLLO1",
      "2",
      "POLLO2",
      "3",
      "SUMINSR",
      "4",
      "Total",
      "4",
    ]);
    // La vinculada sin filtros propios se pide por familia (no la tabla entera).
    const lecturas = (await peticionesVelneo()).filter((x) => x.metodo === "GET" && x.ruta.includes("ART_M/records"));
    expect(lecturas.some((x) => decodeURIComponent(x.ruta).includes("filter[FAM]"))).toBe(true);
  });

  test("un informe que no existe da 404", async ({ page }) => {
    const r = await page.goto(`${RUNTIME}/vf-informe/noexiste`);
    expect(r?.status()).toBe(404);
  });

  test("editor: crear con el asistente, cambiar columnas y ver la vista previa con datos de muestra", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Informes/ }).click();
    const vista = page.getByRole("region", { name: "Informes" });
    await expect(vista.locator(".propios-item").first()).toContainText("Artículos por familia");

    await vista.getByLabel("Tabla del nuevo informe").selectOption("ART_M");
    await vista.getByLabel("Agrupar por").selectOption("FAM");
    await vista.getByLabel("Nombre del nuevo informe").fill("Catálogo");
    await vista.getByRole("button", { name: "Crear con el asistente" }).click();
    await expect(vista.getByLabel("Nombre del informe")).toHaveValue("Catálogo");
    await expect(vista.locator(".informe-columnas tbody tr").first()).toBeVisible();
    const antes = await vista.locator(".informe-columnas tbody tr").count();
    await vista.getByLabel("Campo para una columna nueva").selectOption("PVP");
    await vista.getByRole("button", { name: "Añadir", exact: true }).click();
    await expect(vista.locator(".informe-columnas tbody tr")).toHaveCount(antes + 1);

    await vista.getByRole("tab", { name: "Vista previa" }).click();
    const previa = vista.locator(".informe-vista");
    await expect(previa).toContainText("datos de muestra");
    await expect(previa.locator(".vf-inf-pagina").first()).toContainText("Catálogo");
    await expect(previa.locator(".vf-inf-pagina").first()).toContainText(/Página 1 de \d+/);

    // Definición en JSON: un error se señala y no se aplica.
    await vista.getByRole("tab", { name: "Definición" }).click();
    const json = vista.getByLabel("Definición del informe en JSON");
    await json.fill("{ roto");
    await vista.getByRole("button", { name: "Aplicar" }).click();
    await expect(vista.getByRole("alert")).toContainText("JSON no válido");

    // Deshacer vuelve atrás (la columna añadida).
    await vista.getByRole("button", { name: "Descartar" }).click();
    await page.keyboard.press("Control+z");
    await vista.getByRole("tab", { name: "General y columnas" }).click();
    await expect(vista.locator(".informe-columnas tbody tr")).toHaveCount(antes);
  });
});
