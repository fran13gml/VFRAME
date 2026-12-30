import { describe, expect, it } from "vitest";
import { deshacerGuardados, documentosCambiados, operacionesHacia, reconstruirEn, validarEstructura, type AppJson, type GuardadoHistorial } from "../src/index.js";

const p = (id: string, titulo: string) => ({ id, titulo, ruta: `/${id}`, raiz: { id: "principal", tipo: "seccion" } });
const app = (nombre: string, ...paginas: Record<string, unknown>[]): AppJson => ({ app: { modelo: "0.5", id: "x", nombre, version: "1.0.0", inicio: "a", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }] }, paginas });
const guardado = (cuando: string, autor: string, antes: AppJson, despues: AppJson): GuardadoHistorial => ({ v: 1, cuando, autor, docs: documentosCambiados(antes, despues) });
const cargada = (a: AppJson) => validarEstructura(a.app, a.paginas.map((x) => ({ fichero: `paginas/${String(x.id)}.json`, datos: x }))).cargada!;

// Historia: v0 → (ana 10:00) título de a → (ana 10:05) página b → (fran 11:00) nombre de la app.
const v0 = app("X", p("a", "A"));
const v1 = app("X", p("a", "A1"));
const v2 = app("X", p("a", "A1"), p("b", "B"));
const v3 = app("Y", p("a", "A1"), p("b", "B"));
const h = [guardado("2026-12-30T10:00:00Z", "ana", v0, v1), guardado("2026-12-30T10:05:00Z", "ana", v1, v2), guardado("2026-12-30T11:00:00Z", "fran", v2, v3)];

describe("historial de documentos", () => {
  it("solo los documentos que cambian, con su antes y después", () => {
    expect(h[1]!.docs).toEqual([{ doc: "pagina:b", antes: null, despues: p("b", "B") }]);
    expect(h[2]!.docs.map((d) => d.doc)).toEqual(["app"]);
  });

  it("máquina del tiempo: la app como estaba en cada momento", () => {
    expect(reconstruirEn(v3, h, "2026-12-30T10:30:00Z")).toEqual(v2);
    expect(reconstruirEn(v3, h, "2026-12-30T10:02:00Z")).toEqual(v1);
    expect(reconstruirEn(v3, h, "2026-12-30T09:00:00Z")).toEqual(v0);
    expect(reconstruirEn(v3, h, "2026-12-31T00:00:00Z")).toEqual(v3);
  });

  it("deshacer la sesión de Ana deja lo de Fran; si alguien tocó después lo mismo, no se toca y se dice", () => {
    const r = deshacerGuardados(v3, h.slice(0, 2));
    expect(r.revertidos.sort()).toEqual(["pagina:a", "pagina:b"]);
    expect(r.conflictos).toEqual([]);
    expect(r.app).toEqual(app("Y", p("a", "A")));
    // Fran cambió después la página a: esa no se deshace.
    const v4 = app("Y", p("a", "A de Fran"), p("b", "B"));
    const r2 = deshacerGuardados(v4, h.slice(0, 2));
    expect(r2.conflictos).toEqual(["pagina:a"]);
    expect(r2.app).toEqual(app("Y", p("a", "A de Fran")));
  });

  it("operaciones hacia otra versión: un paso normal de deshacer (crear, borrar, sustituir páginas y ajustes)", () => {
    const ops = operacionesHacia(cargada(v3), cargada(v0));
    expect(ops.map((o) => o.op)).toEqual(["cambiarApp", "borrarPagina", "borrarPagina", "crearPagina"]);
    expect(ops[0]).toMatchObject({ ruta: ["nombre"], valor: "X" });
    expect(operacionesHacia(cargada(v3), cargada(v3))).toEqual([]);
  });
});

describe("operacionesHacia sin falsos cambios", () => {
  it("el orden de las claves no cuenta como cambio", () => {
    const a = { app: { id: "x", nombre: "X" }, paginas: [{ id: "p", ruta: "/p", raiz: { tipo: "texto", texto: "t" } }] };
    const b = { app: { nombre: "X", id: "x" }, paginas: [{ raiz: { texto: "t", tipo: "texto" }, ruta: "/p", id: "p" }] };
    expect(operacionesHacia(a as never, b as never)).toEqual([]);
  });
});
