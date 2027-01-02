import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { crearZip } from "../../packages/modelo/src/zip";
// @ts-expect-error módulo .mjs sin tipos
import { CARPETA_AGENTE, HOST_AGENTE, URL_AGENTE, CLAVE_SIMULADOR, CORREOS, DATOS, TOKEN_PRODUCCION, URL_EDITOR, URL_PRODUCCION, URL_VISTA } from "./rutas.mjs";

/**
 * La nube de punta a punta (NUBE-MINIMA.md §8.7): entrar, invitar, permisos, segundo factor, restablecer, quitar a
 * alguien y que otro espacio no vea nada. En orden: cada prueba sigue donde dejó la anterior.
 */
test.describe.configure({ mode: "serial" });

const datos = () => JSON.parse(readFileSync(DATOS, "utf8")) as { enlaceFrankie: string; enlaceBea: string };
const B = URL_EDITOR as string;
const RAIZ = join(__dirname, "..", "..");

/** Código TOTP de ahora (como la app del móvil). */
function totp(b32: string, desfase = 0): string {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let v = 0;
  const out: number[] = [];
  for (const c of b32.replace(/\s/g, "")) {
    v = (v << 5) | A.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((v >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const ctr = Buffer.alloc(8);
  ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + desfase));
  const h = createHmac("sha1", Buffer.from(out)).update(ctr).digest();
  const o = h[19]! & 15;
  return String((((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1e6).padStart(6, "0");
}

/** Correos enviados (modo «fichero») a una dirección, del más viejo al más nuevo. */
function correosA(para: string): { asunto: string; texto: string; html: string; enlace: string | null }[] {
  let fs: string[] = [];
  try {
    fs = readdirSync(CORREOS).filter((f) => f.endsWith(".json") && !f.startsWith(".")).sort();
  } catch {
    return [];
  }
  return fs.map((f) => JSON.parse(readFileSync(join(CORREOS, f), "utf8"))).filter((c) => c.para === para);
}
async function ultimoCorreo(para: string, asunto: RegExp) {
  await expect.poll(() => correosA(para).filter((c) => asunto.test(c.asunto)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  return correosA(para).filter((c) => asunto.test(c.asunto)).at(-1)!;
}

async function nueva(b: Browser): Promise<Page> {
  return (await b.newContext()).newPage();
}
async function entrar(p: Page, email: string, clave: string) {
  await p.goto(`${B}/entrar`);
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Contraseña").fill(clave);
  await p.getByRole("button", { name: "Entrar" }).click();
}
async function ponerClave(p: Page, enlace: string, clave: string) {
  await p.goto(enlace);
  await p.getByLabel("Contraseña nueva").fill(clave);
  await p.getByLabel("Repite la contraseña").fill(clave);
  await p.getByRole("button", { name: "Poner la contraseña" }).click();
  await expect(p.getByRole("heading", { name: "Contraseña puesta" })).toBeVisible();
}

let frankie: Page;
let marta: Page;
let invitacion = "";
let secreto = "";
let periodoActivado = 0;

test("sin sesión, todo lleva a entrar (también las acciones del servidor)", async ({ browser }) => {
  const p = await nueva(browser);
  await p.goto(`${B}/`);
  await expect(p).toHaveURL(/\/entrar$/);
  await p.goto(`${B}/app/art`);
  await expect(p).toHaveURL(/\/entrar$/);
  await p.goto(`${B}/miembros`);
  await expect(p).toHaveURL(/\/entrar$/);
  const ia = await p.request.post(`${B}/api/ia`, { data: { appId: "art", peticion: "hola" }, headers: { origin: B } });
  expect(ia.status()).toBe(401);
});

test("el propietario pone su contraseña con el enlace, entra, ve sus apps y guarda", async ({ browser }) => {
  frankie = await nueva(browser);
  await ponerClave(frankie, datos().enlaceFrankie, "la clave de Frankie");
  // El enlace no vale dos veces.
  await frankie.goto(datos().enlaceFrankie);
  await expect(frankie.getByRole("heading", { name: "Enlace no válido" })).toBeVisible();
  await entrar(frankie, "frankie@vframe.es", "no es esa");
  await expect(frankie.locator(".acceso-error")).toHaveText("Email o contraseña incorrectos");
  await entrar(frankie, "frankie@vframe.es", "la clave de Frankie");
  await expect(frankie.getByRole("heading", { name: "Tus apps" })).toBeVisible();
  await expect(frankie.getByText("Artículos (prueba del framework)")).toBeVisible();
  await expect(frankie.locator(".menu-cuenta-boton")).toContainText("Granja Navarro");
  // Guardar en la nube: la acción corre con su sesión y su espacio.
  await frankie.goto(`${B}/app/art`);
  await frankie.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await frankie.getByRole("tab", { name: /Diseño/ }).click();
  await frankie.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  const t = frankie.locator(".lado-der").getByRole("textbox", { name: /^Texto/ }).first();
  await t.fill("+ Nuevo (desde la nube)");
  await t.press("Tab");
  await frankie.keyboard.press("Control+s");
  await expect(frankie.locator(".barra .mensaje")).toHaveText("Guardado");
});

test("invitar con solo lectura: la invitada crea su cuenta, ve las apps y no puede guardar ni gestionar", async ({ browser }) => {
  await frankie.goto(`${B}/miembros`);
  await frankie.getByLabel("Permiso de la invitación").selectOption("lectura");
  await frankie.getByLabel("Nota de la invitación").fill("Marta, de calidad");
  await frankie.getByRole("button", { name: "Crear enlace de invitación" }).click();
  invitacion = await frankie.getByRole("textbox", { name: "Enlace para enviar" }).inputValue();
  expect(invitacion).toMatch(/\/invitacion\/[A-Za-z0-9_-]{43}$/);

  marta = await nueva(browser);
  await marta.goto(invitacion);
  await expect(marta.getByRole("heading", { name: "Te invitan a «Granja Navarro»" })).toBeVisible();
  await marta.getByLabel("Tu nombre").fill("Marta");
  await marta.getByLabel("Email").fill("marta@vframe.es");
  // Demasiado corta: el propio navegador no deja enviarla (y el servidor la rechazaría igual).
  await marta.getByLabel("Contraseña", { exact: true }).fill("corta");
  await marta.getByRole("button", { name: "Crear mi cuenta" }).click();
  expect(await marta.getByLabel("Contraseña", { exact: true }).evaluate((e) => (e as HTMLInputElement).validity.tooShort)).toBe(true);
  await expect(marta.getByRole("heading", { name: "Te invitan a «Granja Navarro»" })).toBeVisible();
  await marta.getByLabel("Contraseña", { exact: true }).fill("la clave de Marta");
  await marta.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(marta.getByRole("heading", { name: "Tus apps" })).toBeVisible();
  await expect(marta.getByRole("button", { name: "Nueva app" })).toHaveCount(0);
  await marta.goto(`${B}/app/art`);
  await expect(marta.locator(".barra-solo-lectura")).toBeVisible();
  await expect(marta.locator(".barra").getByRole("button", { name: "Guardar" })).toHaveCount(0);
  // Ve lo que guardó Frankie.
  await marta.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await marta.getByRole("tab", { name: /Diseño/ }).click();
  await marta.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  await expect(marta.locator(".lado-der").getByRole("textbox", { name: /^Texto/ }).first()).toHaveValue("+ Nuevo (desde la nube)");
  await marta.goto(`${B}/miembros`);
  await expect(marta).toHaveURL(`${B}/`);
  // La invitación ya no vale.
  const otro = await nueva(browser);
  await otro.goto(invitacion);
  await expect(otro.getByRole("heading", { name: "Invitación no válida" })).toBeVisible();
});

test("otro espacio no ve nada de este", async ({ browser }) => {
  const bea = await nueva(browser);
  await ponerClave(bea, datos().enlaceBea, "la clave de Bea!!");
  await entrar(bea, "bea@otra.es", "la clave de Bea!!");
  await expect(bea.getByRole("heading", { name: "Tus apps" })).toBeVisible();
  await expect(bea.locator(".menu-cuenta-boton")).toContainText("Otra Empresa");
  await expect(bea.getByText("Artículos (prueba del framework)")).toHaveCount(0);
  await bea.goto(`${B}/app/art`);
  await expect(bea.getByText(/No hay ninguna app «art»/)).toBeVisible();
});

test("segundo factor: activarlo, y al entrar pide el código", async ({ browser }) => {
  await frankie.goto(`${B}/cuenta`);
  await frankie.getByRole("button", { name: "Activar el segundo factor" }).click();
  await expect(frankie.getByRole("img", { name: "Código QR del segundo factor" })).toBeVisible();
  secreto = await frankie.getByLabel("Clave del segundo factor").inputValue();
  await frankie.getByLabel("Código de la app").fill("000000");
  await frankie.getByRole("button", { name: "Activar" }).click();
  await expect(frankie.locator(".acceso-error")).toContainText("Código incorrecto");
  periodoActivado = Math.floor(Date.now() / 30000);
  await frankie.getByLabel("Código de la app").fill(totp(secreto));
  await frankie.getByRole("button", { name: "Activar" }).click();
  await expect(frankie.getByText("Segundo factor activado.")).toBeVisible();

  const otra = await nueva(browser);
  await entrar(otra, "frankie@vframe.es", "la clave de Frankie");
  await expect(otra.getByLabel("Código de verificación")).toBeVisible();
  // Sin el código, nada.
  await otra.goto(`${B}/`);
  await expect(otra).toHaveURL(/\/entrar\?paso=codigo$/);
  // El de la activación ya se usó y no vale otra vez: el del periodo siguiente (la app admite ±30 s de desfase).
  await otra.getByLabel("Código de verificación").fill(totp(secreto, Math.floor(Date.now() / 30000) > periodoActivado ? 0 : 1));
  await otra.getByRole("button", { name: "Verificar" }).click();
  await expect(otra.getByRole("heading", { name: "Tus apps" })).toBeVisible();
});

test("el propietario da a Marta un enlace de contraseña; la nueva vale y cierra sus sesiones", async () => {
  await frankie.goto(`${B}/miembros`);
  await frankie.locator("[data-miembro='marta@vframe.es']").getByRole("button", { name: "Enlace de contraseña" }).click();
  const enlace = await frankie.getByRole("textbox", { name: "Enlace para enviar" }).inputValue();
  expect(enlace).toMatch(/\/restablecer\//);
  const otra = await marta.context().browser()!.newContext().then((c) => c.newPage());
  await ponerClave(otra, enlace, "la nueva de Marta");
  // La sesión que Marta tenía abierta se ha cerrado.
  await marta.goto(`${B}/`);
  await expect(marta).toHaveURL(/\/entrar$/);
  await entrar(marta, "marta@vframe.es", "la clave de Marta");
  await expect(marta.locator(".acceso-error")).toHaveText("Email o contraseña incorrectos");
  await entrar(marta, "marta@vframe.es", "la nueva de Marta");
  await expect(marta.getByRole("heading", { name: "Tus apps" })).toBeVisible();
});

test("quitar a Marta: pierde el acceso al momento; el espacio no se queda sin propietario", async () => {
  await frankie.goto(`${B}/miembros`);
  // El propietario no puede dejar de serlo si es el único.
  await frankie.locator("[data-miembro='frankie@vframe.es']").getByLabel("Permiso de Frankie").selectOption("editor");
  await expect(frankie.locator(".acceso-error")).toHaveText("El espacio se quedaría sin propietario");
  frankie.once("dialog", (d) => void d.accept());
  await frankie.locator("[data-miembro='marta@vframe.es']").getByRole("button", { name: "Quitar" }).click();
  await expect(frankie.locator("[data-miembro='marta@vframe.es']")).toHaveCount(0);
  await marta.goto(`${B}/app/art`);
  await expect(marta).toHaveURL(/\/espacios$/);
  await expect(marta.getByText("Aún no perteneces a ningún espacio")).toBeVisible();
});

test("en la nube: cambiar la conexión de desarrollo, importar un .zip y verlo en el registro", async () => {
  await frankie.goto(`${B}/app/art`);
  await frankie.click("[role=tab] >> text=Velneo");
  await frankie.click("button:has-text('Probar conexión')");
  await frankie.getByRole("button", { name: "Cambiar la conexión" }).click();
  const form = frankie.getByRole("region", { name: "Cambiar la conexión" });
  // Se ve QUE la clave está puesta, nunca cuál es.
  await expect(form.getByPlaceholder(/Puesta/).first()).toBeVisible();
  expect(await frankie.content()).not.toContain(CLAVE_SIMULADOR);
  await form.getByLabel(/No comprobarlo/).check();
  await form.getByRole("button", { name: "Guardar la conexión" }).click();
  await expect(form).toHaveCount(0);
  await frankie.keyboard.press("Escape");

  // Un .zip con la carpeta de una app, como lo hace el Explorador de Windows.
  const raiz = join(__dirname, "../app-e2e");
  const ficheros = [{ nombre: "copia-art/app.json", contenido: readFileSync(join(raiz, "app.json"), "utf8") }];
  for (const f of readdirSync(join(raiz, "paginas"))) ficheros.push({ nombre: `copia-art/paginas/${f}`, contenido: readFileSync(join(raiz, "paginas", f), "utf8") });
  await frankie.goto(`${B}/`);
  await frankie.locator(".importar-zip input[type=file]").setInputFiles({ name: "copia-art.zip", mimeType: "application/zip", buffer: Buffer.from(crearZip(ficheros)) });
  await expect(frankie.getByRole("dialog", { name: "Importar un .zip" }).getByRole("status")).toContainText("Importada: copia-art");
  await frankie.getByRole("dialog", { name: "Importar un .zip" }).getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(frankie.locator("[href='/app/copia-art']").first()).toBeVisible();

  await frankie.goto(`${B}/registro`);
  await expect(frankie.locator("[data-accion='importar']")).toContainText("copia-art");
  await expect(frankie.locator("[data-accion='conexion']")).toContainText("VELNEO_CERTIFICADO");
  expect(await frankie.content()).not.toContain(CLAVE_SIMULADOR);
});

test("correo: invitación por correo y contraseña olvidada, sin decir qué emails tienen cuenta", async ({ browser }) => {
  await frankie.goto(`${B}/miembros`);
  await frankie.getByLabel("Permiso de la invitación").selectOption("editor");
  await frankie.getByLabel("Email de la invitación").fill("luis@vframe.es");
  await frankie.getByRole("button", { name: "Enviar la invitación" }).click();
  await expect(frankie.getByRole("region", { name: "Enlace creado" })).toContainText("Invitación enviada a luis@vframe.es");
  const inv = await ultimoCorreo("luis@vframe.es", /te invita a «Granja Navarro»/);
  expect(inv.enlace).toMatch(/\/invitacion\/[A-Za-z0-9_-]{43}$/);
  expect(inv.texto).toContain("permiso de editor");

  const luis = await nueva(browser);
  await luis.goto(inv.enlace!);
  await luis.getByLabel("Tu nombre").fill("Luis");
  await luis.getByLabel("Email").fill("luis@vframe.es");
  await luis.getByLabel("Contraseña", { exact: true }).fill("la clave de Luis");
  await luis.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(luis.getByRole("heading", { name: "Tus apps" })).toBeVisible();

  // Se le olvida: pide un enlace. Con un email sin cuenta, la misma respuesta y ningún correo.
  const fuera = await nueva(browser);
  await fuera.goto(`${B}/entrar`);
  await fuera.getByRole("button", { name: "¿Has olvidado tu contraseña?" }).click();
  await fuera.getByLabel("Email").fill("nadie@vframe.es");
  await fuera.getByRole("button", { name: "Enviar el enlace" }).click();
  await expect(fuera.getByRole("status")).toContainText("Si hay una cuenta con ese email");
  expect(correosA("nadie@vframe.es")).toHaveLength(0);
  await fuera.goto(`${B}/entrar`);
  await fuera.getByRole("button", { name: "¿Has olvidado tu contraseña?" }).click();
  await fuera.getByLabel("Email").fill("LUIS@vframe.es");
  await fuera.getByRole("button", { name: "Enviar el enlace" }).click();
  await expect(fuera.getByRole("status")).toContainText("Si hay una cuenta con ese email");
  const clave = await ultimoCorreo("luis@vframe.es", /contraseña nueva/);
  expect(clave.enlace).toMatch(/\/restablecer\//);
  await ponerClave(fuera, clave.enlace!, "la nueva de Luis");
  await entrar(fuera, "luis@vframe.es", "la nueva de Luis");
  await expect(fuera.getByRole("heading", { name: "Tus apps" })).toBeVisible();

  // Los avisos de soporte se apagan en «Mi cuenta».
  await fuera.goto(`${B}/cuenta`);
  const avisos = fuera.getByRole("checkbox", { name: "Avisos de soporte por correo" });
  await expect(avisos).toBeChecked();
  await avisos.uncheck();
  await expect(fuera.getByText("Ya no recibirás los avisos de soporte por correo.")).toBeVisible();
  await luis.close();
  await fuera.close();
});

test("publicar desde la nube al runtime de producción del mismo servidor (app.DOMINIO) y verlo en el registro", async ({ request }) => {
  await frankie.goto(`${B}/app/art`);
  await expect(frankie.locator(".paginas-carpetas").first()).toBeVisible();
  await frankie.getByRole("button", { name: "Publicar" }).click();
  const v = frankie.getByRole("dialog", { name: "Publicar" });
  await v.getByRole("button", { name: "Añadir destino" }).click();
  await v.getByLabel("Dirección del destino").fill(URL_PRODUCCION);
  await v.getByLabel("Token del destino").fill(TOKEN_PRODUCCION);
  await v.getByRole("button", { name: "Guardar", exact: true }).click();
  await v.getByLabel("Nota de la versión").fill("Primera en la nube");
  await v.getByRole("button", { name: "Publicar versión 1" }).click();
  // Firmada con la clave del espacio (guardada cifrada en PostgreSQL); producción la comprueba con la pública.
  await expect(v.getByRole("status")).toContainText("Versión 1 en marcha en produccion", { timeout: 60_000 });
  await frankie.keyboard.press("Escape");
  // El token no vuelve nunca al navegador.
  expect(await frankie.content()).not.toContain(TOKEN_PRODUCCION);

  // La app, servida por producción con SU conexión (la del servidor, no la de desarrollo).
  const p = await frankie.context().newPage();
  await p.goto(`${URL_PRODUCCION}/articulos`);
  await entrarEnApp(p);
  await expect(p.getByRole("heading", { name: "Artículos", exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await p.close();
  const estado = await (await request.get(`${URL_PRODUCCION}/api/vf-publicacion`, { headers: { authorization: `Bearer ${TOKEN_PRODUCCION}` } })).json();
  expect(estado).toMatchObject({ app: "art", actual: 1, versiones: [{ version: 1, nota: "Primera en la nube", por: "Frankie" }] });

  await frankie.goto(`${B}/registro`);
  await expect(frankie.locator("[data-accion='publicar']")).toContainText("versión 1");
  await expect(frankie.locator("[data-accion='publicar']")).toContainText("produccion");
});

/** Entrar en la app (login contra los usuarios de Velneo del simulador). Sirve también dentro del iframe de la vista. */
const entrarEnApp = async (p: Page | ReturnType<Page["frameLocator"]>) => {
  await p.locator("input[name=usuario]").fill("pepe");
  await p.locator("input[name=clave]").fill("clave-de-pepe");
  await p.getByRole("button", { name: "Entrar" }).click();
};

const cambiarTextoAlta = async (p: Page, texto: string) => {
  await p.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await p.getByRole("tab", { name: /Diseño/ }).click();
  await p.click(".lado-izq .arbol-principal[title$=' · nuevo']");
  const t = p.locator(".lado-der").getByRole("textbox", { name: /^Texto/ }).first();
  await t.fill(texto);
  await t.press("Tab");
  await p.keyboard.press("Control+s");
  await expect(p.locator(".barra .mensaje")).toHaveText("Guardado");
};

test("soporte: el cliente pide ayuda desde producción, el equipo la lleva en el tablero hasta publicarla y el cliente la cierra", async ({ browser, request }) => {
  // Sin entrar no hay «Ayuda»: solo para usuarios de Velneo con sesión.
  const cliente = await nueva(browser);
  await cliente.goto(`${URL_PRODUCCION}/articulos`);
  await expect(cliente.getByRole("textbox", { name: "Usuario" })).toBeVisible({ timeout: 60_000 });
  await expect(cliente.getByRole("button", { name: /Ayuda/ })).toHaveCount(0);
  expect(await (await cliente.request.post(`${URL_PRODUCCION}/api/ayuda`, { data: { op: "mias" } })).status()).toBe(404);
  // El cliente entra con su usuario de Velneo y pide ayuda.
  await entrarEnApp(cliente);
  await cliente.getByRole("button", { name: /Ayuda/ }).click();
  const ayuda = cliente.getByRole("dialog", { name: "Ayuda" });
  // Con guía (D2) y soporte, se abre en «Guía» (solo lo revisado); las consultas, en su pestaña.
  await expect(ayuda.getByRole("region", { name: "Ayuda de esta página" })).toContainText("todos los artículos");
  await ayuda.getByRole("tab", { name: "Mis consultas" }).click();
  await ayuda.getByRole("button", { name: "Contar un problema o pedir algo" }).click();
  await ayuda.getByLabel("Qué pasa").fill("El botón de alta no se entiende\nPone «+ Nuevo artículo» y no sé qué hace");
  await expect(ayuda).toContainText("Tu mensaje llega al equipo");
  await ayuda.getByRole("button", { name: "Enviar" }).click();
  await expect(ayuda).toContainText("INC-1 · El botón de alta no se entiende");
  await expect(ayuda).toContainText("Recibida");

  // Aviso por correo al equipo, sin lo que escribió el cliente; Luis apagó los suyos.
  const aviso = await ultimoCorreo("frankie@vframe.es", /Nueva incidencia INC-1 en «art»/);
  expect(aviso.texto + aviso.html).not.toContain("botón de alta");
  expect(aviso.enlace).toBe(`${B}/soporte?incidencia=1`);
  expect(correosA("luis@vframe.es").filter((c) => /INC-1/.test(c.asunto))).toHaveLength(0);

  // Sin el token del canal, la nube no atiende.
  expect((await request.post(`${B}/api/soporte`, { data: { op: "mias", usuario: { id: "x" } } })).status()).toBe(401);

  // El equipo: tablero, aviso en el menú, ficha con el contexto, respuesta y propuesta.
  await frankie.goto(`${B}/soporte`);
  await expect(frankie.locator("[data-soporte-pendientes]")).toHaveText("1");
  const tarjeta = frankie.locator("[data-columna='nueva'] [data-incidencia='1']");
  await expect(tarjeta).toContainText("El botón de alta no se entiende");
  await tarjeta.click();
  const ficha = frankie.getByRole("dialog", { name: "Incidencia 1" });
  await expect(ficha).toContainText("/articulos");
  await expect(ficha).toContainText("versión 1");
  await expect(ficha).toContainText("Pepe Cliente · rol admin");
  await ficha.getByRole("checkbox", { name: "Nota interna" }).check();
  await ficha.getByLabel("Respuesta").fill("Cambiar el texto del botón");
  await ficha.getByRole("button", { name: "Guardar nota" }).click();
  await expect(ficha.locator(".soporte-msg.interno")).toContainText("Cambiar el texto del botón");
  await ficha.getByRole("checkbox", { name: "Nota interna" }).uncheck();
  await ficha.getByLabel("Respuesta").fill("Lo cambiamos en la próxima versión");
  await ficha.getByRole("button", { name: "Responder" }).click();
  await expect(ficha.locator(".soporte-equipo:not(.interno)")).toContainText("Lo cambiamos");
  await ficha.getByLabel("Tipo de incidencia").selectOption("fallo-app");
  await ficha.getByRole("button", { name: "Crear propuesta" }).click();
  await expect(frankie).toHaveURL(/\/app\/art\?propuesta=/);
  const banda = frankie.locator("[data-modo-propuesta]");
  await expect(banda.locator("[data-incidencias-propuesta='1']")).toBeVisible();

  // El cliente ve la respuesta; la nota interna, no.
  await ayuda.getByRole("button", { name: "← Mis consultas" }).click();
  await expect(ayuda).toContainText("respuesta nueva");
  await ayuda.getByRole("button", { name: /INC-1/ }).click();
  await expect(ayuda).toContainText("Lo cambiamos en la próxima versión");
  await expect(ayuda).not.toContainText("Cambiar el texto del botón");

  // El cambio, en la propuesta; revisión, fusión y publicación.
  await cambiarTextoAlta(frankie, "+ Alta de artículo");
  await banda.getByRole("button", { name: "Pedir revisión" }).click();
  await expect(banda.getByRole("button", { name: "Pedir revisión" })).toHaveCount(0);
  await banda.getByRole("button", { name: "Volver a la app" }).click();
  await frankie.getByRole("button", { name: /Propuestas de cambio/ }).click();
  await frankie.locator(".pc-item", { hasText: "INC-1" }).click();
  await frankie.getByRole("region", { name: /Revisión de la propuesta INC-1/ }).getByRole("button", { name: "Fusionar en la app" }).click();
  await expect(frankie).toHaveURL(/\/app\/art$/);
  await frankie.getByRole("button", { name: "Publicar" }).click();
  const v = frankie.getByRole("dialog", { name: "Publicar" });
  await v.getByLabel("Nota de la versión").fill("Texto del alta más claro");
  await v.getByRole("button", { name: "Publicar versión 2" }).click();
  await expect(v.getByRole("status")).toContainText("Versión 2 en marcha en produccion", { timeout: 60_000 });
  await frankie.keyboard.press("Escape");

  await frankie.goto(`${B}/soporte`);
  await expect(frankie.locator("[data-columna='publicada'] [data-incidencia='1']")).toBeVisible();

  // El cliente confirma: cerrada.
  await ayuda.getByRole("button", { name: "← Mis consultas" }).click();
  await ayuda.getByRole("button", { name: /INC-1/ }).click();
  await expect(ayuda).toContainText("versión 2");
  await ayuda.getByRole("button", { name: "Resuelto", exact: true }).click();
  await expect(ayuda).toContainText("Cerrada");
  await frankie.reload();
  await expect(frankie.locator("[data-columna='cerrada'] [data-incidencia='1']")).toBeVisible();
  await expect(frankie.locator(".soporte-metricas")).toContainText("Fallo de la app: 1");
  await cliente.close();
});

test("agente: se empareja con el código, recoge la versión, sirve la app en su subdominio y vuelve atrás", async ({ browser, request }) => {
  // Código de un solo uso desde «Agentes».
  await frankie.goto(`${B}/agentes`);
  await frankie.getByLabel("Nombre del agente").fill("Granja Navarro · servidor");
  await frankie.getByRole("button", { name: "Crear código" }).click();
  const codigo = (await frankie.locator("[data-codigo-agente]").getAttribute("data-codigo-agente"))!;
  expect(codigo).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await expect(frankie.getByText(`docker compose run --rm agente emparejar ${codigo}`)).toBeVisible();

  // En el servidor del cliente: emparejar (la orden de la imagen). Con el mismo código otra vez, no.
  const emparejar = (c: string) => execFileSync("node", ["packages/runtime/scripts/agente.mjs", "emparejar", c], { cwd: RAIZ, env: { ...process.env, VFRAME_AGENTE: CARPETA_AGENTE, VFRAME_NUBE: B }, encoding: "utf8" });
  expect(emparejar(codigo)).toContain("Emparejado: «Granja Navarro · servidor» en el espacio «Granja Navarro»");
  const conf = JSON.parse(readFileSync(join(CARPETA_AGENTE, "agente.json"), "utf8"));
  expect(conf.clavePublica).toBe(readFileSync(join(CARPETA_AGENTE, "..", "clave-publica.txt"), "utf8").trim());
  expect(() => execFileSync("node", ["packages/runtime/scripts/agente.mjs", "emparejar", codigo, "--otra-vez"], { cwd: RAIZ, env: { ...process.env, VFRAME_AGENTE: join(CARPETA_AGENTE, "otro"), VFRAME_NUBE: B }, stdio: "pipe" })).toThrow();

  // Sin despliegues, el agente no sirve nada ni pide certificados para nadie.
  expect((await request.get(`${URL_AGENTE}/api/vf-agente/permitido?domain=${HOST_AGENTE}`)).status()).toBe(404);

  // Publicar: servir la app en el agente, en su subdominio. Ya tiene versiones: debe tener la última.
  await frankie.goto(`${B}/app/art`);
  await frankie.getByRole("button", { name: "Publicar" }).click();
  const v = frankie.getByRole("dialog", { name: "Publicar" });
  const enAgentes = v.getByRole("region", { name: "En agentes" });
  await enAgentes.getByRole("button", { name: "Servir en un agente" }).click();
  await enAgentes.getByLabel("Subdominio de la app").fill("no vale");
  await enAgentes.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(v.getByRole("status")).toContainText("subdominio válido");
  await enAgentes.getByLabel("Subdominio de la app").fill(HOST_AGENTE);
  await enAgentes.getByRole("button", { name: "Guardar", exact: true }).click();
  const fila = enAgentes.locator("[data-despliegue-agente='Granja Navarro · servidor']");
  await expect(fila).toContainText(HOST_AGENTE);
  await expect(fila).toContainText("debe tener la 2");
  await frankie.keyboard.press("Escape");

  // El agente la recoge en su siguiente vuelta (cada 2 s en la prueba).
  await expect.poll(() => (existsSync(join(CARPETA_AGENTE, "apps", "art", "ACTUAL")) ? readFileSync(join(CARPETA_AGENTE, "apps", "art", "ACTUAL"), "utf8").trim() : ""), { timeout: 60_000 }).toBe("2");
  expect((await request.get(`${URL_AGENTE}/api/vf-agente/permitido?domain=${HOST_AGENTE}`)).status()).toBe(200);
  expect((await request.get(`${URL_AGENTE}/api/vf-agente/permitido?domain=otro.localhost`)).status()).toBe(404);

  // El usuario entra por el subdominio, con su usuario de Velneo y la conexión de producción del servidor.
  const usuario = await nueva(browser);
  await usuario.goto(`http://${HOST_AGENTE}:${new URL(URL_AGENTE).port}/articulos`);
  await entrarEnApp(usuario);
  await expect(usuario.getByRole("heading", { name: "Artículos", exact: true }).first()).toBeVisible({ timeout: 60_000 });
  expect(await usuario.content()).not.toContain(CLAVE_SIMULADOR);
  // «Ayuda» también en el agente (el canal lo dio la nube en la misma vuelta).
  await expect(usuario.getByRole("button", { name: /Ayuda/ })).toBeVisible();
  // Por otra dirección, nada.
  await usuario.goto(`${URL_AGENTE}/articulos`);
  await expect(usuario.getByText(/no sirve ninguna app/)).toBeVisible();
  await usuario.close();

  // «Agentes» dice qué tiene de verdad.
  await frankie.goto(`${B}/agentes`);
  await expect(frankie.locator("[data-agente='Granja Navarro · servidor'] [data-despliegue='art']")).toContainText("versión 2 en marcha", { timeout: 30_000 });

  // Volver atrás a la 1: solo cambia lo que debe tener; el agente lo hace con lo que ya tenía o descargándola.
  await frankie.goto(`${B}/app/art`);
  await frankie.getByRole("button", { name: "Publicar" }).click();
  await v.locator("[data-version='1']").getByRole("button", { name: "Poner en Granja Navarro · servidor" }).click();
  await expect(v.getByRole("status")).toContainText("pondrá la versión 1");
  await frankie.keyboard.press("Escape");
  await expect.poll(() => readFileSync(join(CARPETA_AGENTE, "apps", "art", "ACTUAL"), "utf8").trim(), { timeout: 60_000 }).toBe("1");

  // Sin credencial, la nube no le dice nada a nadie.
  expect((await request.post(`${B}/api/agente`, { data: { op: "estado" } })).status()).toBe(401);
});

test("Preparar Velneo en una app con login: los campos de USR_M y los 4 procesos en JS, con la tabla ya escrita", async () => {
  await frankie.goto(`${B}/app/art`);
  await frankie.click("[role=tab] >> text=Velneo");
  await frankie.getByRole("button", { name: "Preparar Velneo" }).first().click();
  const pv = frankie.locator(".pv");
  await expect(pv.locator(".pv-resumen")).toBeVisible({ timeout: 60_000 });
  const login = pv.getByRole("region", { name: "Login" });
  await expect(login.locator("[data-paso-velneo='campos-usuarios']")).toHaveAttribute("data-estado", "aviso"); // el simulador no tiene USR_M
  await expect(login.getByRole("table", { name: /Campos de Campos FWK_\* en USR_M/ })).toContainText("FWK_BLOQ_HASTA");
  for (const p of ["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA"]) await expect(login.locator(`[data-paso-velneo='login-${p}']`)).toHaveAttribute("data-estado", "pendiente");
  const descarga = frankie.waitForEvent("download");
  await login.locator("[data-paso-velneo='login-FWK_LOGIN']").getByRole("button", { name: "Descargar FWK_LOGIN.js" }).click();
  const f = await descarga;
  expect(f.suggestedFilename()).toBe("FWK_LOGIN.js");
  const texto = readFileSync((await f.path())!, "utf8");
  expect(texto).toContain('var TABLA_USUARIOS = "verp_dat/USR_M";');
  expect(texto).toContain('theRoot.setVar("CLAVE", "");');
});

test("vista previa por sesión: la de Frankie funciona con su conexión, nadie más la ve y se cierra al salir", async ({ browser }) => {
  await frankie.goto(`${B}/app/art`);
  await frankie.click(".paginas-carpetas .arbol-principal[title^='/articulos']");
  await frankie.click("[role=tab] >> text=Vista previa");
  // Datos del simulador: la clave de desarrollo llegó a la vista por la red interna, no por el navegador.
  const vista = frankie.frameLocator(`iframe[src^='${URL_VISTA}/articulos']`);
  // La app tiene login: también en la vista previa se entra con un usuario de Velneo (el de desarrollo).
  await expect(vista.getByRole("textbox", { name: "Usuario" })).toBeVisible({ timeout: 60_000 });
  await entrarEnApp(vista);
  await expect(vista.locator("text=Stock bajo").first()).toBeVisible({ timeout: 60_000 });
  // El navegador nunca recibe la conexión: ni en el editor ni en la vista.
  expect(await frankie.content()).not.toContain(CLAVE_SIMULADOR);

  // El lienzo (borrador) también: toma la conexión y el esquema de la vista de esta sesión.
  await frankie.click("[role=tab] >> text=Diseño");
  await expect(frankie.locator(".lz-cargando")).toHaveCount(0, { timeout: 60_000 });
  await expect(frankie.locator(".lz-cuadricula").first()).toBeVisible();

  // Otra persona (sin la cookie de esa vista) no ve nada; tampoco reutilizando el enlace de entrada.
  const fuera = await nueva(browser);
  await fuera.goto(`${URL_VISTA}/articulos`);
  await expect(fuera.getByText("Abre la app en el editor para verla aquí")).toBeVisible();
  const entrada = await frankie.locator("iframe[title='Preparar la vista previa']").getAttribute("src");
  const r = await fuera.request.get(entrada!, { maxRedirects: 0 });
  expect(r.status()).toBe(410);

  // Las rutas internas del editor, sin el secreto, no existen.
  expect((await fuera.request.post(`${B}/api/interna/vista/paquete`, { data: { vistaId: "a".repeat(48) } })).status()).toBe(404);

  // Frankie sale: su vista deja de servirse.
  await frankie.goto(`${B}/`);
  await frankie.locator(".menu-cuenta-boton").click();
  await frankie.getByRole("button", { name: "Salir" }).click();
  await expect(frankie).toHaveURL(/\/entrar$/);
  await expect
    .poll(async () => {
      await frankie.goto(`${URL_VISTA}/articulos`);
      return frankie.getByText("Abre la app en el editor para verla aquí").count();
    }, { timeout: 20_000 })
    .toBe(1);
});
