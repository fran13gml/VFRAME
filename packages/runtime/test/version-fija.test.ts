import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const dir = mkdtempSync(join(tmpdir(), "vframe-fija-"));
beforeAll(() => {
  cpSync(new URL("../../../pruebas/app-e2e/", import.meta.url), dir, { recursive: true });
  process.env.VFRAME_APP = dir;
  process.env.VFRAME_VERSION_FIJA = "1";
});
afterAll(() => {
  delete process.env.VFRAME_APP;
  delete process.env.VFRAME_VERSION_FIJA;
  rmSync(dir, { recursive: true, force: true });
});

describe("versión fija (producción: solo cambia al publicar)", () => {
  it("no relee el disco; publicar pone la nueva si es válida y, si no, sigue la anterior", async () => {
    const { cargarApp, recargarApp } = await import("../lib/app");
    const v1 = cargarApp();
    expect(v1.ok).toBe(true);
    const appJson = join(dir, "app.json");
    const original = readFileSync(appJson, "utf8");
    // Un cambio en disco no se ve hasta publicar.
    writeFileSync(appJson, original.replace(/"nombre":\s*"[^"]*"/, '"nombre": "Nombre nuevo"'));
    expect(cargarApp()).toBe(v1);
    expect(recargarApp()).toEqual({ ok: true });
    const v2 = cargarApp();
    expect(v2.ok && v2.app.app.nombre).toBe("Nombre nuevo");
    // Una versión rota (fichero a medio copiar) no se pone: se sigue sirviendo la buena.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(appJson, original.slice(0, 40));
    expect(recargarApp().ok).toBe(false);
    expect(cargarApp()).toBe(v2);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("se sigue sirviendo la anterior"));
    log.mockRestore();
  });
});
