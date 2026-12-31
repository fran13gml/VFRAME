import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaqueteVersion } from "@velneo-builder/modelo";

vi.mock("server-only", () => ({}));
const t = await import("../lib/temas");
const pub = await import("../lib/publicar");
const { temaConIA } = await import("../lib/ia/tema");
const { ProveedorSimulado } = await import("../lib/ia/simulado");

let carpeta: string;
beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "vframe-temas-"));
  process.env.VFRAME_APPS = carpeta;
  cpSync(new URL("../../../pruebas/app-e2e/", import.meta.url), join(carpeta, "art"), { recursive: true });
});
afterEach(() => {
  delete process.env.VFRAME_APPS;
  rmSync(carpeta, { recursive: true, force: true });
});

const ponerTema = (tema: unknown) => {
  const f = join(carpeta, "art", "app.json");
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), tema }, null, 2));
};

describe("sistemas de diseño de la carpeta de trabajo", () => {
  it("guarda, lista con sus usos y no deja pisar los de serie ni ids raros", async () => {
    expect((await t.sistemasDisponibles()).propios).toEqual([]);
    expect((await t.sistemasDisponibles()).serie.length).toBeGreaterThanOrEqual(6);
    expect((await t.guardarSistema({ id: "vframe-azul", nombre: "x" })).ok).toBe(false);
    expect((await t.guardarSistema({ id: "Mal Id", nombre: "x" })).ok).toBe(false);
    expect((await t.guardarSistema({ id: "navarro", nombre: "Navarro", colores: { claro: { principal: "#123456" } }, campoInventado: 1 })).ok).toBe(false);
    expect(await t.guardarSistema({ id: "navarro", nombre: "Navarro", colores: { claro: { principal: "#123456" } } })).toEqual({ ok: true, id: "navarro" });
    ponerTema({ sistema: "navarro" });
    expect((await t.sistemasDisponibles()).propios).toMatchObject([{ id: "navarro", usadoPor: ["art"] }]);
    expect(await t.leerSistema("../art/app")).toBeNull();
  });

  it("al publicar, el tema viaja resuelto (sistema + retoques) y sin referencia al sistema", async () => {
    await t.guardarSistema({ id: "navarro", nombre: "Navarro", colores: { claro: { principal: "#123456" } }, forma: { radio: 2 } });
    ponerTema({ sistema: "navarro", colores: { claro: { acento: "#aa5500" } } });
    expect((await pub.congelarVersion("art", "Con tema")).ok).toBe(true);
    const paq = PaqueteVersion.parse(JSON.parse(readFileSync(join(carpeta, "art", "publicadas", "0001.vframe.json"), "utf8")));
    const tema = (paq.definicion.app as { tema: Record<string, unknown> }).tema;
    expect(tema.sistema).toBeUndefined();
    expect(tema).toMatchObject({ colores: { claro: { principal: "#123456", acento: "#aa5500" } }, forma: { radio: 2 } });
  });

  it("imágenes de recursos: solo las de la app, como data: URL", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
    cpSync(new URL("../../../pruebas/app-e2e/app.json", import.meta.url), join(carpeta, "art", "app.json"));
    const { mkdirSync } = require("node:fs") as typeof import("node:fs");
    mkdirSync(join(carpeta, "art", "recursos", "marca"), { recursive: true });
    writeFileSync(join(carpeta, "art", "recursos", "marca", "logo.png"), png);
    expect(await t.imagenesDe("art")).toContain("marca/logo.png");
    expect(await t.imagenComoDatos("art", "marca/logo.png")).toMatch(/^data:image\/png;base64,/);
    expect(await t.imagenComoDatos("art", "../app.json")).toBeNull();
  });
});

describe("tema con IA", () => {
  it("valida lo que propone y, si el principal no se lee, le pide que lo corrija", async () => {
    const r = await temaConIA(new ProveedorSimulado(), "cárnica tradicional, corrige");
    expect(r).toMatchObject({ ok: true, tema: { colores: { claro: { principal: "#7a1f2b" } }, tipografia: { titulos: "serif" } } });
  });
});
