import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.VFRAME_APPS = mkdtempSync(join(tmpdir(), "vframe-ia-"));
process.env.VFRAME_AUTOR = "Ana Pérez";
const { anotarIA, gastoDeHoyIA, gastoDeHoyPersona, leerRegistroIA } = await import("../lib/ia/registro");

const entrada = (costeUSD: number | null, cuando = new Date().toISOString()) => ({ cuando, agente: "generador", modelo: "claude-sonnet-5-5", llamadas: 2, entrada: 1000, salida: 200, cache: 5000, cacheEscrita: 0, costeUSD, ms: 1200, resultado: "propuesta" as const });

describe("registro de la IA", () => {
  it("una línea por petición, junto a la app, por mes y persona, con el autor y sin texto de la petición; suma lo de hoy", async () => {
    await anotarIA("demo", entrada(0.12));
    await anotarIA("demo", entrada(null));
    await anotarIA("demo", entrada(0.5, "2020-01-01T10:00:00.000Z"));
    const base = join(process.env.VFRAME_APPS!, "demo", ".vframe", "ia");
    const mes = new Date().toISOString().slice(0, 7);
    expect(readdirSync(base).sort()).toEqual(["2020-01", mes].sort());
    // Un fichero por persona (nombre sin acentos ni espacios): dos personas no chocan en git.
    expect(readdirSync(join(base, mes))).toEqual(["ana-perez.jsonl"]);
    const hoy = readFileSync(join(base, mes, "ana-perez.jsonl"), "utf8").trim().split("\n");
    expect(hoy).toHaveLength(2);
    expect(Object.keys(JSON.parse(hoy[0]!)).sort()).toEqual(["agente", "autor", "cache", "cacheEscrita", "costeUSD", "cuando", "entrada", "llamadas", "modelo", "ms", "resultado", "salida"]);
    expect(JSON.parse(hoy[0]!).autor).toBe("Ana Pérez");
    expect(await gastoDeHoyIA("demo")).toBeCloseTo(0.12, 6);
    expect(await leerRegistroIA("demo", 30)).toHaveLength(2); // lo de 2020 queda fuera de los 30 días
  });

  it("se siguen leyendo las entradas de antes (fuera de la app, un fichero por día)", async () => {
    const antigua = join(process.env.VFRAME_APPS!, ".vframe-ia", "vieja");
    mkdirSync(antigua, { recursive: true });
    const hoy = new Date().toISOString();
    writeFileSync(join(antigua, `${hoy.slice(0, 10)}.jsonl`), `${JSON.stringify(entrada(0.3, hoy))}\n`);
    mkdirSync(join(process.env.VFRAME_APPS!, "vieja"), { recursive: true });
    const r = await leerRegistroIA("vieja", 30);
    expect(r).toHaveLength(1);
    expect(r[0]!.autor).toBeUndefined();
  });

  it("el gasto de hoy de una persona suma todas sus apps (y no el de otros)", async () => {
    await anotarIA("otra", entrada(0.2));
    await anotarIA("otra", { ...entrada(0.7), autor: "Fran" });
    // demo: 0,12 de hoy (Ana); otra: 0,2 (Ana) + 0,7 (Fran).
    expect(await gastoDeHoyPersona("Ana Pérez")).toBeCloseTo(0.32, 6);
    expect(await gastoDeHoyPersona("Fran")).toBeCloseTo(0.7, 6);
  });

  it("un id de app raro no escribe fuera", async () => {
    await expect(anotarIA("../fuera", entrada(0.1))).rejects.toThrow(/no válido/);
  });
});
