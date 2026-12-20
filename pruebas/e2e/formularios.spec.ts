import { consulta, escrituras, expect, RUNTIME, test } from "./apoyo";

test.describe("formularios reutilizables, subvista, pila y acordeón", () => {
  test("expansión, mismo registro, señal propia, carga diferida y recordado", async ({ page }) => {
    await page.goto(`${RUNTIME}/formularios/1`);
    await expect(page.locator("[data-nodo='ficha']")).toBeVisible();
    // Subvista fuera de ficha: su propia ficha con la clave del uso, sin «Guardar»
    await expect(page.locator("[data-nodo='svResumen']")).toContainText("Artículo Ejemplo");
    await expect(page.locator("[data-nodo='svResumen']")).toContainText("100,00");
    await expect(page.locator("[data-nodo='svResumen'] button[type=submit]")).toHaveCount(0);
    // Pila según el parámetro
    await expect(page.locator("[data-nodo='pila']")).toContainText("artículo 1");
    // Acordeón: formulario con entrada MINIMO=25 → 2 filas; la sección cerrada solo trae el total
    await expect(page.locator("[data-nodo='cRej'] tbody tr")).toHaveCount(2);
    await expect(page.locator("[data-seccion='sTodos']").first()).toContainText("4");
    await expect(page.locator("[data-nodo='rejTodos']")).toHaveCount(0);

    // Pestaña con el formulario dentro de la ficha: mismo registro, un solo <form>
    await page.getByRole("tab", { name: "Datos" }).click();
    const nombre = page.locator("[data-nodo='fNombre'] input");
    await expect(nombre).toHaveValue("Artículo Ejemplo");
    await expect(page.locator("[data-nodo='fModo']")).toContainText("ficha");
    await expect(page.locator("form:has([data-nodo='campoRef']):has([data-nodo='fNombre'])")).toHaveCount(1);

    // Señal propia del formulario → manejador de la página
    await page.getByRole("button", { name: "Revisar precio" }).click();
    await expect(page.locator(".notificacion").first()).toContainText("Revisar desde el formulario");

    // Guardar con el botón de la ficha graba el campo del formulario
    await nombre.fill("Artículo Ejemplo X");
    await page.locator("[data-nodo='ficha'] button[type=submit]").first().click();
    await expect.poll(async () => (await escrituras()).map((e) => [e.metodo, e.cuerpo.fields])).toEqual([["PATCH", { NAME: "Artículo Ejemplo X" }]]);

    // Abrir la sección cerrada: pide sus filas y queda en la URL
    await page.locator("[data-seccion='sTodos']").first().click();
    await expect(page.locator("[data-nodo='rejTodos'] tbody tr")).toHaveCount(4);
    expect(consulta(page)).toContain("ac.t=sCaros,sTodos");
    // Recordado por usuario
    await page.goto(`${RUNTIME}/formularios/1`);
    await expect(page.locator("[data-nodo='rejTodos'] tbody tr")).toHaveCount(4);
  });

  test("pila con otro registro y formulario no servible como página", async ({ page, request }) => {
    await page.goto(`${RUNTIME}/formularios/2`);
    await expect(page.locator("[data-nodo='pila']")).toContainText("otro");
    expect((await request.get(`${RUNTIME}/_formulario/masCaros`)).status()).toBe(404);
  });
});

test.describe("formulario por pasos", () => {
  test("validar, Intro, paso condicional, resumen, atrás, saltar y un solo guardado al finalizar", async ({ page }) => {
    const visible = page.locator(".vf-paso-panel:not([hidden]) .vf-paso-titulo");
    await page.goto(`${RUNTIME}/pasos/1`);
    await expect(visible).toHaveText("Datos");
    await expect(page.locator(".ficha-botones button[type=submit]")).toHaveCount(0);
    await expect(page.locator(".vf-pasos-item")).toHaveCount(4); // TPV_VIS = sí en el registro 1

    const nombre = page.locator("[data-nodo='cName'] input");
    await nombre.fill("");
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(visible).toHaveText("Datos");

    await nombre.fill("Artículo por pasos");
    await nombre.press("Enter");
    await expect(visible).toHaveText("Precio");
    expect(consulta(page)).toContain("ps.t=pPrecio");
    await expect(visible).toBeFocused();

    // Paso condicional
    const tpv = page.locator("[data-nodo='cTpv'] input[type=checkbox]");
    await tpv.uncheck();
    await expect(page.locator(".vf-pasos-item")).toHaveCount(3);
    await tpv.check();
    await expect(page.locator(".vf-pasos-item")).toHaveCount(4);

    await page.locator("[data-nodo='cPvp'] input").fill("12,5");
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(visible).toHaveText("TPV");
    await page.locator("[data-nodo='cPvpTpv'] input").fill("13");
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(visible).toHaveText("Resumen y confirmar");
    await expect(page.locator(".vf-paso-resumen")).toContainText("Artículo por pasos");
    await expect(page.locator(".vf-paso-resumen")).toContainText("12,5");

    await page.goBack();
    await expect(visible).toHaveText("TPV");
    await page.goForward();
    await page.locator(".vf-resumen-bloque").first().getByRole("button", { name: /Cambiar/ }).click();
    await expect(visible).toHaveText("Datos");
    await page.locator(".vf-pasos-item button").last().click();
    await expect(visible).toHaveText("Resumen y confirmar");

    await page.getByRole("button", { name: "Dar de alta" }).click();
    await expect.poll(async () => (await escrituras()).length).toBe(1);
    const [g] = await escrituras();
    expect(g!.metodo).toBe("PATCH");
    expect(g!.cuerpo.fields).toMatchObject({ NAME: "Artículo por pasos", PVP: 12.5, PVP_TPV: 13 });
  });

  test("con validación, una URL a un paso posterior lleva al primer paso con errores", async ({ page }) => {
    await page.goto(`${RUNTIME}/pasos?ps.t=pResumen`);
    await expect(page.locator(".vf-paso-panel:not([hidden]) .vf-paso-titulo")).toHaveText("Datos");
    expect(consulta(page)).toContain("ps.t=pDatos");
  });

  test("alta: la ficha sin clave graba con POST, pasa a /articulo/<ID nuevo> y lo siguiente es una modificación", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulo`);
    const nombre = page.locator("[data-nodo='c_name'] input");
    await nombre.fill("Nuevo desde la web");
    await page.click("button[type=submit]");
    await expect(page).toHaveURL(/\/articulo\/\d+$/);
    const id = page.url().split("/").pop();
    await nombre.fill("Nuevo desde la web (2)");
    await page.click("button[type=submit]");
    await expect.poll(async () => (await escrituras()).map((e) => [e.metodo, e.cuerpo.fields])).toEqual([
      ["POST", { NAME: "Nuevo desde la web" }],
      ["PATCH", { NAME: "Nuevo desde la web (2)" }],
    ]);
    expect((await escrituras())[1]!.ruta).toContain(`records/${id}`);
  });
});
