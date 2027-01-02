/**
 * Asistente de informes (sin IA): un informe de lista de una tabla, con sentido de negocio. Las columnas y los totales
 * salen de las mismas reglas que las listas (listas-negocio.ts); un documento con fecha pide «desde» y «hasta».
 * Lo que sale es definición normal: se ajusta después.
 */
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { listaDeTabla, piezasDeTabla, tipoNegocio } from "../listas-negocio.js";
import type { ColumnaTabla, FormatoInforme, Informe, InformeEntrada } from "./esquema.js";
import { Informe as EsquemaInforme } from "./esquema.js";

function campoDe(t: TablaEsquema, esquema: EsquemaLock | null, ruta: string): CampoEsquema | undefined {
  const [a, b] = ruta.split(".");
  const c = t.campos.find((x) => x.id === a);
  if (!b || !c?.enlace) return c;
  return esquema?.tablas.find((x) => x.id === c.enlace!.tabla)?.campos.find((x) => x.id === b);
}

export function formatoDeCampo(c: CampoEsquema | undefined): FormatoInforme | undefined {
  if (!c) return undefined;
  switch (c.tipo) {
    case "numero":
      return /^(IMP|TOT|PVP|PRE|BAS|SAL|IMPORTE|TOTAL)/i.test(c.id) ? { tipo: "numero", decimales: 2 } : { tipo: "numero", ...(c.velneo.decimales ? { decimales: c.velneo.decimales } : {}) };
    case "fecha":
      return { tipo: "fecha" };
    case "fechaHora":
      return { tipo: "fechaHora" };
    case "hora":
      return { tipo: "hora" };
    case "booleano":
      return { tipo: "sino" };
    default:
      return undefined;
  }
}

