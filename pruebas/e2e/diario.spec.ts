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

/** E2: deshacer una sesión, la máquina del tiempo y el tablero del equipo. */
test("deshacer una sesión, ver la app como estaba y el tablero del equipo", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Diseño/ }).click();
  await page.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  const texto = page.locator(".lado-der").getByRole("textbox", { name: /^Texto/ }).first();
  await texto.fill("+ Nuevo (E2)");
  await texto.press("Tab");
  await page.keyboard.press("Control+s");
  await expect(page.locator(".barra .mensaje")).toHaveText("Guardado");

  await page.getByRole("button", { name: /Diario del equipo/ }).click();
  const sesion = page.locator(".diario-sesion").first();
  await expect(sesion).toContainText("«+ Nuevo (E2)»");

  // Máquina del tiempo: la app al acabar la sesión, en la vista previa.
  await sesion.getByRole("button", { name: "Ver la app así" }).click();
  const maquina = page.getByRole("dialog", { name: "Máquina del tiempo" });
  await expect(maquina.locator("iframe.maquina-marco")).toBeVisible();
  await expect(maquina).toContainText("Igual que ahora.");
  await maquina.getByRole("button", { name: "Cerrar" }).click();
  await expect(maquina).toHaveCount(0);

  // Deshacer la sesión: el botón vuelve a su texto de antes y es un paso de deshacer.
  await sesion.getByRole("button", { name: "Deshacer esta sesión" }).click();
  await sesion.getByRole("button", { name: "Sí, deshacer" }).click();
  await expect(page.locator(".barra .mensaje")).toContainText("Deshecho:");
  await page.keyboard.press("Control+s");
  await expect(page.locator(".barra .mensaje")).toHaveText("Guardado");
  await expect(page.locator(".diario-sesion").first()).toContainText("«+ Nuevo artículo»");

  // Tablero del equipo.
  await page.getByRole("tab", { name: /Tablero del equipo/ }).click();
  await expect(page.getByRole("region", { name: "Salud" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Gasto de IA" })).toContainText("€");
  await expect(page.locator(".tabla-diario tbody tr[data-equipo]")).toHaveCount(1);
  await page.getByRole("button", { name: "Comprobar destinos" }).click();
  await expect(page.locator(".equipo-destinos")).toBeVisible();
});
