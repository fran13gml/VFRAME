/** I4a: códigos, imagen de un campo, hoja de etiquetas (copias, empezar en N), marca de agua y asistente de etiquetas. */
import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { completarDocumentos, construirDocumento, etiquetasDeTabla, htmlPaginas, Informe, medirEstimado, paginar, PLANTILLAS_ETIQUETAS, validarInformes, type InformeEntrada } from "../src/index.js";

const campo = (id: string, nombre: string, tipo: string) => ({ id, nombre, tipo, velneo: { tipo: 0, longitud: 40, decimales: tipo === "numero" ? 2 : 0 }, calculado: false, punteroCompuesto: null, enlace: null });
const esquema = {
  tablas: [
    { id: "ART_M", nombre: "Artículos", tieneIndiceId: true, indices: [], campos: [campo("ID", "Código", "numero"), campo("NAME", "Nombre", "texto"), campo("PVP", "Precio", "numero"), campo("EAN", "EAN", "texto"), campo("FOTO", "Foto", "objeto"), campo("UDS", "Unidades", "numero")] },
    { id: "FAM_M", nombre: "Familias", tieneIndiceId: true, indices: [], campos: [campo("ID", "Código", "numero"), campo("NAME", "Nombre", "texto")] },
  ],
  tablasEstaticas: [],
  procesos: [],
  busquedas: [],
} as unknown as EsquemaLock;
const [ART, FAM] = esquema.tablas as unknown as [EsquemaLock["tablas"][number], EsquemaLock["tablas"][number]];
const filas = (n: number) => ({ a: { filas: Array.from({ length: n }, (_, i) => ({ ID: i + 1, NAME: `Art ${i + 1}`, EAN: i === 2 ? "" : `84${String(i).padStart(11, "0")}`, FOTO: i % 2 ? `/fwk_api/data/tables/ART_M/records/${i + 1}/FOTO` : "", UDS: i === 0 ? 3 : 1 })) } });

const base = (extra: Partial<InformeEntrada> = {}, elementos: unknown[] = []) =>
  Informe.parse({ nombre: "E", datos: { a: { tipo: "lista", tabla: "ART_M" } }, recorre: "a", bandas: { detalle: [{ alto: 37, elementos }] }, ...extra });

describe("códigos e imagen de un campo", () => {
  const inf = base({}, [
    { tipo: "codigo", id: "c", x: 2, y: 20, ancho: 60, alto: 14, formato: "code128", valor: "#EAN", textoLegible: true },
    { tipo: "imagen", id: "f", x: 40, y: 2, ancho: 20, alto: 15, origen: "campo", valor: "#FOTO" },
  ]);

  it("el motor los deja pendientes: el código con su texto; la imagen con su URL; vacíos no se pintan", () => {
    const doc = construirDocumento(inf, filas(4));
    const els = doc.instancias.map((b) => b.elementos);
    expect(els[0]!.map((e) => e.tipo)).toEqual(["codigo"]); // fila 1: foto vacía
    expect(els[0]![0]).toMatchObject({ tipo: "codigo", formato: "code128", texto: "8400000000000", textoLegible: true, src: null });
    expect(els[1]!.map((e) => e.tipo)).toEqual(["codigo", "imagen"]);
    expect(els[1]![1]).toMatchObject({ objeto: "/fwk_api/data/tables/ART_M/records/2/FOTO", src: null });
    expect(els[2]!.map((e) => e.tipo)).toEqual([]); // EAN vacío y foto vacía
  });

  it("sin pintores, el HTML enseña un recuadro con el texto del código y otro «Imagen»", () => {
    const doc = construirDocumento(inf, filas(2));
    const html = htmlPaginas(paginar(doc, medirEstimado).paginas, doc.pagina);
    expect(html).toContain("vf-inf-hueco");
    expect(html).toContain(">8400000000000<");
    expect(html).toContain(">Imagen<");
  });

  it("completarDocumentos dibuja cada código una vez, incrusta las imágenes y avisa de lo que falla", async () => {
    const doc = construirDocumento(base({}, [{ tipo: "codigo", id: "c", x: 0, y: 0, ancho: 30, alto: 10, formato: "ean13", valor: "#EAN" }, { tipo: "codigo", id: "q", x: 0, y: 12, ancho: 10, alto: 10, formato: "qr", valor: "'fijo'" }, { tipo: "imagen", id: "f", x: 40, y: 2, ancho: 20, alto: 15, origen: "campo", valor: "#FOTO" }]), filas(6));
    const pedidos: string[] = [];
    const urls: string[] = [];
    await completarDocumentos([doc], {
      codigo: async (t, f) => {
        pedidos.push(`${f}:${t}`);
        if (t.endsWith("4")) throw new Error("dígito de control mal");
        return `<svg xmlns="http://www.w3.org/2000/svg"><desc>${t} ñ</desc></svg>`;
      },
      objeto: async (u) => {
        urls.push(u);
        return u.includes("/4/") ? null : "data:image/png;base64,AAAA";
      },
    });
    expect(pedidos.filter((p) => p === "qr:fijo")).toHaveLength(1); // 6 filas, el mismo QR: una vez
    const codigos = doc.instancias.flatMap((b) => b.elementos).filter((e) => e.tipo === "codigo");
    const qr = codigos.find((e) => e.id === "q")!;
    expect(qr.tipo === "codigo" && qr.src).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(atob((qr as { src: string }).src.split(",")[1]!)).toContain("fijo"); // UTF-8 bien codificado
    expect(doc.avisos.some((a) => /No se pudo generar el código ean13 de «8400000000004»: dígito de control mal/.test(a))).toBe(true);
    expect(urls).toHaveLength(3); // filas 2, 4 y 6
    const imgs = doc.instancias.flatMap((b) => b.elementos).filter((e) => e.tipo === "imagen");
    expect(imgs.filter((e) => e.tipo === "imagen" && e.src)).toHaveLength(2);
    expect(imgs.find((e) => e.tipo === "imagen" && !e.src && !e.objeto)).toBeTruthy(); // la vacía ya no es recuadro
    const html = htmlPaginas(paginar(doc, medirEstimado).paginas, doc.pagina);
    expect(html).toContain('<img class="vf-inf-e" alt="fijo" src="data:image/svg+xml;base64,');
  });
});