export function informeDeTabla(t: TablaEsquema, esquema: EsquemaLock | null, o: { nombre?: string; agruparPor?: string } = {}): Informe {
  const lista = listaDeTabla(t, esquema);
  const pz = piezasDeTabla(t, esquema);
  const nombre = o.nombre ?? lista.nombre ?? t.nombre ?? t.id;
  const columnas: ColumnaTabla[] = lista.columnas
    .map((c) => (typeof c === "string" ? { campo: c } : c))
    .filter((c) => c.campo !== o.agruparPor)
    .map((c) => {
      const def = campoDe(t, esquema, c.campo);
      const col: ColumnaTabla = { titulo: ("titulo" in c && c.titulo) || def?.nombre || c.campo, valor: `#${c.campo}` };
      const f = formatoDeCampo(def);
      if (f) col.formato = f;
      if ("total" in c && c.total) col.total = c.total;
      if (def?.tipo === "texto" && def.velneo.longitud > 60) col.crecer = true;
      if (c.campo === "ID") col.ancho = 16;
      return col;
    });
  const documento = tipoNegocio(t) === "documento" && pz.fecha;
  const parametros: InformeEntrada["parametros"] = {};
  const filtros: { campo: string; op: "gte" | "lte"; valor: string }[] = [];
  if (documento) {
    parametros.desde = { tipo: "fecha", etiqueta: "Desde", obligatorio: true, inicial: "addDays(currentDate(), -30)" };
    parametros.hasta = { tipo: "fecha", etiqueta: "Hasta", obligatorio: true, inicial: "currentDate()" };
    filtros.push({ campo: pz.fecha!, op: "gte", valor: "param.desde" }, { campo: pz.fecha!, op: "lte", valor: "param.hasta" });
  }
  const orden = [...(o.agruparPor ? [o.agruparPor] : []), ...(documento ? [pz.fecha!] : lista.carga.modo !== "busqueda" && lista.carga.modo !== "indice" ? lista.carga.orden.map((x) => x.replace(/^-/, "")) : [])];
  const grupo = o.agruparPor ? campoDe(t, esquema, o.agruparPor) : undefined;
  const horizontal = columnas.length > 6;
  const subtitulo = documento ? "'Del ' + dateToString(param.desde, 'dd/MM/yyyy') + ' al ' + dateToString(param.hasta, 'dd/MM/yyyy')" : undefined;
  const ancho = horizontal ? 297 - 24 : 210 - 24;
  const entrada: InformeEntrada = {
    nombre,
    pagina: { tamano: "A4", orientacion: horizontal ? "horizontal" : "vertical" },
    parametros,
    datos: { filas: { tipo: "lista", tabla: t.id, campos: "auto", filtros, orden: [...new Set(orden)], pagina: 500 } },
    recorre: "filas",
    grupos: o.agruparPor ? [{ id: "grupo", por: `#${o.agruparPor}`, nombre: grupo?.nombre ?? o.agruparPor, repetirCabecera: true }] : [],
    tabla: { columnas, alto: 6, cebra: true },
    bandas: {
      titulo: {
        alto: subtitulo ? 22 : 18,
        elementos: [
          { tipo: "imagen", id: "logo", x: 0, y: 0, ancho: 30, alto: 12, origen: "logo", ajuste: "encajar" },
          { tipo: "texto", id: "titulo", x: 34, y: 0, ancho: ancho - 34 - 40, alto: 9, texto: nombre, estiloPropio: { fuente: "titulos", tamano: 16, negrita: true } },
          ...(subtitulo ? [{ tipo: "texto" as const, id: "subtitulo", x: 34, y: 9, ancho: ancho - 34 - 40, alto: 5, valor: subtitulo, estiloPropio: { tamano: 9, color: "#5b6472" } }] : []),
          { tipo: "texto", id: "fecha", x: ancho - 40, y: 0, ancho: 40, alto: 5, valor: "dateToString(currentDate(), 'dd/MM/yyyy')", estiloPropio: { tamano: 8, color: "#5b6472", alineacion: "derecha" } },
        ],
      },
      piePagina: {
        alto: 8,
        elementos: [
          { tipo: "linea", id: "raya", x: 0, y: 1, ancho, alto: 0, grosor: 0.4, color: "#c3cad4", trazo: "continuo" },
          { tipo: "texto", id: "nombre", x: 0, y: 2, ancho: ancho - 50, alto: 5, texto: nombre, estiloPropio: { tamano: 7.5, color: "#5b6472" } },
          { tipo: "numeroPagina", id: "paginas", x: ancho - 50, y: 2, ancho: 50, alto: 5, plantilla: "Página {pagina} de {paginas}", estiloPropio: { tamano: 7.5, color: "#5b6472", alineacion: "derecha" } },
        ],
      },
      sinDatos: { alto: 12, elementos: [{ tipo: "texto", id: "nada", x: 0, y: 2, ancho, alto: 8, texto: "No hay datos con estos parámetros.", estiloPropio: { cursiva: true, color: "#5b6472" } }] },
    },
    origen: { tipo: "asistente" },
  };
  return EsquemaInforme.parse(entrada);
}

// ---------------------------------------------------------------- ficha y documento

const ETIQUETA = { tamano: 7.5, color: "#5b6472" } as const;
const vacioDe = (c: CampoEsquema) => c.calculado || c.tipo === "objeto" || c.tipo === "binario";

/** Campos para enseñar en una ficha: los de la lista y, detrás, el resto de los que se leen bien (máx. 16). */
function camposFicha(t: TablaEsquema, esquema: EsquemaLock | null): string[] {
  const lista = listaDeTabla(t, esquema).columnas.map((c) => (typeof c === "string" ? c : c.campo));
  const resto = t.campos.filter((c) => !vacioDe(c) && !lista.includes(c.id) && !(c.tipo === "texto" && c.velneo.longitud > 200)).map((c) => c.id);
  return [...new Set([...lista, ...resto])].slice(0, 16);
}

/** Pares etiqueta / valor en dos columnas, empezando en `y0`. Devuelve los elementos y el alto que ocupan. */
function pares(t: TablaEsquema, esquema: EsquemaLock | null, campos: string[], ancho: number, y0: number, prefijo: string, id: string) {
  const col = ancho / 2;
  const els: Record<string, unknown>[] = [];
  campos.forEach((ruta, i) => {
    const def = campoDe(t, esquema, ruta);
    const x = (i % 2) * col;
    const y = y0 + Math.floor(i / 2) * 9;
    const f = formatoDeCampo(def);
    const valorCampo = def?.enlace && def.enlace.tipo !== "estatica" ? `${ruta}.NAME` : ruta;
    els.push({ tipo: "texto", id: `${id}_e${i}`, x, y, ancho: col - 4, alto: 3.5, texto: def?.nombre || ruta, estiloPropio: ETIQUETA });
    els.push({ tipo: "texto", id: `${id}_v${i}`, x, y: y + 3.5, ancho: col - 4, alto: 5, valor: `${prefijo}${valorCampo}`, ...(f ? { formato: f } : {}), estiloPropio: { tamano: 9.5 } });
  });
  return { elementos: els, alto: y0 + Math.ceil(campos.length / 2) * 9 };
}

