/** Códigos de los informes en el servidor (ZXing en Node, con el .wasm del disco) y su paso por completarDocumentos. */
import { describe, expect, it, vi } from "vitest";
import { completarDocumentos, construirDocumento, Informe } from "@velneo-builder/modelo";

vi.mock("server-only", () => ({}));
const { svgDeCodigo } = await import("../lib/zxing");

describe("códigos en el servidor", () => {
  it("dibuja EAN-13 con texto legible, QR y GS1 Data Matrix como SVG", async () => {
    const ean = await svgDeCodigo("8412345678905", "ean13", true);
    expect(ean).toMatch(/^<\?xml[\s\S]*<svg /);
    expect(ean).toContain("<text"); // texto legible
    expect(await svgDeCodigo("https://ejemplo.es/a?b=1", "qr", true)).not.toContain("<text"); // en 2D no hay texto legible
    expect(await svgDeCodigo("(01)08412345678905(10)L1", "gs1Datamatrix", false)).toContain("<svg");
  });

  it("un valor que no vale lanza con el motivo y el informe lo avisa sin romperse", async () => {
    await expect(svgDeCodigo("84123ABC", "ean13", false)).rejects.toThrow();
    const inf = Informe.parse({ nombre: "x", datos: { a: { tipo: "lista", tabla: "ART_M" } }, recorre: "a", bandas: { detalle: [{ alto: 20, elementos: [{ tipo: "codigo", id: "c", x: 0, y: 0, ancho: 40, alto: 15, formato: "ean13", valor: "#EAN" }] }] } });
    const doc = construirDocumento(inf, { a: { filas: [{ EAN: "8412345678905" }, { EAN: "HOLA" }] } });
    await completarDocumentos([doc], { codigo: svgDeCodigo });
    const [a, b] = doc.instancias.map((x) => x.elementos[0]!) as [(typeof doc.instancias)[number]["elementos"][number], (typeof doc.instancias)[number]["elementos"][number]];
    expect(a.tipo === "codigo" && a.src).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(b.tipo === "codigo" && b.src).toBeNull();
    expect(doc.avisos.join(" ")).toMatch(/No se pudo generar el código ean13 de «HOLA»/);
  });
});
