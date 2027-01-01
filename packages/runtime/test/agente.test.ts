/**
 * Agente (N2): emparejado, pregunta a una nube de mentira qué servir, descarga, comprueba la firma, sirve cada app por
 * su subdominio, no acepta versiones ajenas y sigue sirviendo sin nube.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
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
const otras = generarClaves();
const base = mkdtempSync(join(tmpdir(), "vframe-agente-"));

function paquete(app: string, version: number, privada = claves.privada) {
  const p: PaqueteSinFirmar = {
    formato: "1",
    app,
    version,
    nota: `v${version}`,
    publicada: new Date().toISOString(),
    por: "pruebas",
    modelo: leer("app.json").modelo,
    runtimeMinimo: VERSION_RUNTIME,
    componentes: [],
    esquemaHuella: null,
    definicion: { app: { ...leer("app.json"), id: app }, paginas: carpeta("paginas"), formularios: carpeta("formularios"), esquema: leer("esquema.lock.json"), recursos: {} },
  };
  return firmarPaquete(p, privada);
}

/** La nube: qué sirve el agente y qué versiones tiene cada app. */
function nube(despliegues: { app: string; host: string; version: number | null }[], versiones: Record<string, ReturnType<typeof paquete>>) {
  const llamadas: Record<string, unknown>[] = [];
  const f = vi.fn(async (_url: string, init: RequestInit) => {
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer credencial-del-agente-de-pruebas-123456");
    const c = JSON.parse(String(init.body)) as Record<string, unknown>;
    llamadas.push(c);
    if (c.op === "estado") return Response.json({ ok: true, despliegues: despliegues.map((d) => ({ ...d, soporte: d.version ? { url: "https://editor.x.es", token: "t".repeat(43), activo: true } : null })) });
    if (c.op === "version") {
      const p = versiones[`${c.app}@${c.version}`];
      return p ? Response.json({ ok: true, paquete: p }) : Response.json({ ok: false }, { status: 404 });
    }
    return Response.json({}, { status: 400 });
  });
  return { f: f as unknown as typeof fetch, llamadas };
}

