/** D1: documentación técnica de una app (con la app de las pruebas de punta a punta). */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { documentacionTecnica, documentoHtmlApp, validarEstructura, type AppCargada } from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
const esquema = leer("esquema.lock.json") as EsquemaLock;
function cargar(): AppCargada {
  const paginas = ["paginas", "formularios"].flatMap((c) => readdirSync(new URL(c, DIR)).map((f) => ({ fichero: `${c}/${f}`, datos: leer(`${c}/${f}`) })));
  const r = validarEstructura(leer("app.json"), paginas);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas.slice(0, 5)));
  return r.cargada;
}

describe("documentación técnica", () => {
  const c = cargar();
  const d = documentacionTecnica(c, esquema, { versiones: [{ version: 1, publicada: "2027-01-01T10:00:00Z", por: "frankie", nota: "Primera" }, { version: 2, publicada: "2027-01-02T09:00:00Z", por: "juanjo", nota: "Informes" }], generado: "2027-01-02T12:00:00Z" });

  it("tiene las nueve secciones en orden", () => {
    expect(d.secciones.map((s) => s.id)).toEqual(["resumen", "paginas", "roles", "datos", "eventos", "informes", "velneo", "guias", "versiones"]);
    expect(d.titulo).toBe(`${c.app.nombre} — Documentación técnica`);
  });

  it("páginas con ruta y roles, matriz de roles, tablas con campos, eventos con comandos, informes e historial (la más nueva primero)", () => {
    const sec = (id: string) => d.secciones.find((s) => s.id === id)!;
    const tabla = (id: string, i = 0) => sec(id).bloques.filter((b) => b.tipo === "tabla")[i] as { columnas: string[]; filas: string[][] };
    expect(tabla("paginas").filas.length).toBe(c.paginas.length);
    expect(tabla("roles").columnas).toEqual(["Página", ...c.app.roles.map((r) => r.nombre)]);
    expect(JSON.stringify(sec("datos"))).toContain("ART_M");
    expect(sec("eventos").bloques.some((b) => b.tipo === "codigo" && b.texto.length > 0)).toBe(true);
    expect(tabla("informes").filas.map((f) => f[0])).toEqual(expect.arrayContaining(["Artículos por familia (articulos)"]));
    expect(tabla("versiones").filas.map((f) => f[0])).toEqual(["2", "1"]);
  });

  it("nunca lleva claves: de un rol, solo el nombre de su variable de entorno", () => {
    const t = JSON.stringify(d);
    for (const r of c.app.roles) expect(t).toContain(r.apiKeyEnv);
    expect(t).not.toMatch(/Bearer|apiKey"/);
  });

  it("el HTML va escapado, con índice y sin scripts", () => {
    const x = documentacionTecnica({ ...c, app: { ...c.app, nombre: "<script>alert(1)</script>" } }, esquema);
    const html = documentoHtmlApp(x);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('<nav class="indice"');
    expect(html).toContain("@page{size:A4");
    expect(documentoHtmlApp(d)).toContain('<section id="eventos">');
  });

  it("sin esquema avisa en vez de fallar", () => {
    const x = documentacionTecnica(c, null);
    expect(JSON.stringify(x.secciones[0])).toContain("Sin esquema de Velneo importado");
  });
});
