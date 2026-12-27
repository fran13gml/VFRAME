import { escrituras, expect, RUNTIME, test } from "./apoyo";
// @ts-expect-error módulo .mjs sin tipos
import { URL_SIMULADOR } from "./rutas.mjs";

/** Componentes de negocio (P3): calendario, árbol, línea de estados, actividad y firma, contra el simulador. */
const tabla = async (id: string): Promise<Record<string, unknown>[]> => (await fetch(`${URL_SIMULADOR}/__simulador/tabla?id=${id}`)).json();

test.describe("componentes de negocio", () => {
  test("calendario: mes con los artículos por fecha, vistas, y mover con el teclado graba la fecha nueva", async ({ page }) => {
    await page.goto(`${RUNTIME}/negocio-prueba/2?cal.d=2026-12-06`);
    await page.waitForLoadState("networkidle");
    const cal = page.locator("[data-nodo=cal]");
    await expect(cal.locator(".vf-cal-periodo")).toHaveText("diciembre de 2026");
    const dia6 = cal.locator('[data-dia="2026-12-06"]');
    await expect(dia6.locator("[data-evento]")).toHaveCount(3);
    await expect(dia6.locator('[data-evento="2"]')).toHaveClass(/vf-cal-exito/);
    await expect(cal.locator('[data-dia="2026-12-05"] [data-evento="1"]')).toBeVisible();

    // Alternativa al arrastre: Alt+→ lo pasa al día siguiente y el manejador lo graba en Velneo.
    await dia6.locator('[data-evento="4"]').focus();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(page.getByText("MOVIDO SUMINSR 2026-12-07T21:46:22")).toBeVisible();
    await expect(cal.locator('[data-dia="2026-12-07"] [data-evento="4"]')).toBeVisible();
    expect((await escrituras()).some((e) => e.metodo === "PATCH" && JSON.stringify(e.cuerpo).includes('"ALT_TIM":"2026-12-07T21:46:22"'))).toBe(true);

    // Agenda y semana.
    await cal.getByRole("button", { name: "Agenda" }).click();
    await expect(page).toHaveURL(/cal\.v=agenda/);
    await expect(cal.locator(".vf-cal-agenda")).toContainText("POLLO1");
    await cal.getByRole("button", { name: "Semana" }).click();
    await expect(cal.locator('.vf-cal-columna[data-dia="2026-12-06"] [data-evento="2"]')).toBeVisible();
  });

  test("árbol: ramas abiertas, buscador que abre los antepasados, teclado y señal al elegir", async ({ page }) => {
    await page.goto(`${RUNTIME}/negocio-prueba/2`);
    await page.waitForLoadState("networkidle");
    const arbol = page.getByRole("tree", { name: "Árbol" });
    await expect(arbol.getByRole("treeitem")).toHaveText(["Almacén central", "Pasillo A", "Cámara frigorífica", "Tienda"]);
    await arbol.getByRole("treeitem", { name: "Pasillo A" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(arbol.getByRole("treeitem", { name: "Estantería A1" })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByText("UBI Estantería A1")).toBeVisible();
    await page.getByLabel("Buscar en el árbol").fill("a2");
    await expect(arbol.getByRole("treeitem")).toHaveText(["Almacén central", "Pasillo A", "Estantería A2"]);
  });

  test("línea de estados, actividad (cambios y notas) y firma en la ficha", async ({ page }) => {
    await page.goto(`${RUNTIME}/negocio-prueba/3`);
    await page.waitForLoadState("networkidle");
    const estados = page.getByRole("navigation", { name: "Estado del documento" });
    await expect(estados.getByRole("listitem")).toHaveCount(3);
    // Sin estado: solo se puede pasar al primero, con confirmación.
    await expect(estados.getByRole("button")).toHaveCount(1);
    await estados.getByRole("button", { name: /Materia prima/ }).click();
    await page.getByRole("button", { name: "Sí, cambiar" }).click();
    await expect(estados.locator("[aria-current=step]")).toContainText("Materia prima");
    await expect(estados.getByRole("button", { name: /Producto/ })).toBeVisible();

    // Actividad: el cambio de estado sale de la auditoría (campo, nunca valor) y las notas de NOT_W.
    const act = page.getByRole("region", { name: "Actividad de la ficha" });
    await expect(act).toContainText("Cambió Tipo de material");
    await act.getByLabel("Nueva nota").fill("Revisar el embalaje");
    await act.getByRole("button", { name: "Añadir nota" }).click();
    await expect(act.locator(".vf-actividad-nota")).toContainText("Revisar el embalaje");
    expect((await tabla("NOT_W"))[0]).toMatchObject({ ART: 3, TXT: "Revisar el embalaje", AUT: "Prueba" });

    // Firma: con el nombre escrito como alternativa al trazo (WCAG 2.5.1).
    const firma = page.locator("[data-nodo=firma]");
    await expect(firma.getByRole("button", { name: "Aceptar firma" })).toBeDisabled();
    await firma.getByLabel("Nombre de quien firma").fill("Ana López");
    await firma.getByRole("button", { name: "Firmar escribiendo el nombre" }).click();
    await firma.getByRole("button", { name: "Aceptar firma" }).click();
    await expect(page.getByText("FIRMA Ana López")).toBeVisible();
  });
});

test.describe("componentes y comandos propios de la app", () => {
  test("compuesto expandido con sus huecos y su señal; comando propio con salida; HTML aislado con datos y señal", async ({ page }) => {
    await page.goto(`${RUNTIME}/propios-prueba`);
    await page.waitForLoadState("networkidle");
    // Compuesto: grupo + texto + botón con {{titulo}} y el texto del botón por defecto.
    const aviso = page.locator("[data-nodo=aviso]");
    await expect(aviso).toContainText("Revisa Inventario antes de seguir");
    await aviso.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Hola Ana")).toBeVisible();

    // HTML aislado: recibe sus propiedades y los registros (solo NAME); sin acceso a la app ni a la red.
    const marco = page.frameLocator("[data-nodo=cuenta] iframe");
    await expect(marco.locator("#n")).toHaveText("5");
    await expect(marco.locator("#r")).toContainText("4 registros: Artículo Ejemplo, POLLO1");
    const aislado = await page.locator("[data-nodo=cuenta] iframe").evaluate((f: HTMLIFrameElement) => ({ sandbox: f.getAttribute("sandbox"), acceso: (() => { try { return !!f.contentDocument; } catch { return false; } })() }));
    expect(aislado).toEqual({ sandbox: "allow-scripts", acceso: false });
    await marco.getByRole("button", { name: "Sumar" }).click();
    await expect(page.getByText("VALOR 6")).toBeVisible();
  });
});
