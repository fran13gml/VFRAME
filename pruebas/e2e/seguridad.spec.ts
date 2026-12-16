import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AUDITORIA as CARPETA_AUDITORIA, expect, RUNTIME, test } from "./apoyo";

/** Líneas del registro de auditoría (todos los días). */
function auditoria(): Record<string, unknown>[] {
  let ficheros: string[] = [];
  try {
    ficheros = readdirSync(CARPETA_AUDITORIA).filter((f) => f.endsWith(".jsonl"));
  } catch {
    return [];
  }
  return ficheros.flatMap((f) =>
    readFileSync(join(CARPETA_AUDITORIA, f), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>),
  );
}

test.describe("seguridad del servidor", () => {
  test("las páginas llevan CSP con nonce y cabeceras de seguridad; la app funciona con ellas", async ({ page }) => {
    const r = await page.goto(`${RUNTIME}/articulos`);
    const h = r!.headers();
    const csp = h["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toMatch(/frame-ancestors 'self' http:\/\/127\.0\.0\.1:\d+/); // el editor puede enmarcarla
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("same-origin");
    expect(h["x-powered-by"]).toBeUndefined();
    // Los scripts de Next llevan el nonce (si no, la página no sería interactiva y el fixture vería errores de CSP).
    const nonce = /'nonce-([^']+)'/.exec(csp)![1];
    expect(await page.locator(`script[nonce]`).count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => Array.from(document.scripts).filter((s) => !s.src && !s.nonce && s.textContent?.trim() && (!s.type || /javascript|module/.test(s.type))).length)).toBe(0);
    expect(nonce).toBeTruthy();
    // Cada carga, un nonce distinto
    const r2 = await page.reload();
    expect(r2!.headers()["content-security-policy"]).not.toContain(nonce);
  });

  test("cada grabación queda en el registro de auditoría: quién, qué tabla, qué campos (sin valores)", async ({ page }) => {
    const antes = auditoria().length;
    await page.goto(`${RUNTIME}/articulo/1`);
    const nombre = page.locator("[data-nodo='c_name'] input");
    await expect(nombre).toHaveValue("Artículo Ejemplo");
    await nombre.fill("Auditado");
    await page.click("button[type=submit]");
    await expect.poll(() => auditoria().length).toBeGreaterThan(antes);
    const e = auditoria().at(-1)!;
    expect(e).toMatchObject({ app: "ejemplo-articulos", rol: "admin", op: "modificacion", objeto: "ART_M", campos: ["NAME"], ok: true });
    expect(JSON.stringify(e)).not.toContain("Auditado");
  });
});
