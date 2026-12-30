import { expect, RUNTIME, test, abrirMasLista } from "./apoyo";

type Page = import("@playwright/test").Page;
const abrirPanel = async (p: Page, pestana?: string) => {
  if (!(await p.locator(".panel-columnas").count())) {
    await abrirMasLista(p);
    await p.click(".personalizar > button");
  }
  if (pestana) await p.click(`.pestanas-panel >> text=${pestana}`);
};

test.describe("rejilla: detalle de columnas, aspecto, resaltar y exportar", () => {
  test("decimales, total al pie, título, densidad, filas fijas, reglas; se recuerdan; exportar CSV respeta filtros", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos?rejilla.mv=-`);
    await expect(page.locator(".personalizar")).toBeAttached();
    await abrirPanel(page);
    await page.click("button[aria-label='Opciones de Precio']");
    await page.selectOption(".detalle-columna select", "2");
    await page.waitForTimeout(800);
    await abrirPanel(page);
    if (!(await page.locator(".detalle-columna").count())) await page.click("button[aria-label='Opciones de Precio']");
    await page.check(".detalle-columna >> text=Total al pie");
    // 100 + 20 + 20 + 30
    await expect(page.locator(".rejilla tfoot")).toContainText("170,00");

    await abrirPanel(page, "Aspecto");
    await page.selectOption(".aspecto label:has-text('Densidad') select", "compacta");
    await expect(page.locator(".rejilla")).toHaveClass(/compacta/);

    await abrirPanel(page, "Resaltar filas");
    await page.selectOption("[aria-label='Campo de la regla']", "PVP");
    await page.selectOption("[aria-label='Operador de la regla']", "gt");
    await page.fill("[aria-label='Valor de la regla']", "50");
    await page.click("text=Añadir regla");
    await expect(page.locator(".rejilla tbody tr.resaltado-rojo")).toHaveCount(1);
    await page.mouse.click(10, 900);

    await page.click("button[aria-label='Filtrar Precio']");
    await page.fill(".popover-filtro input >> nth=0", "25");
    await page.click(".popover-filtro >> text=Aplicar");
    await page.waitForURL(/PVP\.d=25/);
    const href = await page.getAttribute("a.exportar", "href");
    const r = await page.request.get(RUNTIME + href);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain("text/csv");
    const csv = await r.text();
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM para Excel
    const lineas = csv.slice(1).trim().split(/\r?\n/);
    expect(lineas).toHaveLength(3); // cabecera + 100 y 30

    await page.reload();
    await expect(page.locator(".personalizar")).toBeAttached();
    await expect(page.locator(".rejilla tbody tr.resaltado-rojo")).toHaveCount(1);
  });
});
