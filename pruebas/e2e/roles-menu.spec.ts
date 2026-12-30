import { EDITOR, expect, test } from "./apoyo";

/** Pestañas Roles y Menú del editor. */
test.describe("roles y menú", () => {
  test("crear un rol, ver su alcance y lo pendiente en Velneo; borrarlo y deshacer", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Roles/ }).click();
    const vista = page.getByRole("region", { name: "Roles de la app" });
    // El rol de la app: lo que ve y lo que permite su clave (permisos del esquema de pruebas).
    await expect(vista.getByLabel("Nombre del rol", { exact: true })).toBeVisible();
    await expect(vista).toContainText("Lo que usa y lo que permite su clave");
    await expect(vista.locator("table.roles-tabla")).toContainText("ART_M");

    await vista.getByLabel("Nombre del rol nuevo").fill("Jefe de almacén");
    await vista.getByRole("button", { name: "Crear el rol" }).click();
    await expect(vista.getByLabel("Nombre del rol", { exact: true })).toHaveValue("Jefe de almacén");
    await expect(vista).toContainText("jefe_de_almacen");
    await expect(vista).toContainText("VELNEO_KEY_JEFE_DE_ALMACEN");
    await expect(vista.locator(".roles-pendientes")).toContainText("crea un perfil de seguridad para «Jefe de almacén»");
    await expect(vista.locator("[data-rol=jefe_de_almacen]")).toContainText("Falta su clave en el .env");

    // Ver la app como ese rol: el lienzo lo usa.
    await vista.getByRole("button", { name: /Ver la app como/ }).click();
    await expect(page.getByLabel("Ver como el rol")).toHaveValue("jefe_de_almacen");

    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Roles/ }).click();
    await vista.locator("[data-rol=jefe_de_almacen]").click();
    await vista.getByRole("button", { name: "Borrar el rol" }).click();
    await vista.getByRole("button", { name: "Borrar", exact: true }).click();
    await expect(vista.locator("[data-rol=jefe_de_almacen]")).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(vista.locator("[data-rol=jefe_de_almacen]")).toHaveCount(1);
  });

  test("menú: añadir una página, cambiar texto y grupo, ordenar y quitar", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Menú/ }).click();
    const vista = page.getByRole("region", { name: "Menú de la app" });
    const previa = vista.getByRole("navigation", { name: "Así se verá el menú" });
    const antes = await previa.locator("[data-menu]").count();

    const fuera = vista.locator(".propios-item");
    if ((await fuera.count()) > 0) {
      await fuera.first().click();
      await expect(previa.locator("[data-menu]")).toHaveCount(antes + 1);
    }
    const item = previa.locator("[data-menu]").last();
    await item.click();
    await vista.getByLabel("Texto de la opción").fill("Opción de prueba");
    await expect(item).toContainText("Opción de prueba");
    await vista.getByLabel("Grupo de la opción").fill("Pruebas/Sub");
    await vista.getByLabel("Grupo de la opción").blur();
    await expect(previa.getByLabel("Nombre del grupo Pruebas/Sub")).toBeVisible();
    await vista.getByRole("button", { name: "Subir" }).click();
    await vista.getByRole("button", { name: "Quitar del menú" }).click();
    await expect(previa).not.toContainText("Opción de prueba");
  });
});
