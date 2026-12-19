import { expect, test, type Page } from "@playwright/test";

/** Estilo de la app (ESTILOS.md): galería, retoques en vivo en el lienzo, tema con IA, claro/oscuro en el runtime. */
const EDITOR = "http://127.0.0.1:3902";
const RUNTIME = "http://127.0.0.1:3901";
const lienzo = (p: Page) => p.frameLocator("iframe.lz-marco");

const abrir = async (p: Page) => {
  await p.goto(`${EDITOR}/app/art`);
  await p.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await p.click("[role=tab] >> text=Diseño");
  await expect(lienzo(p).locator("[data-nodo]").first()).toBeVisible({ timeout: 30_000 });
  await p.getByRole("button", { name: "Estilo", exact: true }).click();
  const v = p.getByRole("dialog", { name: "Estilo de la app" });
  await expect(v.getByRole("button", { name: /Campo/ })).toBeVisible();
  return v;
};
/** El CSS del tema del borrador (el último <style>: el del layout es el de la app guardada; un <style> se lee por textContent). */
const cssLienzo = (p: Page) => lienzo(p).locator("style[data-vf-tema]").last().evaluate((e) => e.textContent ?? "");
const verTema = (p: Page, trozo: string) => expect.poll(() => cssLienzo(p), { timeout: 15_000, message: `el lienzo debería tener ${trozo}` }).toContain(trozo);

test.describe("estilo de la app", () => {
  test("elegir un tema de serie y retocar: se ve en el lienzo al momento y se deshace", async ({ page }) => {
    const v = await abrir(page);
    await v.getByRole("button", { name: /Campo/ }).click();
    await expect(v.getByRole("button", { name: /Campo/ })).toHaveAttribute("aria-pressed", "true");
    await verTema(page, "--principal:#2f6b3a");
    await v.getByLabel("Color Acento", { exact: true }).fill("#aa0055");
    await verTema(page, "--acento:#aa0055");
    await v.getByRole("combobox").filter({ hasText: "Cómoda" }).selectOption("compacta");
    await verTema(page, "--espacio:0.75");
    // Variantes por componente: valen para toda la app.
    await expect(v.getByText("Aspecto por defecto de los componentes")).toBeVisible();
    await v.getByText("Hecho").click();
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    await verTema(page, "--principal:#185FA5"); // el color de antes, tal cual lo tenía app.json
  });

  test("tema con IA (simulada) y guardar como sistema de diseño", async ({ page }) => {
    const v = await abrir(page);
    await v.getByRole("button", { name: "Tema con IA" }).click();
    await v.getByLabel("Describe el tema").fill("cárnica tradicional, corrige");
    await v.getByRole("button", { name: "Proponer" }).click();
    await expect(v.getByRole("status")).toContainText("Tema propuesto por la IA");
    await expect(v.getByLabel("Color Principal", { exact: true })).toHaveValue("#7a1f2b");
    await verTema(page, "--principal:#7a1f2b");
    await v.getByRole("button", { name: "Guardar como sistema de diseño" }).click();
    await v.getByLabel("Id del sistema").fill("e2e-carnica");
    await v.getByLabel("Nombre del sistema").fill("Cárnica E2E");
    await v.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(v.getByRole("status")).toContainText("Sistema «Cárnica E2E» guardado");
    await expect(v.getByRole("button", { name: /Cárnica E2E/ })).toHaveAttribute("aria-pressed", "true");
    // El lienzo lo resuelve desde la carpeta de temas.
    await verTema(page, "--principal:#7a1f2b");
  });

  test("también desde los ajustes de la app", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.locator("button[title^='Ajustes de la app']").click();
    await page.getByRole("button", { name: "Estilo de la app" }).click();
    await expect(page.getByRole("dialog", { name: "Estilo de la app" }).getByText("Sistema de diseño", { exact: true })).toBeVisible();
  });

  test("runtime: botón claro/oscuro/automático que se recuerda", async ({ page }) => {
    await page.goto(`${RUNTIME}/articulos`);
    const html = page.locator("html");
    const boton = page.getByRole("button", { name: /Aspecto/ });
    const antes = await html.getAttribute("data-aspecto");
    await boton.click();
    const despues = await html.getAttribute("data-aspecto");
    expect(despues).not.toBe(antes);
    await page.reload();
    await expect(html).toHaveAttribute("data-aspecto", despues!);
    expect(await page.locator("style[data-vf-tema]").evaluate((e) => e.textContent)).toContain('[data-aspecto="oscuro"]');
  });
});
