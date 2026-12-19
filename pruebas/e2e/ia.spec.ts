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
    await expect(v.locator("[data-propuesta]").last()).toContainText("Corregido");
    await entrada.fill("con un proceso que recalcule");
    await entrada.press("Control+Enter");
    const ultima = v.locator("[data-propuesta]").last();
    const tareas = ultima.locator("[data-tareas-velneo]");
    await expect(tareas).toContainText("Qué hacer en Velneo para que funcione");
    await expect(tareas.locator("summary")).toHaveText([/Crear el proceso ART_RECALCULAR_IA/, /Dar permisos al rol «Administración» en vAdmin/, /Actualizar el esquema en VFRAME/]);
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
    await expect(v.getByRole("button", { name: "¿De qué tabla salen los datos?" })).toBeVisible();
  });
});
