import { describe, expect, it } from "vitest";
import { Cortacircuitos, VelneoError } from "../src/index.js";
import { clienteSimulado, json } from "./ayuda.js";

const error = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as VelneoError);

/** fetch que no contesta hasta que lo cortan (como un Velneo colgado). */
const colgado: typeof fetch = (_u, init) =>
  new Promise((_r, rechazar) => {
    init?.signal?.addEventListener("abort", () => rechazar(init.signal!.reason));
  });

describe("plazos", () => {
  it("una lectura no pasa del plazo de la página, reintentos incluidos", async () => {
    const { cliente } = clienteSimulado([], { fetch: colgado, plazo: () => Date.now() + 150 });
    const t0 = Date.now();
    const e = await error(cliente.tablas.listar("ART_M"));
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(e?.tipo).toBe("plazo");
    expect(e?.mensaje).toBe("Velneo tarda demasiado: estos datos no han llegado a tiempo");
    expect(e?.reintentable).toBe(false);
  });

  it("con el plazo de la página ya agotado, ni sale", async () => {
    const { cliente, llamadas } = clienteSimulado([json("tablas.json")], { plazo: () => Date.now() - 1 });
    expect((await error(cliente.tablas.catalogo()))?.tipo).toBe("plazo");
    expect(llamadas).toHaveLength(0);
  });

  it("las escrituras no se cortan por el plazo de la página", async () => {
    const { cliente, llamadas } = clienteSimulado([{ status: 204 }], { plazo: () => Date.now() - 1 });
    await cliente.tablas.eliminar("ART_M", { dir: 1 });
    expect(llamadas).toHaveLength(1);
  });

  it("un plazo que falla no rompe nada (se ignora)", async () => {
    const { cliente } = clienteSimulado([json("tablas.json")], {
      plazo: () => {
        throw new Error("fuera de una petición");
      },
    });
    expect((await cliente.tablas.catalogo()).length).toBeGreaterThan(0);
  });
});

describe("cortacircuitos", () => {
  it("tras N fallos seguidos falla al momento sin llamar; pasado el tiempo deja una de prueba", async () => {
    let t = 0;
    const cc = new Cortacircuitos({ umbral: 3, esperaMs: 10_000, ahora: () => t });
    const caida = { status: 503, cuerpo: '{"status":503,"detail":"Sin licencias libres"}', tipo: "application/problem+json" };
    const { cliente, llamadas } = clienteSimulado([caida, caida, caida, json("tablas.json")], { cortacircuitos: cc, reintentos: 0 });
    for (let i = 0; i < 3; i++) expect((await error(cliente.tablas.catalogo()))?.status).toBe(503);
    expect(cc.abierto).toBe(true);
    const e = await error(cliente.tablas.catalogo());
    expect(e?.tipo).toBe("velneo-caido");
    expect(e?.mensaje).toMatch(/Velneo no responde.*10 s/);
    expect(e?.deConexion).toBe(true);
    expect(llamadas).toHaveLength(3); // no salió
    t = 10_001;
    expect((await cliente.tablas.catalogo()).length).toBeGreaterThan(0); // la de prueba
    expect(cc.abierto).toBe(false);
  });

  it("una respuesta de Velneo, aunque sea un 4xx, cuenta como vivo; la de prueba que falla lo vuelve a abrir", async () => {
    let t = 0;
    const cc = new Cortacircuitos({ umbral: 2, esperaMs: 1000, ahora: () => t });
    const caida = { status: 502, cuerpo: "<html>Bad gateway</html>", tipo: "text/html" };
    const { cliente } = clienteSimulado([caida, json("error-404-dir.json", 404), caida, caida, caida], { cortacircuitos: cc, reintentos: 0 });
    await error(cliente.tablas.catalogo());
    await error(cliente.tablas.leer("ART_M", { dir: 9 })); // 404 real: está vivo
    expect(cc.abierto).toBe(false);
    await error(cliente.tablas.catalogo());
    const e = await error(cliente.tablas.catalogo());
    expect(e?.mensaje).toBe("Lo que hay delante de Velneo (proxy o pasarela) no consigue llegar a él"); // el HTML del proxy no se enseña
    expect(cc.abierto).toBe(true);
    t = 1001;
    await error(cliente.tablas.catalogo()); // prueba fallida
    expect((await error(cliente.tablas.catalogo()))?.tipo).toBe("velneo-caido");
  });

  it("con el circuito medio abierto solo sale una petición de prueba a la vez", () => {
    let t = 0;
    const cc = new Cortacircuitos({ umbral: 1, esperaMs: 100, ahora: () => t });
    cc.fallo();
    t = 200;
    expect(cc.pasar().ok).toBe(true);
    expect(cc.pasar().ok).toBe(false);
    cc.exito();
    expect(cc.pasar().ok).toBe(true);
  });
});

describe("diagnóstico de la conexión", () => {
  it("404 sin contenido: la ruta no responde como API (lo de la licencia sin HTTPS)", async () => {
    const { cliente } = clienteSimulado([{ status: 404, cuerpo: "" }]);
    const e = await error(cliente.tablas.listar("ART_M"));
    expect(e?.tipo).toBe("ruta-no-responde");
    expect(e?.mensaje).toContain("licencia permita el servicio HTTPS");
    expect(e?.deConexion).toBe(true);
  });

  it("un 404 de Velneo (con su problem+json) es un dato, no la conexión", async () => {
    const { cliente } = clienteSimulado([json("error-404-dir.json", 404)]);
    const e = await error(cliente.tablas.leer("ART_M", { dir: 9 }));
    expect(e?.deConexion).toBe(false);
  });

  it("redirección y página web en lugar de la API", async () => {
    const { cliente } = clienteSimulado([
      { status: 302, cabeceras: { location: "https://77.216.204.2/fwk_api/" } },
      { status: 200, cuerpo: "<!doctype html><title>Portal</title>", tipo: "text/html" },
    ]);
    const r = await error(cliente.tablas.catalogo());
    expect(r?.tipo).toBe("redireccion");
    expect(r?.mensaje).toContain("https://77.216.204.2/fwk_api/");
    const h = await error(cliente.tablas.catalogo());
    expect(h?.mensaje).toMatch(/página web, no la API de Velneo/);
  });
});
