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
