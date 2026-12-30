import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ambitoValido, claveAmbito, compilarEsbozo, diferenciaLineas, diferenciaPagina, fueraDeAmbito, sistemaIA, validarEstructura, type AppCargada } from "../src/index.js";
import { esquema } from "./apoyo.js";

const EJEMPLO = new URL("../../../ejemplos/articulos/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, EJEMPLO), "utf8"));
function app(): AppCargada {
  const paginas = ["articulos.json", "ficha_articulo.json"].map((f) => ({ fichero: `paginas/${f}`, datos: leer(`paginas/${f}`) }));
  const r = validarEstructura(leer("app.json"), paginas);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas));
  return r.cargada;
}
const errores = (r: { problemas: { nivel: string; mensaje: string; donde: string }[] }) => r.problemas.filter((p) => p.nivel === "error").map((p) => `${p.donde}: ${p.mensaje}`);

describe("ámbito de la IA", () => {
  it("valida el ámbito contra la app y le da una clave estable", () => {
    const a = app();
    expect(ambitoValido(a, { tipo: "pagina", pagina: "articulos" })).toBe(true);
    expect(ambitoValido(a, { tipo: "pagina", pagina: "no_existe" })).toBe(false);
    expect(ambitoValido(a, { tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR" })).toBe(true);
    expect(ambitoValido(a, { tipo: "manejador", pagina: "articulos", manejador: "OTRO" })).toBe(false);
    expect(claveAmbito({ tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR" })).toBe("manejador:articulos:NUEVO_AL_PULSAR");
  });

  it("el prompt lleva el ámbito aparte (sin caché), con las líneas actuales del manejador", () => {
    const s = sistemaIA(app(), esquema(), "articulos", { tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR" });
    expect(s).toHaveLength(3);
    expect(s[2]!.cachear).toBeUndefined();
    expect(s[2]!.texto).toContain("ÁMBITO: manejador NUEVO_AL_PULSAR de la página articulos");
    expect(s[2]!.texto).toContain('INSTRUCCIONES ACTUALES: [{"cmd":"navegar","pagina":"ficha_articulo"}]');
    expect(s[2]!.texto).toContain("nuevo › alPulsar");
    expect(sistemaIA(app(), esquema(), "articulos")).toHaveLength(2);
  });

  it("retoque «manejador»: sustituye las líneas, suma variables y conserva el resto del manejador", () => {
    const r = compilarEsbozo(app(), esquema(), {
      resumen: "x",
      retoques: [{ tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR", variables: { N: { tipo: "numero" } }, instrucciones: [{ cmd: "notificar", texto: "'Antes'" }, { cmd: "navegar", pagina: "ficha_articulo" }] }],
    });
    expect(errores(r)).toEqual([]);
    expect(r.ops).toEqual([{ op: "cambiarPagina", pagina: "articulos", ruta: ["manejadores", "NUEVO_AL_PULSAR"], valor: expect.objectContaining({ variables: { N: { tipo: "numero" } } }) }]);
    const m = r.app.paginas.find((p) => p.id === "articulos")!.manejadores.NUEVO_AL_PULSAR!;
    expect(m.instrucciones.map((i) => i.cmd)).toEqual(["notificar", "navegar"]);
    expect(fueraDeAmbito({ tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR" }, r.ops)).toEqual([]);
  });

  it("lo que se sale del ámbito se describe (no se prohíbe)", () => {
    const r = compilarEsbozo(app(), esquema(), {
      resumen: "x",
      retoques: [
        { tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR", instrucciones: [{ cmd: "navegar", pagina: "ficha_articulo" }] },
        { tipo: "variable", pagina: "articulos", id: "AVISADO", variable: { tipo: "booleano" } },
        { tipo: "cambiar", pagina: "ficha_articulo", nodo: "principal", props: { titulo: "Ficha" } },
      ],
    });
    expect(errores(r)).toEqual([]);
    const ops = r.ops;
    expect(fueraDeAmbito({ tipo: "manejador", pagina: "articulos", manejador: "NUEVO_AL_PULSAR" }, ops)).toEqual(["Variable de página AVISADO en articulos", "Cambia props.titulo de «principal» en ficha_articulo"]);
    expect(fueraDeAmbito({ tipo: "pagina", pagina: "articulos" }, ops)).toEqual(["Cambia props.titulo de «principal» en ficha_articulo"]);
    expect(fueraDeAmbito({ tipo: "app" }, ops)).toEqual([]);
    expect(fueraDeAmbito({ tipo: "pagina", pagina: "articulos" }, [{ op: "cambiarApp", ruta: ["navegacion", "menu"], valor: [] }])).toEqual(["El menú de la app"]);
  });

  it("diferencias para el fantasma: nodos nuevos y cambiados; líneas nuevas y quitadas", () => {
    const a = app();
    const r = compilarEsbozo(a, esquema(), {
      resumen: "x",
      retoques: [
        { tipo: "insertar", pagina: "articulos", dentroDe: "principal", posicion: 0, nodo: { tipo: "texto", id: "aviso", props: { texto: "Hola" } } },
        { tipo: "cambiar", pagina: "articulos", nodo: "principal", props: { titulo: "Otro" } },
      ],
    });
    const d = diferenciaPagina(a.paginas.find((p) => p.id === "articulos"), r.app.paginas.find((p) => p.id === "articulos"));
    expect(d).toEqual({ nuevos: ["aviso"], cambiados: ["principal"], quitados: [] });
    const x = { cmd: "navegar", pagina: "p" };
    const y = { cmd: "notificar", texto: "'a'" };
    const z = { cmd: "mensaje", texto: "'b'" };
    expect(diferenciaLineas([x, z], [x, y, z])).toEqual({ nuevas: [1], quitadas: 0, quitadasEn: [] });
    expect(diferenciaLineas([x, z], [y])).toEqual({ nuevas: [0], quitadas: 2, quitadasEn: [0, 1] });
    expect(diferenciaLineas([], [x, y])).toEqual({ nuevas: [0, 1], quitadas: 0, quitadasEn: [] });
  });
});
