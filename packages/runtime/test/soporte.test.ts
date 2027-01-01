import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("soporte del runtime de producción", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "vf-soporte-"));
    process.env.VFRAME_PUBLICADAS = dir;
  });
  afterEach(() => {
    delete process.env.VFRAME_PUBLICADAS;
    rmSync(dir, { recursive: true, force: true });
  });

  it("guarda lo que manda el editor (solo el servidor puede leerlo) y rechaza lo raro", async () => {
    const s = await import("../lib/soporte");
    expect(s.leerSoporte()).toBeNull();
    expect(s.guardarSoporte({ url: "ftp://x", token: "t".repeat(40) })).toMatch(/Dirección/);
    expect(s.guardarSoporte({ url: "https://editor.x.es/", token: "corto" })).toMatch(/Token/);
    expect(s.guardarSoporte({ url: "https://editor.x.es/", token: "t".repeat(43), activo: false })).toBeNull();
    expect(s.leerSoporte()).toEqual({ url: "https://editor.x.es", token: "t".repeat(43), activo: false });
    if (process.platform !== "win32") expect(statSync(join(dir, "soporte.json")).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(join(dir, "soporte.json"), "utf8")).url).toBe("https://editor.x.es");
  });

  it("sin modo producción no hay soporte", async () => {
    delete process.env.VFRAME_PUBLICADAS;
    const s = await import("../lib/soporte");
    expect(s.guardarSoporte({ url: "https://x.es", token: "t".repeat(43) })).toMatch(/producción/);
    expect(s.leerSoporte()).toBeNull();
  });

  it("llama a la nube con su token y da un error legible si no responde", async () => {
    const s = await import("../lib/soporte");
    const f = vi.fn(async () => Response.json({ ok: true, numero: 3 }));
    const r = await s.llamarNube({ url: "https://editor.x.es", token: "secreto", activo: true }, { op: "mias" }, f as unknown as typeof fetch);
    expect(r).toEqual({ status: 200, datos: { ok: true, numero: 3 } });
    expect(f).toHaveBeenCalledWith("https://editor.x.es/api/soporte", expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer secreto" }) }));
    const caida = await s.llamarNube({ url: "https://editor.x.es", token: "secreto", activo: true }, {}, (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch);
    expect(caida.status).toBe(502);
    expect(String(caida.datos.error)).not.toMatch(/ECONN/);
  });

  it("los errores se limpian antes de salir del servidor", async () => {
    const { sinDatos } = await import("../lib/soporte");
    expect(sinDatos('El artículo "Tornillo M8" (ref 4471) de ana@x.es no existe')).toBe("El artículo «…» (ref #) de «correo» no existe");
  });
});
