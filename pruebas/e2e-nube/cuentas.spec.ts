import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
// @ts-expect-error módulo .mjs sin tipos
import { DATOS, URL_EDITOR } from "./rutas.mjs";

/**
 * La nube de punta a punta (NUBE-MINIMA.md §8.7): entrar, invitar, permisos, segundo factor, restablecer, quitar a
 * alguien y que otro espacio no vea nada. En orden: cada prueba sigue donde dejó la anterior.
 */
test.describe.configure({ mode: "serial" });

const datos = () => JSON.parse(readFileSync(DATOS, "utf8")) as { enlaceFrankie: string; enlaceBea: string };
const B = URL_EDITOR as string;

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
