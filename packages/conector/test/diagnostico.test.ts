import { describe, expect, it } from "vitest";
import { diagnosticarConexion, type ResultadoDiagnostico } from "../src/index.js";
import { fixture } from "./ayuda.js";

const URL_OK = "https://vserver:4433/fwk_api";
const CLAVE = "CLAVE_SECRETA";

type Respuesta = { status: number; cuerpo?: string; tipo?: string; cabeceras?: Record<string, string> };
const problema = (status: number, detail: string): Respuesta => ({ status, cuerpo: JSON.stringify({ status, detail }), tipo: "application/problem+json" });

/** Velneo de mentira: sin clave, 401; con la clave buena, tablas, openapi y listas. */
function velneo(cambios: (ruta: string, conClave: boolean) => Respuesta | Error | undefined = () => undefined): typeof fetch {
  return async (entrada, init) => {
    const ruta = new URL(String(entrada)).pathname.replace("/fwk_api/", "");
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
    const conClave = auth === `Bearer ${CLAVE}`;
    const r =
      cambios(ruta, conClave) ??
      (!auth
        ? { ...problema(401, "Falta cabecera Authorization: Bearer <token>"), cabeceras: { "www-authenticate": "Bearer" } }
        : !conClave
          ? problema(401, "Token inválido o expirado")
          : ruta === "data/tables"
            ? { status: 200, cuerpo: fixture("tablas.json"), tipo: "application/json" }
            : ruta === "openapi.json"
              ? { status: 200, cuerpo: fixture("openapi-recortado.json"), tipo: "application/json" }
              : { status: 200, cuerpo: fixture("lista-art-m.json"), tipo: "application/json" });
    if (r instanceof Error) throw r;
    const h = new Headers(r.cabeceras ?? {});
    if (r.tipo) h.set("content-type", r.tipo);
    return new Response(r.cuerpo ?? null, { status: r.status, headers: h });
  };
}

const estados = (r: ResultadoDiagnostico) => Object.fromEntries(r.pasos.map((p) => [p.id, p.estado]));
const paso = (r: ResultadoDiagnostico, id: string) => r.pasos.find((p) => p.id === id)!;

describe("probar conexión paso a paso", () => {
  it("todo bien: cada paso en orden, con permisos y velocidad", async () => {
    const r = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo() });
    expect(r.ok).toBe(true);
    expect(r.pasos.map((p) => p.id)).toEqual(["direccion", "servidor", "certificado", "ruta", "clave", "permisos", "velocidad"]);
    expect(Object.values(estados(r)).every((e) => e === "ok")).toBe(true);
    expect(paso(r, "permisos").mensaje).toMatch(/\d+ tablas/);
    expect(r.permisos).not.toBeNull();
    expect(JSON.stringify(r)).not.toContain(CLAVE);
  });

  it("dirección mal escrita o sin ruta: no se llama a nada", async () => {
    let llamadas = 0;
    const f: typeof fetch = async () => {
      llamadas++;
      return new Response(null);
    };
    for (const url of ["vserver/fwk_api", "https://vserver:4433", "ftp://vserver/fwk_api", "https://vserver/fwk_api?x=1"]) {
      const r = await diagnosticarConexion({ url, credencial: CLAVE, fetch: f });
      expect(paso(r, "direccion").estado).toBe("error");
      expect(paso(r, "clave").estado).toBe("omitido");
    }
    expect(llamadas).toBe(0);
  });

  it("http sin cifrar es un aviso, no un error", async () => {
    const r = await diagnosticarConexion({ url: "http://vserver/fwk_api", credencial: CLAVE, fetch: velneo() });
    expect(paso(r, "direccion").estado).toBe("aviso");
    expect(r.pasos.some((p) => p.id === "certificado" && p.estado === "omitido")).toBe(true);
    expect(r.ok).toBe(true);
  });

  it("servidor que rechaza la conexión y certificado no aceptado", async () => {
    const red = (code: string) => () => new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });
    const a = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo(red("ECONNREFUSED")) });
    expect(paso(a, "servidor")).toMatchObject({ estado: "error", mensaje: expect.stringContaining("puerto") });
    const b = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo(red("DEPTH_ZERO_SELF_SIGNED_CERT")) });
    expect(estados(b)).toMatchObject({ servidor: "ok", certificado: "error", ruta: "omitido" });
    expect(paso(b, "certificado").mensaje).toContain("Certificado propio del vServer");
  });

  it("ruta: 404 vacío (licencia sin HTTPS), página web y 503", async () => {
    const vacio = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo(() => ({ status: 404 })) });
    expect(paso(vacio, "ruta")).toMatchObject({ estado: "error", mensaje: expect.stringContaining("servicio HTTPS") });
    const web = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo(() => ({ status: 200, cuerpo: "<html>Portal</html>", tipo: "text/html" })) });
    expect(paso(web, "ruta").estado).toBe("aviso"); // 200 sin clave: no pide seguridad
    const proxy = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo(() => ({ status: 502, cuerpo: "<html>Bad gateway</html>", tipo: "text/html" })) });
    expect(paso(proxy, "ruta").mensaje).toMatch(/página web/);
    const pausa = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo(() => problema(503, "Instancia pausada")) });
    expect(paso(pausa, "ruta").mensaje).toMatch(/no está disponible: Instancia pausada/);
  });

  it("clave rechazada o de otra ruta", async () => {
    const mala = await diagnosticarConexion({ url: URL_OK, credencial: "OTRA", fetch: velneo() });
    expect(estados(mala)).toMatchObject({ ruta: "ok", clave: "error", permisos: "omitido" });
    const otra = await diagnosticarConexion({ url: URL_OK, credencial: CLAVE, fetch: velneo((r, k) => (k && r === "data/tables" ? problema(403, "Credencial de otra ruta") : undefined)) });
    expect(paso(otra, "clave").mensaje).toMatch(/no para esta ruta|IP/);
  });
});