/** Pie de página del estilo de la casa. */
function pieDeLaCasa(nombre: string, ancho: number) {
  return {
    alto: 8,
    elementos: [
      { tipo: "linea", id: "raya", x: 0, y: 1, ancho, alto: 0, grosor: 0.4, color: "#c3cad4", trazo: "continuo" },
      { tipo: "texto", id: "nombre", x: 0, y: 2, ancho: ancho - 50, alto: 5, texto: nombre, estiloPropio: { tamano: 7.5, color: "#5b6472" } },
      { tipo: "numeroPagina", id: "paginas", x: ancho - 50, y: 2, ancho: 50, alto: 5, plantilla: "Página {pagina} de {paginas}", estiloPropio: { tamano: 7.5, color: "#5b6472", alineacion: "derecha" } },
    ],
  };
}

/**
 * Ficha: cada registro con sus campos en dos columnas (etiqueta gris encima del valor). Con `unaPorPagina`, cada
 * registro en su página (fichas para archivar); sin ello, seguidas con una raya entre ellas.
 */
export function fichaDeTabla(t: TablaEsquema, esquema: EsquemaLock | null, o: { nombre?: string; unaPorPagina?: boolean } = {}): Informe {
  const nombre = o.nombre ?? `Fichas de ${(t.nombre ?? t.id).toLowerCase()}`;
  const ancho = 186;
  const campos = camposFicha(t, esquema);
  const titulo = campos.find((c) => /^(NAME|NOMBRE|DES|DESCRIPCION)$/i.test(c)) ?? campos[0] ?? "ID";
  const cuerpo = pares(t, esquema, campos.filter((c) => c !== titulo), ancho, 9, "#", "f");
  return EsquemaInforme.parse({
    nombre,
    datos: { filas: { tipo: "lista", tabla: t.id, campos: "auto", orden: [titulo], pagina: 500 } },
    recorre: "filas",
    bandas: {
      titulo: { alto: 14, elementos: [{ tipo: "imagen", id: "logo", x: 0, y: 0, ancho: 30, alto: 10, origen: "logo", ajuste: "encajar" }, { tipo: "texto", id: "titulo", x: 34, y: 1, ancho: ancho - 34, alto: 8, texto: nombre, estiloPropio: { fuente: "titulos", tamano: 15, negrita: true } }] },
      detalle: [
        {
          alto: cuerpo.alto + 4,
          mantenerJunto: true,
          ...(o.unaPorPagina ? { saltoDespues: true } : {}),
          elementos: [
            { tipo: "rectangulo", id: "fondo", x: 0, y: 0, ancho, alto: 8, grosor: 0, relleno: "#eef1f5", radio: 1 },
            { tipo: "texto", id: "cabeza", x: 2, y: 1, ancho: ancho - 4, alto: 6, valor: `#${titulo}`, estiloPropio: { tamano: 11, negrita: true, vertical: "centro" } },
            ...cuerpo.elementos,
            ...(o.unaPorPagina ? [] : [{ tipo: "linea", id: "separa", x: 0, y: cuerpo.alto + 2, ancho, alto: 0, grosor: 0.3, color: "#c3cad4", trazo: "continuo" }]),
          ],
        },
      ],
      piePagina: pieDeLaCasa(nombre, ancho),
      sinDatos: { alto: 10, elementos: [{ tipo: "texto", id: "nada", x: 0, y: 2, ancho, alto: 6, texto: "No hay registros.", estiloPropio: { cursiva: true, color: "#5b6472" } }] },
    },
    origen: { tipo: "asistente" },
  });
}

