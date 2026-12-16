import { expect, fallarVelneo, peticionesVelneo, reiniciarVelneo, RUNTIME, test } from "./apoyo";

type Page = import("@playwright/test").Page;
const aviso = (p: Page) => p.locator(".rejilla .aviso-error");

/** Deja el cortacircuitos del runtime cerrado para las pruebas siguientes (espera de 1,5 s en las pruebas). */
async function recuperar(page: Page) {
  await reiniciarVelneo();
  await page.waitForTimeout(1700);
  await page.goto(`${RUNTIME}/articulos`);
  await expect(page.locator(".rejilla tbody tr")).toHaveCount(4);
}

test.describe("Velneo lento o caído", () => {
  // El servidor apunta cada fallo de conexión en su registro (y Next lo reenvía a la consola en desarrollo).
  test.use({ ignorarErrores: [/\[vframe\] velneo/] });
  test("lento: la página no se cuelga; la lista dice que no ha llegado a tiempo y lo demás se ve", async ({ page }) => {
    await fallarVelneo({ retrasoMs: 20_000, ruta: "ART_M/records?" });
    const t0 = Date.now();
    await page.goto(`${RUNTIME}/articulos`);
    await expect(aviso(page)).toContainText("tarda demasiado");
    expect(Date.now() - t0, "plazo de la página: 3 s en las pruebas").toBeLessThan(10_000);
    await expect(page.locator(".barra-rejilla, .rejilla")).not.toHaveCount(0);
    await recuperar(page);
  });

  test("caído: tras varios fallos ya no se insiste (cortacircuitos) y se recupera solo", async ({ page }) => {
    await fallarVelneo({ estado: 503 });
    await expect(async () => {
      await page.goto(`${RUNTIME}/articulos`);
      await expect(aviso(page)).toContainText("Velneo no responde", { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    // Abierto: la página sale al momento y no llega ninguna petición a Velneo.
    const antes = (await peticionesVelneo()).length;
    const t0 = Date.now();
    await page.reload();
    await expect(aviso(page)).toContainText("Velneo no responde");
    expect(Date.now() - t0).toBeLessThan(5000);
    expect((await peticionesVelneo()).length).toBe(antes);
    // Velneo vuelve: pasado el tiempo de espera, la primera página lo comprueba y todo sigue.
    await recuperar(page);
  });

  test("diagnóstico: una ruta que no es la API (404 vacío) y una clave rechazada se explican", async ({ page }) => {
    await fallarVelneo({ estado: 404, cuerpoVacio: true });
    await page.goto(`${RUNTIME}/articulos`);
    await expect(aviso(page)).toContainText("no como una API de Velneo");
    await expect(aviso(page)).toContainText("servicio HTTPS");
    await reiniciarVelneo();
    await fallarVelneo({ estado: 401 });
    await page.goto(`${RUNTIME}/articulos`);
    await expect(aviso(page)).toContainText("no acepta la clave de la API");
    await reiniciarVelneo();
  });

  test("al guardar con Velneo caído, se dice y no se pierde lo escrito", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo/1`);
    const nombre = page.locator("[data-nodo='c_name'] input");
    await expect(nombre).toHaveValue("Artículo Ejemplo");
    await fallarVelneo({ estado: 503 });
    await nombre.fill("No se pierde");
    await page.click("button[type=submit]");
    await expect(page.locator(".aviso-error, .aviso.error, [role=alert]").first()).toContainText("Velneo");
    await expect(nombre).toHaveValue("No se pierde");
    await recuperar(page);
  });
});
