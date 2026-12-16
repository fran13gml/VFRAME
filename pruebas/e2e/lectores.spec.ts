import { readFileSync } from "node:fs";
import { escrituras, expect, RUNTIME, test } from "./apoyo";

/** Lectores y ficheros (LECTORES.md) contra el simulador. La cámara no hay en el navegador de pruebas: «Desde una foto». */

/** Una pistola escribe muy rápido y acaba con Intro. */
async function pistola(page: import("@playwright/test").Page, codigo: string) {
  await page.keyboard.type(codigo, { delay: 4 });
  await page.keyboard.press("Enter");
}

/** PNG de un código, generado aquí con el mismo motor (ZXing-C++). */
async function codigoPng(texto: string, formato: string, opciones = ""): Promise<Buffer> {
  const z = await import("zxing-wasm/full");
  const wasm = readFileSync(require.resolve("zxing-wasm/full/zxing_full.wasm"));
  await z.prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer }, fireImmediately: true });
  const r = await z.writeBarcode(texto, { format: formato as never, options: opciones, scale: 6 });
  return Buffer.from(await r.image!.arrayBuffer());
}

test.describe("lectores", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${RUNTIME}/lectores-prueba`);
    await page.waitForLoadState("networkidle");
  });

  test("pistola sin campo con foco: «Al escanear» de la página; lo tecleado a mano no cuenta", async ({ page }) => {
    await page.locator("h2").first().click();
    await pistola(page, "8412345678905");
    await expect(page.locator(".notificacion", { hasText: "pistola 8412345678905" })).toBeVisible();
    await page.keyboard.type("hola", { delay: 150 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    await expect(page.locator(".notificacion", { hasText: "pistola hola" })).toHaveCount(0);
  });

  test("escanear con pistola dentro del diálogo (no salta «Al escanear») e interpretar GS1", async ({ page }) => {
    await page.getByRole("button", { name: "Escanear" }).click();
    await expect(page.locator(".dialogo-escaner")).toBeVisible();
    await pistola(page, "0109506000134352172712311");
    await expect(page.locator("#dialogo-texto")).toHaveText("leído 0109506000134352172712311 (teclado)");
    await expect(page.locator(".notificacion", { hasText: "pistola" })).toHaveCount(0);
  });

  test("escanear desde una foto: QR con GS1 Digital Link y GS1 Data Matrix (motor ZXing servido por la app)", async ({ page }) => {
    const wasm: string[] = [];
    page.on("request", (r) => r.url().includes("/api/zxing/") && wasm.push(r.url()));
    await page.getByRole("button", { name: "Escanear" }).click();
    await page.locator(".dialogo-escaner input[type=file]").setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: await codigoPng("https://id.gs1.org/01/09506000134352/10/ABC", "QRCode") });
    await expect(page.locator("#dialogo-texto")).toHaveText("GS1 09506000134352 lote ABC (qr)");
    expect(wasm.some((u) => u.includes("zxing_reader.wasm"))).toBe(true);
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    await page.getByRole("button", { name: "Escanear" }).click();
    await page.locator(".dialogo-escaner input[type=file]").setInputFiles({ name: "dm.png", mimeType: "image/png", buffer: await codigoPng("(01)09506000134352(10)L7(17)271231", "DataMatrix", "gs1") });
    await expect(page.locator("#dialogo-texto")).toHaveText("GS1 09506000134352 lote L7 (datamatrix)");
  });

  test("ráfaga con pistola: sin repetidos, «Terminar»", async ({ page }) => {
    await page.getByRole("button", { name: "Ráfaga" }).click();
    for (const c of ["AAA111", "BBB222", "AAA111"]) {
      await pistola(page, c);
      await page.waitForTimeout(1600); // la misma lectura seguida solo cuenta una vez cada 1,5 s
    }
    await expect(page.locator(".escaner-aviso")).toContainText("Ya leído: AAA111");
    await expect(page.locator(".escaner-leidos strong")).toHaveText("2 leídos");
    await page.getByRole("button", { name: "Terminar" }).click();
    await expect(page.locator("#dialogo-texto")).toHaveText("ráfaga AAA111,BBB222");
  });

  test("inventario RFID en modo teclado: EPC únicos, lo que no es EPC se descarta, decodificar SGTIN-96", async ({ page }) => {
    await page.getByRole("button", { name: "RFID" }).click();
    await expect(page.locator(".dialogo-rfid")).toBeVisible();
    for (const t of ["3074257BF7194E4000001A85", "3074257bf7194e4000001a86", "3074257BF7194E4000001A85", "NO-ES-EPC"]) await pistola(page, t);
    await expect(page.locator(".rfid-contador strong")).toHaveText("2");
    await expect(page.locator(".rfid-contador")).toContainText("1 lecturas que no son EPC");
    await page.getByRole("button", { name: "Terminar" }).click();
    await expect(page.locator("#dialogo-texto")).toHaveText("2 etiquetas, primera 80614141123458 serie 6789");
  });

  test("elegir una imagen y guardarla en un campo objeto de Velneo", async ({ page }) => {
    await page.getByRole("button", { name: "Subir foto" }).click();
    await page.locator(".dialogo-ficheros input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: await codigoPng("hola", "QRCode") });
    await expect(page.locator(".notificacion", { hasText: "guardado foto.png" })).toBeVisible();
    const w = await escrituras();
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ metodo: "PATCH" });
    expect(String((w[0]!.cuerpo as { fields: { IMG: string } }).fields.IMG)).toMatch(/^data:image\/png;base64,iVBOR/);
  });

  test("un tipo no permitido no se acepta", async ({ page }) => {
    await page.getByRole("button", { name: "Subir foto" }).click();
    await page.locator(".dialogo-ficheros input[type=file]").setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(page.locator(".dialogo-ficheros [role=alert]")).toContainText("tipo no permitido");
    expect(await escrituras()).toEqual([]);
  });

  test("generar un GS1-128 (motor de escritura) y guardarlo", async ({ page }) => {
    await page.getByRole("button", { name: "Generar código" }).click();
    await expect(page.locator(".notificacion", { hasText: "código guardado" })).toBeVisible();
    const w = await escrituras();
    expect(String((w[0]!.cuerpo as { fields: { IMG: string } }).fields.IMG)).toMatch(/^data:image\/png;base64,/);
  });

  test("/api/fichero rechaza otro origen y una instrucción que no existe", async ({ request }) => {
    const r1 = await request.post(`${RUNTIME}/api/fichero`, { headers: { origin: "https://malo.example" }, data: {} });
    expect(r1.status()).toBe(403);
    const r2 = await request.post(`${RUNTIME}/api/fichero`, {
      headers: { origin: RUNTIME },
      data: { pagina: "lectores_prueba", conexion: { control: "bSubir", senal: "alPulsar" }, cadena: ["SUBIR"], ruta: [0, "siOk", 5], clave: "1", fichero: "data:image/png;base64,AAAA" },
    });
    expect(r2.status()).toBe(403);
    expect(await escrituras()).toEqual([]);
  });
});
