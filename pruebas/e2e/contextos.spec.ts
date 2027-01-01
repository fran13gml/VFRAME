import { EDITOR, RUNTIME, escrituras, expect, test } from "./apoyo";

/** Contextos de datos y lógica de negocio (CONTEXTOS-DATOS.md). */
test.describe("contextos de datos", () => {
  test("la lista y la ficha del contexto solo ven sus registros; uno de fuera no existe; el alta nace dentro", async ({ page }) => {
    await page.goto(`${RUNTIME}/contextos-prueba`);
    const rejilla = page.locator("[data-nodo=caros]");
    await expect(rejilla).toContainText("Mostrando: Artículos caros");
    // Contexto PVP ≥ 50: de los 4 artículos del simulador, solo el de 100.
    await expect(rejilla.locator("tbody tr")).toHaveCount(1);
    await expect(rejilla).toContainText("Artículo Ejemplo");

    await page.goto(`${RUNTIME}/articulo-caro/2`);
    await expect(page.locator(".aviso-error")).toContainText("El registro no existe");
    await page.goto(`${RUNTIME}/articulo-caro/1`);
    await expect(page.getByLabel("Nombre")).toHaveValue("Artículo Ejemplo");

    // Alta: el valor que pone el contexto («igual a») no aplica a «desde»; el alta solo tiene que cumplirlo.
    await page.goto(`${RUNTIME}/articulo-caro`);
    await page.getByLabel("Nombre").fill("Casco");
    await page.getByLabel("Precio").fill("20");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.locator(".aviso-error, [role=alert]").first()).toBeVisible();
    expect((await escrituras()).filter((e) => e.metodo === "POST")).toEqual([]);
  });

  test("editor: deducir «artículos de EPIS» sin clasificador propone crear ES_EPI; reglas de negocio con su efecto", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Contextos/ }).click();
    const vista = page.getByRole("region", { name: "Contextos de datos" });
    await expect(vista.locator("[data-contexto=articulos_caros]")).toContainText("Artículos caros");

    await vista.getByLabel("Tabla del contexto").selectOption("ART_M");
    await vista.getByLabel("De qué es el contexto").fill("artículos de EPIS");
    const propuesta = vista.getByLabel("Propuesta de contexto");
    await expect(propuesta).toContainText("ES_EPI");
    await expect(propuesta).toContainText("Sobran");
    await propuesta.getByRole("button", { name: /Crear «/ }).click();
    const espera = vista.getByLabel("Crear el campo ES_EPI");
    await expect(espera).toContainText("Espera a Velneo: crea ART_M.ES_EPI");
    await expect(espera).toContainText("Tipo booleano");
    await expect(espera).toContainText("Cuando exista el campo");
    // Perfil: los de venta sobran.
    await expect(vista.locator("[data-columna='sobra'] [data-campo='PVP']")).toHaveCount(1);
    // Se mueve con sus flechas (o arrastrando): de «Sobran» a «Neutros».
    await vista.getByRole("button", { name: "Pasar PVP a Neutros" }).click();
    await expect(vista.locator("[data-columna='neutro'] [data-campo='PVP']")).toHaveCount(1);

    // Lógica de negocio: una regla con efecto y su cumplimiento en las fichas.
    await page.getByRole("navigation", { name: "Proyecto" }).getByRole("button", { name: /^Lógica de negocio/ }).click();
    const logica = page.getByRole("region", { name: "Lógica de negocio" });
    await logica.getByLabel("Nueva regla", { exact: true }).fill("Todo artículo lleva la firma de quien lo da de alta");
    await logica.getByLabel("Ámbito de la nueva regla").selectOption("t:ART_M");
    await expect(logica).toContainText("Velella entiende: Lleva un componente: firma");
    await logica.getByRole("button", { name: "Añadir" }).click();
    const regla = logica.locator("[data-regla]").first();
    await expect(regla.getByLabel(/Efecto de la regla/)).toHaveValue("componente");
    await expect(regla.locator(".logica-cumple")).toContainText("✗");
    await logica.getByLabel("Nueva regla", { exact: true }).fill("Un pedido de más de 3000 € necesita aprobación");
    await logica.getByRole("button", { name: "Añadir" }).click();
    await expect(logica.locator("[data-regla]").nth(1).getByLabel(/Efecto de la regla/)).toHaveValue("requiereVelneo");
  });

  test("salud de la app: si la ficha pierde el contexto de su lista, bloquea publicar, y «Arreglar» lo devuelve", async ({ page }) => {
    await page.goto(`${EDITOR}/app/art`);
    const salud = page.getByRole("button", { name: /^Salud de la app/ });
    await expect(salud).toHaveAttribute("data-errores", "0");
    const antes = Number((await salud.getAttribute("aria-label"))!.match(/(\d+) %/)![1]);
    await page.getByRole("navigation", { name: "Páginas de la app" }).getByText("Artículo caro", { exact: true }).click();
    await page.getByLabel("Contexto Artículos caros").uncheck();
    await expect(salud).toHaveAttribute("data-errores", "1");
    await expect(salud).toHaveAttribute("aria-label", `Salud de la app: ${Math.max(0, antes - 10)} %`);
    const lista = page.getByRole("dialog", { name: "Salud de la app" });
    // Un error nuevo NO abre la salud sola (taparía lo que se está editando): el botón destella y se abre al pulsarlo.
    await expect(salud).toHaveClass(/salud-destella/);
    await expect(lista).toHaveCount(0);
    await salud.click();
    await expect(lista).toBeVisible();
    await expect(lista).toContainText("Bloquea publicar");
    await expect(lista.getByRole("region", { name: "Contexto perdido entre páginas" })).toContainText("no tiene ese contexto");
    await expect(lista.getByRole("button", { name: "Arreglar todo (1)" })).toBeVisible();
    await lista.getByRole("button", { name: "Poner «Artículos caros» en la ficha" }).click();
    await expect(salud).toHaveAttribute("data-errores", "0");
    await expect(salud).toHaveAttribute("aria-label", `Salud de la app: ${antes} %`);
  });
});
