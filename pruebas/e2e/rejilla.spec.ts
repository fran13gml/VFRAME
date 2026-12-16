import { consulta, expect, RUNTIME, test } from "./apoyo";

const filas = (p: import("@playwright/test").Page) => p.locator(".rejilla tbody tr");

test.describe("rejilla", () => {
  test("búsqueda rápida, chips, filtros del panel y orden por cabecera", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    await expect(page.locator(".barra-rejilla")).toBeVisible();
    await expect(filas(page)).toHaveCount(4);

    await page.fill(".buscar-rejilla input", "articulo");
    await page.waitForURL(/articulos\.q=articulo/);
    await expect(page.locator(".chip")).toBeVisible();
    await expect(filas(page)).toHaveCount(1);
    await expect(filas(page).first()).toContainText("Artículo Ejemplo");

    await page.click(".chip button");
    await page.waitForURL((u) => !u.search.includes("articulos.q"));
    await expect(page.locator(".chip")).toHaveCount(0);
    await expect(filas(page)).toHaveCount(4);

    await page.click("text=Filtros");
    const precio = page.locator("[aria-label=Filtros] .filtro-campo:has(label:text('Precio')) input");
    await precio.nth(0).fill("10,5");
    await precio.nth(1).fill("60");
    await page.click("text=Aplicar");
    await page.waitForURL(/PVP\.d=10%2C5/);
    // 20, 20 y 30 están entre 10,5 y 60; 100 no.
    await expect(filas(page)).toHaveCount(3);

    await page.click("th >> text=Precio");
    await page.waitForURL(/articulos\.o=PVP/);
    await page.click("th >> text=Precio");
    await page.waitForURL(/articulos\.o=-PVP/);
    await expect(page.locator("th[aria-sort]")).toHaveAttribute("aria-sort", "descending");
    await expect(filas(page).first()).toContainText("SUMINSR");
    expect(consulta(page)).toContain("PVP.d=10,5&articulos.f.PVP.h=60");
  });

  test("un filtro por un campo que no se ve, metido a mano en la URL, no se aplica", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos?rejilla.mv=-&articulos.f.EMP=001`);
    await expect(page.locator(".barra-rejilla")).toBeVisible();
    await expect(page.locator(".chip")).toHaveCount(0);
    await expect(filas(page)).toHaveCount(4);
  });
});
