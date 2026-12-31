import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { actualizarEsquema, diagnosticarApp, diferenciasEsquema, guardarConexion, leerConexion, leerEnv, permisosPerdidos } = await import("../lib/conexion");
const { reiniciarAlmacenes } = await import("../lib/almacenes");

const FIX = new URL("../../conector/test/fixtures/", import.meta.url);
const fixture = (f: string) => readFileSync(new URL(f, FIX), "utf8");
const OPENAPI = JSON.parse(fixture("openapi-recortado.json")) as { paths: Record<string, unknown> };

/** Velneo con dos claves: «completa» (todo) y «recortada» (sin FWK_LOGIN ni procesos). */
function velneo(): typeof fetch {
  return async (entrada, init) => {
    const ruta = new URL(String(entrada)).pathname.replace("/fwk_api/", "");
    const auth = new Headers(init?.headers).get("authorization");
    const json = (c: unknown, status = 200) => new Response(typeof c === "string" ? c : JSON.stringify(c), { status, headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json" } });
    if (auth !== "Bearer completa" && auth !== "Bearer recortada") return json({ status: 401, detail: "Token inválido o expirado" }, 401);
    if (ruta === "data/tables") return json(fixture("tablas.json"));
    if (ruta === "openapi.json") {
      if (auth === "Bearer completa") return json(OPENAPI);
      return json({ ...OPENAPI, paths: Object.fromEntries(Object.entries(OPENAPI.paths).filter(([k]) => !k.includes("/processes/"))) });
    }
    return json(fixture("lista-art-m.json"));
  };
}

let carpeta: string;
const crear = (env: string, app: Record<string, unknown>, roles?: Record<string, unknown>) => {
  const dir = join(carpeta, "prueba");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, ".env"), env);
  writeFileSync(join(dir, "app.json"), JSON.stringify({ modelo: "0.5", ...app }));
  if (roles) writeFileSync(join(dir, "esquema.lock.json"), JSON.stringify({ roles }));
};
beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "vframe-conexion-"));
  process.env.VFRAME_APPS = carpeta;
});
afterEach(() => {
  delete process.env.VFRAME_APPS;
});

