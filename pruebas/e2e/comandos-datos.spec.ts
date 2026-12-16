import { escrituras, expect, peticionesVelneo, RUNTIME, test } from "./apoyo";

/** Comandos de datos y diálogos de la tanda 2 (CATALOGO-COMANDOS.md §6) contra el simulador. */
test.describe("comandos de datos", () => {
  test("Cargar lista de una tabla: filtros, orden y campos de la definición; total", async ({ page }) => {
    await page.goto(`${RUNTIME}/datos-prueba`);
    await page.getByRole("button", { name: "Cargar lista" }).click();
    const texto = page.locator(".dialogo p");
    await expect(texto).toContainText(/^n=\d+ total=\d+$/);
    const [, n, total] = /n=(\d+) total=(\d+)/.exec((await texto.textContent()) ?? "")!;
    expect(Number(n)).toBeGreaterThan(0);
    expect(n).toBe(total);
    const p = (await peticionesVelneo()).filter((x) => x.ruta.includes("ART_M/records?"));
    const ultima = decodeURIComponent(p.at(-1)!.ruta);
    expect(ultima).toContain("sort=-NAME");
    expect(ultima).toContain("fields=NAME");
    // «Entre» con solo el desde: mayor o igual.
    expect(ultima).toMatch(/filter\[PVP\]\[gte\]=0/);
    expect(ultima).toMatch(/filter\[NAME\]\[notEmpty\]/);
  });

  test("Cargar lista de una búsqueda: sus variables; las vacías no se envían", async ({ page }) => {
    await page.goto(`${RUNTIME}/datos-prueba`);
    await page.getByRole("button", { name: "Cargar búsqueda" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("b=0");
    const q = (await peticionesVelneo()).filter((x) => x.ruta.includes("queries/EXS_ALT")).at(-1)!;
    expect(q.ruta).toContain("PRE=999999");
    expect(q.ruta).not.toContain("ALM=");
  });

  test("Pedir datos (obligatorio), ¿ya existe? y alta; cancelar no graba", async ({ page }) => {
    await page.goto(`${RUNTIME}/datos-prueba`);
    await page.getByRole("button", { name: "Alta pidiendo datos" }).click();
    const d = page.locator(".dialogo-datos");
    await expect(d.getByRole("heading")).toHaveText("Nuevo artículo");
    await d.getByRole("button", { name: "Aceptar" }).click();
    await expect(d.getByText("Obligatorio")).toBeVisible();
    await d.getByLabel(/Nombre/).fill("Artículo de prueba e2e");
    await d.getByRole("button", { name: "Aceptar" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("alta Artículo de prueba e2e");
    const w = await escrituras();
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ metodo: "POST", cuerpo: { fields: { NAME: "Artículo de prueba e2e" } } });
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    // Otra vez el mismo nombre: ya existe, no se graba.
    await page.getByRole("button", { name: "Alta pidiendo datos" }).click();
    await d.getByLabel(/Nombre/).fill("Artículo de prueba e2e");
    await d.getByRole("button", { name: "Aceptar" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("ya existe");
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    await page.getByRole("button", { name: "Alta pidiendo datos" }).click();
    await d.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.locator(".notificacion", { hasText: "cancelado" })).toBeVisible();
    expect(await escrituras()).toHaveLength(1);
  });

  test("Confirmar escribiendo: el botón no se activa hasta escribir la palabra", async ({ page }) => {
    await page.goto(`${RUNTIME}/datos-prueba`);
    await page.getByRole("button", { name: "Borrar todo" }).click();
    const confirmar = page.locator(".dialogo").getByRole("button", { name: "Confirmar" });
    await expect(confirmar).toBeDisabled();
    await page.locator(".dialogo input").fill("borrar");
    await expect(confirmar).toBeDisabled();
    await page.locator(".dialogo input").fill("BORRAR");
    await confirmar.click();
    await expect(page.locator(".dialogo p")).toHaveText("confirmado");
  });
});
