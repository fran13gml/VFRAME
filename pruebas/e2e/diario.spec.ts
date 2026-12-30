import { EDITOR, expect, test } from "./apoyo";

/** Diario del equipo (EQUIPO-Y-NEGOCIO.md, E1): autor y cambios al guardar, sesiones, gasto de IA y «¿Quién tocó esto?». */
test("al guardar queda en el diario quién cambió qué; sesión, tiempo, gasto de IA y «¿Quién tocó esto?»", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Diseño/ }).click();
  await page.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  // Una petición a la IA (explicar: no cambia nada, pero cuenta en el gasto de la persona).
  await page.locator("[data-pedir-ia='nodo:articulos:nuevo']").getByRole("button", { name: "Explícamelo" }).click();
  await expect(page.locator("[data-pedir-ia='nodo:articulos:nuevo'] .pedir-ia-respuesta")).toBeVisible();
  // Un cambio y guardar.
  const texto = page.locator(".lado-der").getByRole("textbox", { name: /^Texto/ }).first();
  await texto.fill("+ Nuevo (diario)");
  await texto.press("Tab");
  await page.keyboard.press("Control+s");
  await expect(page.locator(".barra .mensaje")).toHaveText("Guardado");
  // «¿Quién tocó esto?» en el panel.
  await expect(page.locator("[data-quien-toco]").first()).toContainText("Último cambio:");

  // El diario.
  await page.getByRole("button", { name: /Diario del equipo/ }).click();
  const sesion = page.locator(".diario-sesion").first();
  await expect(sesion).toContainText("Cambia texto de boton «+ Nuevo (diario)» en Artículos");
  await expect(sesion).toContainText("Salud");
  await expect(sesion).toContainText("~5 min");
  const fila = page.locator(".tabla-diario tbody tr").first();
  await expect(fila.locator("td").nth(2)).toHaveText("1");
  // La petición a la IA, con su coste (la IA simulada puede costar 0).
  await expect(fila.locator("td").nth(5)).toContainText("€");
  // Filtro por página sin cambios: nada.
  await page.getByRole("group", { name: "Filtros del diario" }).getByLabel("Página").selectOption("ficha_articulo");
  await expect(page.locator(".diario-sesion")).toHaveCount(0);
  await page.getByRole("group", { name: "Filtros del diario" }).getByLabel("Página").selectOption("");
  await expect(page.locator(".diario-sesion")).toHaveCount(1);

  // Dejar la app de pruebas como estaba (y eso también queda en el diario, en la misma sesión).
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+s");
  await expect(page.locator(".barra .mensaje")).toHaveText("Guardado");
  await expect(page.locator(".diario-sesion")).toHaveCount(1);
  await expect(page.locator(".diario-sesion").first()).toContainText("Cambia texto de boton «+ Nuevo artículo»");
});
