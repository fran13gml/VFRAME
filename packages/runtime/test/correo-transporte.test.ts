import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { faltaParaEnviar, remitenteDe, transporteDe } = await import("../lib/correo-transporte");

describe("transporte de los correos de la app", () => {
  it("dice qué falta en el .env", () => {
    expect(faltaParaEnviar({})).toMatch(/CORREO_MODO/);
    expect(faltaParaEnviar({ CORREO_MODO: "smtp" })).toMatch(/CORREO_SMTP_HOST/);
    expect(faltaParaEnviar({ CORREO_MODO: "smtp", CORREO_SMTP_HOST: "h" })).toMatch(/CORREO_DE/);
    expect(faltaParaEnviar({ CORREO_MODO: "brevo", CORREO_DE: "a@b.es" })).toMatch(/no vale/);
    expect(faltaParaEnviar({ CORREO_MODO: "smtp", CORREO_SMTP_HOST: "h", CORREO_DE: "a@b.es" })).toBeNull();
    expect(transporteDe({})).toBeNull();
  });
  it("remitente con el nombre de la app, sin poder colar cabeceras", () => {
    expect(remitenteDe({ CORREO_DE: "a@b.es" }, 'ACME "Pedidos"\r\nBcc: x')).toBe('"ACME PedidosBcc: x" <a@b.es>');
    expect(remitenteDe({ CORREO_DE: "Tienda <a@b.es>" }, "ACME")).toBe("Tienda <a@b.es>");
    expect(remitenteDe({ CORREO_DE: "no es correo" }, "ACME")).toBeNull();
  });
  it("modo fichero: un .eml con el texto, el HTML y el PDF", async () => {
    const carpeta = mkdtempSync(join(tmpdir(), "vf-correo-"));
    try {
      const t = transporteDe({ CORREO_MODO: "fichero", CORREO_CARPETA: carpeta, CORREO_DE: "a@b.es" })!;
      await t.enviar({ de: "a@b.es", para: ["c@d.es"], cc: [], cco: [], responderA: [], asunto: "Pedido 7", texto: "Hola", html: "<p>Hola</p>", adjuntos: [{ nombre: "Ficha 7.pdf", contenido: Buffer.from("%PDF-1.4") }], referencia: "art-1" });
      const [f] = readdirSync(carpeta);
      expect(f).toMatch(/art-1\.eml$/);
      const eml = readFileSync(join(carpeta, f!), "utf8");
      for (const x of ["Subject: Pedido 7", "To: c@d.es", "X-Velella-Correo: art-1", 'filename="Ficha 7.pdf"', "text/html"]) expect(eml).toContain(x);
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  });
});
