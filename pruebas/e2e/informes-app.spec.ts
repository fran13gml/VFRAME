import { EDITOR, RUNTIME, expect, peticionesVelneo, reiniciarVelneo, test } from "./apoyo";
import { URL_IMPRESOR } from "./rutas.mjs";

/** Informes de la app (INFORMES-DISENO.md, I1): parámetros, grupos con maestro, totales, paginador y la pestaña del editor. */
test.describe("informes de la app", () => {
  test("pide el parámetro que falta, agrupa por familia con totales y pagina", async ({ page }) => {
    await page.goto(`${RUNTIME}/vf-informe/articulos`);
    await expect(page.getByRole("heading", { name: "Artículos por familia" })).toBeVisible();
    // El formulario de parámetros manda a la misma dirección con el valor.
    await page.getByLabel(/Desde el artículo/).fill("1");
    await page.getByRole("button", { name: "Ver informe" }).click();
    await expect(page.locator(".vf-informe")).toHaveAttribute("data-paginas", "1");
    // Un número no válido que llega por la URL lo rechaza el servidor.
    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=abc`);
    await expect(page.getByText("No es un número")).toBeVisible();

    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=1`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-paginas", "1");
    const pagina = informe.locator(".vf-inf-pagina").first();
    // Orden por familia (1, SUM, VTA), nombre del maestro, totales por grupo y final, «Página X de Y».
    await expect(pagina).toContainText("Familia General");
    await expect(pagina).toContainText("Familia Suministros");
    await expect(pagina).toContainText("Familia Venta");
    const textos = await pagina.locator(".vf-inf-t").allInnerTexts();
    const i = (t: string) => textos.indexOf(t);
    expect(i("Familia General")).toBeLessThan(i("Familia Suministros"));
    expect(i("Familia Suministros")).toBeLessThan(i("Familia Venta"));
    expect(textos).toEqual(expect.arrayContaining(["Código", "Artículo", "PVP", "Total Familia", "100,00", "30,00", "40,00", "Total", "170,00", "Página 1 de 1"]));
    await expect(page.getByRole("button", { name: "Imprimir" })).toBeEnabled();

    // El filtro con el parámetro llega a Velneo: desde el 2, sin el artículo 1.
    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=2`);
    await expect(informe).toHaveAttribute("data-paginas", "1");
    await expect(informe).not.toContainText("Familia General");
    await expect(informe).toContainText("70,00");
  });

  test("varias fuentes: cada artículo con los de su familia (vinculada) y una lista suelta en el resumen", async ({ page }) => {
    await reiniciarVelneo();
    await page.goto(`${RUNTIME}/vf-informe/familias`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-paginas", "1");
    const textos = await informe.locator(".vf-inf-t").allInnerTexts();
    expect(textos).toEqual([
      "Artículo Artículo Ejemplo",
      "De su familia",
      "Nombre",
      "PVP",
      "Artículo Ejemplo / ",
      "100,00",
      "Total",
      "100,00",
      "Artículo POLLO1",
      "De su familia",
      "Nombre",
      "PVP",
      "POLLO1 / VTA1111",
      "20,00",
      "POLLO2 / VTA1111",
      "20,00",
      "Total",
      "40,00",
      "Catálogo completo",
      "Artículo",
      "Cuántos",
      "Artículo Ejemplo",
      "1",
      "POLLO1",
      "2",
      "POLLO2",
      "3",
      "SUMINSR",
      "4",
      "Total",
      "4",
    ]);
    // La vinculada sin filtros propios se pide por familia (no la tabla entera).
    const lecturas = (await peticionesVelneo()).filter((x) => x.metodo === "GET" && x.ruta.includes("ART_M/records"));
    expect(lecturas.some((x) => decodeURIComponent(x.ruta).includes("filter[FAM]"))).toBe(true);
  });

  test("PDF en el servidor con el impresor: pase de un solo uso, tamaño de la página del informe", async ({ page, request }) => {
    const r = await request.get(`${RUNTIME}/api/vf-informe/articulos?minimo=1&formato=pdf&descargar=1`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toBe("application/pdf");
    expect(r.headers()["content-disposition"]).toContain("attachment");
    expect(r.headers()["content-disposition"]).toContain(encodeURIComponent("Artículos por familia.pdf"));
    const pdf = await r.body();
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(1);
    // A4 vertical (595 × 842 puntos): el tamaño lo pone el @page del informe.
    const caja = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(pdf.toString("latin1"));
    expect(caja).not.toBeNull();
    expect(Math.abs(Number(caja![3]) - 595.3)).toBeLessThan(2);
    expect(Math.abs(Number(caja![4]) - 841.9)).toBeLessThan(2);

    // El impresor abrió la página del informe con un pase y esperó al paginador.
    const pedido = ((await (await fetch(`${URL_IMPRESOR}/__impresor`)).json()) as { url: string; espera: string }[]).at(-1)!;
    expect(pedido.url).toMatch(/\/vf-informe\/articulos\?minimo=1&_vf_impresion=[A-Za-z0-9_-]{43}$/);
    expect(pedido.espera).toBe("window.vfInformeListo === true");
    // El pase ya está gastado: no vale para nadie más.
    await page.goto(pedido.url.replace(/^http:\/\/127\.0\.0\.1:\d+/, RUNTIME));
    await expect(page.getByText("El pase de impresión no vale")).toBeVisible();
  });

  test("Excel y CSV con los mismos grupos y totales; lote de documentos", async ({ page, request }) => {
    const csv = await request.get(`${RUNTIME}/api/vf-informe/articulos?minimo=1&formato=csv`);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    const lineas = (await csv.text()).replace(/^\ufeff/, "").trim().split("\r\n");
    expect(lineas[0]).toBe("Código;Artículo;PVP");
    expect(lineas).toEqual(expect.arrayContaining(["Familia General", "1;Artículo Ejemplo;100", "Total Familia;;100", "Total;;170"]));
    const xlsx = await request.get(`${RUNTIME}/api/vf-informe/articulos?minimo=1&formato=xlsx`);
    const cuerpo = await xlsx.body();
    expect(cuerpo.subarray(0, 2).toString()).toBe("PK");
    expect(cuerpo.toString("utf8")).toContain("<v>170</v>");
    // Parámetros que no valen: 400 con el motivo.
    expect((await request.get(`${RUNTIME}/api/vf-informe/articulos?minimo=abc&formato=csv`)).status()).toBe(400);
    expect((await request.get(`${RUNTIME}/api/vf-informe/articulos?minimo=1&formato=doc`)).status()).toBe(400);

    // Lote: un documento por valor del parámetro, cada uno con su «Página X de Y».
    await page.goto(`${RUNTIME}/vf-informe/articulos?minimo=1&minimo=3`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-documentos", "2");
    await expect(informe).toHaveAttribute("data-paginas", "2");
    await expect(informe.locator(".vf-inf-pagina").nth(0)).toContainText("170,00");
    await expect(informe.locator(".vf-inf-pagina").nth(1)).toContainText("Página 1 de 1");
    await expect(informe.locator(".vf-inf-pagina").nth(1)).not.toContainText("Familia General");
    await expect(page.getByRole("link", { name: "PDF" })).toBeVisible();
  });

  test("un informe que no existe da 404", async ({ page }) => {
    const r = await page.goto(`${RUNTIME}/vf-informe/noexiste`);
    expect(r?.status()).toBe(404);
  });

  test("editor: crear con el asistente, cambiar columnas y ver la vista previa con datos de muestra", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Informes/ }).click();
    const vista = page.getByRole("region", { name: "Informes" });
    await expect(vista.locator(".propios-item").first()).toContainText("Artículos por familia");

    await vista.getByLabel("Tabla del nuevo informe").selectOption("ART_M");
    await vista.getByLabel("Agrupar por").selectOption("FAM");
    await vista.getByLabel("Nombre del nuevo informe").fill("Catálogo");
    await vista.getByRole("button", { name: "Crear con el asistente" }).click();
    await expect(vista.getByLabel("Nombre del informe")).toHaveValue("Catálogo");
    await expect(vista.locator(".informe-columnas tbody tr").first()).toBeVisible();
    const antes = await vista.locator(".informe-columnas tbody tr").count();
    await vista.getByLabel("Campo para una columna nueva").selectOption("PVP");
    await vista.getByRole("button", { name: "Añadir", exact: true }).click();
    await expect(vista.locator(".informe-columnas tbody tr")).toHaveCount(antes + 1);

    await vista.getByRole("tab", { name: "Vista previa" }).click();
    const previa = vista.locator(".informe-vista");
    await expect(previa).toContainText("datos de muestra");
    await expect(previa.locator(".vf-inf-pagina").first()).toContainText("Catálogo");
    await expect(previa.locator(".vf-inf-pagina").first()).toContainText(/Página 1 de \d+/);

    // Definición en JSON: un error se señala y no se aplica.
    await vista.getByRole("tab", { name: "Definición" }).click();
    const json = vista.getByLabel("Definición del informe en JSON");
    await json.fill("{ roto");
    await vista.getByRole("button", { name: "Aplicar" }).click();
    await expect(vista.getByRole("alert")).toContainText("JSON no válido");

    // Deshacer vuelve atrás (la columna añadida).
    await vista.getByRole("button", { name: "Descartar" }).click();
    await page.keyboard.press("Control+z");
    await vista.getByRole("tab", { name: "General y columnas" }).click();
    await expect(vista.locator(".informe-columnas tbody tr")).toHaveCount(antes);
  });
});
