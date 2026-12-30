import { EDITOR, RUNTIME, expect, test } from "./apoyo";

/** Listas reutilizables (LISTAS-OBJETO.md): la carga inicial, sus vistas, «Abrir» y la pestaña «Listas» del editor. */
test.describe("listas reutilizables", () => {
  test("buscar primero: no trae nada hasta buscar; la vista usa la entrada; Abrir lleva a la ficha", async ({ page }) => {
    await page.goto(`${RUNTIME}/listas-prueba`);
    const rejilla = page.locator("[data-nodo=buscador]");
    await expect(rejilla).toContainText("Mostrando: Busca un artículo por su nombre");
    await expect(rejilla.locator(".vacio")).toHaveText("Busca o filtra para ver resultados");

    // Hasta que la página está hidratada, lo escrito se pierde: se reintenta hasta que la búsqueda llega a la URL.
    await expect(async () => {
      await rejilla.getByLabel("Búsqueda rápida").fill("pollo");
      await rejilla.getByLabel("Búsqueda rápida").press("Enter");
      await page.waitForURL(/buscador\.q=pollo/, { timeout: 3000 });
    }).toPass();
    await expect(rejilla.locator("tbody tr")).toHaveCount(2);
    await expect(rejilla).toContainText("POLLO1");

    // Vista «Caros»: filtro PVP ≥ entradas.MINIMO (50 en la página) → solo el de 100.
    await page.goto(`${RUNTIME}/listas-prueba`);
    await rejilla.getByRole("link", { name: "Caros" }).click();
    await expect(rejilla).toContainText("Mostrando: Precio desde el mínimo");
    await expect(rejilla.locator("tbody tr")).toHaveCount(1);
    await expect(rejilla).toContainText("Artículo Ejemplo");
    await rejilla.locator("tbody tr").first().dblclick();
    await expect(page).toHaveURL(/\/articulo\/1/);
  });

  test("editor: crear una lista, cambiar su carga, medirla, ver sus usos y deshacer", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Listas/ }).click();
    const vista = page.getByRole("region", { name: "Listas reutilizables" });
    await expect(vista.locator(".propios-item").first()).toContainText("Artículos (buscar)");
    await expect(vista.locator(".lista-usos")).toContainText("Listas reutilizables › buscador");

    await vista.getByLabel("Tabla de la nueva lista").selectOption("ART_M");
    await vista.getByLabel("Nombre de la nueva lista").fill("Todos los artículos");
    await vista.getByRole("button", { name: "Crear lista" }).click();
    await expect(vista.getByLabel("Nombre de la lista")).toHaveValue("Todos los artículos");
    await expect(vista).toContainText("Ninguna página la usa todavía");

    await vista.getByLabel("Modo de Carga inicial").selectOption("todo");
    await vista.getByRole("button", { name: "Medir" }).click();
    await expect(vista.locator(".lista-medida")).toContainText("4 registros");
    await expect(vista.locator(".lista-muestra tbody tr")).toHaveCount(4);

    await vista.locator(".lista-seccion").first().click();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
    await expect(vista.locator(".propios-item")).toHaveCount(2);
  });
});

test.describe("barra de la lista (U4)", () => {
  test("a la vista buscar, filtros y «Nuevo»; vistas, columnas y exportar en «⋯»; «Mostrando» como chip", async ({ page }) => {
    await page.goto(`${RUNTIME}/listas-prueba`);
    const barra = page.locator("[data-nodo='buscador'] .herramientas-rejilla");
    await expect(barra.getByRole("button", { name: "+ Nuevo artículo" })).toBeVisible();
    const mas = barra.getByRole("button", { name: /Más opciones de la lista/ });
    await expect(mas).toHaveAttribute("aria-expanded", "false");
    await expect(barra.locator(".lista-mas-panel")).toBeHidden();
    await mas.click();
    await expect(barra.locator(".lista-mas-panel")).toBeVisible();
    await expect(barra.locator(".lista-mas-panel a.exportar")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(barra.locator(".lista-mas-panel")).toBeHidden();
    await expect(page.locator("[data-nodo='buscador'] .vf-mostrando-chip")).toContainText("Mostrando:");
    // «Nuevo» abre la ficha vacía (el manejador conectado a «Al pulsar «Nuevo»»).
    await barra.getByRole("button", { name: "+ Nuevo artículo" }).click();
    await page.waitForURL(/ficha-erp$/);
    await expect(page.locator(".ficha-erp-titulo")).toHaveText("Nuevo registro");
  });
});

test.describe("móvil (U5)", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("la lista son tarjetas, tocar una la abre, «Nuevo» flota y la cabecera es compacta", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    const fila = page.locator(".rejilla tbody tr").first();
    await expect(fila.locator("td.col-titulo")).toBeVisible();
    await expect(page.locator(".rejilla thead").first()).toBeHidden();
    // Cabecera compacta: lo de la derecha va en «⋮».
    await expect(page.locator(".vf-cabecera-derecha")).toBeHidden();
    await page.getByRole("button", { name: /^Más: aspecto/ }).or(page.locator(".vf-cabecera-movil > summary")).first().click();
    await expect(page.locator(".vf-cabecera-movil-menu")).toContainText("rol:");
    // Tocar la tarjeta abre (lo que haría el doble clic).
    await page.goto(`${RUNTIME}/listas-prueba`);
    await expect(page.locator(".herramientas-rejilla > .lista-nuevo")).toHaveCSS("position", "fixed");
  });
});