describe("hoja de etiquetas", () => {
  const etq = (extra: Record<string, unknown> = {}) =>
    base({ parametros: { empezar: { tipo: "numero" } }, pagina: { tamano: "A4", margenes: [0.5, 0, 0.5, 0], etiquetas: { columnas: 3, filas: 8, ancho: 70, alto: 37, ...extra } } } as never, [{ tipo: "texto", id: "n", x: 2, y: 2, ancho: 60, alto: 6, valor: "#NAME" }]);

  it("reparte las filas en la rejilla, por filas, y pasa de hoja a las 24", () => {
    const doc = construirDocumento(etq(), filas(30));
    const r = paginar(doc, medirEstimado);
    expect(r.paginas).toHaveLength(2);
    const n = (p: number) => r.paginas[p]!.elementos.filter((e) => e.id === "n");
    expect(n(0)).toHaveLength(24);
    expect(n(1)).toHaveLength(6);
    expect(n(0)[1]).toMatchObject({ x: 72, y: 2.5 }); // 2.ª etiqueta: columna 2
    expect(n(0)[3]).toMatchObject({ x: 2, y: 39.5 }); // 4.ª: fila 2
  });

  it("empieza en la etiqueta N (hoja empezada), hace copias por fila y puede ir por columnas", () => {
    const doc = construirDocumento(etq({ empezarEn: "param.empezar", copias: "#UDS" }), filas(3), { parametros: { empezar: 5 } });
    const r = paginar(doc, medirEstimado);
    const n = r.paginas[0]!.elementos.filter((e) => e.id === "n");
    expect(n.map((e) => (e.tipo === "texto" ? e.texto : ""))).toEqual(["Art 1", "Art 1", "Art 1", "Art 2", "Art 3"]);
    expect(n[0]).toMatchObject({ x: 72, y: 39.5 }); // etiqueta 5: fila 2, columna 2
    const porColumnas = paginar(construirDocumento(etq({ orden: "columnas" }), filas(3)), medirEstimado).paginas[0]!.elementos.filter((e) => e.id === "n");
    expect(porColumnas[1]).toMatchObject({ x: 2, y: 39.5 });
  });

  it("el validador avisa de lo que no se pinta y de lo que no cabe", () => {
    const p = validarInformes({ e: { ...etq({ columnas: 4 }), grupos: [{ id: "g", por: "#NAME" }], bandas: { titulo: { alto: 5, elementos: [] }, detalle: [{ alto: 37, crecer: true, elementos: [{ tipo: "texto", id: "n", x: 2, y: 2, ancho: 80, alto: 6, valor: "#NAME" }] }] } } }, esquema, []);
    const m = p.map((x) => x.mensaje);
    expect(m).toContain("4 columnas de 70 mm ocupan 280.0 mm y el ancho útil es 210.0 mm");
    expect(m).toContain("Es una hoja de etiquetas: los grupos no se pintan");
    expect(m).toContain("Es una hoja de etiquetas: solo se pintan el detalle (cada etiqueta) y la cabecera y el pie de página");
    expect(m).toContain("En una etiqueta el texto no puede crecer: la etiqueta tiene un tamaño fijo");
    expect(m).toContain("«n» se sale de la etiqueta (70 × 37 mm)");
  });
});

