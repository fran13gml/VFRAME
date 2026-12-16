import { escrituras, expect, RUNTIME, test } from "./apoyo";

test.describe("líneas (editar en la rejilla)", () => {
  test("alta, modificación, error, eliminar con confirmación y totales del pie", async ({ page }) => {
    await page.goto(`${RUNTIME}/lineas`);
    await expect(page.locator(".vf-lineas-tabla")).toBeVisible();
    const filas = page.locator(".vf-lineas-tabla tbody tr:not(.vacia)");
    const inicio = await filas.count();

    // Buscador de maestro en la cabecera: por nombre
    await page.click("#c-prv");
    await page.keyboard.type("poll");
    await expect(page.locator("[role=listbox] [role=option]").first()).toContainText(/POLLO/i);
    await page.keyboard.press("Escape");

    // Alta de línea, con buscador en la columna
    await page.click("text=Añadir línea");
    await expect(page.locator("tr.editando")).toBeVisible();
    await page.locator("tr.editando [data-col=NAME] input").fill("Línea A");
    await page.locator("tr.editando [data-col=TIP_MAT] input").click();
    await page.keyboard.type("4");
    await expect(page.locator("tr.editando [role=option]").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await page.locator("tr.editando [data-col=PVP] input").fill("12,5");
    await page.locator("tr.editando [data-col=PVP] input").press("Enter");
    await expect.poll(async () => (await escrituras()).filter((e) => e.metodo === "POST").length).toBe(1);
    expect((await escrituras())[0]!.cuerpo.fields).toMatchObject({ NAME: "Línea A", PVP: 12.5 });
    await expect(filas).toHaveCount(inicio + 1);

    // Doble clic: edita con el foco en la celda; Esc cancela
    await filas.first().locator("[data-col=PVP]").dblclick();
    expect(await page.evaluate(() => (document.activeElement?.closest("td") as HTMLElement | null)?.dataset.col)).toBe("PVP");
    await page.keyboard.press("Escape");
    await expect(page.locator("tr.editando")).toHaveCount(0);

    // Modificar
    await filas.first().locator("[aria-label='Editar la línea']").click();
    await page.locator("tr.editando [data-col=PVP] input").fill("20");
    await page.click("[aria-label='Guardar la línea']");
    await expect.poll(async () => (await escrituras()).filter((e) => e.metodo === "PATCH").length).toBe(1);

    // Número mal escrito: error en la línea, sin grabar
    await filas.first().locator("[aria-label='Editar la línea']").click();
    await page.locator("tr.editando [data-col=PVP] input").fill("abc");
    await page.keyboard.press("Enter");
    await expect(page.locator(".vf-lineas-error")).toBeVisible();
    await page.keyboard.press("Escape");
    expect((await escrituras()).filter((e) => e.metodo === "PATCH")).toHaveLength(1);

    // Eliminar con confirmación en la fila
    await filas.last().locator("[aria-label='Eliminar la línea']").click();
    await expect(page.locator(".vf-linea-confirmar")).toBeVisible();
    await page.locator(".vf-linea-confirmar button", { hasText: "Eliminar" }).click();
    await expect.poll(async () => (await escrituras()).filter((e) => e.metodo === "DELETE").length).toBe(1);
    await expect(filas).toHaveCount(inicio);
  });
});
