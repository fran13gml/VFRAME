import { EDITOR, IMPRESOR, RUNTIME, cambiarEnVelneo, expect, peticionesVelneo, reiniciarVelneo, test } from "./apoyo";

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
    const pedido = ((await (await fetch(`${IMPRESOR}/__impresor`)).json()) as { url: string; espera: string }[]).at(-1)!;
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
    // Se abre en «Diseño», con las bandas de la tabla rápida en gris.
    await expect(vista.locator(".disenador .de-la-tabla").first()).toBeVisible();
    await vista.getByRole("tab", { name: "General y columnas" }).click();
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
  test("diseñador: convertir la tabla, arrastrar un campo, mover, propiedades, copiar, fuentes y listas, deshacer", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Informes/ }).click();
    const vista = page.getByRole("region", { name: "Informes" });
    await vista.locator(".propios-item", { hasText: "Artículos por familia" }).click();
    const dis = vista.locator(".disenador");
    // La tabla rápida se ve en gris hasta convertirla.
    await expect(dis.locator(".de-la-tabla").first()).toBeVisible();
    await dis.getByRole("button", { name: "Convertir la tabla en bandas" }).click();
    await expect(dis.locator(".de-la-tabla")).toHaveCount(0);
    await expect(dis.locator('[data-ranura="detalle:0"] .disenador-elemento')).not.toHaveCount(0);

    // Arrastrar un campo de Velneo al título.
    const titulo = dis.locator('[data-ranura="titulo"] .disenador-banda');
    await dis.locator(".disenador-campo", { hasText: "REF" }).dragTo(titulo, { targetPosition: { x: 200, y: 10 } });
    const nuevo = titulo.locator('.disenador-elemento[data-id="ref1"]');
    await expect(nuevo).toContainText("=#REF");
    await expect(dis.locator('[data-elemento="ref1"]')).toBeVisible();
    const x = dis.getByLabel("X (mm)");
    const x0 = Number(await x.inputValue());

    // Mover con el ratón (ajuste a 1 mm; a 100 %, 3,2 px por mm) y con las flechas.
    await dis.getByLabel("Zoom").selectOption("1");
    await nuevo.click();
    const caja = (await nuevo.boundingBox())!;
    await page.mouse.move(caja.x + 5, caja.y + 3);
    await page.mouse.down();
    await page.mouse.move(caja.x + 5 + 3.2 * 10, caja.y + 3, { steps: 4 });
    await page.mouse.up();
    await expect(x).toHaveValue(String(x0 + 10));
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowRight");
    await expect(x).toHaveValue(String(x0 + 16));

    // Propiedades: texto fijo, negrita.
    await dis.getByLabel("Contenido").selectOption("fijo");
    const texto = dis.getByLabel("Texto", { exact: true });
    await texto.fill("Referencias");
    await texto.press("Enter");
    await expect(nuevo).toHaveText("Referencias");
    await dis.getByRole("checkbox", { name: "Negrita" }).check();
    await expect(nuevo).toHaveCSS("font-weight", "700");

    // Una fórmula rota no se guarda.
    await dis.getByLabel("Contenido").selectOption("formula");
    const formula = dis.getByLabel("Fórmula", { exact: true });
    await formula.fill("#REF +");
    await expect(dis.locator(".inf-error")).toBeVisible();
    await formula.fill("#REF + ' ·'");
    await formula.press("Enter");
    await expect(nuevo).toContainText("=#REF + ' ·'");

    // Copiar y pegar, y borrar.
    await nuevo.click();
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect(titulo.locator(".disenador-elemento")).toHaveCount(3);
    await page.keyboard.press("Delete");
    await expect(titulo.locator(".disenador-elemento")).toHaveCount(2);

    // Datos: otra fuente y, en el detalle, una lista vinculada de ella.
    await vista.getByRole("tab", { name: "Datos" }).click();
    await vista.getByLabel("Nombre de la fuente nueva").fill("otros");
    await vista.getByLabel("Tabla de la fuente nueva").selectOption("ART_M");
    await vista.getByRole("button", { name: "Añadir fuente" }).click();
    await expect(vista.locator('[data-fuente="otros"]')).toBeVisible();
    await vista.getByRole("button", { name: "Acumulada" }).click();
    await expect(vista.locator('[data-variable="total1"]')).toBeVisible();
    await vista.getByRole("tab", { name: "Diseño" }).click();
    await dis.locator('[data-ranura="detalle:0"] .disenador-nombre').click();
    await dis.getByRole("button", { name: "Lista de otra fuente" }).click();
    await dis.getByLabel("Vinculada por").selectOption("FAM");
    await expect(dis.locator(".disenador-lista")).toContainText("Lista de otros · FAM = #ID");
    const vinculo = dis.getByLabel("Igual a (fila de la banda)");
    await vinculo.fill("#FAM");
    await vinculo.press("Enter");
    await expect(dis.locator(".disenador-lista")).toContainText("FAM = #FAM");

    // La vista previa pinta la lista de la otra fuente.
    await vista.getByRole("tab", { name: "Vista previa" }).click();
    await expect(vista.locator(".informe-vista .vf-inf-pagina").first()).toBeVisible();

    // Deshacer: vuelve el último cambio (el vínculo).
    await vista.getByRole("tab", { name: "Diseño" }).click();
    await page.keyboard.press("Control+z");
    await expect(dis.locator(".disenador-lista")).toContainText("FAM = #ID");
  });
  test("IA de informes: nuevo con IA (corrige un campo que no existe), cambio en el abierto, pregunta; asistentes de fichas y documento", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Informes/ }).click();
    const vista = page.getByRole("region", { name: "Informes" });

    // Nuevo con IA: la primera propuesta usa un campo que no existe; el juez se lo devuelve y la IA lo corrige.
    await vista.getByLabel("Tipo del nuevo informe").selectOption("ia");
    const nuevo = vista.getByRole("region", { name: "Describe el informe nuevo" });
    await nuevo.getByLabel("Describe el informe nuevo").fill("listado de artículos, aunque lo pida mal");
    await nuevo.getByRole("button", { name: "Pedir a la IA" }).click();
    await expect(nuevo.locator(".informe-ia-explicacion")).toHaveText("Corregido: el precio es #PVP.");
    await expect(nuevo.locator(".informe-vista .vf-inf-pagina").first()).toContainText("Listado de artículos");
    await nuevo.getByRole("button", { name: "Aceptar la propuesta" }).click();
    await expect(vista.getByLabel("Nombre del informe")).toHaveValue("Listado de artículos (IA)");

    // Un cambio en el abierto: la IA recibe el informe y devuelve el entero con el cambio.
    await vista.locator(".informe-ia-caja > summary").click();
    const caja = vista.getByRole("region", { name: "IA de informes" });
    await caja.getByLabel("Pide a la IA").fill("añade un subtítulo");
    await caja.getByRole("button", { name: "Pedir a la IA" }).click();
    await expect(caja.locator(".informe-ia-explicacion")).toHaveText("He añadido un subtítulo debajo del título.");
    await caja.getByRole("button", { name: "Aceptar la propuesta" }).click();
    await expect(vista.locator('.disenador [data-ranura="titulo"] .disenador-elemento[data-id="subtitulo_ia"]')).toHaveText("Subtítulo de la IA");
    // Aceptar es un cambio normal: Ctrl+Z lo deshace.
    await vista.locator(".disenador-lienzo").focus();
    await page.keyboard.press("Control+z");
    await expect(vista.locator('.disenador [data-elemento], .disenador .disenador-elemento[data-id="subtitulo_ia"]')).toHaveCount(0);

    // Una pregunta: contesta con texto y no propone nada.
    await caja.getByLabel("Pide a la IA").fill("¿por qué sale en blanco?");
    await caja.getByRole("button", { name: "Pedir a la IA" }).click();
    await expect(caja.locator(".informe-ia-respuesta")).toHaveAttribute("data-propuesta", "no");
    await expect(caja.locator(".informe-ia-explicacion")).toContainText("el filtro deja fuera todas las filas");

    // Asistente de fichas.
    await vista.getByLabel("Tipo del nuevo informe").selectOption("fichas");
    await vista.getByLabel("Tabla del nuevo informe").selectOption("ART_M");
    await vista.getByRole("button", { name: "Crear con el asistente" }).click();
    await expect(vista.getByLabel("Nombre del informe")).toHaveValue(/Fichas de/);
    await vista.getByRole("tab", { name: "Vista previa" }).click();
    await expect(vista.locator(".informe-vista .vf-inf-pagina").first()).toBeVisible();

    // Documento: en este esquema ART_M no tiene líneas; FAM_M sí (ART_M apunta a ella).
    await vista.getByLabel("Tipo del nuevo informe").selectOption("documento");
    await vista.getByLabel("Tabla del nuevo informe").selectOption("FAM_M");
    await expect(vista.getByLabel("Tabla de las líneas")).toContainText("ART_M");
    await vista.getByRole("button", { name: "Crear con el asistente" }).click();
    await vista.getByRole("tab", { name: "Datos" }).click();
    await expect(vista.locator('[data-fuente="cabecera"]')).toContainText("Registro");
    await expect(vista.locator('[data-fuente="lineas"]')).toContainText("la recorre el detalle");

    // Estilos con nombre.
    await vista.getByLabel("Nombre del estilo nuevo").fill("destacado");
    await vista.getByRole("button", { name: "Estilo", exact: true }).click();
    await vista.locator('[data-estilo="destacado"]').getByRole("checkbox", { name: "Negrita" }).check();
    await expect(vista.locator('[data-estilo="destacado"] .inf-muestra-estilo')).toHaveCSS("font-weight", "700");
  });
  test("etiquetas: rejilla desde la etiqueta N, copias, códigos en SVG, imagen de un campo incrustada, marca de agua y PDF", async ({ page, request }) => {
    await reiniciarVelneo();
    await cambiarEnVelneo(2, { COD_BAR: "8412345678905" });
    await cambiarEnVelneo(3, { COD_BAR: "84ABC" });
    await page.goto(`${RUNTIME}/vf-informe/etiquetas?empezar=2`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-paginas", "1");
    const pagina = informe.locator(".vf-inf-pagina").first();
    // 4 artículos y el 1 con dos copias: 5 etiquetas, empezando en la 2.ª (columna 2).
    const nombres = pagina.locator(".vf-inf-t");
    await expect(nombres).toHaveCount(5);
    await expect(nombres.first()).toHaveAttribute("style", /left:72mm;top:2.5mm/);
    await expect(nombres.nth(1)).toHaveAttribute("style", /left:142mm;top:2.5mm/);
    await expect(nombres.nth(2)).toHaveAttribute("style", /left:2mm;top:39.5mm/); // 4.ª etiqueta: fila 2
    // Los códigos vienen dibujados del servidor (SVG); el EAN que no vale se avisa y queda como recuadro.
    await expect(pagina.locator('img[alt="ART-1"]')).toHaveCount(2);
    await expect(pagina.locator('img[alt="ART-1"]').first()).toHaveAttribute("src", /^data:image\/svg\+xml;base64,/);
    await expect(pagina.locator('img[alt="8412345678905"]')).toHaveCount(1);
    await expect(pagina.locator(".vf-inf-hueco", { hasText: "84ABC" })).toHaveCount(1);
    await expect(page.locator(".vf-informe-avisos")).toContainText("No se pudo generar el código ean13 de «84ABC»");
    // Las fotos (artículos 2, 3 y 4; el 1 no tiene), descargadas con la clave del rol e incrustadas: el impresor
    // no necesita red ni cookie. Cada una se pide una vez.
    await expect(pagina.locator('img[src^="data:image/jpeg;base64,"]')).toHaveCount(3);
    const fotos = (await peticionesVelneo()).filter((x) => x.metodo === "GET" && /ART_M\/records\/\d+\/IMG/.test(x.ruta)).map((x) => /records\/(\d+)\//.exec(x.ruta)![1]);
    expect(fotos.sort()).toEqual(["2", "3", "4"]);
    await expect(pagina.locator(".vf-inf-marca")).toHaveText("MUESTRA");

    const pdf = await request.get(`${RUNTIME}/api/vf-informe/etiquetas?empezar=2&formato=pdf`);
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("editor: asistente de etiquetas, el detalle con el tamaño de la etiqueta, código y formato condicional, marca de agua", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Informes/ }).click();
    const vista = page.getByRole("region", { name: "Informes" });
    await vista.getByLabel("Tipo del nuevo informe").selectOption("etiquetas");
    await vista.getByLabel("Hoja de etiquetas").selectOption("a4_2x7");
    await vista.getByLabel("Tabla del nuevo informe").selectOption("ART_M");
    await vista.getByRole("button", { name: "Crear con el asistente" }).click();
    await expect(vista.getByLabel("Nombre del informe")).toHaveValue("Etiquetas de artículos");

    // El detalle se dibuja como una etiqueta de 99,1 mm y trae su código de barras (COD_BAR, Code 128).
    const detalle = vista.locator('.disenador [data-ranura="detalle:0"] .disenador-banda');
    await expect(detalle).toHaveClass(/es-etiqueta/);
    await expect(vista.locator('.disenador-elemento[data-id="codigo"]')).toContainText("Code 128 · #COD_BAR");

    // Formato condicional en el nombre: en negrita si el precio pasa de 50.
    await vista.locator('.disenador-elemento[data-id="nombre"]').click();
    await vista.getByRole("button", { name: "Condición" }).click();
    const cond = vista.getByLabel("Condición 1", { exact: true });
    await cond.fill("#PVP > 50");
    await cond.press("Enter");
    await vista.getByRole("checkbox", { name: "Cursiva (condición 1)" }).check();
    await vista.getByRole("tab", { name: "Definición" }).click();
    await expect(vista.getByLabel("Definición del informe en JSON")).toHaveValue(/"estiloSi": \[\s*\{\s*"si": "#PVP > 50",\s*"estilo": \{[^}]*"cursiva": true/);

    // Marca de agua y rejilla desde «Datos».
    await vista.getByRole("tab", { name: "Datos" }).click();
    await expect(vista.getByRole("checkbox", { name: /Es una hoja de etiquetas/ })).toBeChecked();
    await expect(vista.getByLabel("Columnas", { exact: true })).toHaveValue("2");
    await vista.getByRole("checkbox", { name: "Marca de agua en todas las páginas" }).check();

    // Vista previa: los códigos dibujados en el navegador (mismo ZXing), la marca de agua, 7 × 2 por hoja.
    await vista.getByRole("tab", { name: "Vista previa" }).click();
    const previa = vista.locator(".informe-vista");
    await expect(previa.locator(".vf-inf-marca").first()).toHaveText("BORRADOR");
    await expect(previa.locator('img[src^="data:image/svg+xml;base64,"]').first()).toBeVisible();
    await expect(previa.locator(".vf-inf-pagina").first().locator('img[src^="data:image/svg+xml"]')).toHaveCount(14);
  });
  test("análisis: gráfico dibujado en el servidor, tabla cruzada con totales y otro informe dentro", async ({ page, request }) => {
    await reiniciarVelneo();
    await page.goto(`${RUNTIME}/vf-informe/analisis`);
    const informe = page.locator(".vf-informe");
    await expect(informe).toHaveAttribute("data-paginas", /\d+/);
    // El gráfico llega como SVG (ECharts en el servidor) con sus categorías del maestro.
    const img = informe.locator('img[alt="PVP por familia"]');
    await expect(img).toHaveCount(1);
    const svg = await img.evaluate((e) => decodeURIComponent(escape(atob((e as HTMLImageElement).src.split(",")[1]!))));
    for (const t of ["<svg", "General", "Suministros", "Venta", "100,00"]) expect(svg).toContain(t);
    // Tabla cruzada: familias × gama, con la columna y la fila de totales.
    const textos = await informe.locator(".vf-inf-t").allInnerTexts();
    expect(textos).toEqual(expect.arrayContaining(["PVP por familia y gama", "Familia", "Baratos", "Caros", "Total"]));
    const desde = textos.indexOf("PVP por familia y gama");
    expect(textos.slice(desde, desde + 6)).toEqual(["PVP por familia y gama", "Familia", "Baratos", "Caros", "Total", "General"]);
    expect(textos.at(-1)).toBe("170,00"); // total general
    // El subinforme «Artículos por familia» desde el 3, dentro del título, con su sangría y sus totales.
    const i = textos.indexOf("Análisis de artículos");
    expect(textos.slice(i + 1, i + 4)).toEqual(["Código", "Artículo", "PVP"]);
    expect(textos.indexOf("Total")).toBeGreaterThan(i);
    const codigo = informe.locator(".vf-inf-t", { hasText: /^Código$/ }).first();
    await expect(codigo).toHaveAttribute("style", /left:17mm/); // margen 12 + sangría 5
    // El subinforme leyó ART_M con su filtro (ID ≥ 3).
    expect((await peticionesVelneo()).some((x) => x.metodo === "GET" && /ART_M\/records\?.*filter%5BID%5D%5Bgte%5D=3/.test(x.ruta))).toBe(true);
    const csv = await (await request.get(`${RUNTIME}/api/vf-informe/analisis?formato=csv`)).text();
    expect(csv).toContain("Baratos");
  });

  test("editor: gráfico, tabla cruzada y subinforme en el diseñador, y la vista previa los dibuja", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Informes/ }).click();
    const vista = page.getByRole("region", { name: "Informes" });
    await vista.locator(".propios-item", { hasText: "Análisis de artículos" }).click();
    const dis = vista.locator(".disenador");
    await expect(dis.locator('.disenador-elemento[data-id="g"]')).toContainText("Barras · por #FAM.NAME");
    await expect(dis.locator(".disenador-cruzada")).toContainText("Tabla cruzada precios");
    await expect(dis.locator(".disenador-subinforme")).toContainText("Subinforme articulos · minimo = 3");

    // Cambiar el gráfico a tarta y añadir una serie.
    await dis.locator('.disenador-elemento[data-id="g"]').click();
    await dis.getByLabel("Tipo de gráfico").selectOption("tarta");
    await dis.getByRole("button", { name: "Serie", exact: true }).click();
    await expect(dis.getByLabel("Serie 2", { exact: true })).toHaveValue("Serie 2");
    await dis.getByRole("button", { name: "Quitar la serie 2" }).click();

    // En el título, otra tabla cruzada; y el subinforme con otro parámetro.
    await dis.getByRole("button", { name: /^Título/ }).click();
    await dis.getByRole("button", { name: "Tabla cruzada", exact: true }).click();
    const filas = dis.getByLabel("En las filas (cruzada1)");
    await filas.fill("#FAM");
    await filas.press("Enter");
    const param = dis.getByLabel("Desde el artículo * (desde3)");
    await param.fill("2");
    await param.press("Enter");
    await expect(dis.locator(".disenador-subinforme")).toContainText("minimo = 2");

    // Vista previa: el gráfico dibujado en el navegador (mismo ECharts), la tabla cruzada y el subinforme con datos de muestra.
    await vista.getByRole("tab", { name: "Vista previa" }).click();
    const previa = vista.locator(".informe-vista");
    await expect(previa.locator('img[alt="PVP por familia"]')).toHaveAttribute("src", /^data:image\/svg\+xml;base64,/);
    await expect(previa).toContainText("PVP por familia y gama");
    await expect(previa).toContainText("Código"); // cabecera de columnas del subinforme
    await page.keyboard.press("Control+z");
  });
});
