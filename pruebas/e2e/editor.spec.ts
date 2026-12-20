import { EDITOR, expect, RUNTIME, test } from "./apoyo";

type Page = import("@playwright/test").Page;
/** El lienzo es un iframe del runtime en modo diseño. */
const lienzo = (p: Page) => p.frameLocator("iframe.lz-marco");
const abrirEditor = async (p: Page, app = "art") => {
  await p.goto(`${EDITOR}/app/${app}`);
  await expect(p.locator(".paginas-carpetas, .ev-lista, .arbol").first()).toBeVisible();
};
const aDiseno = async (p: Page) => {
  await p.click("[role=tab] >> text=Diseño");
  await expect(p.locator("iframe.lz-marco")).toBeVisible();
};

test.describe("editor", () => {
  test("el lienzo funciona igual abriendo el editor como localhost que como 127.0.0.1", async ({ page }) => {
    await page.goto(`${EDITOR.replace("127.0.0.1", "localhost")}/app/art`);
    await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
    await aDiseno(page);
    // Las medidas llegan por postMessage: sin ellas no hay cuadrícula ni selección.
    await expect(page.locator(".lz-cargando")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator(".lz-cuadricula").first()).toBeVisible();
  });

  test("vista previa y lienzo: un aviso cerrado en la vista previa sigue en el lienzo", async ({ page }) => {
    await abrirEditor(page);
    await page.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
    await page.click("[role=tab] >> text=Vista previa");
    const vista = page.frameLocator(`iframe[src^='${RUNTIME}/articulos']`);
    await vista.locator(".vf-aviso button[aria-label*='errar']").first().click();
    await expect(vista.locator("text=Stock bajo")).toHaveCount(0);
    await aDiseno(page);
    await expect(lienzo(page).locator("[data-nodo='avisoStock']")).toHaveCount(1);
  });

  test("controles: panel del combo según su origen; cambiar de origen y deshacer", async ({ page }) => {
    await abrirEditor(page);
    await page.click("text=/controles");
    await aDiseno(page);
    await expect(lienzo(page).locator("[data-nodo='mat']")).toBeVisible();
    const etiquetas = async () => (await page.locator(".lado-der .prop-etiqueta").allTextContents()).map((x) => x.replace("*", "").trim());
    await page.click(".lado-izq .arbol-principal[title='Combo · iva']");
    expect((await etiquetas()).join("|")).toContain("Tabla estática");
    await page.locator(".lado-der .prop", { hasText: "Opciones de" }).getByText("Lista fija").click();
    await expect.poll(async () => (await etiquetas()).join("|")).not.toContain("Tabla estática");
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await etiquetas()).join("|")).toContain("Tabla estática");
  });

  test("formularios reutilizables: árbol, lienzo expandido, panel del uso, pila, panel del formulario y crear", async ({ page }) => {
    await abrirEditor(page);
    const arbol = page.locator(".formularios-reutilizables .arbol-principal");
    await expect(arbol).toHaveCount(3);
    await expect(page.locator(".paginas-carpetas .arbol-detalle", { hasText: "_formulario" })).toHaveCount(0);
    await page.click(".paginas-carpetas .arbol-principal[title^='/formularios/']");
    await aDiseno(page);
    // El lienzo usa datos de muestra (sin Velneo): basta con ver el contenido del formulario expandido.
    await expect(lienzo(page).locator("[data-nodo='svResumen']")).toContainText("Precio");
    await page.click(".lado-izq .arbol-principal[title$=' · svDatos']");
    await expect(page.locator(".lado-der .uso-formulario")).toContainText("Abrir el formulario");
    await page.click(".lado-izq .arbol-principal[title$=' · eOtro']");
    await expect(lienzo(page).locator("[data-nodo='pila']")).toContainText("otro");
    await arbol.filter({ hasText: "Datos del artículo" }).click();
    await expect(page.locator(".lado-der")).toContainText("¿Quién lo usa?");
    await page.locator(".formularios-reutilizables .arbol-titulo button[title='Nuevo formulario reutilizable']").click();
    await page.locator(".nuevo-formulario input").fill("Datos fiscales");
    await page.locator(".nuevo-formulario select").selectOption("ART_M");
    await page.locator(".nuevo-formulario button[type=submit]").click();
    await expect(arbol).toHaveCount(4);
  });

  test("asistente: formulario por pasos desde una tabla (arrastrar entre pasos), crear y deshacer", async ({ page }) => {
    await abrirEditor(page);
    await page.click(".formularios-reutilizables button[title^='Asistente']");
    const v = page.locator(".ventana-asistente");
    await v.locator(".lista-tablas button", { hasText: "ART_M" }).click();
    await v.locator(".campo-form input").fill("Alta de artículo por pasos");
    const siguiente = v.getByRole("button", { name: "Siguiente", exact: true });
    await siguiente.click();
    await expect(v.locator("select[aria-label='Control de BAJ_MIN']")).toHaveValue("interruptor");
    await v.locator("input[aria-label='NAME obligatorio']").check();
    await siguiente.click();
    await v.getByRole("radio", { name: /Por pasos/ }).click();
    await v.locator(".asistente-barra select").selectOption("prefijo");
    const columnas = v.locator(".tablero-columna:not(.tablero-resumen)");
    await expect(columnas.first().locator(".tablero-tarjeta", { hasText: "REF" })).toHaveCount(1);
    await columnas.first().locator(".tablero-tarjeta", { hasText: "REF" }).dragTo(columnas.nth(1));
    await expect(columnas.nth(1).locator(".tablero-tarjeta", { hasText: "REF" })).toHaveCount(1);
    await siguiente.click();
    await siguiente.click();
    await expect(v.locator(".resumen-creacion")).toContainText("Alta de artículo por pasos");
    await v.getByRole("button", { name: "Crear" }).click();
    await expect(page.locator(".formularios-reutilizables .arbol-principal", { hasText: "por pasos" })).toHaveCount(1);
    await aDiseno(page);
    await expect(lienzo(page).locator(".vf-pasos-indicador")).toBeVisible();
    await expect(page.locator(".estado-validacion").first()).toContainText("Sin errores");
    // La validación de cada cambio va en segundo plano (Web Worker), sin bloquear la pantalla.
    expect(page.workers().some((w) => w.url().includes("validador_worker"))).toBe(true);
    await expect(page.locator(".estado-validacion").first()).toHaveAttribute("aria-busy", "false");
    await page.keyboard.press("Control+z");
    await expect(page.locator(".formularios-reutilizables .arbol-principal", { hasText: "por pasos" })).toHaveCount(0);
  });

  test("navegación desde la página: ponerla en el menú y en el buscador (operaciones con deshacer)", async ({ page }) => {
    await abrirEditor(page);
    await page.click(".paginas-carpetas .arbol-principal[title^='/tarjetas']");
    await page.getByRole("button", { name: /^Página ruta/ }).click();
    const panel = page.locator(".lado-der");
    const abrirNavegacion = async () => {
      const b = panel.locator("button.grupo-titulo", { hasText: "Navegación" });
      await expect(async () => {
        if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
        await expect(b).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
      }).toPass();
    };
    await abrirNavegacion();
    const enMenu = panel.getByLabel(/En el menú/);
    await expect(enMenu).not.toBeChecked();
    await enMenu.check();
    await expect(enMenu).toBeChecked();
    await expect(page.locator(".estado-validacion").first()).toContainText("Sin errores");
    await enMenu.blur(); // con el foco en una casilla, Ctrl+Z es del navegador
    await page.keyboard.press("Control+z");
    await expect(enMenu).not.toBeChecked();
    // La ficha de artículo (clave en la ruta): al buscador universal con un clic.
    await page.click(".paginas-carpetas .arbol-principal[title^='/articulo/']");
    await page.getByRole("button", { name: /^Página ruta/ }).click();
    await expect(panel.locator(".panel-sub")).toContainText("ficha_articulo");
    await abrirNavegacion();
    await expect(panel.locator(".fila-info", { hasText: "En el buscador" })).toBeVisible();
  });

  test("asistente desde una ficha: no propone los campos que ya tiene", async ({ page }) => {
    await abrirEditor(page);
    await page.click(".paginas-carpetas .arbol-principal[title^='/pasos/']");
    await page.click(".lado-izq .arbol-principal[title$=' · ficha']");
    await page.locator(".lado-der button", { hasText: "Asistente" }).click();
    const v = page.locator(".ventana-asistente");
    await v.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(v.locator("input[aria-label='Incluir NAME']")).not.toBeChecked();
    await expect(v.locator("tr", { has: page.locator("input[aria-label='Incluir NAME']") })).toContainText("Ya está en la ficha");
  });

  test("objetos: interfaz de la página como objeto, salida y renombrar una entrada", async ({ page }) => {
    await abrirEditor(page);
    await page.click("text=Elegir artículo");
    await page.click("text=ruta, roles, fuentes de datos");
    const obj = page.locator(".objeto-interfaz");
    if (!(await obj.isVisible())) await page.click("text=Como objeto");
    await expect(obj).toContainText("FILTRO");
    await page.locator(".variable-decl", { hasText: "CAMBIOS" }).locator("button", { hasText: "Salida" }).click();
    await expect(obj).toContainText("CAMBIOS");
    await page.locator(".variable-decl", { hasText: "FILTRO" }).locator(".argumento-nombre").first().dblclick();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("FAMILIA");
    await page.keyboard.press("Enter");
    await expect(page.locator(".variable-decl .argumento-nombre", { hasText: "FAMILIA" })).toHaveCount(1);
    // Los usos (en otras páginas) se renombran con ella
    await expect(page.locator(".objeto-uso .objeto-uso-io").first()).toContainText("FAMILIA");
  });
});
