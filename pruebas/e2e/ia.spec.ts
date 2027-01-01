import { expect, test, type Page } from "@playwright/test";

/** Generador por intención con la IA simulada (VFRAME_IA=simulado): chat → propuesta validada → vista previa → aceptar. */
const EDITOR = "http://127.0.0.1:3902";

const abrir = async (p: Page) => {
  await p.goto(`${EDITOR}/app/art`);
  await expect(p.locator(".paginas-carpetas").first()).toBeVisible();
  await p.getByRole("button", { name: "IA", exact: true }).click();
  const v = p.getByRole("dialog", { name: "Crear con IA" });
  await expect(v.getByText("IA simulada (pruebas)")).toBeVisible();
  return v;
};

test.describe("generador por intención (IA)", () => {
  test("pide una pantalla: progreso, propuesta con vista previa, aceptar y deshacer", async ({ page }) => {
    const v = await abrir(page);
    await v.getByLabel("Petición a la IA").fill("Quiero una pantalla con los artículos y su precio");
    await v.getByRole("button", { name: "Enviar" }).click();
    const prop = v.locator("[data-propuesta]");
    await expect(prop).toContainText("Página con la lista de artículos");
    await expect(prop).toContainText("+ ia_articulos");
    // Vista previa: la página generada funcionando en el runtime (borrador aparte).
    const marco = v.frameLocator("iframe.ia-marco");
    await expect(marco.getByRole("button", { name: "Saludar" })).toBeVisible({ timeout: 30_000 });
    await prop.getByRole("button", { name: "Aceptar" }).click();
    await expect(prop).toContainText("Aceptada");
    await v.getByRole("button", { name: "Cerrar (Esc)" }).click();
    await expect(page.locator(".paginas-carpetas .arbol-principal[title^='/ia-articulos']")).toBeVisible();
    await page.keyboard.press("Control+z");
    await expect(page.locator(".paginas-carpetas .arbol-principal[title^='/ia-articulos']")).toHaveCount(0);
  });

  test("el validador rechaza y la IA corrige; procesos que faltan en Velneo; preguntas", async ({ page }) => {
    const v = await abrir(page);
    const entrada = v.getByLabel("Petición a la IA");
    await entrada.fill("una pantalla mal hecha");
    await entrada.press("Control+Enter");
    await expect(v.locator("[data-propuesta]").last()).toContainText("cada fila abre la ficha");
    await entrada.fill("con un proceso que recalcule");
    await entrada.press("Control+Enter");
    const ultima = v.locator("[data-propuesta]").last();
    const tareas = ultima.locator("[data-tareas-velneo]");
    await expect(tareas).toContainText("Qué hacer en Velneo para que funcione");
    await expect(tareas.locator("summary")).toHaveText([/Crear el proceso ART_RECALCULAR_IA/, /Dar permisos al rol «Administración» en vAdmin/, /Actualizar el esquema en Velella/]);
    await tareas.locator("summary", { hasText: "ART_RECALCULAR_IA" }).click();
    await expect(tareas).toContainText("Para qué: Recalcular los precios de venta");
    await expect(tareas).toContainText("Marca «Acceso web» en el proceso");
    await tareas.locator("summary", { hasText: "vAdmin" }).click();
    await expect(tareas).toContainText("Permitir ejecutar el proceso ART_RECALCULAR_IA");
    await expect(tareas.getByRole("button", { name: /actualizar esquema/ })).toBeEnabled();
    // La anterior queda descartada al llegar una nueva.
    await expect(v.locator("[data-propuesta]").first()).toContainText("Descartada");
    await entrada.fill("hazme una pregunta");
    await entrada.press("Control+Enter");
    await expect(v.getByRole("group", { name: "¿De qué tabla salen los datos?" })).toBeVisible();
    // Preguntas con opciones: se eligen con clic y se responde a todas juntas.
    await entrada.fill("dame opciones");
    await entrada.press("Control+Enter");
    await v.getByRole("checkbox", { name: "Almacén" }).click();
    await v.getByLabel("¿Algo más? (texto)").fill("Nada");
    await v.getByRole("button", { name: "Responder" }).last().click();
    await expect(v.locator(".ia-usuario").last()).toHaveText("¿Quién la usa? → Almacén\n¿Algo más? → Nada");
  });

  test("la app como un todo: lo que afecta a otras páginas se ve, y «Hazlo también» lo pide", async ({ page }) => {
    const v = await abrir(page);
    const entrada = v.getByLabel("Petición a la IA");
    await entrada.fill("una lista sola de artículos");
    await entrada.press("Control+Enter");
    const prop = v.locator("[data-propuesta]").last();
    await expect(prop).toContainText("No la enlazo con la ficha: es una consulta rápida.");
    const imp = prop.locator("[data-impactos]");
    await expect(imp).toContainText("no abre la ficha que ya existe de ART_M");
    await imp.getByRole("button", { name: "Hazlo también" }).click();
    await expect(v.locator(".ia-usuario").last()).toContainText("Haz también esto, en la misma propuesta: En la página ia_articulos, que la fila de la rejilla abra la página ficha_articulo");
    const nueva = v.locator("[data-propuesta]").last();
    await expect(nueva).toContainText("cada fila abre la ficha");
    await expect(nueva.locator("[data-impactos]")).toHaveCount(0);
  });
});

test.describe("la IA crea lo que falta (componentes propios)", () => {
  test("propone un componente HTML propio con su porqué; al aceptar queda en «Propios» como hecho por la IA", async ({ page }) => {
    const v = await abrir(page);
    await v.getByLabel("Petición a la IA").fill("Quiero un plano del almacén con los artículos");
    await v.getByLabel("Petición a la IA").press("Control+Enter");
    const nuevos = v.getByLabel("Lo nuevo para esta app");
    await expect(nuevos).toContainText("Plano del almacén");
    await expect(nuevos).toContainText("ninguno dibuja huecos");
    // Lo que gasta cada petición y el total del chat (para medir cuánto cuesta una app).
    await expect(v.locator(".ia-uso").last()).toContainText("llamada");
    await expect(v.locator(".ia-uso").last()).toContainText("€");
    await expect(v).toContainText("en este chat: 1 peticiones");
    // El registro de la app: gasto de hoy y la petición, sin su texto.
    await v.getByText("Gasto de la IA en esta app").click();
    const ultimas = v.getByRole("table", { name: "Últimas peticiones a la IA" });
    await expect(ultimas).toContainText("sonnet-5-5");
    await expect(ultimas).toContainText("propuesta");
    await expect(ultimas).not.toContainText("plano del almacén");
    await v.locator("[data-propuesta]").last().getByRole("button", { name: "Aceptar" }).click();
    await v.getByRole("button", { name: /^Cerrar/ }).click();
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Componentes propios/ }).click();
    const propios = page.getByRole("region", { name: "Componentes y comandos propios" });
    const item = propios.getByRole("button", { name: /Plano del almacén/ });
    await expect(item.getByLabel("Hecho por la IA")).toBeVisible();
    await expect(item).toContainText("1 usos");
    await item.click();
    await expect(propios).toContainText("Lo propuso la IA para");
    await expect(propios.frameLocator("iframe").locator("#p")).toBeAttached();
  });
});