describe("probar conexión de una app", () => {
  it("lee el .env (comentarios, comillas, export)", () => {
    expect(leerEnv('# x\nVELNEO_URL="https://a/fwk_api"\nexport VELNEO_KEY=abc\n  OTRA = \'1\' \n')).toEqual({ VELNEO_URL: "https://a/fwk_api", VELNEO_KEY: "abc", OTRA: "1" });
  });

  it("permisos perdidos respecto al esquema guardado", () => {
    const guardado = { etag: null, tablas: { ART_M: ["GET", "POST", "PATCH"], FAM_M: ["GET"] }, procesos: ["P1", "P2"], busquedas: ["B1"], tablasEstaticas: [] } as never;
    const actual = { tablas: { ART_M: ["GET"] }, procesos: ["P1"], busquedas: ["B1"], tablasEstaticas: [] } as never;
    expect(permisosPerdidos(guardado, actual)).toEqual(["POST/PATCH en ART_M", "tabla FAM_M", "proceso P2"]);
  });

  it("todo bien: conexión, cada rol con sus permisos y el login", async () => {
    const r0 = (await diagnosticarApp("x", velneo()).catch(() => null)) ?? null; // carpeta inexistente → error controlado
    expect(r0 === null || r0.ok === false).toBe(true);
    const app = { roles: [{ id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" }], login: {} };
    const guardado = JSON.parse(JSON.stringify({ admin: { etag: null, tablas: { ART_M: ["GET"] }, procesos: [], busquedas: [], tablasEstaticas: [] } }));
    crear("VELNEO_URL=https://vserver/fwk_api\nVELNEO_KEY=completa\n", app, guardado);
    const r = await diagnosticarApp("prueba", velneo());
    expect(r.conexion?.ok).toBe(true);
    expect(r.roles).toEqual([expect.objectContaining({ id: "admin", estado: "ok" })]);
    expect(r.login?.estado).toBe("error"); // el openapi recortado de los fixtures no trae FWK_LOGIN
    expect(r.login?.mensaje).toContain("FWK_LOGIN");
    expect(JSON.stringify(r)).not.toContain("completa");
  });

  it("un rol sin clave en el .env, otro que ha perdido permisos", async () => {
    const app = {
      roles: [
        { id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" },
        { id: "comercial", nombre: "Comercial", apiKeyEnv: "VELNEO_KEY_COMERCIAL" },
        { id: "almacen", nombre: "Almacén", apiKeyEnv: "VELNEO_KEY_ALMACEN" },
      ],
    };
    const completa = { etag: null, tablas: { ART_M: ["GET"] }, procesos: ["FWK_PRUEBA"], busquedas: [], tablasEstaticas: [] };
    crear("VELNEO_URL=https://vserver/fwk_api\nVELNEO_KEY=completa\nVELNEO_KEY_COMERCIAL=recortada\n", app, { admin: completa, comercial: completa, almacen: completa });
    const r = await diagnosticarApp("prueba", velneo());
    const porId = Object.fromEntries(r.roles.map((x) => [x.id, x]));
    expect(porId.comercial).toMatchObject({ estado: "error", perdidos: ["proceso FWK_PRUEBA"] });
    expect(porId.almacen).toMatchObject({ estado: "error", mensaje: "Falta VELNEO_KEY_ALMACEN en el .env" });
    expect(r.ok).toBe(false);
  });

  it("sin .env o sin dirección: lo dice sin llamar a Velneo", async () => {
    crear("VELNEO_KEY=completa\n", { roles: [{ id: "admin", nombre: "A", apiKeyEnv: "VELNEO_KEY" }] });
    const r = await diagnosticarApp("prueba", velneo());
    expect(r).toMatchObject({ ok: false, sinEmpezar: "Falta VELNEO_URL en el .env de la app" });
  });
});

describe("actualizar esquema", () => {
  it("lee Velneo con las claves del .env, guarda esquema.lock.json y dice qué ha cambiado", async () => {
    const app = { roles: [{ id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" }] };
    const viejo = { formato: "1.0", generado: "2026-01-01T00:00:00Z", huella: "x", origen: { url: "https://vserver/fwk_api/", titulo: null, version: null }, tablas: [], tablasEstaticas: [], procesos: [], busquedas: [], roles: { admin: { etag: null, tablas: {}, procesos: [], busquedas: [], tablasEstaticas: [] } }, avisos: [] };
    crear("VELNEO_URL=https://vserver/fwk_api\nVELNEO_KEY=completa\n", app);
    writeFileSync(join(carpeta, "prueba", "esquema.lock.json"), JSON.stringify(viejo));
    // Velneo de los fixtures, con el schema de las tablas y las estáticas que pide el importador.
    const base = velneo();
    const completo = (async (entrada: string | URL | Request, init?: RequestInit) => {
      const ruta = new URL(String(entrada)).pathname.replace("/fwk_api/", "");
      const json = (c: string) => new Response(c, { status: 200, headers: { "content-type": "application/json" } });
      if (ruta.endsWith("/schema")) return json(fixture("schema-art-m.json"));
      if (ruta === "data/static-tables") return json(fixture("estaticas.json"));
      if (ruta.startsWith("data/static-tables/")) return json(fixture("estatica-items.json"));
      return base(entrada, init);
    }) as typeof fetch;
    const r = await actualizarEsquema("prueba", completo);
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.cambios.join("\n")).toMatch(/Tablas nuevas: .*ART_M/);
    const guardado = JSON.parse(readFileSync(join(carpeta, "prueba", "esquema.lock.json"), "utf8"));
    expect(guardado.tablas.length).toBeGreaterThan(0);
    expect(guardado.roles.admin).toBeTruthy();
    expect(JSON.stringify(r)).not.toContain("completa");
  });

  it("sin .env o sin clave: mensaje claro, no toca nada", async () => {
    expect(await actualizarEsquema("nada", velneo())).toMatchObject({ ok: false });
    crear("VELNEO_URL=https://vserver/fwk_api\n", { roles: [{ id: "admin", nombre: "A", apiKeyEnv: "VELNEO_KEY" }] });
    expect(await actualizarEsquema("prueba", velneo())).toEqual({ ok: false, mensaje: expect.stringContaining("VELNEO_KEY") });
  });

  it("diferencias en palabras", () => {
    const base = { tablas: [{ id: "A", campos: [{ id: "X" }], indices: [] }], procesos: [{ id: "P" }], busquedas: [], roles: { admin: { tablas: { A: ["GET"] }, procesos: [], busquedas: [] } } } as never;
    const nuevo = { tablas: [{ id: "A", campos: [{ id: "X" }, { id: "PESO" }], indices: [] }], procesos: [{ id: "P" }, { id: "Q" }], busquedas: [], roles: { admin: { tablas: { A: ["GET", "POST"] }, procesos: ["Q"], busquedas: [] } } } as never;
    expect(diferenciasEsquema(base, nuevo)).toEqual(["Procesos nuevos: Q", "Campos de A nuevos: PESO", "admin ahora puede ejecutar: Q", "admin ahora puede POST en A"]);
    expect(diferenciasEsquema(base, base)).toEqual(["Nada ha cambiado en Velneo"]);
  });
});

describe("cambiar la conexión de desarrollo (N1.4)", () => {
  const PEM = "-----BEGIN CERTIFICATE-----\nMIIBfake\n-----END CERTIFICATE-----";
  it("enseña qué claves hay (nunca su valor) y cambia solo lo que se pide", async () => {
    reiniciarAlmacenes();
    crear("VELNEO_URL=https://a/fwk_api\nVELNEO_KEY=secreta\nNODE_TLS_REJECT_UNAUTHORIZED=0\n", { roles: [{ id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" }, { id: "alm", nombre: "Almacén", apiKeyEnv: "VELNEO_KEY_ALM" }] });
    const v = await leerConexion("prueba");
    expect(v).toEqual({
      url: "https://a/fwk_api",
      certificado: "sin-comprobar",
      claves: [
        { env: "VELNEO_KEY", para: "rol «Administración»", puesta: true },
        { env: "VELNEO_KEY_ALM", para: "rol «Almacén»", puesta: false },
        { env: "VELNEO_KEY_DISENO", para: expect.stringContaining("esquema"), puesta: false },
      ],
    });
    expect(JSON.stringify(v)).not.toContain("secreta");

    expect(await guardarConexion("prueba", { url: "ftp://x", claves: {}, certificado: "normal" })).toMatchObject({ ok: false });
    expect(await guardarConexion("prueba", { url: "https://a/fwk_api", claves: { OTRA: "x" }, certificado: "normal" })).toMatchObject({ ok: false, mensaje: expect.stringContaining("OTRA") });
    expect(await guardarConexion("prueba", { url: "https://a/fwk_api", claves: {}, certificado: "autoridad" })).toMatchObject({ ok: false });
    expect(await guardarConexion("prueba", { url: "https://a/fwk_api", claves: {}, certificado: "autoridad", ca: "no" })).toMatchObject({ ok: false });

    const r = await guardarConexion("prueba", { url: "https://host.docker.internal:4443/fwk_api/", claves: { VELNEO_KEY_ALM: " otra ", VELNEO_KEY: "" }, certificado: "autoridad", ca: PEM });
    expect(r).toEqual({ ok: true, cambiadas: ["VELNEO_URL", "VELNEO_KEY_ALM", "VELNEO_CA", "NODE_TLS_REJECT_UNAUTHORIZED"] });
    const env = leerEnv(readFileSync(join(carpeta, "prueba", ".env"), "utf8"));
    expect(env).toEqual({ VELNEO_URL: "https://host.docker.internal:4443/fwk_api", VELNEO_KEY: "secreta", VELNEO_KEY_ALM: "otra", VELNEO_CA: Buffer.from(PEM).toString("base64") });
    expect((await leerConexion("prueba")).certificado).toBe("autoridad");
    // Sin cambios, nada que apuntar; el certificado se queda aunque no se vuelva a pegar.
    expect(await guardarConexion("prueba", { url: "https://host.docker.internal:4443/fwk_api", claves: {}, certificado: "autoridad" })).toEqual({ ok: true, cambiadas: [] });
    expect(await guardarConexion("prueba", { url: "https://host.docker.internal:4443/fwk_api", claves: {}, certificado: "sin-comprobar" })).toEqual({ ok: true, cambiadas: ["VELNEO_CA", "VELNEO_CERTIFICADO"] });
  });
});
