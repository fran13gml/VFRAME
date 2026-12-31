import { describe, expect, it } from "vitest";
import { actualizarPropuesta, appConPropuesta, fusionarPropuesta, diferenciaTexto, eventosCambiados, nuevaPropuesta, propiedadesCambiadas, textoRuta, type AppJson } from "../src/index.js";

const boton = (id: string, texto: string, extra: Record<string, unknown> = {}) => ({ id, tipo: "boton", texto, ...extra });
const pagina = (hijos: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({ id: "a", titulo: "Artículos", ruta: "/a", raiz: { id: "principal", tipo: "seccion", hijos }, ...extra });
const app = (pag: Record<string, unknown>, nombre = "X"): AppJson => ({ app: { modelo: "0.5", id: "x", nombre }, paginas: [pag] });
const T = "2026-12-31T10:00:00.000Z";

/** Una propuesta hecha sobre `base` que deja la app como `mia`. */
const propuesta = (base: AppJson, mia: AppJson) => actualizarPropuesta(nuevaPropuesta("p1", "Cambios", "ana", T), base, mia, T);

describe("propuestas de cambio", () => {
  it("solo guarda los documentos tocados, con su base; si vuelven a ser iguales, salen", () => {
    const base = app(pagina([boton("nuevo", "Nuevo")]));
    const p = propuesta(base, app(pagina([boton("nuevo", "Alta")])));
    expect(Object.keys(p.docs)).toEqual(["pagina:a"]);
    expect((p.base["pagina:a"] as { raiz: { hijos: { texto: string }[] } }).raiz.hijos[0]!.texto).toBe("Nuevo");
    expect(appConPropuesta(base, p).paginas[0]).toEqual(p.docs["pagina:a"]);
    expect(Object.keys(actualizarPropuesta(p, base, base, T).docs)).toEqual([]);
  });

  it("cambios en propiedades distintas del mismo botón se juntan solos", () => {
    const base = app(pagina([boton("nuevo", "Nuevo"), boton("ver", "Ver")]));
    const p = propuesta(base, app(pagina([boton("nuevo", "Alta"), boton("ver", "Ver")])));
    const ahora = app(pagina([boton("nuevo", "Nuevo", { variante: "secundario" }), boton("ver", "Ver"), boton("tres", "Tres")]), "X2");
    const r = fusionarPropuesta(ahora, p);
    expect(r.choques).toEqual([]);
    expect(r.cambiados).toEqual(["pagina:a"]);
    const hijos = (r.app.paginas[0] as { raiz: { hijos: Record<string, unknown>[] } }).raiz.hijos;
    expect(hijos.map((h) => h.id)).toEqual(["nuevo", "ver", "tres"]);
    expect(hijos[0]).toMatchObject({ texto: "Alta", variante: "secundario" });
    expect(r.app.app.nombre).toBe("X2"); // lo que la propuesta no tocó se queda
  });

  it("la misma propiedad cambiada distinto es un choque; se elige y se nombra legible", () => {
    const base = app(pagina([boton("nuevo", "Nuevo")]));
    const p = propuesta(base, app(pagina([boton("nuevo", "Alta")])));
    const ahora = app(pagina([boton("nuevo", "Crear")]));
    const r = fusionarPropuesta(ahora, p);
    expect(r.choques).toHaveLength(1);
    const c = r.choques[0]!;
    expect(c).toMatchObject({ base: "Nuevo", app: "Crear", propuesta: "Alta" });
    expect(textoRuta(c, p, ahora, () => "Artículos")).toBe("Página Artículos › seccion principal › boton nuevo › texto");
    // Sin elegir gana la app; eligiendo, la propuesta.
    expect(JSON.stringify(r.app)).toContain("Crear");
    expect(JSON.stringify(fusionarPropuesta(ahora, p, { [c.clave]: "propuesta" }).app)).toContain("Alta");
  });

  it("quitar algo que el otro cambió es un choque; quitar algo que nadie tocó, no", () => {
    const base = app(pagina([boton("nuevo", "Nuevo"), boton("ver", "Ver")]));
    const p = propuesta(base, app(pagina([boton("nuevo", "Nuevo")]))); // quita «ver»
    expect(fusionarPropuesta(base, p).choques).toEqual([]);
    const ahora = app(pagina([boton("nuevo", "Nuevo"), boton("ver", "Ver más")])); // y la app lo cambió
    const r = fusionarPropuesta(ahora, p);
    expect(r.choques).toHaveLength(1);
    expect(r.choques[0]).toMatchObject({ app: { texto: "Ver más" }, propuesta: undefined });
    const quitado = fusionarPropuesta(ahora, p, { [r.choques[0]!.clave]: "propuesta" });
    expect(JSON.stringify(quitado.app)).not.toContain("Ver más");
  });

  it("páginas nuevas y borradas de la propuesta entran al fusionar", () => {
    const base: AppJson = { app: { id: "x" }, paginas: [pagina([])] };
    const otra = { id: "b", titulo: "B", ruta: "/b", raiz: { id: "principal", tipo: "seccion" } };
    const p = propuesta(base, { app: { id: "x" }, paginas: [otra] });
    expect(Object.keys(p.docs).sort()).toEqual(["pagina:a", "pagina:b"]);
    expect(p.docs["pagina:a"]).toBeNull();
    const r = fusionarPropuesta(base, p);
    expect(r.app.paginas.map((x) => x.id)).toEqual(["b"]);
  });
});

describe("revisión", () => {
  it("tabla de propiedades antes → después por componente, sin contar los hijos", () => {
    const antes = pagina([boton("nuevo", "Nuevo"), boton("ver", "Ver")]);
    const despues = pagina([boton("nuevo", "Alta", { variante: "secundario" }), boton("tres", "Tres")], { titulo: "Artículos 2" });
    const t = propiedadesCambiadas(antes, despues);
    expect(propiedadesCambiadas({ raiz: { id: "b", tipo: "boton", props: { texto: "A" } } }, { raiz: { id: "b", tipo: "boton", props: { texto: "B" } } })).toEqual([{ nodo: "b", tipo: "boton", prop: "texto", antes: "A", despues: "B" }]);
    expect(t).toEqual([
      { nodo: "nuevo", tipo: "boton", prop: "texto", antes: "Nuevo", despues: "Alta" },
      { nodo: "nuevo", tipo: "boton", prop: "variante", antes: undefined, despues: "secundario" },
      { nodo: "ver", tipo: "boton", prop: "(quitado)", antes: "boton", despues: undefined },
      { nodo: "tres", tipo: "boton", prop: "(nuevo)", antes: undefined, despues: "boton" },
      { nodo: "(página)", prop: "titulo", antes: "Artículos", despues: "Artículos 2" },
    ]);
  });
});

describe("revisión de eventos", () => {
  it("líneas nuevas y quitadas de cada manejador que cambia", () => {
    expect(diferenciaTexto(["a", "b", "c"], ["a", "x", "c", "d"]).map((l) => `${l.tipo[0]}${l.texto}`)).toEqual(["ia", "nx", "qb", "ic", "nd"]);
    const m = (cmds: { cmd: string; params: Record<string, unknown> }[]) => ({ lenguaje: "velneo", variables: {}, instrucciones: cmds });
    const antes = { id: "a", manejadores: { GUARDAR: m([{ cmd: "mensaje", params: { texto: "'Hola'" } }]), BORRAR: m([]) } };
    const despues = { id: "a", manejadores: { GUARDAR: m([{ cmd: "mensaje", params: { texto: "'Hola'" } }, { cmd: "mensaje", params: { texto: "'Adiós'" } }]), BORRAR: m([]) } };
    const e = eventosCambiados(antes, despues);
    expect(e).toHaveLength(1);
    expect(e[0]!.manejador).toBe("GUARDAR");
    expect(e[0]!.lineas.filter((l) => l.tipo === "nueva")).toHaveLength(1);
  });
});
