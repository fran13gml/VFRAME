import { escrituras, expect, peticionesVelneo, RUNTIME, test } from "./apoyo";

test.describe("controles de la ficha (combo, buscador de maestro, opciones, interruptor)", () => {
  test("combos con teclado, dependiente, obligatorio, guardar y valor trucado rechazado", async ({ page }) => {
    await page.goto(`${RUNTIME}/controles`);
    await expect(page.locator("#c-iva")).toBeVisible();
    const oculto = (c: string) => page.inputValue(`input[type=hidden][name='c:${c}']`);
    const opciones = page.locator("[role=listbox] [role=option]");

    // Estática con teclado
    await page.click("#c-iva");
    await expect(page.locator("[role=listbox]")).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await oculto("REG_IVA_VTA")).not.toBe("");

    // Lista: escribir filtra; «Al cambiar» avisa
    await page.click("#c-fam");
    await page.keyboard.type("sum");
    await expect(opciones).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect.poll(() => oculto("FAM")).toBe("SUM");

    // Dependiente: el maestro se pide filtrado por la familia elegida
    await page.click("#c-mat");
    await expect(opciones.first()).toBeVisible();
    await expect
      .poll(async () => (await peticionesVelneo()).map((x) => decodeURIComponent(x.ruta)).some((r) => r.includes("filter[FAM]") && r.includes("SUM")))
      .toBe(true);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await oculto("TIP_MAT")).not.toBe("");

    // Cambiar la familia vacía el dependiente
    await page.click("#c-fam");
    await page.locator("[role=option]", { hasText: "Venta" }).click();
    await expect.poll(() => oculto("TIP_MAT")).toBe("");

    // Obligatorio vacío: el navegador no deja guardar
    await page.click("button:has-text('Guardar')");
    expect(await page.evaluate(() => (document.querySelector("#c-prv") as HTMLInputElement).validationMessage)).not.toBe("");

    // Maestro: escribir busca
    await page.click("#c-prv");
    await page.keyboard.type("pollo");
    await expect(opciones.first()).toContainText(/POLLO/i);
    await page.keyboard.press("Enter");
    expect(await oculto("PRV")).not.toBe("");

    // Opciones e interruptor
    await page.click(".vf-opcion:has-text('Kilos')");
    await page.click("#c-web");
    await expect(page.locator("#c-web")).toBeChecked();

    await page.click("button:has-text('Guardar')");
    await expect.poll(async () => (await escrituras()).length).toBe(1);
    const [g] = await escrituras();
    expect(g!.cuerpo.fields).toMatchObject({ FAM: "VTA", WEB_VIS: true });

    // Valor trucado en el navegador: el servidor lo rechaza y no graba.
    // En una página recién cargada (tras guardar, la ficha se recarga y borraría el valor trucado).
    await expect(page.locator(".notificacion", { hasText: "Guardado" }).first()).toBeVisible();
    await page.reload();
    await expect(page.locator("#c-iva")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
      const fam = document.querySelector("input[name='c:FAM']") as HTMLInputElement;
      fam.value = "TRUCO";
      fam.form!.requestSubmit();
    });
    await expect(page.locator(".notificacion, .dialogo, .aviso-error, .ficha-avisos", { hasText: /no es una de las opciones/ }).first()).toBeVisible();
    expect(await escrituras()).toHaveLength(1);
  });
});
