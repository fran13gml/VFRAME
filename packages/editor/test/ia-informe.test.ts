/** IA de informes (servidor): el juez devuelve los errores y la IA corrige; una pregunta se contesta con texto; el coste se suma. */
import { describe, expect, it, vi } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";

vi.mock("server-only", () => ({}));
const { informeConIA } = await import("../lib/ia/informe");
const { ProveedorSimulado } = await import("../lib/ia/simulado");

const campo = (id: string, tipo: string) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 40, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null });
const esquema = { tablas: [{ id: "ART_M", nombre: "Artículos", tieneIndiceId: true, indices: [], campos: [campo("ID", "numero"), campo("NAME", "texto"), campo("PVP", "numero")] }], tablasEstaticas: [], procesos: [], busquedas: [] } as unknown as EsquemaLock;

describe("IA de informes en el servidor", () => {
  it("corrige con los errores del juez: dos llamadas, la propuesta final valida y se suma el uso", async () => {
    const r = await informeConIA(new ProveedorSimulado(), { peticion: "un listado, aunque lo pida mal", esquema, roles: [], contextos: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.intentos).toBe(2);
    expect(r.informe?.tabla?.columnas.map((c) => c.valor)).toEqual(["#NAME", "#PVP"]);
    expect(r.uso.llamadas).toBe(2);
    expect(r.uso.entrada).toBe(200);
    expect(r.uso.costeUSD).toBeGreaterThan(0);
  });

  it("una pregunta se contesta con texto, sin informe", async () => {
    const r = await informeConIA(new ProveedorSimulado(), { peticion: "¿Por qué sale en blanco?", esquema, roles: [], contextos: [] });
    expect(r.ok && !r.informe && r.explicacion).toMatch(/filtro/);
  });

  it("un cambio recibe el informe que hay y devuelve el entero con el cambio", async () => {
    const actual = { nombre: "Mío", datos: { a: { tipo: "lista", tabla: "ART_M" } }, recorre: "a", bandas: { titulo: { alto: 10, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0, ancho: 50, alto: 8, texto: "Mío" }] } } };
    const r = await informeConIA(new ProveedorSimulado(), { peticion: "añade un subtítulo", actual, esquema, roles: [], contextos: [] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.informe?.nombre).toBe("Mío");
    expect(r.informe?.bandas.titulo?.elementos.map((e) => e.id)).toEqual(["t", "subtitulo_ia"]);
  });
});
