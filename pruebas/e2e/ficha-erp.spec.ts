import { expect, RUNTIME, test } from "./apoyo";

test.describe("ficha ERP (U3)", () => {
  test("título con el registro, identificación arriba, «Más datos» plegado, cambios sin guardar y Ctrl+S", async ({ page }) => {
    await page.goto(`${RUNTIME}/ficha-erp/1`);
    const ficha = page.locator(".ficha-erp");
    const nombre = await page.locator("[data-nodo='campo_name'] input").inputValue();
    await expect(ficha.locator(".ficha-erp-titulo")).toHaveText(nombre);
    await expect(ficha.locator(".ficha-erp-migas")).toHaveText("Ficha ERP");
    // Identificación arriba; el resto en el cuerpo; lo de «más» plegado.
    await expect(ficha.locator(".ficha-erp-identificacion [data-nodo='campo_ref']")).toBeVisible();
    await expect(ficha.locator(".ficha-erp-rejilla [data-nodo='campo_pvp']")).toBeVisible();
    await expect(ficha.locator("[data-nodo='campo_cod_bar']")).toBeHidden();
    await ficha.getByText("Más datos").click();
    await expect(ficha.locator("[data-nodo='campo_cod_bar']")).toBeVisible();
    // Anchos por tipo: el precio es corto.
    await expect(ficha.locator(".ficha-erp-rejilla .campo-ancho-corto[data-nodo='campo_pvp']")).toHaveCount(1);
    // La acción principal va en la barra.
    await expect(ficha.locator(".ficha-erp-acciones").getByRole("button", { name: "Revisar" })).toBeVisible();
    // Cambios sin guardar → Ctrl+S guarda y el aviso se va.
    await expect(ficha.getByText("Cambios sin guardar")).toHaveCount(0);
    await page.locator("[data-nodo='campo_ref'] input").fill("REF-ERP");
    await expect(ficha.getByText("Cambios sin guardar")).toBeVisible();
    await page.keyboard.press("Control+s");
    await expect(page.locator(".notificacion").last()).toContainText(/Guardado/);
    await expect(ficha.getByText("Cambios sin guardar")).toHaveCount(0);
    // Eliminar va en «⋯».
    // En una máquina lenta (CI) el clic puede llegar antes de que la página sea interactiva: se repite hasta que abre.
    await expect(async () => {
      await ficha.getByLabel("Más acciones").click();
      await expect(ficha.getByRole("menuitem", { name: "Eliminar" })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
  });

  test("errores junto al campo, Esc avisa si hay cambios y las líneas cuentan en su pestaña", async ({ page }) => {
    await page.goto(`${RUNTIME}/ficha-erp/1`);
    const ficha = page.locator(".ficha-erp");
    // Las líneas van en su pestaña, con la cuenta.
    const pestana = ficha.getByRole("tab", { name: /Líneas/ });
    await expect(pestana.locator(".ficha-erp-cuenta-pestana")).toHaveText(/^\d+$/);
    // Obligatorio vacío: el error sale junto al campo y en el resumen; al escribir, se va.
    await page.locator("[data-nodo='campo_nom_tpv'] input").fill("");
    await page.keyboard.press("Control+s");
    const campo = page.locator("[data-nodo='campo_nom_tpv']");
    await expect(campo).toHaveAttribute("data-error-campo", "es obligatorio");
    await expect(campo.locator("input")).toHaveAttribute("aria-invalid", "true");
    await expect(ficha.locator(".ficha-errores")).toContainText("es obligatorio");
    await ficha.locator(".ficha-errores").getByRole("button").click();
    await expect(campo.locator("input")).toBeFocused();
    await page.keyboard.type("TPV");
    await expect(campo).not.toHaveAttribute("data-error-campo");
    // Esc con cambios: pregunta; «Seguir editando» se queda.
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Escape");
    const pregunta = page.getByRole("dialog").or(page.getByRole("alertdialog"));
    await expect(pregunta).toContainText("Hay cambios sin guardar");
    await pregunta.getByRole("button", { name: "Seguir editando" }).click();
    await expect(page).toHaveURL(/ficha-erp\/1/);
  });

  test("alta: «Nuevo registro» y chip «Nuevo»", async ({ page }) => {
    await page.goto(`${RUNTIME}/ficha-erp`);
    const ficha = page.locator(".ficha-erp");
    await expect(ficha.locator(".ficha-erp-titulo")).toHaveText("Nuevo registro");
    await expect(ficha.locator(".ficha-erp-nuevo")).toHaveText("Nuevo");
    await expect(ficha.getByLabel("Más acciones")).toHaveCount(0);
  });
});
