import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaqueteVersion } from "@velneo-builder/modelo";
import { verificarPaquete } from "@velneo-builder/modelo/servidor";

vi.mock("server-only", () => ({}));
const p = await import("../lib/publicar");

let carpeta: string;
beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "vframe-publicar-"));
  process.env.VFRAME_APPS = carpeta;
  process.env.VFRAME_AUTOR = "frankie";
  cpSync(new URL("../../../pruebas/app-e2e/", import.meta.url), join(carpeta, "art"), { recursive: true });
  writeFileSync(join(carpeta, "art", ".env"), "VELNEO_URL=https://dev/fwk_api/\nVELNEO_KEY=desarrollo\n");
});
afterEach(() => {
  delete process.env.VFRAME_APPS;
  delete process.env.VFRAME_AUTOR;
  rmSync(carpeta, { recursive: true, force: true });
});

/** Un servidor de producción de mentira: guarda lo que recibe. */
function servidor(estado: { actual: number | null; guardadas: number[]; app?: string } = { actual: null, guardadas: [] }) {
  const recibidas: { url: string; auth: string | null; cuerpo: unknown }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get("authorization");
    recibidas.push({ url, auth, cuerpo: init.body ? JSON.parse(String(init.body)) : null });
    if (auth !== "Bearer secreto") return Response.json({ error: "Token de publicación no válido" }, { status: 401 });
    if (url.endsWith("/api/vf-publicacion") && init.method === "GET") return Response.json({ app: estado.app ?? "art", actual: estado.actual, runtime: "0.1.0", versiones: estado.guardadas.map((version) => ({ version })) });
    if (url.endsWith("/api/vf-publicacion")) return Response.json({ ok: true, version: (JSON.parse(String(init.body)) as { version: number }).version, mensaje: "en marcha" });
    if (url.endsWith("/activar")) return Response.json({ error: "no está" }, { status: 404 });
    return new Response(null, { status: 404 });
  }) as unknown as typeof fetch;
  return { f, recibidas };
}

describe("publicar desde el editor", () => {
  it("destinos: https (http solo localhost); el token va al .env, nunca a destinos.json", async () => {
    expect(p.urlDestinoValida("http://app.ejemplo.es")).toBeNull();
    expect(p.urlDestinoValida("https://u:p@app.ejemplo.es")).toBeNull();
    expect(p.urlDestinoValida("http://127.0.0.1:3903/")).toBe("http://127.0.0.1:3903");
    // Nombres internos del servidor (la nube: «app», el runtime de producción del mismo compose), solo si se declaran.
    expect(p.urlDestinoValida("http://app:3000")).toBeNull();
    process.env.VFRAME_DESTINOS_INTERNOS = "app, Mal Nombre,otro-runtime";
    try {
      expect(p.urlDestinoValida("http://app:3000")).toBe("http://app:3000");
      expect(p.urlDestinoValida("http://otro-runtime:3000/")).toBe("http://otro-runtime:3000");
      expect(p.urlDestinoValida("http://apps:3000")).toBeNull();
      expect(p.urlDestinoValida("http://app.ejemplo.es")).toBeNull();
    } finally {
      delete process.env.VFRAME_DESTINOS_INTERNOS;
    }
    expect((await p.guardarDestino("art", { id: "Mal id", nombre: "x", url: "https://a.es" })).ok).toBe(false);
    expect(await p.guardarDestino("art", { id: "produccion", nombre: "Producción", url: "https://app.ejemplo.es/", token: "secreto" })).toEqual({ ok: true });
    expect(await p.leerDestinos("art")).toEqual([{ id: "produccion", nombre: "Producción", url: "https://app.ejemplo.es" }]);
    expect(readFileSync(join(carpeta, "art", "destinos.json"), "utf8")).not.toContain("secreto");
    expect(readFileSync(join(carpeta, "art", ".env"), "utf8")).toBe("VELNEO_URL=https://dev/fwk_api/\nVELNEO_KEY=desarrollo\nVFRAME_DESTINO_PRODUCCION_TOKEN=secreto\n");
    await p.quitarDestino("art", "produccion");
    expect(readFileSync(join(carpeta, "art", ".env"), "utf8")).not.toContain("VFRAME_DESTINO");
  });

  it("congela lo guardado: firmado con la clave del espacio, sin .env, con recursos; el número sigue al mayor conocido", async () => {
    const r = await p.congelarVersion("art", "Primera", 6);
    expect(r).toEqual({ ok: true, version: 7 });
    const paq = PaqueteVersion.parse(JSON.parse(readFileSync(join(carpeta, "art", "publicadas", "0007.vframe.json"), "utf8")));
    expect(paq).toMatchObject({ app: "art", version: 7, nota: "Primera", por: "frankie" });
    expect(verificarPaquete(paq, (await p.clavePublica()).publica)).toBe(true);
    expect(JSON.stringify(paq)).not.toContain("desarrollo");
    expect(Object.keys(paq.definicion.recursos)).toEqual(["capturas/articulos.webp", "logo.svg"]);
    expect(paq.definicion.formularios.every((f) => !("ruta" in f) && !("tipo" in f))).toBe(true);
    expect(paq.componentes).toContain("rejilla");
    // La clave privada, solo para el dueño.
    if (process.platform !== "win32") expect(statSync(join(carpeta, ".vframe-firma", "privada.pem")).mode & 0o077).toBe(0);
    expect(await p.congelarVersion("art", "Segunda")).toEqual({ ok: true, version: 8 });
  });

  it("con errores no se publica", async () => {
    const f = join(carpeta, "art", "paginas", "articulos.json");
    writeFileSync(f, readFileSync(f, "utf8").replace('"tipo": "rejilla"', '"tipo": "noExiste"'));
    const r = await p.congelarVersion("art", "x");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.mensaje).toMatch(/No se publica con errores/);
    expect(existsSync(join(carpeta, "art", "publicadas"))).toBe(false);
  });

  it("publicar: pide el estado, congela por encima de lo que tiene el servidor y envía con el token; volver atrás reenvía si el servidor ya no la tiene", async () => {
    await p.guardarDestino("art", { id: "produccion", nombre: "Producción", url: "https://app.ejemplo.es", token: "secreto" });
    const s = servidor({ actual: 3, guardadas: [3, 2] });
    expect((await p.publicar("art", "", ["produccion"], s.f)).mensaje).toMatch(/Escribe una nota/);
    const r = await p.publicar("art", "Columna de precio", ["produccion"], s.f);
    expect(r).toMatchObject({ ok: true, version: 4, mensaje: "Versión 4 en marcha en produccion" });
    expect(s.recibidas.map((x) => x.url)).toEqual(["https://app.ejemplo.es/api/vf-publicacion", "https://app.ejemplo.es/api/vf-publicacion"]);
    expect(s.recibidas.every((x) => x.auth === "Bearer secreto")).toBe(true);
    expect((s.recibidas[1]!.cuerpo as { version: number }).version).toBe(4);
    const a = await p.activarEnDestino("art", "produccion", 4, s.f);
    expect(a.ok).toBe(true);
    expect(s.recibidas.at(-1)!.url).toBe("https://app.ejemplo.es/api/vf-publicacion");
    // Un servidor de otra app o con token malo: no se congela nada.
    const otro = servidor({ actual: 1, guardadas: [1], app: "otra" });
    const r2 = await p.publicar("art", "x", ["produccion"], otro.f);
    expect(r2.ok).toBe(false);
    expect(r2.mensaje).toMatch(/sirve otra app/);
    expect((await p.versionesLocales("art")).map((v) => v.version)).toEqual([4]);
  });
});
