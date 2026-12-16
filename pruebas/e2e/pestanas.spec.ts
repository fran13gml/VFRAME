import { expect, peticionesVelneo, RUNTIME, test } from "./apoyo";

type Page = import("@playwright/test").Page;
const pestanas = (p: Page, nodo: string) =>
  p.locator(`[data-nodo='${nodo}'] [role=tab]`).evaluateAll((es) => es.map((e) => (e.getAttribute("aria-selected") === "true" ? "*" : "") + (e.textContent ?? "").trim()));
const listas = async () => (await peticionesVelneo()).filter((x) => x.metodo === "GET" && x.ruta.includes("ART_M/records?"));

test.describe("pestañas", () => {
  test("carga diferida, URL con historial, teclado, comando y rol", async ({ page }) => {
    await page.goto(`${RUNTIME}/pestanas`);
    await expect(page.locator("[data-nodo='t'] [role=tab]").first()).toBeVisible();
    const alCargar = (await listas()).length;
    expect((await pestanas(page, "t"))[0]).toMatch(/^\*/);

    // Clic en una pestaña cerrada: se piden sus datos y queda en la URL
    await page.click("[data-nodo='t'] [role=tab]:has-text('Caros')");
    await page.waitForURL(/t\.t=carosT/);
    await expect.poll(async () => (await listas()).length).toBeGreaterThan(alCargar);
    expect((await pestanas(page, "t")).find((x) => x.startsWith("*"))).toContain("Caros");

    // Atrás: vuelve la primera
    await page.goBack();
    await expect.poll(async () => (await pestanas(page, "t"))[0]).toMatch(/^\*/);

    // Teclado en unas pestañas sin diferida
    await page.locator("[data-nodo='t2'] [role=tab]").first().focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await pestanas(page, "t2"))[1]).toMatch(/^\*/);

    // «Activar subcontrol» desde un manejador
    await page.click("text=Ir a Caros");
    await page.waitForURL(/t\.t=carosT/);

    // Enlace a una pestaña de otro rol → la primera
    await page.goto(`${RUNTIME}/pestanas?t.t=soloOtro`);
    await expect.poll(async () => (await pestanas(page, "t"))[0]).toMatch(/^\*/);
  });

  test("mismo registro en dos pestañas: lo escrito no se pierde al cambiar", async ({ page }) => {
    await page.goto(`${RUNTIME}/pestanas`);
    const visible = () => page.locator("[data-nodo='t3'] [role=tabpanel]:not([hidden]) input").first();
    await expect(visible()).toBeVisible();
    await visible().fill("Editado sin guardar");
    await page.click("[data-nodo='t3'] [role=tab]:has-text('Referencia')");
    await page.waitForURL(/t3\.t=fb/);
    await page.click("[data-nodo='t3'] [role=tab]:has-text('Nombre')");
    await expect(visible()).toHaveValue("Editado sin guardar");
    // Pestañas dentro de una ficha: todos los paneles pintados
    expect(await page.locator("[data-nodo='t2'] [role=tabpanel] input").count()).toBeGreaterThan(1);
  });
});
