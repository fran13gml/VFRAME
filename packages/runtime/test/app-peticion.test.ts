import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = join(__dirname, "..");
function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const r = join(dir, f);
    return statSync(r).isDirectory() ? ficheros(r) : /\.(ts|tsx)$/.test(f) ? [r] : [];
  });
}

describe("la app de cada petición", () => {
  it("las páginas, acciones y rutas usan appDeLaPeticion (en la vista previa de la nube no hay app fija)", () => {
    const fijas = ficheros(join(raiz, "app"))
      .filter((f) => /\bcargarApp\(/.test(readFileSync(f, "utf8")))
      .map((f) => relative(raiz, f).replaceAll("\\", "/"));
    // /api/salud: sin app fija, responde que el proceso está vivo (ya mira si es la vista).
    expect(fijas).toEqual(["app/api/salud/route.ts"]);
  });
});
