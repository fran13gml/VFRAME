import { expect, RUNTIME, test } from "./apoyo";
// @ts-expect-error módulo .mjs sin tipos
import { URL_SIMULADOR } from "./rutas.mjs";

/** Disco del servidor y documentos (DISCO-VIRTUAL.md): FWK_DISCO y las tablas de ficheros, en el simulador. */
const disco = async (): Promise<Record<string, number>> => (await fetch(`${URL_SIMULADOR}/__simulador/disco`)).json();
const tabla = async (id: string): Promise<Record<string, unknown>[]> => (await fetch(`${URL_SIMULADOR}/__simulador/tabla?id=${id}`)).json();
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");

test.describe("documentos de la ficha", () => {
  test("subir, repetir nombre, ver, reemplazar y quitar; sin fichas huérfanas en la tabla de paso", async ({ page }) => {
    await page.goto(`${RUNTIME}/pruebas-ficheros/2`);
    const docs = page.locator("[data-nodo=dp_docs]");
    await expect(docs).toContainText("Sin documentos");

    // Subir: el fichero va al disco con la plantilla {tabla}/{clave}/{nombre} y se da de alta en DOC_W.
    await docs.locator("input[type=file]").first().setInputFiles({ name: "plano.pdf", mimeType: "application/pdf", buffer: PDF });
    await expect(docs.locator("[data-documento]")).toHaveCount(1);
    await expect(docs).toContainText("plano");
    expect(await disco()).toEqual({ "VFRAME/ART_M/2/plano.pdf": PDF.length });
    const [d1] = await tabla("DOC_W");
    expect(d1).toMatchObject({ TAB: "art_dat/ART_M", CLV: "2", FIC_URL: "VFRAME/ART_M/2/plano.pdf", FIC_NOM: "plano.pdf", FIC_SND: "plano.pdf", FIC_TAM: PDF.length, NAME: "plano" });
    expect(String(d1!.FCH_HOR)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);

    // Mismo nombre: no pisa el anterior.
    await docs.locator("input[type=file]").first().setInputFiles({ name: "plano.pdf", mimeType: "application/pdf", buffer: PDF });
    await expect(docs.locator("[data-documento]")).toHaveCount(2);
    expect(Object.keys(await disco()).sort()).toEqual(["VFRAME/ART_M/2/plano (2).pdf", "VFRAME/ART_M/2/plano.pdf"]);

    // Ver: el PDF en el visor de la app.
    await docs.getByRole("button", { name: "Ver plano" }).first().click();
    const visor = page.locator(".vf-visor");
    await expect(visor).toBeVisible();
    await expect(visor).toContainText("plano.pdf");
    await visor.getByRole("button", { name: "Cerrar" }).click();
    await expect(visor).toBeHidden();

    // Reemplazar: misma ruta, nuevo tamaño y nombre en el documento.
    const primero = docs.locator("[data-documento]").first();
    await primero.locator("input[type=file]").setInputFiles({ name: "plano-v2.pdf", mimeType: "application/pdf", buffer: Buffer.concat([PDF, Buffer.from("x".repeat(100))]) });
    await expect.poll(async () => (await tabla("DOC_W"))[0]!.FIC_TAM).toBe(PDF.length + 100);
    expect((await tabla("DOC_W"))[0]).toMatchObject({ FIC_URL: "VFRAME/ART_M/2/plano.pdf", FIC_NOM: "plano-v2.pdf" });
    expect((await disco())["VFRAME/ART_M/2/plano.pdf"]).toBe(PDF.length + 100);

    // Quitar: con confirmación; se borra el documento y su fichero.
    await primero.getByRole("button", { name: /^Quitar/ }).click();
    await primero.getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(docs.locator("[data-documento]")).toHaveCount(1);
    expect(Object.keys(await disco())).toEqual(["VFRAME/ART_M/2/plano (2).pdf"]);

    // Ninguna ficha se queda en la tabla de paso.
    expect(await tabla("FWK_DISCO_TMP")).toEqual([]);
  });

  test("más del máximo de app.json › documentos: se rechaza sin llegar a Velneo", async ({ page }) => {
    await page.goto(`${RUNTIME}/pruebas-ficheros/2`);
    const docs = page.locator("[data-nodo=dp_docs]");
    await expect(docs).toContainText("Sin documentos");
    await docs.locator("input[type=file]").first().setInputFiles({ name: "grande.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(8 * 1024 * 1024, 1) });
    await expect(docs.locator(".aviso-error")).toContainText("máximo (7 MB)");
    expect(await tabla("FWK_DISCO_TMP")).toEqual([]);
    expect(await disco()).toEqual({});
  });

  test("en un alta todavía no hay documentos", async ({ page }) => {
    await page.goto(`${RUNTIME}/pruebas-ficheros`);
    await expect(page.locator("[data-nodo=dp_docs]")).toContainText("Guarda la ficha para añadirle documentos");
  });
});

test.describe("explorador de disco", () => {
  test("subir, crear carpeta, entrar, renombrar y eliminar", async ({ page }) => {
    await page.goto(`${RUNTIME}/pruebas-ficheros/2`);
    const ex = page.locator("[data-nodo=dp_explorador]");
    await expect(ex).toContainText("Carpeta vacía");
    await ex.locator("input[type=file]").setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
    await expect(ex.locator("[data-ruta='nota.txt']")).toBeVisible();

    page.once("dialog", (d) => void d.accept("informes"));
    await ex.getByRole("button", { name: "Carpeta" }).click();
    await expect(ex.locator("[data-ruta='informes']")).toBeVisible();
    // Primero las carpetas.
    await expect(ex.locator("[data-ruta]").first()).toHaveAttribute("data-ruta", "informes");

    await ex.getByRole("button", { name: "Renombrar nota.txt" }).click();
    await ex.getByLabel("Nombre nuevo").fill("nota-final.txt");
    await ex.getByLabel("Nombre nuevo").press("Enter");
    await expect(ex.locator("[data-ruta='nota-final.txt']")).toBeVisible();
    expect(await disco()).toEqual({ "VFRAME/nota-final.txt": 4 });

    await ex.getByRole("button", { name: "informes", exact: true }).click();
    await expect(ex.locator(".vf-migas")).toContainText("informes");
    await expect(ex).toContainText("Carpeta vacía");
    await ex.locator(".vf-migas").getByRole("button", { name: "Inicio" }).click();

    page.once("dialog", (d) => void d.accept());
    await ex.getByRole("button", { name: "Eliminar nota-final.txt" }).click();
    await expect(ex.locator("[data-ruta='nota-final.txt']")).toHaveCount(0);
    expect(await disco()).toEqual({});
  });

  test("el servidor no deja salir de la carpeta ni usar un explorador que no existe", async ({ page }) => {
    await page.goto(`${RUNTIME}/pruebas-ficheros/2`);
    const pedir = (op: string, cuerpo: Record<string, unknown>) =>
      page.evaluate(
        async ([op, cuerpo]) => {
          const r = await fetch(`/api/disco/${op}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
          return { status: r.status, j: await r.json() };
        },
        [op, cuerpo] as const,
      );
    const base = { pagina: "pruebas_ficheros", nodo: "dp_explorador", camino: "/pruebas-ficheros/2" };
    expect((await pedir("listar", { ...base, rutaFichero: "../otra" })).status).toBe(400);
    expect((await pedir("listar", { ...base, rutaFichero: "/etc" })).status).toBe(400);
    expect((await pedir("listar", { ...base, nodo: "no_existe" })).status).toBe(403);
    expect((await pedir("listar", { ...base, nodo: "dp_docs" })).status).toBe(403);
    // Un comando que no está en la definición.
    expect((await pedir("borrar", { pagina: "pruebas_ficheros", conexion: { control: "dp_comandos", senal: "alPulsar" }, cadena: ["COMANDOS"], ruta: [0], rutaFichero: "x" })).status).toBe(403);
  });
});

test.describe("comandos de disco", () => {
  test("crear directorio, subir (y rechazar el repetido), listar, atributos, mover, descargar a variable, eliminar y «Si no existe»", async ({ page }) => {
    await page.goto(`${RUNTIME}/pruebas-ficheros/2`);
    await page.getByRole("button", { name: "Probar comandos de disco" }).click();
    await expect(page.getByText("DISCO cmd/hola.txt (repetido rechazado) · 1 · 4 · 4 · ya no existe")).toBeVisible();
    expect(await disco()).toEqual({});
    expect(await tabla("FWK_DISCO_TMP")).toEqual([]);
  });
});