beforeAll(() => {
  process.env.VFRAME_AGENTE = base;
  writeFileSync(join(base, "agente.json"), JSON.stringify({ agente: "a1", credencial: "credencial-del-agente-de-pruebas-123456", espacio: "e1", clavePublica: claves.publica, nube: "https://editor.x.es", nombre: "Pruebas" }));
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterAll(() => {
  delete process.env.VFRAME_AGENTE;
  rmSync(base, { recursive: true, force: true });
});

describe("agente", () => {
  it("sin nada desplegado: ningún subdominio sirve nada", async () => {
    const { cargaDeHost } = await import("../lib/agente");
    const c = cargaDeHost("pedidos.cliente.es");
    expect(!c.ok && c.problemas[0]!.mensaje).toMatch(/no sirve ninguna app en pedidos\.cliente\.es/);
  });

  it("descarga, comprueba la firma y sirve cada app en su subdominio, con su .env", async () => {
    const { sincronizar, cargaDeHost, hostsAgente, informeApps } = await import("../lib/agente");
    mkdirSync(join(base, "apps", "pedidos"), { recursive: true });
    writeFileSync(join(base, "apps", "pedidos", ".env"), "VELNEO_URL=https://host.docker.internal:4443/fwk_api/\nVELNEO_KEY=la-de-produccion\n");
    const n = nube([{ app: "pedidos", host: "Pedidos.Cliente.es", version: 1 }, { app: "almacen", host: "almacen.cliente.es", version: 2 }], { "pedidos@1": paquete("pedidos", 1), "almacen@2": paquete("almacen", 2) });
    expect(await sincronizar(n.f)).toEqual({ ok: true, mensaje: "2 apps" });
    expect(hostsAgente()).toEqual({ "pedidos.cliente.es": "pedidos", "almacen.cliente.es": "almacen" });
    const p = cargaDeHost("pedidos.cliente.es:443");
    expect(p.ok && p.app.app.id).toBe("pedidos");
    expect(p.ok && p.app.env.VELNEO_KEY).toBe("la-de-produccion");
    expect(p.ok && p.app.dir).toBe(join(base, "apps", "pedidos"));
    const a = cargaDeHost("almacen.cliente.es");
    expect(a.ok && a.app.app.id).toBe("almacen");
    // El canal de «Ayuda» de cada app, en su carpeta.
    expect(JSON.parse(readFileSync(join(base, "apps", "pedidos", "soporte.json"), "utf8"))).toMatchObject({ url: "https://editor.x.es", activo: true });
    // Lo que informa en la vuelta siguiente (la primera no tenía nada).
    expect(informeApps()).toEqual([
      { app: "almacen", actual: 2, guardadas: [2], sinEnv: true, error: null },
      { app: "pedidos", actual: 1, guardadas: [1], sinEnv: false, error: null },
    ]);
    // Otra vuelta sin cambios: no vuelve a descargar.
    await sincronizar(n.f);
    expect(n.llamadas.filter((c) => c.op === "version")).toHaveLength(2);
    expect(n.llamadas.at(-1)).toMatchObject({ op: "estado", informe: expect.arrayContaining([expect.objectContaining({ app: "pedidos", actual: 1 })]) });
  });

  it("una versión mal firmada o de otra app no entra: sigue la que había y lo informa", async () => {
    const { sincronizar, cargaDeHost, informeApps } = await import("../lib/agente");
    const n = nube([{ app: "pedidos", host: "pedidos.cliente.es", version: 2 }], { "pedidos@2": paquete("pedidos", 2, otras.privada) });
    await sincronizar(n.f);
    expect(informeApps().find((i) => i.app === "pedidos")).toMatchObject({ actual: 1, error: expect.stringMatching(/firma/) });
    const c = cargaDeHost("pedidos.cliente.es");
    expect(c.ok).toBe(true);
    const n2 = nube([{ app: "pedidos", host: "pedidos.cliente.es", version: 3 }], { "pedidos@3": paquete("almacen", 3) });
    await sincronizar(n2.f);
    expect(informeApps().find((i) => i.app === "pedidos")).toMatchObject({ actual: 1, error: expect.stringMatching(/otra app/) });
    // Al quitarla de un agente, deja de servirse en ese subdominio.
    expect(cargaDeHost("almacen.cliente.es").ok).toBe(false);
  });

  it("volver atrás sin descargar y, sin nube, sigue sirviendo", async () => {
    const { sincronizar, cargaDeHost } = await import("../lib/agente");
    const n = nube([{ app: "pedidos", host: "pedidos.cliente.es", version: 4 }], { "pedidos@4": paquete("pedidos", 4) });
    await sincronizar(n.f);
    expect(readFileSync(join(base, "apps", "pedidos", "ACTUAL"), "utf8").trim()).toBe("4");
    const atras = nube([{ app: "pedidos", host: "pedidos.cliente.es", version: 1 }], {});
    await sincronizar(atras.f);
    expect(readFileSync(join(base, "apps", "pedidos", "ACTUAL"), "utf8").trim()).toBe("1");
    expect(atras.llamadas.some((c) => c.op === "version")).toBe(false);
    const caida = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    expect(await sincronizar(caida)).toMatchObject({ ok: false, mensaje: expect.stringMatching(/se sigue sirviendo/) });
    expect(cargaDeHost("pedidos.cliente.es").ok).toBe(true);
    const quitado = (async () => Response.json({}, { status: 401 })) as unknown as typeof fetch;
    expect(await sincronizar(quitado)).toMatchObject({ ok: false, mensaje: expect.stringMatching(/no reconoce a este agente/) });
    expect(cargaDeHost("pedidos.cliente.es").ok).toBe(true);
  });

  it("nombres raros de la nube no crean carpetas fuera de apps/", async () => {
    const { sincronizar, hostsAgente } = await import("../lib/agente");
    const n = nube([{ app: "../fuera", host: "x.cliente.es", version: 1 }, { app: "ok", host: "con espacio.es", version: null }], {});
    await sincronizar(n.f);
    expect(hostsAgente()).toEqual({});
    expect(existsSync(join(base, "fuera"))).toBe(false);
  });
});