describe("marca de agua", () => {
  it("fija o por fórmula; vacía no se pinta", () => {
    const inf = (m: Record<string, unknown>) => base({ parametros: { estado: { tipo: "texto" } }, pagina: { marcaAgua: { texto: "COPIA", ...m } } } as never, [{ tipo: "texto", id: "n", x: 0, y: 0, ancho: 50, alto: 6, valor: "#NAME" }]);
    const fija = construirDocumento(inf({}), filas(1));
    const html = htmlPaginas(paginar(fija, medirEstimado).paginas, fija.pagina);
    expect(html).toMatch(/<div class="vf-inf-marca" aria-hidden="true" style="[^"]*font-size:72pt;color:#94a3b8;opacity:0.18;transform:translate\(-50%,-50%\) rotate\(-40deg\)">COPIA<\/div>/);
    expect(construirDocumento(inf({ valor: "choose(param.estado = 'borrador', 'BORRADOR', '')" }), filas(1), { parametros: { estado: "borrador" } }).marcaAgua?.texto).toBe("BORRADOR");
    expect(construirDocumento(inf({ valor: "choose(param.estado = 'borrador', 'BORRADOR', '')" }), filas(1), { parametros: { estado: "final" } }).marcaAgua).toBeNull();
  });
});

describe("validador de códigos e imágenes", () => {
  it("la fórmula del código se comprueba y la imagen de un campo necesita su campo", () => {
    const p = validarInformes({ e: base({}, [{ tipo: "codigo", id: "c", x: 0, y: 0, ancho: 20, alto: 10, valor: "#NOPE" }, { tipo: "imagen", id: "f", x: 30, y: 0, ancho: 20, alto: 10, origen: "campo" }]) }, esquema, []);
    expect(p.map((x) => x.mensaje)).toEqual(expect.arrayContaining(["ART_M.NOPE no existe", "Una imagen de un campo necesita la fórmula del campo (valor: #FOTO)"]));
  });
});

describe("asistente de etiquetas", () => {
  it("con un campo de código de barras: nombre, precio y Code 128; con parámetro para empezar en N", () => {
    const inf = etiquetasDeTabla(ART, esquema);
    expect(inf.pagina.etiquetas).toMatchObject({ columnas: 3, filas: 8, ancho: 70, alto: 37, empezarEn: "param.empezar" });
    const els = inf.bandas.detalle![0]!.elementos;
    expect(els.map((e) => e.id)).toEqual(["nombre", "precio", "codigo"]);
    expect(els[2]).toMatchObject({ tipo: "codigo", formato: "code128", valor: "#EAN", textoLegible: true });
    expect(validarInformes({ e: inf }, esquema, []).filter((x) => x.nivel === "error")).toEqual([]);
    expect(validarInformes({ e: inf }, esquema, [])).toEqual([]);
  });

  it("sin código de barras, un QR con la clave; un rollo es una etiqueta por página sin parámetro", () => {
    const inf = etiquetasDeTabla(FAM, esquema, { plantilla: "rollo_62x29" });
    expect(inf.pagina.tamano).toEqual({ ancho: 62, alto: 29 });
    expect(inf.parametros).toEqual({});
    const qr = inf.bandas.detalle![0]!.elementos.find((e) => e.tipo === "codigo")!;
    expect(qr).toMatchObject({ formato: "qr", valor: "#ID" });
    expect(qr.x + qr.ancho).toBeLessThanOrEqual(62);
    expect(validarInformes({ e: inf }, esquema, [])).toEqual([]);
    for (const k of Object.keys(PLANTILLAS_ETIQUETAS)) expect(validarInformes({ e: etiquetasDeTabla(ART, esquema, { plantilla: k as never }) }, esquema, []), k).toEqual([]);
  });
});
