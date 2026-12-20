import { escrituras, expect, RUNTIME, test } from "./apoyo";

/** Fila en curso, selección y grabar filas desde manejadores (tanda 2, segunda parte). */
test.describe("comandos de rejilla", () => {
  test("fila en curso con clic y flechas, «Al cambiar de fila», doble clic e Intro", async ({ page }) => {
    await page.goto(`${RUNTIME}/rejilla-comandos`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Leer fila" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("sin fila");
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    const filas = page.locator(".rejilla-tabla tbody tr[data-i]");
    const id = async (n: number) => (await filas.nth(n).locator("td").nth(1).textContent())?.trim();
    await filas.nth(1).locator("td").nth(2).click();
    await expect(filas.nth(1)).toHaveClass(/fila-foco/);
    await expect(page.locator(".notificacion", { hasText: `fila ${await id(1)}` })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(filas.nth(2)).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Leer fila" }).click();
    await expect(page.locator(".dialogo p")).toHaveText(`en curso ${await id(2)} posición 2`);
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    await filas.nth(0).locator("td").nth(2).dblclick();
    await expect(page.locator(".dialogo p")).toHaveText(`abrir ${await id(0)}`);
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();
    await page.locator(".rejilla-tabla").focus();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page.locator(".dialogo p")).toHaveText(`abrir ${await id((await filas.count()) - 1)}`);
  });

  test("seleccionar la página y modificar las seleccionadas por su clave", async ({ page }) => {
    await page.goto(`${RUNTIME}/rejilla-comandos`);
    await page.waitForLoadState("networkidle");
    const filas = page.locator(".rejilla-tabla tbody tr[data-i]");
    await expect(filas.first()).toBeVisible();
    const n = await filas.count();
    const ids = await filas.locator("td:nth-child(2)").allTextContents();
    await page.getByRole("button", { name: "Seleccionar página" }).click();
    await expect(page.locator(".dialogo p")).toHaveText(`sel ${ids.map((x) => x.trim()).join(",")}`);
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();
    await expect(page.locator(".casilla-fila:checked")).toHaveCount(n);
    await expect(filas.last()).toHaveClass(/fila-foco/);

    await page.getByRole("button", { name: "Precio 99" }).click();
    await expect(page.locator(".notificacion", { hasText: "precios cambiados" })).toBeVisible();
    const w = await escrituras();
    expect(w).toHaveLength(n);
    expect(w.every((x) => x.metodo === "PATCH" && JSON.stringify(x.cuerpo).includes('"PVP":99'))).toBe(true);
    await expect(filas.first().locator("td").nth(3)).toContainText("99");
  });

  test("eliminar la fila en curso; sin fila, «Si falla»", async ({ page }) => {
    await page.goto(`${RUNTIME}/rejilla-comandos`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Borrar fila" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("falló: No hay fila en curso");
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();
    const filas = page.locator(".rejilla-tabla tbody tr[data-i]");
    const primera = (await filas.first().locator("td").nth(1).textContent())?.trim();
    await filas.first().locator("td").nth(2).click();
    await page.getByRole("button", { name: "Borrar fila" }).click();
    await expect(page.locator(".notificacion", { hasText: "borrada" })).toBeVisible();
    const w = await escrituras();
    expect(w).toEqual([expect.objectContaining({ metodo: "DELETE" })]);
    await expect(filas.first().locator("td").nth(1)).not.toHaveText(primera!);
  });

  test("Procesar rejilla: las seleccionadas, cada una con su valor; y todas (también las de otras páginas), con condición", async ({ page }) => {
    await page.goto(`${RUNTIME}/rejilla-comandos`);
    await page.waitForLoadState("networkidle");
    const filas = page.locator(".rejilla-tabla tbody tr[data-i]");
    await expect(filas).toHaveCount(3); // 3 por página; la tabla tiene 4
    // Sin selección: «Si falla».
    await page.getByRole("button", { name: "Procesar seleccionadas" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("falló: No hay filas seleccionadas");
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();
    const pvp = async (k: number) => Number((await filas.nth(k).locator("td").nth(3).textContent())!.replace(/[^\d,]/g, "").replace(",", "."));
    const antes = [await pvp(0), await pvp(1)];
    await page.locator(".casilla-fila").nth(0).check();
    await page.locator(".casilla-fila").nth(1).check();
    await page.getByRole("button", { name: "Procesar seleccionadas" }).click();
    await expect(page.locator(".notificacion", { hasText: "procesadas" })).toBeVisible();
    const w = await escrituras();
    // Cada ficha con su propio valor (#PVP + 1), por su clave.
    expect(w.map((x) => [x.metodo, x.ruta.replace(/.*records\//, ""), x.cuerpo.fields])).toEqual(
      expect.arrayContaining([
        ["PATCH", "1", { PVP: antes[0]! + 1, NAME: expect.stringMatching(/ \(rev\)$/) }],
        ["PATCH", "2", { PVP: antes[1]! + 1, NAME: expect.stringMatching(/ \(rev\)$/) }],
      ]),
    );
    expect(w).toHaveLength(2);
    await expect(filas.first().locator("td").nth(2)).toContainText("(rev)");

    // Todas: recorre las 4 (no solo las 3 de la página) y graba solo las que cumplen.
    await page.getByRole("button", { name: "Procesar todas" }).click();
    await expect(page.locator(".dialogo p")).toHaveText("recorridas 4");
    const w2 = (await escrituras()).slice(2);
    expect(w2.map((x) => x.cuerpo.fields)).toHaveLength(2);
    expect(w2.every((x) => x.metodo === "PATCH" && "PVP" in (x.cuerpo.fields as object) && !("NAME" in (x.cuerpo.fields as object)))).toBe(true);
  });

  test("tanda 2: modificar campo en bloque, quitar de la lista y ver solo las seleccionadas", async ({ page }) => {
    await page.goto(`${RUNTIME}/rejilla-comandos`);
    await page.waitForLoadState("networkidle");
    const filas = page.locator(".rejilla-tabla tbody tr[data-i]");
    await expect(filas).toHaveCount(3);
    await page.locator(".casilla-fila").nth(0).check();
    await page.locator(".casilla-fila").nth(2).check();
    // «Ver solo las seleccionadas»
    await page.getByRole("button", { name: "Ver solo las seleccionadas" }).click();
    await expect(page.locator(".rejilla-tabla tbody tr[data-i]:visible")).toHaveCount(2);
    await page.getByRole("button", { name: "Ver todas" }).click();
    await expect(page.locator(".rejilla-tabla tbody tr[data-i]:visible")).toHaveCount(3);
    // «Modificar campo…» en bloque: un valor para las dos, por clave.
    await page.getByRole("button", { name: "Modificar campo…" }).click();
    await page.getByLabel("Valor nuevo").fill("77,5");
    await page.getByRole("button", { name: "Poner en 2" }).click();
    await expect(page.locator(".notificacion", { hasText: "2 filas modificadas" })).toBeVisible();
    const w = await escrituras();
    expect(w.map((x) => [x.metodo, x.cuerpo.fields])).toEqual([
      ["PATCH", { PVP: 77.5 }],
      ["PATCH", { PVP: 77.5 }],
    ]);
    // «Quitar de la lista»: se apartan (no se borra nada). La selección sigue tras modificar: se quita antes.
    await page.getByRole("button", { name: "Quitar selección" }).click();
    await page.locator(".casilla-fila").nth(1).check();
    await page.getByRole("button", { name: "Quitar de la lista" }).click();
    await expect(page.locator(".rejilla-tabla tbody tr[data-i]:visible")).toHaveCount(2);
    expect((await escrituras()).length).toBe(2);
  });

  test("tanda 2: alta en ventana (se acepta sola al guardar), Modificar campo en la ficha, texto y aspecto, disparar señal", async ({ page }) => {
    await page.goto(`${RUNTIME}/rejilla-comandos`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Alta en ventana" }).click();
    const ventana = page.frameLocator("iframe.vf-ventana-marco").first();
    await expect(ventana.locator("[data-nodo='fr_name'] input")).toBeVisible({ timeout: 20_000 });
    await ventana.locator("[data-nodo='fr_name'] input").fill("Nuevo de ventana");
    await ventana.getByRole("button", { name: "Precio 12,5" }).click();
    await expect(ventana.locator("[data-nodo='fr_name'] input")).toHaveValue("Nuevo de ventana (rev)");
    await expect(ventana.locator("[data-nodo='fr_pvp'] input")).toHaveValue(/12,5/);
    await ventana.locator("button[type=submit]").click();
    await expect(page.locator(".dialogo p")).toHaveText(/^guardado \d+ Nuevo de ventana \(rev\)$/, { timeout: 20_000 });
    const alta = (await escrituras()).find((x) => x.metodo === "POST");
    expect(alta?.cuerpo.fields).toMatchObject({ NAME: "Nuevo de ventana (rev)", PVP: 12.5 });
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();

    await page.getByRole("button", { name: "Destacar" }).click();
    // Disparar señal: ejecuta el manejador del otro botón (que avisa de que no hay fila).
    await expect(page.locator(".dialogo p")).toHaveText("sin fila");
    await page.locator(".dialogo").getByRole("button", { name: "Aceptar" }).click();
    await expect(page.locator(".notificacion", { hasText: "estado peligro Destacado" })).toBeVisible();
    await expect(page.locator("[data-control='bDestacar']")).toHaveAttribute("data-vf-estilo", "peligro");
    await expect(page.getByRole("button", { name: "Destacado" })).toBeVisible();
  });
});
