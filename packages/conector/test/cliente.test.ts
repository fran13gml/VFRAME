import { describe, expect, it } from "vitest";
import { crearCliente, ErrorUsoConector, VelneoError } from "../src/index.js";
import { clienteSimulado, json } from "./ayuda.js";

describe("cliente HTTP", () => {
  it("envía la credencial como Bearer y nunca en la URL", async () => {
    const { cliente, llamadas, trazas } = clienteSimulado([json("tablas.json")]);
    await cliente.tablas.catalogo();
    expect(llamadas[0]!.cabeceras.authorization).toBe("Bearer CLAVE_SECRETA");
    expect(llamadas[0]!.url.href).not.toContain("CLAVE_SECRETA");
    expect(JSON.stringify(trazas)).not.toContain("CLAVE_SECRETA");
  });

  it("añade la barra final a la base (sin ella Velneo responde 302)", async () => {
    const { cliente, llamadas } = clienteSimulado([json("tablas.json")]);
    await cliente.tablas.catalogo();
    expect(llamadas[0]!.url.pathname).toBe("/fwk_api/data/tables");
  });

  it("valida URL y credencial al crear el cliente", () => {
    expect(() => crearCliente({ url: "", credencial: "x" })).toThrow(ErrorUsoConector);
    expect(() => crearCliente({ url: "no es url", credencial: "x" })).toThrow(ErrorUsoConector);
    expect(() => crearCliente({ url: "https://a/b", credencial: "" })).toThrow(ErrorUsoConector);
  });

  it("traza cada petición con status, ms y requestId", async () => {
    const { cliente, trazas } = clienteSimulado([json("tablas.json")]);
    await cliente.tablas.catalogo();
    expect(trazas).toHaveLength(1);
    expect(trazas[0]).toMatchObject({ metodo: "GET", ruta: "data/tables", status: 200, intento: 1, requestId: "req-1" });
  });
});

describe("errores problem+json reales", () => {
  it("401 sin credencial", async () => {
    const { cliente } = clienteSimulado([json("error-401-sin-auth.json", 401)]);
    const e = await cliente.tablas.catalogo().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(VelneoError);
    const err = e as VelneoError;
    expect(err.status).toBe(401);
    expect(err.tipo).toBe("credencial");
    expect(err.mensaje).toContain("Velneo no acepta la clave de la API («Falta cabecera Authorization: Bearer <token>»)");
    expect(err.deConexion).toBe(true);
    expect(err.requestId).toBe("req-1");
    expect(err.reintentable).toBe(false);
  });

  it("400 con code y unknownKeys", async () => {
    const { cliente } = clienteSimulado([json("error-400-parametro.json", 400)]);
    const err = (await cliente.tablas.listar("ART_M").catch((x: unknown) => x)) as VelneoError;
    expect(err.status).toBe(400);
    expect(err.codigo).toBe("SCHEMA_UNKNOWN_KEY");
    expect(err.campos).toEqual(["nada"]);
  });

  it("404 de registro inexistente conserva el mensaje de Velneo", async () => {
    const { cliente } = clienteSimulado([json("error-404-dir.json", 404)]);
    const err = (await cliente.tablas.leer("ART_M", { dir: 999999999 }).catch((x: unknown) => x)) as VelneoError;
    expect(err.status).toBe(404);
    expect(err.mensaje).toContain("Registro no encontrado");
  });

  it("cuerpo no JSON en un error: usa el texto", async () => {
    const { cliente } = clienteSimulado([{ status: 502, cuerpo: "Bad gateway", tipo: "text/plain" }]);
    const err = (await cliente.tablas.catalogo().catch((x: unknown) => x)) as VelneoError;
    expect(err.status).toBe(502);
    expect(err.mensaje).toBe("Bad gateway");
  });

  it("200 con cuerpo que no es JSON → respuesta-invalida", async () => {
    const { cliente } = clienteSimulado([{ status: 200, cuerpo: "<html>", tipo: "text/html" }]);
    const err = (await cliente.tablas.catalogo().catch((x: unknown) => x)) as VelneoError;
    expect(err.tipo).toBe("respuesta-invalida");
  });
});

