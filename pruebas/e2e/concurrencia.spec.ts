import { cambiarEnVelneo, eliminarEnVelneo, escrituras, expect, RUNTIME, test } from "./apoyo";

type Page = import("@playwright/test").Page;
/** Lo que grabó la app (sin el cambio de «la otra persona», que también pasa por el simulador). */
const deLaApp = async () => (await escrituras()).slice(1).map((e) => e.cuerpo.fields);
const campo = (p: Page, id: string) => p.locator(`[data-nodo='${id}'] input`);

test.describe("concurrencia: dos personas en el mismo registro", () => {
  test("un campo que no toqué no pisa el cambio de otra persona", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo/1`);
    await expect(campo(page, "c_name")).toHaveValue("Artículo Ejemplo");
    await cambiarEnVelneo(1, { PVP: 77 }); // otra persona cambia el precio
    await campo(page, "c_name").fill("Artículo cambiado");
    await page.click("button[type=submit]");
    await expect.poll(deLaApp).toEqual([{ NAME: "Artículo cambiado" }]);
    // El precio de la otra persona sigue (la ficha se recarga con él)
    await expect(campo(page, "c_pvp")).toHaveValue(/77/);
  });

  test("los dos cambiamos el mismo campo: aviso con lo de cada uno; «Guardar lo mío» lo graba", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo/1`);
    await expect(campo(page, "c_pvp")).toBeVisible();
    await cambiarEnVelneo(1, { PVP: 77 });
    await campo(page, "c_pvp").fill("55");
    await campo(page, "c_name").fill("Con conflicto");
    await page.click("button[type=submit]");
    const panel = page.locator(".ficha-conflicto");
    await expect(panel).toBeVisible();
    await expect(panel.locator("tbody tr")).toHaveCount(1);
    await expect(panel.locator("tbody tr")).toContainText("100");
    await expect(panel.locator("tbody tr")).toContainText("77");
    await expect(panel.locator("tbody tr")).toContainText("55");
    expect(await deLaApp(), "no se graba nada mientras haya conflicto").toEqual([]);
    await panel.getByRole("button", { name: "Guardar lo mío" }).click();
    await expect.poll(deLaApp).toEqual([{ NAME: "Con conflicto", PVP: 55 }]);
    await expect(panel).toHaveCount(0);
  });

  test("«Quedarme con lo suyo» recarga la ficha con sus datos y no graba", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo/1`);
    await expect(campo(page, "c_pvp")).toBeVisible();
    await cambiarEnVelneo(1, { PVP: 77 });
    await campo(page, "c_pvp").fill("55");
    await page.click("button[type=submit]");
    await page.locator(".ficha-conflicto").getByRole("button", { name: /Quedarme con lo suyo/ }).click();
    await expect(campo(page, "c_pvp")).toHaveValue(/77/);
    expect(await deLaApp()).toEqual([]);
  });

  test("el registro lo eliminó otra persona: lo dice claro", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo/1`);
    await campo(page, "c_name").fill("Otro nombre");
    await eliminarEnVelneo(1);
    await page.click("button[type=submit]");
    await expect(page.locator(".aviso", { hasText: "otra persona lo ha eliminado" })).toBeVisible();
  });
});

test.describe("concurrencia en líneas", () => {
  test("solo se graba lo tocado; si otra persona cambió lo mismo, se avisa y el segundo «Guardar» se queda con lo mío", async ({ page }) => {
    await page.goto(`${RUNTIME}/lineas`);
    const filas = page.locator(".vf-lineas-tabla tbody tr:not(.vacia)");
    await page.click("text=Añadir línea");
    await page.locator("tr.editando [data-col=NAME] input").fill("Línea A");
    await page.locator("tr.editando [data-col=PVP] input").fill("10");
    await page.locator("tr.editando [data-col=PVP] input").press("Enter");
    await expect.poll(async () => (await escrituras()).length).toBe(1);
    const dir = 5; // la siguiente del simulador (tiene 4)
    const linea = filas.filter({ hasText: "Línea A" });

    // 1. Otra persona cambia el precio; yo, el nombre → solo va el nombre
    await linea.locator("[aria-label='Editar la línea']").click();
    await cambiarEnVelneo(dir, { PVP: 99 });
    await page.locator("tr.editando [data-col=NAME] input").fill("Línea B");
    await page.click("[aria-label='Guardar la línea']");
    await expect.poll(async () => (await escrituras()).at(-1)?.cuerpo.fields).toEqual({ NAME: "Línea B" });

    // 2. Los dos cambiamos el precio → aviso; el segundo «Guardar» se queda con lo mío
    await expect(filas.filter({ hasText: "Línea B" })).toContainText("99");
    await filas.filter({ hasText: "Línea B" }).locator("[aria-label='Editar la línea']").click();
    await cambiarEnVelneo(dir, { PVP: 88 });
    await page.locator("tr.editando [data-col=PVP] input").fill("20");
    await page.click("[aria-label='Guardar la línea']");
    await expect(page.locator(".vf-lineas-error")).toContainText("Otra persona");
    const n = (await escrituras()).length;
    await page.click("[aria-label='Guardar la línea']");
    await expect.poll(async () => (await escrituras()).length).toBe(n + 1);
    expect((await escrituras()).at(-1)?.cuerpo.fields).toEqual({ PVP: 20 });
  });
});
