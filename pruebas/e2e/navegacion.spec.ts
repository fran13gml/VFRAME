import { expect, peticionesVelneo, RUNTIME, test } from "./apoyo";

/** Marco nuevo: menú lateral con grupos, buscador universal (Ctrl+K), favoritos y recientes (ENTRADA-Y-NAVEGACION.md). */
test.describe("navegación", () => {
  test("menú lateral con grupos anidados: el de la página actual abierto y marcado", async ({ page }) => {
    await page.goto(`${RUNTIME}/graficos`);
    const menu = page.getByRole("navigation", { name: "Menú" });
    await expect(menu.locator("summary", { hasText: "Almacén" })).toBeVisible();
    const actual = menu.locator("a[aria-current=page]");
    await expect(actual).toHaveText("Gráficos");
    // Grupo «Almacén/Informes» abierto porque contiene la página actual.
    await expect(menu.locator("details[data-grupo='Almacén/Informes']")).toHaveAttribute("open", "");
    await expect(menu.getByRole("link", { name: "Cuadro de mando" })).toBeVisible();
    // «/» lleva al inicio de la app
    await page.goto(`${RUNTIME}/`);
    await expect(page).toHaveURL(/\/articulos$/);
  });

  test("buscador: Ctrl+K, acciones por palabras, páginas y registros de Velneo; Enter abre", async ({ page }) => {
    await page.goto(`${RUNTIME}/cuadro`);
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const paleta = page.getByRole("dialog", { name: "Buscar" });
    const entrada = paleta.getByRole("combobox");
    await expect(entrada).toBeFocused();
    await entrada.fill("alta");
    await expect(paleta.getByRole("option", { name: "Nuevo artículo" })).toBeVisible();
    await entrada.fill("graf");
    await expect(paleta.getByRole("option", { name: "Gráficos" })).toBeVisible();
    // Registros: la estructura sale de la definición; del navegador solo lo escrito.
    const antes = (await peticionesVelneo()).length;
    await entrada.fill("pollo");
    await expect(paleta.getByRole("option", { name: /POLLO1/ })).toBeVisible();
    await expect(paleta.getByRole("option", { name: /POLLO2/ })).toContainText("2314234");
    const nuevas = (await peticionesVelneo()).slice(antes).map((p) => p.ruta);
    expect(nuevas.some((u) => /ART_M/.test(u))).toBe(true);
    await entrada.press("Enter");
    await expect(page).toHaveURL(/\/articulo\/2$/);
  });

  test("Escape cierra; «/» abre fuera de los campos", async ({ page }) => {
    await page.goto(`${RUNTIME}/cuadro`);
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("/");
    await expect(page.getByRole("dialog", { name: "Buscar" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Buscar" })).toHaveCount(0);
  });

  test("favoritos y recientes: la estrella lo pone en el menú; los recientes salen en el buscador vacío", async ({ page }) => {
    await page.goto(`${RUNTIME}/pestanas`);
    await page.goto(`${RUNTIME}/tarjetas`);
    await page.waitForLoadState("networkidle");
    const estrella = page.getByRole("button", { name: /favoritos/ });
    if ((await estrella.getAttribute("aria-pressed")) === "true") {
      await estrella.click();
      await page.waitForLoadState("networkidle");
    }
    await page.getByRole("button", { name: "Añadir a favoritos" }).click();
    await expect(page.getByRole("navigation", { name: "Menú" }).locator(".vf-favoritos").getByRole("link", { name: "Tarjetas" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const paleta = page.getByRole("dialog", { name: "Buscar" });
    await expect(paleta.locator(".vf-paleta-grupo", { hasText: "Recientes" })).toBeVisible();
    await expect(paleta.getByRole("option", { name: "Pestañas" })).toBeVisible();
    await page.keyboard.press("Escape");
    // Quitar
    await page.getByRole("button", { name: "Quitar de favoritos" }).click();
    await expect(page.locator(".vf-favoritos")).toHaveCount(0);
  });
});
