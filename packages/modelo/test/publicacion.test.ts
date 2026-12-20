import { describe, expect, it } from "vitest";
import { compararVersiones, contenidoFirmado, jsonCanonico, PaqueteVersion, type PaqueteSinFirmar } from "../src/index.js";
import { firmarPaquete, generarClaves, huellaClave, verificarPaquete } from "../src/servidor/index.js";

const base = (): PaqueteSinFirmar => ({
  formato: "1",
  app: "art",
  version: 3,
  nota: "Columna de precio",
  publicada: "2026-12-19T20:00:00.000Z",
  por: "frankie",
  modelo: "0.4",
  runtimeMinimo: "0.1.0",
  componentes: ["rejilla", "seccion"],
  esquemaHuella: "sha256:x",
  definicion: { app: { id: "art", b: 1, a: 2 }, paginas: [{ id: "p" }], formularios: [], esquema: null, recursos: { "logo.png": "AAAA" } },
});

describe("versión publicada", () => {
  it("JSON canónico: mismo contenido, mismos bytes (orden de claves indiferente)", () => {
    expect(jsonCanonico({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
    const a = base();
    const b = { ...base(), definicion: { ...base().definicion, app: { a: 2, b: 1, id: "art" } } };
    expect(contenidoFirmado(a)).toBe(contenidoFirmado(b));
  });

  it("firma Ed25519: verifica con su clave; cualquier cambio o clave ajena la invalida", () => {
    const c = generarClaves();
    const p = firmarPaquete(base(), c.privada);
    expect(PaqueteVersion.parse(p)).toBeTruthy();
    expect(p.firma.clave).toBe(huellaClave(c.publica));
    expect(verificarPaquete(p, c.publica)).toBe(true);
    expect(verificarPaquete({ ...p, nota: "otra" }, c.publica)).toBe(false);
    expect(verificarPaquete({ ...p, definicion: { ...p.definicion, paginas: [{ id: "p", raiz: "x" }] } }, c.publica)).toBe(false);
    expect(verificarPaquete(p, generarClaves().publica)).toBe(false);
    expect(verificarPaquete(p, "no es una clave")).toBe(false);
    expect(JSON.stringify(p)).not.toContain("PRIVATE");
  });

  it("versiones del runtime", () => {
    expect(compararVersiones("0.1.0", "0.2.0")).toBeLessThan(0);
    expect(compararVersiones("1.0.0", "0.9.9")).toBeGreaterThan(0);
    expect(compararVersiones("0.1.0", "0.1.0")).toBe(0);
  });
});
