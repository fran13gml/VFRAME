import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validarApp, validarEstructura } from "@velneo-builder/modelo";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { appActiva, carpetaDe, contenidoEnv, copiarApp, crearApp, idDeNombre, listarApps, marcarActiva, probarConexion } = await import("../lib/apps");

/** Instancia simulada con respuestas reales de los sondeos (fixtures del conector). */
const FIX = new URL("../../conector/test/fixtures/", import.meta.url);
const fixture = (f: string) => readFileSync(new URL(f, FIX), "utf8");
function velneo(opciones: { clave?: string } = {}): typeof fetch {
  return async (entrada, init) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.replace("/fwk_api/", "");
    const auth = new Headers(init?.headers).get("authorization");
    if (opciones.clave && auth !== `Bearer ${opciones.clave}`) return new Response('{"status":401,"detail":"API key no válida"}', { status: 401, headers: { "content-type": "application/problem+json" } });
    const ok = (cuerpo: string) => new Response(cuerpo, { status: 200, headers: { "content-type": "application/json" } });
    if (ruta === "data/tables") return ok(fixture("tablas.json"));
    const m = /^data\/tables\/(\w+)\/schema$/.exec(ruta);
    if (m) {
      if (m[1] === "ART_M") return ok(fixture("schema-art-m.json"));
      return ok(JSON.stringify({ id: m[1], name: "", numFields: 1, numIndices: 1, hasIdIndex: true, listIndex: "ID", fields: [{ id: "ID", name: "Código", index: 0, type: 3, length: 4, decimals: 0 }], indices: [{ id: "ID", name: "Código", type: 0 }] }));
    }
    if (ruta === "data/static-tables") return ok(fixture("estaticas.json"));
    if (/^data\/static-tables\/\w+\/items$/.test(ruta)) return ok(fixture("estatica-items.json"));
    if (ruta === "openapi.json") return ok(fixture("openapi-recortado.json"));
    throw new Error(`Ruta no simulada: ${ruta}`);
  };
}
const conexion = { url: "https://77.216.204.2/fwk_api/", clave: "secreta", certificadoPropio: false };

let carpeta: string;
beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "vframe-apps-"));
  process.env.VFRAME_APPS = carpeta;
});
afterEach(() => {
  delete process.env.VFRAME_APPS;
});

describe("carpeta de trabajo y apps", () => {
  it("el identificador sale del nombre y nunca permite salir de la carpeta de trabajo", async () => {
    expect(idDeNombre("Gestión de pedidos")).toBe("gestion-de-pedidos");
    expect(() => carpetaDe("../fuera")).toThrow();
    expect(() => carpetaDe("C:\\otra")).toThrow();
  });

  it("probar conexión: cuenta tablas, procesos y búsquedas; con la clave mal lo explica", async () => {
    const r = await probarConexion(conexion, velneo({ clave: "secreta" }));
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.tablas).toBeGreaterThan(0);
    const mal = await probarConexion({ ...conexion, clave: "otra" }, velneo({ clave: "secreta" }));
    expect(mal).toMatchObject({ ok: false, mensaje: expect.stringContaining("no acepta la clave") });
    // Los pasos, para enseñarlos: hasta la ruta, bien; la clave, mal; lo demás, sin probar.
    expect(!mal.ok && mal.pasos?.map((p) => p.estado)).toEqual(["ok", "ok", "ok", "ok", "error", "omitido", "omitido"]);
    expect(await probarConexion({ ...conexion, url: "vatps://77.216.204.2/fwk_api" }, velneo())).toMatchObject({ ok: false, mensaje: expect.stringContaining("https://") });
    expect(await probarConexion({ ...conexion, url: "https://77.216.204.2" }, velneo())).toMatchObject({ ok: false, mensaje: expect.stringContaining("nombre de la ruta") });
  });

  it("crear: carpeta con app.json, Inicio en blanco, esquema, .env y .gitignore; la app valida contra su esquema", async () => {
    const r = await crearApp({ ...conexion, nombre: "Gestión de pedidos" }, velneo());
    expect(r).toMatchObject({ ok: true, id: "gestion-de-pedidos" });
    const dir = join(carpeta, "gestion-de-pedidos");
    const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8"));
    expect(app).toMatchObject({ id: "gestion-de-pedidos", nombre: "Gestión de pedidos", inicio: "inicio", roles: [{ id: "admin", apiKeyEnv: "VELNEO_KEY" }] });
    const inicio = JSON.parse(readFileSync(join(dir, "paginas", "inicio.json"), "utf8"));
    expect(inicio).toMatchObject({ id: "inicio", ruta: "/inicio", titulo: "Inicio" });
    expect(readFileSync(join(dir, ".env"), "utf8")).toContain("VELNEO_URL=https://77.216.204.2/fwk_api\nVELNEO_KEY=secreta");
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe(".env\n");
    const esquema = JSON.parse(readFileSync(join(dir, "esquema.lock.json"), "utf8"));
    expect(esquema.roles.admin).toBeDefined();
    const v = validarEstructura(app, [{ fichero: "paginas/inicio.json", datos: inicio }]);
    expect(v.cargada).toBeTruthy();
    expect(validarApp(v.cargada!, esquema).filter((p) => p.nivel === "error")).toEqual([]);
    // Con el mismo nombre: otra carpeta, sin pisar la primera.
    expect(await crearApp({ ...conexion, nombre: "Gestión de pedidos" }, velneo())).toMatchObject({ ok: true, id: "gestion-de-pedidos-2" });
  });

  it("si Velneo falla al crear, no queda nada a medias", async () => {
    const r = await crearApp({ ...conexion, nombre: "Rota" }, async () => new Response("{}", { status: 503, headers: { "content-type": "application/problem+json" } }));
    expect(r).toMatchObject({ ok: false, mensaje: expect.stringContaining("licencias") });
    expect(await listarApps()).toEqual([]);
    expect(existsSync(join(carpeta, "rota"))).toBe(false);
  });

  it("listar, marcar la activa (la sigue la vista previa) y copiar una app existente", async () => {
    await crearApp({ ...conexion, nombre: "Uno" }, velneo());
    const fuera = mkdtempSync(join(tmpdir(), "app-fuera-"));
    mkdirSync(join(fuera, "articulos", "paginas"), { recursive: true });
    writeFileSync(join(fuera, "articulos", "app.json"), '{"nombre":"Artículos"}');
    writeFileSync(join(fuera, "articulos", ".env"), "VELNEO_KEY=x\n");
    const c = await copiarApp(`"${join(fuera, "articulos")}"`);
    expect(c).toEqual({ ok: true, id: "articulos" });
    expect(readFileSync(join(carpeta, "articulos", ".env"), "utf8")).toBe("VELNEO_KEY=x\n");
    await marcarActiva("articulos");
    expect(appActiva()).toBe("articulos");
    const l = await listarApps();
    expect(l.map((a) => [a.id, a.activa, a.conEsquema])).toEqual(
      expect.arrayContaining([
        ["articulos", true, false],
        ["uno", false, true],
      ]),
    );
    expect(await copiarApp(join(carpeta, "uno"))).toMatchObject({ ok: false });
  });

  it("el .env lleva el aviso del certificado propio solo si se marca", async () => {
    expect(contenidoEnv(conexion)).not.toContain("NODE_TLS");
    expect(contenidoEnv({ ...conexion, certificadoPropio: true })).toContain("VELNEO_CERTIFICADO=sin-comprobar");
  });
});
