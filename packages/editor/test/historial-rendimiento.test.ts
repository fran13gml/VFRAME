import { mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.VFRAME_APPS = mkdtempSync(join(tmpdir(), "vframe-hist-"));
const { AlmacenFicheros } = await import("../lib/almacen");
const { anotarHistorial, inicioHistorial, leerHistorial, mantenerHistorial } = await import("../lib/historial");

const app = { modelo: "0.5", id: "x", nombre: "X", version: "1.0.0", inicio: "a", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }] };
const pag = (id: string, titulo: string) => ({ id, titulo, ruta: `/${id}`, raiz: { id: "principal", tipo: "seccion" } });

describe("guardar sin coste de más", () => {
  it("solo escribe los documentos que cambian y devuelve cómo estaban", async () => {
    const dir = join(process.env.VFRAME_APPS!, "rend");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "app.json"), "{}\n");
    const a = new AlmacenFicheros(dir);
    const r1 = await a.guardar(app, [pag("a", "A"), pag("b", "B")]);
    expect(r1.escritos).toBe(3);
    const mtimeB = statSync(join(dir, "paginas", "b.json")).mtimeMs;
    await new Promise((r) => setTimeout(r, 20));
    const r2 = await a.guardar(app, [pag("a", "A cambiada"), pag("b", "B")]);
    expect(r2.escritos).toBe(1); // solo la página «a»
    expect(statSync(join(dir, "paginas", "b.json")).mtimeMs).toBe(mtimeB);
    expect(r2.antes?.paginas.find((p) => p.id === "a")?.titulo).toBe("A");
    const r3 = await a.guardar(app, [pag("a", "A cambiada")]);
    expect(r3.escritos).toBe(1); // borrar «b»
    expect(r3.antes?.paginas.map((p) => p.id)).toEqual(["a", "b"]);
    expect((await a.guardar(app, [pag("a", "A cambiada")])).escritos).toBe(0);
  });
});

describe("historial: meses cerrados comprimidos y lectura por meses", () => {
  it("comprime los meses anteriores, los sigue leyendo, sabe dónde empieza y respeta el límite de meses", async () => {
    const g = (cuando: string, autor = "ana") => ({ v: 1 as const, cuando, autor, docs: [{ doc: "app", antes: { n: 1 }, despues: { n: 2 } }] });
    await anotarHistorial("h", g("2026-10-05T10:00:00.000Z"));
    await anotarHistorial("h", g("2026-11-05T10:00:00.000Z", "luis"));
    await anotarHistorial("h", g("2026-12-05T10:00:00.000Z"));
    await mantenerHistorial("h", "2026-12");
    const base = join(process.env.VFRAME_APPS!, "h", ".vframe", "historial");
    expect(readdirSync(join(base, "2026-10"))).toEqual(["ana.jsonl.gz"]);
    expect(readdirSync(join(base, "2026-12"))).toEqual(["ana.jsonl"]);
    expect((await leerHistorial("h")).map((x) => x.cuando.slice(0, 7))).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect((await leerHistorial("h", "2026-11-01T00:00:00.000Z")).length).toBe(2);
    expect(await inicioHistorial("h")).toBe("2026-10-05T10:00:00.000Z");
    // Otra línea en un mes ya comprimido (p. ej. llegada por git) se junta con lo comprimido.
    await anotarHistorial("h", g("2026-10-20T10:00:00.000Z"));
    await mantenerHistorial("h", "2026-12");
    expect(readdirSync(join(base, "2026-10"))).toEqual(["ana.jsonl.gz"]);
    expect((await leerHistorial("h", "2026-10-01T00:00:00.000Z")).filter((x) => x.cuando.startsWith("2026-10")).length).toBe(2);
    await mantenerHistorial("h", "2026-12", 2);
    expect(readdirSync(base).sort()).toEqual(["2026-11", "2026-12"]);
  });
});
