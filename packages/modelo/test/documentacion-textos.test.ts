/** D2: textos de la documentación (ayuda de página, guías), su formato, la guía de usuario, el validador y la IA. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bloquesDeTexto, documentacionTecnica, documentacionUsuario, documentoHtmlApp, estructuraPaginaIA, estructuraRolIA, juzgarAyuda, juzgarGuia, trozosNegrita, validarEstructura, validarTextosDocumentacion, type AppCargada } from "../src/index.js";

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
function cargar(cambiar: (app: Record<string, unknown>, paginas: { fichero: string; datos: Record<string, unknown> }[]) => void = () => undefined): AppCargada {
  const paginas = ["paginas", "formularios"].flatMap((c) => readdirSync(new URL(c, DIR)).map((f) => ({ fichero: `${c}/${f}`, datos: leer(`${c}/${f}`) })));
  const app = leer("app.json");
  cambiar(app, paginas);
  const r = validarEstructura(app, paginas);
  if (!r.cargada) throw new Error(JSON.stringify(r.problemas.slice(0, 5)));
  return r.cargada;
}
const conTextos = (origenAyuda?: unknown, origenGuia?: unknown) =>
  cargar((app, ps) => {
    const a = ps.find((p) => p.datos.id === "articulos")!.datos;
    a.ayuda = { texto: "Aquí ves **todos** los artículos.\n\n- Busca por nombre\n- Pulsa uno para abrirlo\n\n## Consejos\nUsa los filtros.", componentes: { rejilla: "La lista de artículos", fantasma: "no existe" }, ...(origenAyuda ? { origen: origenAyuda } : {}) };
    app.guias = { alta: { titulo: "Dar de alta un artículo", roles: ["admin"], resumen: "Cuando llega un producto nuevo", pasos: [{ texto: "Abre **Artículos**", pagina: "articulos" }, { texto: "Pulsa Nuevo", pagina: "articulos", componente: "rejilla" }], ...(origenGuia ? { origen: origenGuia } : {}) } };
  });

describe("formato de los textos", () => {
  it("párrafos, listas, títulos y negritas", () => {
    expect(bloquesDeTexto("Hola\nmundo\n\n- uno\n- dos\n## Título\nfin")).toEqual([
      { tipo: "parrafo", texto: "Hola mundo" },
      { tipo: "lista", items: ["uno", "dos"] },
      { tipo: "subtitulo", texto: "Título" },
      { tipo: "parrafo", texto: "fin" },
    ]);
    expect(trozosNegrita("Pulsa **Guardar** y **sal**")).toEqual([
      { texto: "Pulsa ", negrita: false },
      { texto: "Guardar", negrita: true },
      { texto: " y ", negrita: false },
      { texto: "sal", negrita: true },
    ]);
  });
});

describe("guía de usuario", () => {
  it("las páginas que ve el rol con su ayuda (notas por componente con su nombre) y sus guías", () => {
    const d = documentacionUsuario(conTextos(), "admin");
    expect(d.secciones.map((s) => s.id)).toEqual(["guias", "paginas"]);
    const html = documentoHtmlApp(d);
    expect(html).toContain("<p>Aquí ves <strong>todos</strong> los artículos.</p>");
    expect(html).toContain("<li>1. Abre <strong>Artículos</strong> (en «Artículos»)</li>");
    expect(html).toMatch(/<strong>Rejilla[^<]*<\/strong>: La lista de artículos/);
    expect(html).not.toContain("fantasma");
    // El rol «otro» no tiene la guía (es de admin).
    expect(documentacionUsuario(conTextos(), "otro").secciones.map((s) => s.id)).toEqual(["paginas"]);
  });

  it("lo de la IA sin revisar sale marcado en el editor y NO sale para el usuario final", () => {
    const c = conTextos({ tipo: "ia", revisado: false }, { tipo: "ia", revisado: false });
    expect(JSON.stringify(documentacionUsuario(c, "admin"))).toContain("Borrador de la IA sin revisar");
    const final = JSON.stringify(documentacionUsuario(c, "admin", { soloRevisado: true }));
    expect(final).not.toContain("todos** los artículos");
    expect(final).not.toContain("Dar de alta");
    const revisado = JSON.stringify(documentacionUsuario(conTextos({ tipo: "ia", revisado: true }), "admin", { soloRevisado: true }));
    expect(revisado).toContain("todos** los artículos");
  });

  it("la técnica dice qué páginas tienen ayuda y lista las guías con su estado", () => {
    const d = documentacionTecnica(conTextos({ tipo: "ia", revisado: false }), null);
    const pags = d.secciones.find((s) => s.id === "paginas")!.bloques[0] as { filas: string[][] };
    expect(pags.filas.find((f) => f[0] === "Artículos")!.at(-1)).toBe("borrador de la IA");
    expect(JSON.stringify(d.secciones.find((s) => s.id === "guias"))).toContain("Dar de alta un artículo (alta)");
  });
});

describe("validador de los textos", () => {
  it("páginas, componentes y roles que existen", () => {
    const c = cargar((app) => {
      app.guias = { g: { titulo: "x", roles: ["jefe"], pasos: [{ texto: "a", pagina: "nada" }, { texto: "b", componente: "rejilla" }, { texto: "c", pagina: "articulos", componente: "nope" }] } };
    });
    expect(validarTextosDocumentacion(c).map((x) => x.mensaje)).toEqual(['El rol "jefe" no existe en app.json', 'La página "nada" no existe', "Un paso con componente necesita su página", "No hay un componente «nope» en articulos"]);
    expect(validarTextosDocumentacion(conTextos()).map((x) => x.mensaje)).toEqual(["No hay un componente «fantasma» en la página: la nota no se enseña"]);
  });
});

describe("IA de la documentación", () => {
  const c = cargar();
  const art = c.paginas.find((p) => p.id === "articulos")!;
  it("la estructura que ve la IA: componentes por nombre, acciones, quién la ve; nunca datos", () => {
    const e = estructuraPaginaIA(c, art);
    expect(e).toContain("Página «Artículos» (id articulos)");
    expect(e).toContain("- rejilla · Rejilla");
    expect(e).not.toMatch(/Artículo Ejemplo|apiKey|VELNEO_KEY_/);
    expect(estructuraRolIA(c, "admin")).toContain("Rol «Administración»");
  });
  it("el juez marca lo de la IA como borrador y quita notas de componentes que no existen; la guía no puede apuntar a páginas inventadas", () => {
    const a = juzgarAyuda({ texto: "Lista", componentes: { rejilla: "ok", inventado: "x" } }, art);
    expect(a.ok && a.ayuda).toMatchObject({ texto: "Lista", componentes: { rejilla: "ok" }, origen: { tipo: "ia", revisado: false } });
    expect(a.ok && a.avisos).toEqual(["Se quita la nota de «inventado»: no está en la página"]);
    expect(juzgarAyuda({ texto: "  " }, art).ok).toBe(false);
    const g = juzgarGuia({ titulo: "Buscar", pasos: [{ texto: "Abre la lista", pagina: "articulos" }] }, c, "admin");
    expect(g.ok && g.guia).toMatchObject({ roles: ["admin"], origen: { tipo: "ia", revisado: false } });
    const mal = juzgarGuia({ titulo: "Buscar", pasos: [{ texto: "Abre", pagina: "inventada" }] }, c, "admin");
    expect(mal.ok ? [] : mal.errores).toEqual(['La página "inventada" no existe']);
  });
});

describe("capturas (D3)", () => {
  const c = cargar((app, ps) => {
    ps.find((p) => p.datos.id === "articulos")!.datos.ayuda = { texto: "Lista", captura: "capturas/articulos.webp" };
    app.guias = { g: { titulo: "Con fotos", roles: [], pasos: [{ texto: "Abre **la lista**", pagina: "articulos", captura: "capturas/articulos-rejilla.webp" }, { texto: "Sin foto" }] } };
  });
  it("la ayuda lleva su captura primero y cada paso con captura la suya debajo; el HTML la pide a quien se diga", () => {
    const d = documentacionUsuario(c, "admin");
    const html = documentoHtmlApp(d);
    expect(html).toContain('<figure class="captura"><img src="/api/recurso/capturas/articulos.webp" alt="Pantalla «Artículos»"></figure>');
    expect(html).toContain('<img src="/api/recurso/capturas/articulos-rejilla.webp" alt="Paso 1: Abre la lista">');
    expect(html).toContain("<p>2. Sin foto</p>");
    expect(documentoHtmlApp(d, { src: (r) => `data:image/webp;base64,${r.length}` })).toContain('src="data:image/webp;base64,23"');
  });
  it("solo capturas de recursos/capturas/", () => {
    expect(() => cargar((_a, ps) => void (ps.find((p) => p.datos.id === "articulos")!.datos.ayuda = { texto: "x", captura: "../secreto.png" }))).toThrow(/capturas/);
  });
});
