import { consulta, expect, RUNTIME, test } from "./apoyo";

type Page = import("@playwright/test").Page;
const filas = (p: Page) => p.locator("[data-nodo='rj'] tbody tr");
const chips = async (p: Page) => (await p.locator(".vf-filtros-chips .chip").allInnerTexts()).map((x) => x.replace("✕", "").trim());

test.describe("cuadro de mando: panel de filtros y barra de acciones", () => {
  // Sin periodo (pf.fecha=*): los datos de prueba tienen fechas fijas y «este mes» cambia con el reloj.
  test("filtros: familia, maestro, texto; chips; limpiar; parámetros no declarados no filtran", async ({ page }) => {
    await page.goto(`${RUNTIME}/cuadro?pf.fecha=*`);
    await expect(page.locator(".vf-filtros")).toBeVisible();
    await expect(filas(page)).toHaveCount(4);
    await expect(page.locator(".vf-kpi").first()).toBeVisible();

    await page.locator(".vf-filtro", { hasText: "Familia" }).locator("select").selectOption("VTA");
    await page.waitForURL(/pf\.familia=VTA/);
    await expect(filas(page)).toHaveCount(2);
    expect((await chips(page)).join()).toContain("Familia");

    await page.locator(".vf-filtros-chips .chip", { hasText: "Familia" }).getByRole("button").click();
    await expect(filas(page)).toHaveCount(4);

    const combo = page.locator(".vf-filtro", { hasText: "Artículo" }).locator("input").first();
    await combo.click();
    await combo.fill("poll");
    await page.locator(".vf-combo-lista li[role=option]", { hasText: "POLLO2" }).click();
    await expect(filas(page)).toHaveCount(1);

    await page.goto(`${RUNTIME}/cuadro?pf.fecha=*`);
    await page.locator(".vf-filtro", { hasText: "Nombre" }).locator("input").fill("pollo");
    await expect(filas(page)).toHaveCount(2);

    // Seguridad: un campo libre en la URL no filtra
    await page.goto(`${RUNTIME}/cuadro?pf.fecha=*&pf.PVP=30&pf.otro.d=1`);
    await expect(filas(page)).toHaveCount(4);
    expect(consulta(page)).toContain("pf.PVP=30");
  });

  test("barra: estado por selección, atajos, confirmación y menú «Más» al estrechar", async ({ page }) => {
    await page.goto(`${RUNTIME}/cuadro?pf.fecha=*`);
    await expect(page.locator(".vf-barra")).toBeVisible();
    const boton = (t: string) => page.locator(".vf-barra button", { hasText: t });
    await expect(boton("Editar")).toBeDisabled();
    await expect(boton("Borrar")).toBeDisabled();

    await filas(page).nth(1).locator("input.casilla-fila").click();
    await expect(boton("Editar")).toBeEnabled();
    await filas(page).nth(2).locator("input.casilla-fila").click();
    await expect(boton("Editar")).toBeDisabled(); // solo con una fila
    await expect(boton("Borrar")).toBeEnabled();

    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Delete");
    await expect(page.locator("dialog[open], [role=alertdialog], .vf-pregunta").first()).toBeVisible();
    await page.getByRole("button", { name: /^(Sí|Aceptar)$/ }).first().click();

    await page.locator(".vf-barra-seleccion button").click();
    await expect(page.locator("[data-nodo='rj'] input.casilla-fila:checked")).toHaveCount(0);

    // Estrecho (en el móvil el menú lateral pasa a cajón y deja el ancho entero a la página).
    await page.setViewportSize({ width: 520, height: 900 });
    await expect(page.locator(".vf-barra-mas")).toBeVisible();
    await page.locator(".vf-barra-mas").click();
    await page.locator(".vf-barra-desplegable button", { hasText: "Imprimir" }).click();
    await expect(page.locator(".vf-barra-desplegable")).toHaveCount(0);
  });
});