/** Tablas que pueden ser las líneas de `cab`: sus plurales y las que tienen un puntero a ella. */
export function lineasPosibles(cab: TablaEsquema, esquema: EsquemaLock | null): TablaEsquema[] {
  if (!esquema) return [];
  const plurales = (cab.plurales ?? []).map((p) => p.tabla);
  const conPuntero = esquema.tablas.filter((t) => t.id !== cab.id && t.campos.some((c) => c.enlace?.tabla === cab.id && c.enlace.tipo !== "estatica")).map((t) => t.id);
  return [...new Set([...plurales, ...conPuntero])].map((id) => esquema.tablas.find((t) => t.id === id)).filter((t): t is TablaEsquema => !!t && t.campos.some((c) => c.enlace?.tabla === cab.id));
}

/**
 * Documento de cabecera y líneas (albarán, factura, pedido): un parámetro con la clave del documento (que admite
 * varios valores: un lote, un documento por valor), la cabecera como registro, las líneas como lista filtrada por
 * su puntero, los datos de la cabecera arriba, las líneas en tabla con sus totales y «Página X de Y».
 */
export function documentoDeTablas(cab: TablaEsquema, lin: TablaEsquema, esquema: EsquemaLock | null, o: { nombre?: string } = {}): Informe {
  const enlace = lin.campos.find((c) => c.enlace?.tabla === cab.id);
  if (!enlace) throw new Error(`${lin.id} no tiene un puntero a ${cab.id}`);
  const nombre = o.nombre ?? (cab.nombre ?? cab.id).replace(/s$/i, "");
  const ancho = 186;
  const pz = piezasDeTabla(cab, esquema);
  const clave = cab.campos.find((c) => c.id === "ID");
  const datosCab = camposFicha(cab, esquema).filter((c) => c !== "ID" && c !== pz.fecha).slice(0, 6);
  const cuerpo = pares(cab, esquema, datosCab, ancho, 24, "datos.cabecera.", "c");
  const lista = listaDeTabla(lin, esquema);
  const columnas: ColumnaTabla[] = lista.columnas
    .map((c) => (typeof c === "string" ? { campo: c } : c))
    .filter((c) => c.campo !== enlace.id)
    .map((c) => {
      const def = campoDe(lin, esquema, c.campo);
      const col: ColumnaTabla = { titulo: def?.nombre || c.campo, valor: `#${c.campo}` };
      const f = formatoDeCampo(def);
      if (f) col.formato = f;
      if ("total" in c && c.total) col.total = c.total;
      return col;
    });
  return EsquemaInforme.parse({
    nombre,
    parametros: { id: { tipo: clave?.tipo === "numero" ? "numero" : "texto", etiqueta: `${nombre} nº`, obligatorio: true } },
    datos: {
      cabecera: { tipo: "registro", tabla: cab.id, clave: "param.id" },
      lineas: { tipo: "lista", tabla: lin.id, campos: "auto", filtros: [{ campo: enlace.id, op: "eq", valor: "param.id" }], orden: lin.campos.some((c) => c.id === "ID") ? ["ID"] : [], pagina: 500 },
    },
    recorre: "lineas",
    tabla: { columnas, alto: 6, cebra: true },
    bandas: {
      titulo: {
        alto: cuerpo.alto + 4,
        elementos: [
          { tipo: "imagen", id: "logo", x: 0, y: 0, ancho: 40, alto: 16, origen: "logo", ajuste: "encajar" },
          { tipo: "texto", id: "titulo", x: ancho - 90, y: 0, ancho: 90, alto: 9, texto: nombre.toUpperCase(), estiloPropio: { fuente: "titulos", tamano: 16, negrita: true, alineacion: "derecha" } },
          { tipo: "texto", id: "numero", x: ancho - 90, y: 9, ancho: 90, alto: 6, valor: "'Nº ' + datos.cabecera.ID", estiloPropio: { tamano: 10, alineacion: "derecha" } },
          ...(pz.fecha ? [{ tipo: "texto", id: "fecha", x: ancho - 90, y: 15, ancho: 90, alto: 5, valor: `'Fecha: ' + dateToString(datos.cabecera.${pz.fecha}, 'dd/MM/yyyy')`, estiloPropio: { tamano: 9, color: "#5b6472", alineacion: "derecha" } }] : []),
          { tipo: "rectangulo", id: "marco", x: 0, y: 22, ancho, alto: cuerpo.alto - 20, grosor: 0.4, color: "#c3cad4", radio: 1.5 },
          ...cuerpo.elementos.map((e) => ({ ...e, x: (e.x as number) + 3, ancho: Math.min(e.ancho as number, ancho / 2 - 6) })),
        ],
      },
      piePagina: pieDeLaCasa(nombre, ancho),
      sinDatos: { alto: 10, elementos: [{ tipo: "texto", id: "nada", x: 0, y: 2, ancho, alto: 6, texto: "Sin líneas.", estiloPropio: { cursiva: true, color: "#5b6472" } }] },
    },
    origen: { tipo: "asistente" },
  });
}

