import { EDITOR, expect, test } from "./apoyo";

test.describe("datos de la página (editor)", () => {
  test("qué pide cada página a Velneo: llamadas, lecturas enteras aparte, avisos y saltar al componente", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.click(".paginas-carpetas .arbol-principal[title^='/graficos']");
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Datos de la página/ }).click();
    const d = page.locator("[aria-label='Datos de la página']");
    // Cuatro gráficos de la misma fuente: una sola lectura entera, con la unión de campos.
    const entera = d.locator("tr[data-tipo='completa']");
    await expect(entera).toHaveCount(1);
    for (const c of ["ALT_TIM", "EMP", "FAM", "PVP"]) await expect(entera.locator(".dp-campos")).toContainText(c);
    await expect(d.locator(".dp-resumen")).toContainText("0 llamadas a Velneo al abrir");
    await expect(d.locator(".dp-resumen")).toContainText("1 lectura entera aparte");
    await expect(d.locator("tr.dp-noSePide[data-tipo='lista']")).toContainText("Solo la leen entera");
    // Clic en quien la usa: se selecciona ese componente.
    await entera.locator(".dp-usos button").first().click();
    await expect(page.locator(".lado-der, .panel").first()).toBeVisible();
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Datos de la página/ }).click();

    await page.click(".paginas-carpetas .arbol-principal[title^='/pestanas']");
    await expect(d.locator(".dp-resumen")).toContainText("sin pedir");
    await expect(d.locator("tr.dp-noSePide").first()).toContainText(/se pide al abrirla|no ve/);
  });
});
