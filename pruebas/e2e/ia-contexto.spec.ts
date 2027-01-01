import { EDITOR, expect, test } from "./apoyo";

/** IA en contexto (IA-EN-CONTEXTO.md, C1) con la IA simulada: sobre la página (lienzo) y sobre un evento (comandos). */

test("IA sobre la página: lo nuevo marcado en el lienzo, lo de fuera aparte, aceptar y deshacer", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Diseño/ }).click();
  const caja = page.getByLabel(/Pedir a la IA \(Página · /);
  await expect(caja).toBeEnabled();
  // Ctrl+I lleva a la caja.
  await page.locator(".lienzo-barra").click();
  await page.keyboard.press("Control+i");
  await expect(caja).toBeFocused();
  await caja.fill("añade un aviso arriba y ponla en el menú");
  await caja.press("Enter");
  const tarjeta = page.locator("[data-propuesta-ia='pagina:articulos']");
  await expect(tarjeta).toContainText("en esta página");
  await expect(tarjeta).toContainText("Añade texto «avisoIa» en articulos");
  // Lo que se sale de la página (el menú) se enseña aparte, sin prohibirlo.
  await expect(tarjeta.locator("[data-fuera-ambito]")).toContainText("El menú de la app");
  // En el lienzo: el aviso nuevo, marcado (el runtime pinta la página propuesta).
  await expect(page.locator("[data-ia-nuevo='avisoIa']")).toBeVisible({ timeout: 30_000 });
  await expect(page.frameLocator("iframe.lz-marco").getByText("Aviso de la IA")).toBeVisible();
  await tarjeta.getByRole("button", { name: "Aceptar" }).click();
  await expect(tarjeta).toHaveCount(0);
  await expect(page.locator("[data-ia-nuevo]")).toHaveCount(0);
  await expect(page.frameLocator("iframe.lz-marco").getByText("Aviso de la IA")).toBeVisible();
  // Un solo paso de deshacer.
  await page.locator(".lienzo-barra").click();
  await page.keyboard.press("Control+z");
  await expect(page.frameLocator("iframe.lz-marco").getByText("Aviso de la IA")).toHaveCount(0);
});

test("IA en el evento: escribe los comandos en fantasma; descartar no cambia nada; aceptar los deja", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Eventos/ }).click();
  await page.locator(".ev-lista").getByText("NUEVO_AL_PULSAR").first().click();
  const lineas = page.getByRole("listbox", { name: "Código de NUEVO_AL_PULSAR" });
  await expect(lineas.getByRole("option")).toHaveCount(1);
  const caja = page.getByLabel("Pedir a la IA (Evento · NUEVO_AL_PULSAR)");
  await caja.fill("si el stock baja, avisa y crea una variable");
  await caja.press("Enter");
  const tarjeta = page.locator("[data-propuesta-ia='manejador:articulos:NUEVO_AL_PULSAR']");
  await expect(tarjeta).toContainText("3 líneas nuevas para NUEVO_AL_PULSAR");
  await expect(tarjeta.locator("[data-fuera-ambito]")).toContainText("Variable de página AVISADO en articulos");
  // Las propuestas, en fantasma entre las de siempre (la del «Si» con su subrama).
  await expect(lineas.locator("[data-linea-ia]")).toHaveCount(3);
  await expect(lineas.getByRole("option").first()).not.toHaveAttribute("data-linea-ia", "");
  await expect(page.getByRole("button", { name: /^Comando$/ })).toBeDisabled();
  await tarjeta.getByRole("button", { name: "Descartar" }).click();
  await expect(lineas.locator("[data-linea-ia]")).toHaveCount(0);
  await expect(lineas.getByRole("option")).toHaveCount(1);
  // Otra vez, y ahora se acepta.
  await caja.fill("si el stock baja, avisa");
  await caja.press("Enter");
  await expect(tarjeta).toBeVisible();
  await expect(tarjeta.locator("[data-fuera-ambito]")).toHaveCount(0);
  await tarjeta.getByRole("button", { name: "Aceptar" }).click();
  await expect(tarjeta).toHaveCount(0);
  await expect(lineas.locator("[data-linea-ia]")).toHaveCount(0);
  await expect(lineas).toContainText("If ( 1 > 0 )");
  await expect(lineas).toContainText("'Revisado'");
  await expect(page.getByRole("button", { name: /^Comando$/ })).toBeEnabled();
  await page.locator("[data-pedir-ia='manejador:articulos:NUEVO_AL_PULSAR']").getByRole("button", { name: "Explícamelo" }).click();
  await expect(page.locator(".pedir-ia-respuesta")).toContainText("Explicación de manejador NUEVO_AL_PULSAR");
});