// ---------------------------------------------------------------- etiquetas

/** Hojas de etiquetas habituales (A4 adhesivas y rollos de impresora térmica). Medidas en mm. */
export const PLANTILLAS_ETIQUETAS = {
  a4_3x8: { nombre: "A4 · 3 × 8 (70 × 37 mm)", pagina: { tamano: "A4" as const, margenes: [0.5, 0, 0.5, 0] as [number, number, number, number] }, etiquetas: { columnas: 3, filas: 8, ancho: 70, alto: 37 } },
  a4_3x7: { nombre: "A4 · 3 × 7 (70 × 42,3 mm)", pagina: { tamano: "A4" as const, margenes: [0.45, 0, 0.45, 0] as [number, number, number, number] }, etiquetas: { columnas: 3, filas: 7, ancho: 70, alto: 42.3 } },
  a4_2x7: { nombre: "A4 · 2 × 7 (99,1 × 38,1 mm)", pagina: { tamano: "A4" as const, margenes: [15.15, 4.65, 15.15, 4.65] as [number, number, number, number] }, etiquetas: { columnas: 2, filas: 7, ancho: 99.1, alto: 38.1, separacionH: 2.5 } },
  a4_4x10: { nombre: "A4 · 4 × 10 (48,5 × 25,4 mm)", pagina: { tamano: "A4" as const, margenes: [21.5, 8, 21.5, 8] as [number, number, number, number] }, etiquetas: { columnas: 4, filas: 10, ancho: 48.5, alto: 25.4 } },
  a4_2x4: { nombre: "A4 · 2 × 4 (105 × 74 mm, envíos)", pagina: { tamano: "A4" as const, margenes: [0.5, 0, 0.5, 0] as [number, number, number, number] }, etiquetas: { columnas: 2, filas: 4, ancho: 105, alto: 74 } },
  rollo_100x50: { nombre: "Rollo · 100 × 50 mm", pagina: { tamano: { ancho: 100, alto: 50 }, margenes: [0, 0, 0, 0] as [number, number, number, number] }, etiquetas: { columnas: 1, filas: 1, ancho: 100, alto: 50 } },
  rollo_62x29: { nombre: "Rollo · 62 × 29 mm", pagina: { tamano: { ancho: 62, alto: 29 }, margenes: [0, 0, 0, 0] as [number, number, number, number] }, etiquetas: { columnas: 1, filas: 1, ancho: 62, alto: 29 } },
} as const;
export type PlantillaEtiquetas = keyof typeof PLANTILLAS_ETIQUETAS;

const RE_CODIGO = /^(EAN|GTIN|COD_?BAR|CODBAR|BARRAS|COD_?EAN)/i;
const RE_PRECIO = /^(PVP|PRECIO|PRE|PRC)/i;

/**
 * Hoja de etiquetas de una tabla: el nombre arriba, el precio si lo hay y un código de barras (un campo EAN o de
 * código de barras, en Code 128) o, si no, un QR con la clave. Un parámetro «Empezar en la etiqueta» aprovecha una
 * hoja empezada. Lo que sale es definición normal: se ajusta en el diseñador.
 */
