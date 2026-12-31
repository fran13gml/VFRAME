import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer, type Server } from "node:https";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchDeConexion, modoCertificado } from "../src/certificado.js";

// Un «vServer» con certificado propio (como el de Velneo): autofirmado y con otro nombre.
let servidor: Server;
let url = "";
let pem = "";
let otroPem = "";

function certificado(dir: string, nombre: string) {
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${nombre}`, "-keyout", join(dir, `${nombre}.key`), "-out", join(dir, `${nombre}.crt`)], { stdio: "ignore" });
  return { key: readFileSync(join(dir, `${nombre}.key`), "utf8"), cert: readFileSync(join(dir, `${nombre}.crt`), "utf8") };
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "vf-cert-"));
  const c = certificado(dir, "vserver-de-pruebas");
  pem = c.cert;
  otroPem = certificado(dir, "otro").cert;
  servidor = createServer({ key: c.key, cert: c.cert }, (_q, r) => r.end("ok"));
  await new Promise<void>((h) => servidor.listen(0, "127.0.0.1", h));
  url = `https://127.0.0.1:${(servidor.address() as AddressInfo).port}/`;
});
afterAll(() => servidor.close());

describe("certificado del vServer por conexión", () => {
  it("sin variables: fetch normal, que rechaza el certificado propio", async () => {
    expect(fetchDeConexion({})).toBeUndefined();
    await expect(fetch(url)).rejects.toThrow();
  });

  it("VELNEO_CA (texto o base64) confía en ese certificado y solo en ese", async () => {
    for (const ca of [pem, Buffer.from(pem).toString("base64"), pem.replace(/\n/g, "\\n")]) {
      const f = fetchDeConexion({ VELNEO_CA: ca })!;
      expect(await (await f(url)).text()).toBe("ok");
    }
    await expect(fetchDeConexion({ VELNEO_CA: otroPem })!(url)).rejects.toThrow();
    expect(() => fetchDeConexion({ VELNEO_CA: "no-es-un-certificado" })).toThrow(/PEM/);
  });

  it("«sin comprobar» (y el NODE_TLS… de los .env antiguos) solo afecta a ESA conexión, no al proceso", async () => {
    expect(modoCertificado({ NODE_TLS_REJECT_UNAUTHORIZED: "0" }).tipo).toBe("sin-comprobar");
    const f = fetchDeConexion({ VELNEO_CERTIFICADO: "sin-comprobar" })!;
    expect(await (await f(url)).text()).toBe("ok");
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();
    await expect(fetch(url)).rejects.toThrow();
  });

  it("guarda: nadie vuelve a apagar la comprobación para todo el proceso", () => {
    const raiz = resolve(__dirname, "../..");
    const malos: string[] = [];
    const mirar = (d: string) => {
      for (const n of readdirSync(d)) {
        if (["node_modules", "dist", ".next", "test"].includes(n) || n.startsWith(".next")) continue;
        const p = join(d, n);
        if (statSync(p).isDirectory()) mirar(p);
        else if (/\.(ts|tsx|mjs|js)$/.test(n) && /process\.env\.NODE_TLS_REJECT_UNAUTHORIZED\s*=[^=]/.test(readFileSync(p, "utf8"))) malos.push(p);
      }
    };
    mirar(raiz);
    expect(malos).toEqual([]);
  });
});
