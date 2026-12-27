import { EDITOR, expect, fallarVelneo, reiniciarVelneo, test } from "./apoyo";

type Page = import("@playwright/test").Page;

async function probar(page: Page) {
  await page.goto(`${EDITOR}/app/art`);
  await page.click("[role=tab] >> text=Velneo");
  await page.click("button:has-text('Probar conexión')");
  return page.locator("[role=dialog][aria-label='Probar conexión']");
}
const paso = (d: import("@playwright/test").Locator, id: string) => d.locator(`[data-paso='${id}']`);

test.describe("probar conexión (editor)", () => {
  test("paso a paso: todo bien, con los permisos de cada rol", async ({ page }) => {
    const d = await probar(page);
    await expect(d.locator(".diag-resumen")).toHaveText("Todo correcto");
    for (const id of ["servidor", "ruta", "clave", "permisos", "velocidad"]) await expect(paso(d, id)).toHaveClass(/diag-ok/);
    await expect(paso(d, "direccion")).toHaveClass(/diag-aviso/); // http en las pruebas: sin cifrar
    await expect(paso(d, "ruta")).toContainText("pide clave");
    await expect(d.locator("[data-rol='admin']")).toHaveClass(/diag-ok/);
    // La clave no llega al navegador
    expect(await page.content()).not.toContain("clave-de-pruebas");
  });

  test("piezas de Velneo: estado y scripts para pegar, con las carpetas de la app", async ({ page }) => {
    const d = await probar(page);
    await expect(d.locator("[data-pieza=tablaTemporal]")).toHaveClass(/diag-ok/);
    await expect(d.locator("[data-pieza=fwkDisco]")).toHaveClass(/diag-ok/);
    await expect(d.locator("[data-pieza=fwkDisco]")).toContainText("con las carpetas VFRAME");
    const descarga = page.waitForEvent("download");
    await d.locator("[data-pieza=fwkDisco]").getByRole("button", { name: "Descargar FWK_DISCO.js" }).click();
    const f = await descarga;
    expect(f.suggestedFilename()).toBe("FWK_DISCO.js");
    const { readFileSync } = await import("node:fs");
    const texto = readFileSync((await f.path())!, "utf8");
    expect(texto).toContain('VFRAME: "/opt/velneo/VFRAME"');
    expect(texto).toContain("OPERACIONES");
  });

  test("lo de la licencia sin HTTPS: dice que la ruta no responde como API y qué revisar", async ({ page }) => {
    const d = await probar(page);
    await expect(d.locator(".diag-resumen")).toHaveText("Todo correcto");
    await fallarVelneo({ estado: 404, cuerpoVacio: true });
    await d.locator("button:has-text('Probar otra vez')").click();
    await expect(d.locator(".diag-resumen")).toHaveText("Hay algo que revisar");
    await expect(paso(d, "servidor")).toHaveClass(/diag-ok/);
    await expect(paso(d, "ruta")).toHaveClass(/diag-error/);
    await expect(paso(d, "ruta")).toContainText("servicio HTTPS");
    await expect(paso(d, "clave")).toHaveClass(/diag-omitido/);
    await reiniciarVelneo();
  });
});