export function etiquetasDeTabla(t: TablaEsquema, esquema: EsquemaLock | null, o: { nombre?: string; plantilla?: PlantillaEtiquetas } = {}): Informe {
  const pl = PLANTILLAS_ETIQUETAS[o.plantilla ?? "a4_3x8"];
  const { ancho: w, alto: h } = pl.etiquetas;
  const nombre = o.nombre ?? `Etiquetas de ${(t.nombre || t.id).toLowerCase()}`;
  const lista = listaDeTabla(t, esquema).columnas.map((c) => (typeof c === "string" ? c : c.campo));
  const textos = t.campos.filter((c) => c.tipo === "texto" && !vacioDe(c));
  const principal = textos.find((c) => /^(NAME|NOM|DESC)/i.test(c.id)) ?? textos.find((c) => lista.includes(c.id) && c.id !== "ID") ?? textos[0];
  const precio = t.campos.find((c) => c.tipo === "numero" && RE_PRECIO.test(c.id));
  const barras = t.campos.find((c) => !vacioDe(c) && c.tipo !== "numero" && RE_CODIGO.test(c.id)) ?? t.campos.find((c) => !vacioDe(c) && RE_CODIGO.test(c.id));
  const clave = t.campos.find((c) => c.id === "ID") ? "ID" : (t.campos[0]?.id ?? "ID");
  const pad = Math.min(2.5, Math.max(1, w * 0.04));
  const pequeña = h < 32;
  const els: Record<string, unknown>[] = [];
  const r = (n: number) => Math.round(n * 10) / 10;
  if (barras) {
    const altoCodigo = r(h * (pequeña ? 0.42 : 0.38));
    const anchoTexto = w - 2 * pad;
    if (principal) els.push({ tipo: "texto", id: "nombre", x: pad, y: pad, ancho: r(anchoTexto), alto: r(h * 0.26), valor: `#${principal.id}`, estiloPropio: { negrita: true, tamano: pequeña ? 7.5 : 10 } });
    if (precio) els.push({ tipo: "texto", id: "precio", x: pad, y: r(pad + h * 0.27), ancho: r(anchoTexto), alto: r(h * 0.2), valor: `#${precio.id}`, formato: { tipo: "moneda" }, estiloPropio: { negrita: true, tamano: pequeña ? 9 : 14 } });
    els.push({ tipo: "codigo", id: "codigo", x: pad, y: r(h - pad - altoCodigo), ancho: r(anchoTexto), alto: altoCodigo, formato: "code128", valor: `#${barras.id}`, textoLegible: true });
  } else {
    const lado = r(Math.min(h - 2 * pad, w * 0.42));
    const anchoTexto = r(w - 3 * pad - lado);
    if (principal) els.push({ tipo: "texto", id: "nombre", x: pad, y: pad, ancho: anchoTexto, alto: r(h * 0.45), valor: `#${principal.id}`, estiloPropio: { negrita: true, tamano: pequeña ? 7.5 : 10 } });
    if (precio) els.push({ tipo: "texto", id: "precio", x: pad, y: r(h - pad - h * 0.28), ancho: anchoTexto, alto: r(h * 0.28), valor: `#${precio.id}`, formato: { tipo: "moneda" }, estiloPropio: { negrita: true, tamano: pequeña ? 9 : 14, vertical: "abajo" } });
    else els.push({ tipo: "texto", id: "clave", x: pad, y: r(h - pad - 5), ancho: anchoTexto, alto: 5, valor: `#${clave}`, estiloPropio: { tamano: 7, color: "#5b6472", vertical: "abajo" } });
    els.push({ tipo: "codigo", id: "codigo", x: r(w - pad - lado), y: r((h - lado) / 2), ancho: lado, alto: lado, formato: "qr", valor: `#${clave}` });
  }
  const varias = pl.etiquetas.columnas * pl.etiquetas.filas > 1;
  const entrada: InformeEntrada = {
    nombre,
    // Un tamaño propio más ancho que alto (un rollo de 100 × 50) es horizontal: medidasPagina pone el lado menor de ancho en vertical.
    pagina: { ...pl.pagina, orientacion: typeof pl.pagina.tamano === "object" && pl.pagina.tamano.ancho > pl.pagina.tamano.alto ? "horizontal" : "vertical", etiquetas: { ...pl.etiquetas, ...(varias ? { empezarEn: "param.empezar" } : {}) } },
    parametros: varias ? { empezar: { tipo: "numero", etiqueta: "Empezar en la etiqueta", obligatorio: false, inicial: "1" } } : {},
    datos: { filas: { tipo: "lista", tabla: t.id, campos: "auto", pagina: 500 } },
    recorre: "filas",
    bandas: { detalle: [{ alto: h, elementos: els as never }] },
    origen: { tipo: "asistente" },
  };
  return EsquemaInforme.parse(entrada);
}
