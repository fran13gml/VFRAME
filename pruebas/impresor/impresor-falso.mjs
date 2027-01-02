/**
 * Impresor de pruebas: hace lo mismo que Gotenberg en la ruta que usa Velella
 * (POST /forms/chromium/convert/url: url, waitForExpression, extraHttpHeaders, preferCssPageSize, printBackground)
 * con el Chromium de Playwright. Como Gotenberg con su lista de direcciones permitidas, rechaza (403) una url que
 * no case con IMPRESOR_PERMITIDO y no deja que la página cargue nada de otro sitio.
 *   IMPRESOR_PUERTO       puerto (8798)
 *   IMPRESOR_PERMITIDO    expresión regular de las url permitidas
 *   GET /__impresor       lo último que se pidió (para las pruebas)
 */
import http from "node:http";
import { Readable } from "node:stream";
import { chromium } from "@playwright/test";

const puerto = Number(process.env.IMPRESOR_PUERTO ?? 8798);
const permitido = new RegExp(process.env.IMPRESOR_PERMITIDO ?? "^http://127\\.0\\.0\\.1:\\d+/");
const navegador = await chromium.launch();
const pedidos = [];

const servidor = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/__impresor") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(pedidos.slice(-20)));
    }
    if (req.method === "GET" && req.url === "/health") return res.end("ok");
    if (req.method !== "POST" || req.url !== "/forms/chromium/convert/url") {
      res.writeHead(404);
      return res.end("no");
    }
    const f = await new Response(Readable.toWeb(req), { headers: { "content-type": req.headers["content-type"] ?? "" } }).formData();
    const url = String(f.get("url") ?? "");
    const cabeceras = f.get("extraHttpHeaders") ? JSON.parse(String(f.get("extraHttpHeaders"))) : {};
    const espera = String(f.get("waitForExpression") ?? "");
    pedidos.push({ url, cabeceras, espera, preferCssPageSize: f.get("preferCssPageSize"), printBackground: f.get("printBackground") });
    if (!permitido.test(url)) {
      res.writeHead(403, { "content-type": "text/plain; charset=UTF-8" });
      return res.end(`'${url}' does not match the authorized URLs`);
    }
    const contexto = await navegador.newContext({ extraHTTPHeaders: cabeceras });
    try {
      const pagina = await contexto.newPage();
      const origen = new URL(url).origin;
      await pagina.route("**/*", (r) => (r.request().url().startsWith(origen) || r.request().url().startsWith("data:") ? r.continue() : r.abort()));
      await pagina.emulateMedia({ media: "print" });
      await pagina.goto(url, { waitUntil: "load", timeout: 60_000 });
      if (espera) await pagina.waitForFunction(espera, null, { timeout: 60_000 });
      const pdf = await pagina.pdf({ preferCSSPageSize: f.get("preferCssPageSize") === "true", printBackground: f.get("printBackground") === "true", margin: { top: 0, bottom: 0, left: 0, right: 0 } });
      res.writeHead(200, { "content-type": "application/pdf" });
      res.end(pdf);
    } finally {
      await contexto.close();
    }
  } catch (e) {
    res.writeHead(503, { "content-type": "text/plain" });
    res.end(String(e?.message ?? e));
  }
});
servidor.listen(puerto, "127.0.0.1", () => {
  if (!process.env.IMPRESOR_SILENCIO) console.log(`Impresor de pruebas en http://127.0.0.1:${puerto}`);
});
const cerrar = async () => {
  await navegador.close().catch(() => {});
  process.exit(0);
};
process.on("SIGTERM", cerrar);
process.on("SIGINT", cerrar);
