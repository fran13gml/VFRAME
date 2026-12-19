import { expect, peticionesVelneo, RUNTIME, test } from "./apoyo";

/** Imprimir informe, localizador, NFC, OCR y RFID por puerto serie (LECTORES.md §8-§11) contra el simulador. */
test.describe("informes, localizador y más lectores", () => {
  test.beforeEach(async ({ page }) => {
    // Lector RFID por puerto serie de mentira: manda líneas como un lector de sobremesa real («EPC:…,RSSI:…»).
    await page.addInitScript(() => {
      const lineas = ["EPC:3074257BF7194E4000001A85,RSSI:-48\r\n", "EPC:3074257BF7194E4000001A85,RSSI:-50\r\n", "basura sin epc\r\n", "EPC:3074257BF7194E4000001A86,RSSI:-61\r\n"];
      const puerto = {
        readable: null as ReadableStream<Uint8Array> | null,
        async open() {
          let k = 0;
          this.readable = new ReadableStream<Uint8Array>({
            async pull(c) {
              await new Promise((r) => setTimeout(r, 30));
              if (k < lineas.length) c.enqueue(new TextEncoder().encode(lineas[k++]!));
            },
          });
        },
        async close() {},
      };
      Object.defineProperty(navigator, "serial", { value: { getPorts: async () => [], requestPort: async () => puerto } });
    });
    await page.goto(`${RUNTIME}/informes-prueba`);
    await page.waitForLoadState("networkidle");
  });

  test("informe: vista previa del PDF del proceso; descargar; proceso sin PDF va a «Si falla»", async ({ page }) => {
    await page.getByRole("button", { name: "Vista previa" }).click();
    const vista = page.locator(".dialogo-pdf");
    await expect(vista).toBeVisible();
    await expect(vista.locator("strong")).toHaveText("pedido-7.pdf");
    await expect(vista.locator("iframe")).toHaveAttribute("src", /^blob:/);
    await vista.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.locator(".notificacion", { hasText: "vista cerrada" })).toBeVisible();

    const descarga = page.waitForEvent("download");
    await page.getByRole("button", { name: "Descargar informe" }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe("albaran.pdf");
    const ruta = await d.path();
    expect((await import("node:fs")).readFileSync(ruta!).subarray(0, 5).toString()).toBe("%PDF-");

    await page.getByRole("button", { name: "Informe sin PDF" }).click();
    await expect(page.locator("#dialogo-texto")).toHaveText("falló: El proceso FWK_INFORME no ha dejado el PDF en la variable PDF");
  });

  test("localizador: filtra al escribir (en el servidor, con la estructura de la definición), flechas e Intro", async ({ page }) => {
    await page.getByRole("button", { name: "Localizar", exact: true }).click();
    const d = page.locator(".dialogo-localizador");
    await expect(d.locator("h3")).toHaveText("Buscar artículo");
    await expect(d.locator("tbody tr").first()).toBeVisible();
    const todas = await d.locator("tbody tr").count();
    const nombre = (await d.locator("tbody tr").nth(1).locator("td").nth(1).textContent())!.trim();
    await d.getByRole("combobox").fill(nombre.slice(0, 6));
    const conFiltro = async () => (await peticionesVelneo()).filter((p) => decodeURIComponent(p.ruta).includes("filter[NAME][contains]")).at(-1);
    await expect.poll(conFiltro).toBeTruthy();
    await expect.poll(async () => d.locator("tbody tr").count()).toBeLessThanOrEqual(todas);
    const pet = (await conFiltro())!;
    expect(decodeURIComponent(pet.ruta)).toContain(`filter[NAME][contains]=${nombre.slice(0, 6)}`);
    expect(decodeURIComponent(pet.ruta)).toMatch(/fields=ID,NAME|fields=NAME,ID/);
    await d.getByRole("combobox").press("ArrowDown");
    await d.getByRole("combobox").press("ArrowUp");
    await d.getByRole("combobox").press("Enter");
    await expect(page.locator("#dialogo-texto")).toContainText(/^elegido .+ id \d+$/);
  });

  test("localizador por búsqueda de Velneo: lo escrito va a la variable de la búsqueda", async ({ page }) => {
    await page.getByRole("button", { name: "Localizar por búsqueda" }).click();
    const d = page.locator(".dialogo-localizador");
    await d.getByRole("combobox").fill("2");
    await expect.poll(async () => (await peticionesVelneo()).some((p) => p.ruta.includes("queries/EXS_ALT") && p.ruta.includes("ART=2"))).toBe(true);
    await expect(d.locator("tbody tr")).toHaveCount(1);
    await d.locator("tbody tr").first().dblclick();
    await expect(page.locator("#dialogo-texto")).toHaveText("búsqueda 2");
  });

  test("RFID por puerto serie: EPC dentro de cada línea, sin repetidos", async ({ page }) => {
    await page.getByRole("button", { name: "RFID serie" }).click();
    await page.getByRole("button", { name: "Conectar lector" }).click();
    await expect(page.locator(".rfid-contador strong")).toHaveText("2");
    await expect(page.locator(".rfid-contador")).toContainText("1 lecturas que no son EPC");
    await page.getByRole("button", { name: "Terminar" }).click();
    await expect(page.locator("#dialogo-texto")).toHaveText("serie 3074257BF7194E4000001A85,3074257BF7194E4000001A86");
  });

  test("NFC sin Web NFC (escritorio): «Si falla» con el motivo", async ({ page }) => {
    await page.getByRole("button", { name: "Leer NFC" }).click();
    await expect(page.locator("#dialogo-texto")).toContainText("falló: Este navegador no lee NFC");
  });

  test("leer texto (OCR en el navegador) desde una foto, corregir y extraer el lote con el patrón", async ({ page, context }) => {
    test.setTimeout(120_000);
    const otra = await context.newPage();
    await otra.setContent('<div style="font: bold 56px Arial; padding: 30px; background: #fff; color: #000; width: 900px">LOTE L4821 CAD 12/2027</div>');
    const imagen = await otra.locator("div").screenshot();
    await otra.close();
    const motor: string[] = [];
    page.on("request", (r) => r.url().includes("/api/ocr/") && motor.push(new URL(r.url()).pathname));
    await page.getByRole("button", { name: "Leer texto" }).click();
    await page.locator(".dialogo-escaner input[type=file]").setInputFiles({ name: "etiqueta.png", mimeType: "image/png", buffer: imagen });
    const leido = page.locator(".dialogo-escaner textarea");
    await expect(leido).toHaveValue(/L4821/, { timeout: 90_000 });
    expect(motor).toEqual(expect.arrayContaining(["/api/ocr/worker.min.js", "/api/ocr/idiomas/spa.traineddata.gz"]));
    await page.getByRole("button", { name: "Aceptar" }).click();
    await expect(page.locator("#dialogo-texto")).toHaveText("lote 4821");
  });
});
