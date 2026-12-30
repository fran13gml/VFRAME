import { describe, expect, it } from "vitest";
import { agruparSesiones, resumirCambios, ultimoCambioDe, type EntradaDiario } from "../src/index.js";

const pagina = (extra: Record<string, unknown> = {}, hijos: unknown[] = [{ id: "boton", tipo: "boton", props: { texto: "Guardar" } }]) => ({
  id: "entregas",
  titulo: "Entregas",
  ruta: "/entregas",
  raiz: { id: "principal", tipo: "seccion", hijos },
  manejadores: { GUARDAR: { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "notificar", texto: "'a'" }] } },
  conexiones: [],
  ...extra,
});
const app = (paginas: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({ app: { modelo: "0.5", id: "x", nombre: "X", version: "1.0.0", ...extra }, paginas });

describe("diario: resumen de cambios", () => {
  it("sin cambios, nada", () => {
    expect(resumirCambios(app([pagina()]), app([pagina()]))).toEqual([]);
  });

  it("componentes nuevos, cambiados y quitados; eventos; ajustes de página; páginas y app", () => {
    const antes = app([pagina(), { id: "vieja", titulo: "Vieja", raiz: { id: "principal", tipo: "seccion" } }]);
    const despues = app(
      [
        pagina(
          {
            titulo: "Entregas de EPI",
            variables: { TOTAL: { tipo: "numero" } },
            manejadores: {
              GUARDAR: { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "notificar", texto: "'a'" }, { cmd: "si", condicion: "1", cuerpo: [{ cmd: "notificar", texto: "'b'" }] }] },
              NUEVO: { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "rem", texto: "x" }] },
            },
          },
          [
            { id: "boton", tipo: "boton", props: { texto: "Grabar" } },
            { id: "aviso", tipo: "texto", props: { texto: "Hola" } },
          ],
        ),
        { id: "nueva", titulo: "Nueva", raiz: { id: "principal", tipo: "seccion" } },
      ],
      { listas: { articulos: { tabla: "ART_M" } } },
    );
    const c = resumirCambios(antes, despues);
    expect(c.map((x) => x.texto)).toEqual([
      "Añade texto «Hola» en Entregas de EPI",
      "Cambia texto de boton «Grabar» en Entregas de EPI",
      "GUARDAR en Entregas de EPI: 2 líneas nuevas",
      "Evento nuevo NUEVO en Entregas de EPI (1 línea)",
      "Título de Entregas de EPI",
      "Variable de página TOTAL en Entregas de EPI: nueva",
      "Página nueva «Nueva»",
      "Borra la página «Vieja»",
      "Lista articulos: nuevo",
    ]);
    expect(c[0]).toMatchObject({ tipo: "nodo", accion: "nuevo", pagina: "entregas", nodo: "aviso" });
    expect(c[2]).toMatchObject({ tipo: "evento", manejador: "GUARDAR" });
  });
});

describe("diario: sesiones y «¿Quién tocó esto?»", () => {
  const e = (autor: string, cuando: string, extra: Partial<EntradaDiario> = {}): EntradaDiario => ({ v: 1, autor, cuando, cambios: [{ tipo: "nodo", accion: "cambia", pagina: "entregas", nodo: "boton", texto: "x" }], ...extra });

  it("una pausa de más de 15 minutos corta la sesión; cada persona por su lado; tiempo aproximado con margen", () => {
    const s = agruparSesiones([
      e("ana", "2026-12-30T10:00:00Z", { salud: 90 }),
      e("ana", "2026-12-30T10:10:00Z", { salud: 92, etiquetas: ["IA: aviso", "Añadir Mensaje"] }),
      e("fran", "2026-12-30T10:12:00Z", { salud: 91 }),
      e("ana", "2026-12-30T10:40:00Z", { salud: 95 }),
    ]);
    // De la más reciente a la más antigua.
    expect(s.map((x) => [x.autor, x.desde.slice(11, 16), x.hasta.slice(11, 16), x.minutos, x.cambios, x.deIA])).toEqual([
      ["ana", "10:40", "10:40", 5, 1, 0],
      ["fran", "10:12", "10:12", 5, 1, 0],
      ["ana", "10:00", "10:10", 15, 2, 1],
    ]);
    expect(s[2]).toMatchObject({ saludDespues: 92 });
    expect(s[1]).toMatchObject({ saludAntes: 92, saludDespues: 91 });
    expect(s[0]).toMatchObject({ saludAntes: 91, saludDespues: 95 });
  });

  it("el último cambio de un componente o de un evento", () => {
    const entradas = [e("ana", "2026-12-29T10:00:00Z"), e("fran", "2026-12-30T09:00:00Z"), { ...e("ana", "2026-12-30T11:00:00Z"), cambios: [{ tipo: "evento" as const, accion: "cambia" as const, pagina: "entregas", manejador: "GUARDAR", texto: "y" }] }];
    expect(ultimoCambioDe(entradas, { pagina: "entregas", nodo: "boton" })?.entrada.autor).toBe("fran");
    expect(ultimoCambioDe(entradas, { pagina: "entregas", manejador: "GUARDAR" })?.entrada.autor).toBe("ana");
    expect(ultimoCambioDe(entradas, { pagina: "otra", nodo: "boton" })).toBeNull();
  });
});
