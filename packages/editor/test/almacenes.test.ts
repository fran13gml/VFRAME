import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * NUBE-MINIMA.md N1.1: todo lo que se guarda pasa por `almacenes()`. Solo la implementación en ficheros toca el
 * disco; si otro módulo lo hiciera, la versión en la nube se lo saltaría sin avisar.
 */
const PERMITIDOS = new Set([
  "lib/ficheros.ts", // la implementación en ficheros
  "lib/almacen.ts", // definición de una app en ficheros (la usa ficheros.ts)
  "lib/diario.ts",
  "lib/historial.ts",
  "lib/propuestas.ts",
  "lib/ia/registro.ts",
  "lib/apps.ts", // solo «Añadir una app existente» desde una carpeta, que es del modo ficheros
  "lib/postgres/migrar.ts", // lee sus propios ficheros .sql, no datos de las apps
]);

function ficheros(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((f) => {
    const r = join(dir, f);
    if (statSync(r).isDirectory()) return f === "node_modules" || f.startsWith(".") ? [] : ficheros(r, base);
    return /\.(ts|tsx)$/.test(f) ? [relative(base, r).split("\\").join("/")] : [];
  });
}

describe("almacenes", () => {
  it("solo la implementación en ficheros usa node:fs (en lib, app y componentes)", () => {
    const raiz = fileURLToPath(new URL("..", import.meta.url));
    const usan = ["lib", "app", "componentes"].flatMap((d) => ficheros(join(raiz, d), raiz)).filter((f) => /from "node:fs(\/promises)?"/.test(readFileSync(join(raiz, f), "utf8")));
    expect(usan.filter((f) => !PERMITIDOS.has(f))).toEqual([]);
  });
});