test("IA sobre un componente: propiedades que cambian, marcado en el lienzo, ver cambios, explicar", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Diseño/ }).click();
  await page.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  const caja = page.getByLabel("Pedir a la IA (Componente · nuevo)");
  await caja.fill("cámbiale el texto y crea una variable");
  await caja.press("Enter");
  const tarjeta = page.locator("[data-propuesta-ia='nodo:articulos:nuevo']");
  await expect(tarjeta).toContainText("2 cambios en nuevo");
  await expect(tarjeta.locator("[data-prop-ia='texto'] .despues")).toHaveText("Texto de la IA");
  await expect(tarjeta.locator("[data-prop-ia='visibleSi'] .despues")).toHaveText("1 = 1");
  await expect(tarjeta.locator("[data-fuera-ambito]")).toContainText("Variable de página AVISADO en articulos");
  // También en el lienzo, marcado como «cambia».
  await expect(page.locator("[data-ia-cambiado='nuevo']")).toBeVisible({ timeout: 30_000 });
  await tarjeta.getByRole("button", { name: "Ver cambios" }).click();
  await expect(tarjeta.getByRole("list", { name: "Todos los cambios" })).toContainText("Cambia props.texto de «nuevo» en articulos: Texto de la IA");
  await tarjeta.getByRole("button", { name: "Aceptar" }).click();
  await expect(tarjeta).toHaveCount(0);
  await expect(page.frameLocator("iframe.lz-marco").getByText("Texto de la IA")).toBeVisible();
  // Explicar: solo texto, sin propuesta.
  await page.locator("[data-pedir-ia='nodo:articulos:nuevo']").getByRole("button", { name: "Explícamelo" }).click();
  await expect(page.locator("[data-pedir-ia='nodo:articulos:nuevo'] .pedir-ia-respuesta")).toContainText("Explicación de componente nuevo");
  await expect(page.locator("[data-propuesta-ia]")).toHaveCount(0);
});

test("IA en la fórmula: la describe, Velella la compila (y corrige), se usa y se explica", async ({ page }) => {
  await page.goto(`${EDITOR}/app/art`);
  await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await page.getByRole("tab", { name: /Diseño/ }).click();
  await page.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  await page.getByRole("button", { name: "Seguridad y condiciones" }).click();
  await page.getByTitle("Abrir el editor de fórmulas (doble clic o Ctrl+Intro)").first().click();
  const v = page.getByRole("dialog", { name: /^Fórmula: / });
  const caja = v.getByLabel("Pedir a la IA (Fórmula)");
  await caja.fill("el precio con iva, mal escrita");
  await caja.press("Enter");
  const prop = v.locator("[data-formula-ia]");
  await expect(prop.locator("code")).toHaveText("#PVP * 1.21");
  await expect(prop).toContainText("El precio de venta con el IVA general.");
  await prop.getByRole("button", { name: "Usarla" }).click();
  await expect(v.locator("textarea.area-formula")).toHaveValue("#PVP * 1.21");
  await v.getByRole("button", { name: "Explícamela" }).click();
  await expect(v.locator(".pedir-ia-respuesta")).toContainText("Explicación de fórmula");
  // La ventana sigue abierta: la fórmula se aplica al aceptarla, como siempre.
  await expect(v).toBeVisible();
});
