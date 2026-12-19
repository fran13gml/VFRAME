import { expect, test, type Page } from "@playwright/test";
// @ts-expect-error módulo .mjs sin tipos
import { TOKEN_PUBLICAR, URL_PRODUCCION } from "./rutas.mjs";

/** Publicar (PUBLICAR-Y-DESPLEGAR.md): del editor al runtime de producción, firmado; y volver atrás. */
const EDITOR = "http://127.0.0.1:3902";

const abrir = async (p: Page) => {
  await p.goto(`${EDITOR}/app/art`);
  await expect(p.locator(".paginas-carpetas").first()).toBeVisible();
  await p.getByRole("button", { name: "Publicar" }).click();
  return p.getByRole("dialog", { name: "Publicar" });
};

test.describe("publicar en producción", () => {
  test("sin token no hay nada que ver; producción vacía no sirve nada", async ({ request }) => {
    expect((await request.get(`${URL_PRODUCCION}/api/vf-publicacion`)).status()).toBe(401);
    expect((await request.get(`${URL_PRODUCCION}/api/vf-publicacion`, { headers: { authorization: "Bearer otro" } })).status()).toBe(401);
    expect((await request.get(`${URL_PRODUCCION}/api/salud`)).status()).toBe(503);
  });

  test("destino, publicar dos versiones, la app en producción y volver atrás", async ({ page, request }) => {
    const v = await abrir(page);
    await v.getByRole("button", { name: "Añadir destino" }).click();
    await v.getByLabel("Dirección del destino").fill(URL_PRODUCCION);
    await v.getByLabel("Token del destino").fill(TOKEN_PUBLICAR);
    await v.getByRole("button", { name: "Guardar", exact: true }).click();
    const destino = v.locator("[data-destino=produccion]");
    await expect(destino).toContainText("sin ninguna versión");
    await v.getByLabel("Nota de la versión").fill("Primera versión");
    await v.getByRole("button", { name: "Publicar versión 1" }).click();
    await expect(v.getByRole("status")).toContainText("Versión 1 en marcha en produccion");
    await expect(destino).toContainText("versión 1 en marcha");
    // La app, en producción (con las claves del servidor).
    await page.goto(`${URL_PRODUCCION}/articulos`);
    await expect(page.getByRole("heading", { name: "Artículos" }).first()).toBeVisible();
    const estado = await (await request.get(`${URL_PRODUCCION}/api/vf-publicacion`, { headers: { authorization: `Bearer ${TOKEN_PUBLICAR}` } })).json();
    expect(estado).toMatchObject({ app: "art", actual: 1, versiones: [{ version: 1, nota: "Primera versión", por: "pruebas" }] });

    // Segunda versión y vuelta atrás a la primera.
    const v2 = await abrir(page);
    await v2.getByLabel("Nota de la versión").fill("Segunda");
    await v2.getByRole("button", { name: "Publicar versión 2" }).click();
    await expect(v2.locator("[data-destino=produccion]")).toContainText("versión 2 en marcha");
    await v2.locator("tr[data-version='1']").getByRole("button", { name: "Poner en Producción" }).click();
    await expect(v2.locator("[data-destino=produccion]")).toContainText("versión 1 en marcha");
    await expect(v2.locator("tr[data-version='1']")).toContainText("en marcha en Producción");
  });

  test("una versión manipulada no entra aunque el token sea bueno", async ({ request }) => {
    const r = await request.get(`${URL_PRODUCCION}/api/vf-publicacion`, { headers: { authorization: `Bearer ${TOKEN_PUBLICAR}` } });
    const actual = (await r.json()).actual;
    const falso = { formato: "1", app: "art", version: 99, nota: "x", publicada: new Date().toISOString(), por: "x", modelo: "0.3", runtimeMinimo: "0.1.0", componentes: [], esquemaHuella: null, definicion: { app: {}, paginas: [], formularios: [], esquema: null, recursos: {} }, firma: { algoritmo: "ed25519", clave: "x", valor: "AAAA" } };
    const p = await request.post(`${URL_PRODUCCION}/api/vf-publicacion`, { headers: { authorization: `Bearer ${TOKEN_PUBLICAR}` }, data: falso });
    expect(p.status()).toBe(403);
    expect((await (await request.get(`${URL_PRODUCCION}/api/vf-publicacion`, { headers: { authorization: `Bearer ${TOKEN_PUBLICAR}` } })).json()).actual).toBe(actual);
  });
});
