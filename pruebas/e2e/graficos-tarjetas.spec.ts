import { expect, RUNTIME, test } from "./apoyo";

test.describe("gráficos, indicadores y tarjetas", () => {
  test("todos los gráficos se dibujan salvo el de JSON mal formado, que lo explica", async ({ page }) => {
    await page.goto(`${RUNTIME}/graficos`);
    await expect(page.locator(".vf-grafico").first()).toBeVisible();
    const total = await page.locator(".vf-grafico").count();
    expect(total).toBeGreaterThan(10);
    await expect(page.locator(".vf-grafico", { hasText: "JSON mal formado" })).toHaveCount(1);
    // Se dibujan al hacerse visibles: recorrer la página
    for (let y = 0; y < 6000; y += 800) {
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(150);
    }
    await expect.poll(() => page.locator(".vf-grafico-echarts.listo").count(), { timeout: 20_000 }).toBe(total - 1);
  });

  test("tarjetas e indicadores: plantillas, libre, kanban; clic y teclado", async ({ page }) => {
    await page.goto(`${RUNTIME}/tarjetas`);
    await expect(page.locator(".vf-kpi").first()).toBeVisible();
    expect(await page.locator(".vf-tarjeta").count()).toBeGreaterThan(5);
    await expect(page.locator(".vf-kanban-columna").first()).toBeVisible();
    await expect(page.locator("[data-nodo='t_libre'] a").first()).toHaveAttribute("href", /.+/);
    await page.locator("[data-nodo='t_basica'] .vf-tarjeta").first().click();
    await expect(page.locator(".notificacion").first()).toBeVisible();
    await page.locator("[data-nodo='k_proc'] [role=button]").press("Enter");
    await expect(page.locator(".notificacion").nth(1)).toBeVisible();
  });
});
