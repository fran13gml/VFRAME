import { afterEach, describe, expect, it, vi } from "vitest";
import { VelneoError } from "@velneo-builder/conector";
import { codigoError, mensajeError } from "../lib/errores";

const err = (status: number, tipo: string, mensaje: string) => new VelneoError({ status, tipo, mensaje, metodo: "GET", ruta: "data/tables/ART_M/records" });

describe("mensajes de error para el usuario", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("los errores del dato van tal cual (los puede arreglar el usuario)", () => {
    expect(mensajeError(err(409, "http-409", "Clave duplicada"), "x")).toBe("Clave duplicada");
    expect(codigoError(err(404, "http-404", "Registro no encontrado"))).toBe(404);
  });

  it("en producción, los de conexión se dicen en una frase y el diagnóstico va al registro", () => {
    vi.stubEnv("NODE_ENV", "production");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = err(404, "ruta-no-responde", "La dirección responde, pero no como una API de Velneo");
    expect(mensajeError(e, "x")).toBe("No se puede conectar con Velneo ahora mismo. Si sigue pasando, avisa al administrador");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("no como una API de Velneo"));
    expect(mensajeError(err(503, "velneo-caido", "…"), "x")).toMatch(/Velneo no responde/);
    expect(mensajeError(err(0, "plazo", "…"), "x")).toMatch(/tarda demasiado/);
    vi.stubEnv("VFRAME_DETALLE_ERRORES", "1");
    expect(mensajeError(e, "x")).toBe("Velneo: La dirección responde, pero no como una API de Velneo");
    log.mockRestore();
  });

  it("en desarrollo se ve el diagnóstico", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mensajeError(err(401, "credencial", "Velneo no acepta la clave de la API"), "x")).toBe("Velneo: Velneo no acepta la clave de la API");
    expect(mensajeError("raro", "Por defecto")).toBe("Por defecto");
  });
});
