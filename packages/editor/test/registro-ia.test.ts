import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.VFRAME_APPS = mkdtempSync(join(tmpdir(), "vframe-ia-"));
const { anotarIA, gastoDeHoyIA, leerRegistroIA } = await import("../lib/ia/registro");

const entrada = (costeUSD: number | null, cuando = new Date().toISOString()) => ({ cuando, agente: "generador", modelo: "claude-sonnet-5-5", llamadas: 2, entrada: 1000, salida: 200, cache: 5000, cacheEscrita: 0, costeUSD, ms: 1200, resultado: "propuesta" as const });

describe("registro de la IA", () => {
  it("una línea por petición, fuera de la carpeta de la app y sin texto de la petición; suma lo de hoy", async () => {
    await anotarIA("demo", entrada(0.12));
    await anotarIA("demo", entrada(null));
    await anotarIA("demo", entrada(0.5, "2020-01-01T10:00:00.000Z"));
    const dir = join(process.env.VFRAME_APPS!, ".vframe-ia", "demo");
    const ficheros = readdirSync(dir);
    expect(ficheros).toContain("2020-01-01.jsonl");
    const hoy = readFileSync(join(dir, ficheros.find((f) => f !== "2020-01-01.jsonl")!), "utf8").trim().split("\n");
    expect(hoy).toHaveLength(2);
    expect(Object.keys(JSON.parse(hoy[0]!)).sort()).toEqual(["agente", "cache", "cacheEscrita", "costeUSD", "cuando", "entrada", "llamadas", "modelo", "ms", "resultado", "salida"]);
    expect(await gastoDeHoyIA("demo")).toBeCloseTo(0.12, 6);
    expect(await leerRegistroIA("demo", 30)).toHaveLength(2); // lo de 2020 queda fuera de los 30 días
  });

  it("un id de app raro no escribe fuera", async () => {
    await expect(anotarIA("../fuera", entrada(0.1))).rejects.toThrow(/no válido/);
  });
});