describe("errores de red", () => {
  it("certificado no aceptado: mensaje claro y sin reintentos", async () => {
    let n = 0;
    const cliente = crearCliente({
      url: "https://77.216.204.2/fwk_api",
      credencial: "x",
      esperar: async () => {},
      fetch: async () => {
        n++;
        const causa = Object.assign(new Error("self-signed certificate in certificate chain"), { code: "SELF_SIGNED_CERT_IN_CHAIN" });
        throw new TypeError("fetch failed", { cause: causa });
      },
    });
    const err = (await cliente.tablas.catalogo().catch((x: unknown) => x)) as VelneoError;
    expect(err.tipo).toBe("certificado");
    expect(err.codigo).toBe("SELF_SIGNED_CERT_IN_CHAIN");
    expect(err.mensaje).toContain("NODE_EXTRA_CA_CERTS");
    expect(n).toBe(1);
  });

  it("otros fallos de red muestran el motivo real", async () => {
    const cliente = crearCliente({
      url: "https://77.216.204.2/fwk_api",
      credencial: "x",
      reintentos: 0,
      cortacircuitos: false,
      fetch: async () => {
        throw new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) });
      },
    });
    const err = (await cliente.tablas.catalogo().catch((x: unknown) => x)) as VelneoError;
    expect(err.mensaje).toBe("El servidor rechaza la conexión en ese puerto: ¿vServer parado o puerto equivocado? (ECONNREFUSED)");
  });
});

describe("reintentos", () => {
  it("reintenta lecturas ante 503 respetando Retry-After", async () => {
    const { cliente, llamadas, esperas } = clienteSimulado([
      { status: 503, cuerpo: '{"status":503,"detail":"pausada"}', tipo: "application/problem+json", cabeceras: { "retry-after": "2" } },
      json("tablas.json"),
    ]);
    const t = await cliente.tablas.catalogo();
    expect(t.length).toBeGreaterThan(0);
    expect(llamadas).toHaveLength(2);
    expect(esperas).toEqual([2_000]);
  });

  it("no espera más allá del plazo de la lectura (Retry-After de 30 s con plazo de 10 s)", async () => {
    const { cliente, llamadas, esperas } = clienteSimulado([
      { status: 503, cuerpo: '{"status":503,"detail":"Instancia pausada"}', tipo: "application/problem+json", cabeceras: { "retry-after": "30" } },
    ]);
    const err = (await cliente.tablas.catalogo().catch((x: unknown) => x)) as VelneoError;
    expect(err.status).toBe(503);
    expect(err.mensaje).toBe("Instancia pausada");
    expect(llamadas).toHaveLength(1);
    expect(esperas).toEqual([]);
  });

  it("reintenta lecturas ante fallo de red y acaba lanzando status 0", async () => {
    const { cliente, llamadas } = clienteSimulado([{ status: -1 }, { status: -1 }, { status: -1 }]);
    const err = (await cliente.tablas.catalogo().catch((x: unknown) => x)) as VelneoError;
    expect(err.status).toBe(0);
    expect(err.tipo).toBe("red");
    expect(llamadas).toHaveLength(3);
  });

  it("NUNCA reintenta procesos", async () => {
    const { cliente, llamadas } = clienteSimulado([
      { status: 503, cuerpo: '{"status":503,"detail":"sin licencias"}', tipo: "application/problem+json" },
    ]);
    const err = (await cliente.procesos.ejecutar("FWK_PRUEBA").catch((x: unknown) => x)) as VelneoError;
    expect(err.status).toBe(503);
    expect(llamadas).toHaveLength(1);
  });

  it("504 en proceso se marca como en curso", async () => {
    const { cliente } = clienteSimulado([{ status: 504, cuerpo: '{"status":504,"detail":"Timeout"}', tipo: "application/problem+json" }]);
    const err = (await cliente.procesos.ejecutar("FWK_PRUEBA").catch((x: unknown) => x)) as VelneoError;
    expect(err.procesoEnCurso).toBe(true);
    expect(err.mensaje).toContain("sigue ejecutándose");
  });

  it("no reintenta 400", async () => {
    const { cliente, llamadas } = clienteSimulado([json("error-400-sort.json", 400)]);
    await expect(cliente.tablas.listar("ART_M", { orden: ["NO_EXISTE_CAMPO"] })).rejects.toBeInstanceOf(VelneoError);
    expect(llamadas).toHaveLength(1);
  });
});
