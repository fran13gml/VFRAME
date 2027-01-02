import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const c = await import("../lib/capturas");

let carpeta = "";
beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "vframe-capturas-"));
  process.env.VFRAME_APPS = carpeta;
  cpSync(new URL("../../../pruebas/app-e2e/", import.meta.url), join(carpeta, "art"), { recursive: true });
});
afterEach(() => {
  rmSync(carpeta, { recursive: true, force: true });
  delete process.env.VFRAME_APPS;
});

const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([20, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(12)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const datos = (tipo: string, b: Buffer) => `data:image/${tipo};base64,${b.toString("base64")}`;

describe("capturas de la documentación (D3)", () => {
  it("guarda un WebP en recursos/capturas/<página>[-<componente>] y lo lista", async () => {
    expect(await c.guardarCaptura("art", "articulos", null, datos("webp", webp))).toEqual({ ok: true, ruta: "capturas/articulos.webp" });
    expect(await c.guardarCaptura("art", "articulos", "rejilla", datos("png", png))).toEqual({ ok: true, ruta: "capturas/articulos-rejilla.png" });
    expect(readFileSync(join(carpeta, "art", "recursos", "capturas", "articulos.webp")).equals(webp)).toBe(true);
    expect(await c.listarCapturas("art")).toEqual(["capturas/articulos-rejilla.png", "capturas/articulos.webp"]);
    expect(existsSync(join(carpeta, "art", "recursos", "capturas", "articulos-rejilla.png"))).toBe(true);
  });
  it("rechaza lo que no es una imagen de verdad, lo grande y los nombres raros", async () => {
    expect((await c.guardarCaptura("art", "articulos", null, datos("webp", png))).ok).toBe(false); // la firma manda
    expect((await c.guardarCaptura("art", "articulos", null, datos("webp", Buffer.from("<svg onload=x>")))).ok).toBe(false);
    expect((await c.guardarCaptura("art", "articulos", null, `data:image/svg+xml;base64,${webp.toString("base64")}`)).ok).toBe(false);
    expect((await c.guardarCaptura("art", "../x", null, datos("webp", webp))).ok).toBe(false);
    expect((await c.guardarCaptura("art", "articulos", "a/b", datos("webp", webp))).ok).toBe(false);
    const grande = Buffer.concat([webp, Buffer.alloc(c.MAXIMO_CAPTURA)]);
    expect(await c.guardarCaptura("art", "articulos", null, datos("webp", grande))).toMatchObject({ ok: false, error: expect.stringMatching(/2 MB/) });
    // Nada se ha escrito: solo sigue la captura del ejemplo.
    expect(await c.listarCapturas("art")).toEqual(["capturas/articulos.webp"]);
  });
});
