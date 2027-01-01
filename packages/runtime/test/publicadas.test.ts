import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { VERSION_RUNTIME, type PaqueteSinFirmar } from "@velneo-builder/modelo";
import { firmarPaquete, generarClaves } from "@velneo-builder/modelo/servidor";

vi.mock("server-only", () => ({}));

const APP = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, APP), "utf8"));
const carpeta = (c: string) => readdirSync(new URL(`${c}/`, APP)).filter((f) => f.endsWith(".json")).map((f) => leer(`${c}/${f}`));

const claves = generarClaves();
const base = mkdtempSync(join(tmpdir(), "vframe-publicadas-"));

function paquete(version: number, cambio: (p: PaqueteSinFirmar) => void = () => {}): ReturnType<typeof firmarPaquete> {
  const p: PaqueteSinFirmar = {
    formato: "1",
    app: "art",
    version,
    nota: `Versión ${version}`,
    publicada: new Date().toISOString(),
    por: "pruebas",
    modelo: leer("app.json").modelo,
    runtimeMinimo: VERSION_RUNTIME,
    componentes: [],
    esquemaHuella: null,
    definicion: { app: leer("app.json"), paginas: carpeta("paginas"), formularios: carpeta("formularios"), esquema: leer("esquema.lock.json"), recursos: { "logo.svg": readFileSync(new URL("recursos/logo.svg", APP)).toString("base64") } },
  };
  cambio(p);
  return firmarPaquete(p, claves.privada);
}

beforeAll(() => {
  process.env.VFRAME_PUBLICADAS = base;
  process.env.VFRAME_CLAVE_PUBLICA = claves.publica;
  writeFileSync(join(base, ".env"), "VELNEO_URL=https://vserver/fwk_api/\nVELNEO_KEY=produccion\n");
});
afterAll(() => {
  delete process.env.VFRAME_PUBLICADAS;
  delete process.env.VFRAME_CLAVE_PUBLICA;
  rmSync(base, { recursive: true, force: true });
});

describe("producción: versiones publicadas", () => {
  it("sin versión: avisa; la primera se despliega, se pone en marcha y usa el .env del servidor", async () => {
    const { cargarApp } = await import("../lib/app");
    const { recibirVersion, estadoPublicadas } = await import("../lib/publicadas");
    const vacia = cargarApp();
    expect(!vacia.ok && vacia.problemas[0]!.mensaje).toMatch(/Todavía no hay ninguna versión publicada/);
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(recibirVersion(paquete(1))).toEqual({ ok: true, version: 1, mensaje: "Versión 1 en marcha" });
    const c = cargarApp();
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    // Identidad estable (sesiones y preferencias no dependen de la versión) y claves de producción.
    expect(c.app.dir).toBe(base);
    expect(c.app.carpeta).toBe(join(base, "versiones", "0001"));
    expect(c.app.env.VELNEO_KEY).toBe("produccion");
    expect(existsSync(join(base, "versiones", "0001", "recursos", "logo.svg"))).toBe(true);
    expect(existsSync(join(base, "versiones", "0001", ".env"))).toBe(false);
    expect(readFileSync(join(base, "ACTUAL"), "utf8").trim()).toBe("1");
    expect(estadoPublicadas()).toMatchObject({ app: "art", actual: 1, versiones: [{ version: 1, nota: "Versión 1", por: "pruebas" }] });
    log.mockRestore();
  });

  it("firma: tocada o de otra clave, fuera; reintento idéntico, bien; mismo número distinto, fuera", async () => {
    const { recibirVersion } = await import("../lib/publicadas");
    const p = paquete(2);
    expect(recibirVersion({ ...p, nota: "cambiada" })).toMatchObject({ ok: false, estado: 403 });
    const ajena = firmarPaquete({ ...paquete(2), firma: undefined } as never, generarClaves().privada);
    expect(recibirVersion(ajena)).toMatchObject({ ok: false, estado: 403 });
    expect(recibirVersion({ nada: 1 })).toMatchObject({ ok: false, estado: 400 });
    vi.spyOn(console, "info").mockImplementation(() => {});
    expect(recibirVersion(p)).toMatchObject({ ok: true, version: 2 });
    expect(recibirVersion(p)).toMatchObject({ ok: true, mensaje: "La versión 2 ya estaba en marcha" });
    expect(recibirVersion(paquete(2, (x) => (x.nota = "otra")))).toMatchObject({ ok: false, estado: 409 });
  });

  it("runtime viejo, otra app o una versión que no valida: no se pone y sigue la que había", async () => {
    const { cargarApp } = await import("../lib/app");
    const { recibirVersion } = await import("../lib/publicadas");
    expect(recibirVersion(paquete(3, (x) => (x.runtimeMinimo = "99.0.0")))).toMatchObject({ ok: false, estado: 409, mensaje: expect.stringContaining("actualiza el servidor") });
    expect(recibirVersion(paquete(3, (x) => (x.app = "otra")))).toMatchObject({ ok: false, estado: 409 });
    const rota = recibirVersion(
      paquete(3, (x) => {
        (x.definicion.paginas[0] as { raiz: { tipo: string } }).raiz.tipo = "noExiste";
      }),
    );
    expect(rota).toMatchObject({ ok: false, estado: 422 });
    expect(!rota.ok && rota.problemas?.length).toBeGreaterThan(0);
    expect(existsSync(join(base, "versiones", "0003"))).toBe(false);
    const c = cargarApp();
    expect(c.ok && c.app.carpeta).toBe(join(base, "versiones", "0002"));
  });

  it("volver atrás a una versión guardada; las viejas se podan (nunca la que está en marcha)", async () => {
    const { cargarApp } = await import("../lib/app");
    const { activarVersion, recibirVersion, estadoPublicadas } = await import("../lib/publicadas");
    vi.spyOn(console, "info").mockImplementation(() => {});
    expect(activarVersion(1)).toMatchObject({ ok: true, version: 1 });
    const c = cargarApp();
    expect(c.ok && c.app.carpeta).toBe(join(base, "versiones", "0001"));
    expect(activarVersion(9)).toMatchObject({ ok: false, estado: 404 });
    for (let n = 3; n <= 14; n++) expect(recibirVersion(paquete(n)).ok).toBe(true);
    const e = estadoPublicadas();
    expect(e.actual).toBe(14);
    expect(e.versiones.map((v) => v.version)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  });
});

describe("clave pública del servidor", () => {
  it("directa o desde un fichero (que se lee en cada publicación, sin reiniciar)", async () => {
    const { clavePublicaServidor } = await import("../lib/publicadas");
    expect(clavePublicaServidor()).toBe(claves.publica);
    const fichero = join(mkdtempSync(join(tmpdir(), "vf-clave-")), "clave.txt");
    delete process.env.VFRAME_CLAVE_PUBLICA;
    process.env.VFRAME_CLAVE_PUBLICA_FICHERO = fichero;
    try {
      expect(clavePublicaServidor()).toBeUndefined();
      writeFileSync(fichero, `${claves.publica}\n`);
      expect(clavePublicaServidor()).toBe(claves.publica);
    } finally {
      delete process.env.VFRAME_CLAVE_PUBLICA_FICHERO;
      process.env.VFRAME_CLAVE_PUBLICA = claves.publica;
    }
  });
});
