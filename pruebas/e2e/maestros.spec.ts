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
    const lecturas = (await peticionesVelneo()).filter((p) => p.ruta.includes("FAM_M"));
    expect(lecturas).toHaveLength(3);
  });
});
