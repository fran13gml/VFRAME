import { expect, fallarVelneo, peticionesVelneo, reiniciarVelneo, RUNTIME, test } from "./apoyo";

/** Páginas de la app de pruebas, cada una con sus componentes que piden datos (listas, fichas, KPI, gráficos, líneas, combos). */
const PAGINAS = ["/articulos", "/controles", "/cuadro", "/graficos", "/tarjetas", "/lineas", "/pestanas", "/articulo/1", "/formularios/1", "/pasos/1"];

test.describe("plan de datos", () => {
  for (const ruta of PAGINAS) {
    test(`${ruta}: ninguna lectura se pide dos veces a Velneo`, async ({ page }) => {
      await page.goto(`${RUNTIME}${ruta}`);
      await page.waitForLoadState("networkidle");
      await reiniciarVelneo(); // solo cuenta una carga completa, ya compilada
      await page.reload();
      await page.waitForLoadState("networkidle");
      await expect(page.locator(".vf-esqueleto")).toHaveCount(0);
      const lecturas = (await peticionesVelneo()).filter((p) => p.metodo === "GET").map((p) => p.ruta);
      const repetidas = lecturas.filter((r, i) => lecturas.indexOf(r) !== i);
      expect(repetidas, `lecturas: ${lecturas.join("\n")}`).toEqual([]);
    });
  }

  test("los gráficos e indicadores de una misma fuente comparten una sola lectura completa", async ({ page }) => {
    await page.goto(`${RUNTIME}/graficos`);
    await page.waitForLoadState("networkidle");
    await reiniciarVelneo();
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".vf-esqueleto")).toHaveCount(0);
    const completas = (await peticionesVelneo()).filter((p) => p.metodo === "GET" && p.ruta.includes("limit=500"));
    // Cuatro gráficos de la fuente: antes, cuatro lecturas completas con campos distintos; ahora una con la unión.
    expect(completas).toHaveLength(1);
    expect(decodeURIComponent(completas[0]!.ruta)).toContain("fields=ALT_TIM,EMP,FAM,PVP");
    // Y nada más: la lista de la página solo la usan los gráficos, así que su primera página no se pide.
    expect((await peticionesVelneo()).filter((p) => p.metodo === "GET")).toHaveLength(1);
  });

  test("lo que tarda llega aparte: el marco y lo demás se ven ya, con un esqueleto en su sitio", async ({ page }) => {
    test.info().annotations.push({ type: "nota", description: "solo las lecturas completas de ART_M (las de los indicadores y el gráfico) van lentas" });
    await page.goto(`${RUNTIME}/cuadro`);
    await page.waitForLoadState("networkidle");
    // Los indicadores y el gráfico leen la fuente entera (limit=500); la lista de la página, 20 filas.
    await fallarVelneo({ retrasoMs: 2000, ruta: "limit=500" });
    const t0 = Date.now();
    await page.reload({ waitUntil: "commit" });
    await expect(page.locator(".vf-esqueleto").first()).toBeVisible();
    await expect(page.locator("nav, .marco, header").first()).toBeVisible();
    const marco = Date.now() - t0;
    await expect(page.locator(".vf-esqueleto")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator(".vf-kpi-valor").first()).not.toHaveText("—");
    expect(marco, "el marco no espera a lo lento").toBeLessThan(2000);
    await reiniciarVelneo();
  });
});
