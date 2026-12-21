import { expect, peticionesVelneo, reiniciarVelneo, RUNTIME, test } from "./apoyo";

/** Campos de maestros (#FAM.NAME y columnas FAM.NAME): el servidor lee FAM_M por clave (PLAN-VERSION-INTERNA §2). */
test.describe("campos de maestros", () => {
  test("columna del maestro en la rejilla y #FAM.NAME en la ficha, con una lectura por familia", async ({ page }) => {
    await reiniciarVelneo();
    await page.goto(`${RUNTIME}/maestros-prueba/2`);
    await page.waitForLoadState("networkidle");

    const rejilla = page.locator(".rejilla-tabla").first();
    await expect(rejilla.locator("thead")).toContainText("Familia › Nombre");
    const fila = (id: string) => rejilla.locator("tbody tr", { has: page.locator("td", { hasText: new RegExp(`^${id}$`) }) });
    await expect(fila("1")).toContainText("General");
    await expect(fila("2")).toContainText("Venta");
    await expect(fila("3")).toContainText("Venta");
    await expect(fila("4")).toContainText("Suministros");

    // Ficha del artículo 2: el valor del maestro y una fórmula que lo usa.
    await expect(page.locator("[data-nodo=mp_familia]")).toContainText("Familia › Nombre");
    await expect(page.locator("[data-nodo=mp_familia]")).toContainText("Venta");
    await expect(page.getByText("Familia: Venta")).toBeVisible();

    // Agrupado por valor y con caché para toda la página: 3 familias distintas → 3 lecturas, aunque la ficha también la use.
    // (La ficha de familia de la página, fuente propia, pide «NAME,ID»; las lecturas de maestro, «ID,NAME».)
    const lecturas = (await peticionesVelneo()).filter((p) => p.ruta.includes("FAM_M") && p.ruta.includes("fields=ID%2CNAME"));
    expect(lecturas).toHaveLength(3);
  });
});

test.describe("comandos de maestros", () => {
  test("Leer ficha de maestro y Cargar plurales (por el índice del plural)", async ({ page }) => {
    await reiniciarVelneo();
    await page.goto(`${RUNTIME}/maestros-prueba/2`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Leer familia" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("Maestro: Venta");
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    await page.getByRole("button", { name: "Contar artículos" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("Artículos: 2");
    const lista = (await peticionesVelneo()).filter((p) => p.ruta.startsWith("/fwk_api/data/tables/ART_M/records?") && p.ruta.includes("filter"));
    expect(decodeURIComponent(lista.at(-1)!.ruta)).toContain("filter[FAM][eq]=VTA");
  });
});
