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
  "lib/importar-zip.ts", // carpeta temporal para leer un .zip como carpeta de trabajo; se borra al terminar
  "lib/correo/correo.ts", // modo «fichero» del correo (pruebas): escribe cada correo en su carpeta
  "app/api/zxing/[archivo]/route.ts", // lee el .wasm del generador de códigos de node_modules, no datos de las apps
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

/**
 * NUBE-MINIMA.md §8.4: en la nube, nada se ejecuta sin comprobar sesión y permiso. Cada acción del servidor va por
 * `accion(…)`, cada ruta por `exigirRuta(…)` y cada página por `exigirPagina(…)`.
 */
describe("todo comprueba sesión y permiso", () => {
  const raiz = fileURLToPath(new URL("..", import.meta.url));
  const todos = ["app", "lib", "componentes"].flatMap((d) => ficheros(join(raiz, d), raiz));
  const texto = (f: string) => readFileSync(join(raiz, f), "utf8");

  it("cada función exportada de un fichero «use server» pasa por accion(permiso, …)", () => {
    const servidor = todos.filter((f) => /^\s*["']use server["']/.test(texto(f)));
    expect(servidor.length).toBeGreaterThan(1);
    const malas = servidor.flatMap((f) =>
      texto(f)
        .split("\n")
        // «publica» (sin sesión) solo vale en las acciones de entrar: app/acciones-cuenta.ts.
        .filter((l) => /^export\s+(async\s+)?(function|const|let|var|default)\b/.test(l) && !new RegExp(`^export const \\w+ = accion\\("(lectura|editor|propietario|cuenta${f === "app/acciones-cuenta.ts" ? "|publica" : ""})", async function \\w+\\(`).test(l))
        .map((l) => `${f}: ${l.slice(0, 90)}`),
    );
    expect(malas).toEqual([]);
  });

  it("cada ruta (GET, POST…) pasa por exigirRuta y cada página por exigirPagina", () => {
    const rutas = todos.filter((f) => /\/route\.ts$/.test(f));
    const malas = rutas.flatMap((f) =>
      texto(f)
        .split("\n")
        .filter((l) => /^export\s+(async\s+function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/.test(l) && !/^export const (GET|POST|PUT|PATCH|DELETE) = \([^)]*\) => exigirRuta\("(lectura|editor|propietario)"/.test(l) && !(/^app\/api\/interna\//.test(f) && /^export const (GET|POST) = \(req: Request\) =>$/.test(l) && /exigirInterna\(req,/.test(texto(f))) && !(f === "app/api/soporte/route.ts" && /^export const POST = \(req: Request\) =>$/.test(l) && /^\s+exigirSoporte\(req,/m.test(texto(f))) && !(f === "app/api/agente/route.ts" && /^export const POST = \(req: Request\) =>$/.test(l) && /^\s+exigirAgente\(req,/m.test(texto(f))))
        .map((l) => `${f}: ${l.slice(0, 90)}`),
    );
    expect(malas).toEqual([]);
    // Las internas (las llama el runtime de la vista, no un navegador): con el secreto, y solo ellas.
    expect(rutas.filter((f) => /exigirInterna\(/.test(texto(f)) && !/^app\/api\/interna\//.test(f))).toEqual([]);
    // La de soporte (la llaman los runtimes de producción con su token): solo una.
    expect(rutas.filter((f) => /exigirSoporte\(/.test(texto(f)))).toEqual(["app/api/soporte/route.ts"]);
    // La de los agentes (credencial propia o código de emparejar): solo una.
    expect(rutas.filter((f) => /exigirAgente\(/.test(texto(f)))).toEqual(["app/api/agente/route.ts"]);
    // Las páginas sin sesión son solo las de entrar (entrar, invitación, restablecer).
    const publicas = /^app\/(entrar|invitacion|restablecer)\//;
    const paginas = todos.filter((f) => /\/page\.tsx$/.test(f) && !publicas.test(f));
    expect(paginas.length).toBeGreaterThan(1);
    expect(paginas.filter((f) => !/exigirPagina\(/.test(texto(f)))).toEqual([]);
  });
});
