/**
 * Formato de los informes (claude/INFORMES-DISENO.md §4): un objeto de la app, `app.json › informes`.
 *
 * Un informe es un motor por bandas, como NCReport, Jasper o Crystal: título, cabecera y pie de página, cabecera de
 * columnas, grupos anidados con su cabecera y su pie, detalle, resumen y «sin datos». Cada banda tiene un alto en mm
 * y sus elementos colocados en mm; el texto puede crecer y empuja lo de debajo.
 *
 * Fórmulas (sintaxis de Velneo): #CAMPO (fila que se recorre), $VARIABLE (sesión), param.X, var.X (variables del
 * informe), datos.X.CAMPO (otras fuentes), grupo.X.valor / .cuenta / .numero, usuario.rol / .id / .nombre.
 */
import { z } from "zod";
import { FuenteBusqueda, FuenteLista, FuenteRegistro, ValorExpresion } from "../esquemas.js";
import { FORMATOS_GENERAR } from "../codigos/formatos.js";

const idNodo = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/, "id: minúscula inicial, letras, números y _");
const idVelneo = z.string().regex(/^[A-Za-z0-9_]+$/, "identificador Velneo: letras, números y _");
const mm = z.number().min(0).max(2000);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "color: #RRGGBB");
const formula = z.string().min(1);

// ---------------------------------------------------------------- estilos y formato

export const EstiloInforme = z
  .object({
    /** Tipografía del sistema de diseño de la app: cuerpo, titulos o mono. */
    fuente: z.enum(["cuerpo", "titulos", "mono"]).optional(),
    /** Puntos. */
    tamano: z.number().min(4).max(72).optional(),
    negrita: z.boolean().optional(),
    cursiva: z.boolean().optional(),
    subrayado: z.boolean().optional(),
    color: color.optional(),
    fondo: color.optional(),
    alineacion: z.enum(["izquierda", "centro", "derecha", "justificado"]).optional(),
    vertical: z.enum(["arriba", "centro", "abajo"]).optional(),
    /** Borde: grosor en puntos, color y lados (todos si no se dicen). */
    borde: z
      .object({
        grosor: z.number().min(0.1).max(6).default(0.5),
        color: color.optional(),
        lados: z.array(z.enum(["arriba", "abajo", "izquierda", "derecha"])).optional(),
      })
      .strict()
      .optional(),
    /** Margen interior en mm. */
    relleno: z.number().min(0).max(20).optional(),
  })
  .strict();
export type EstiloInforme = z.infer<typeof EstiloInforme>;

export const FormatoInforme = z
  .object({
    tipo: z.enum(["texto", "numero", "moneda", "porcentaje", "fecha", "fechaHora", "hora", "sino"]),
    decimales: z.number().int().min(0).max(6).optional(),
    /** Moneda ISO (EUR por defecto). */
    moneda: z.string().regex(/^[A-Z]{3}$/).optional(),
    /** Separador de miles (sí por defecto en número y moneda). */
    miles: z.boolean().optional(),
    /** Lo que se escribe si el valor está vacío. */
    vacio: z.string().max(40).optional(),
    /** Un cero se escribe vacío (o con `vacio`). */
    ocultarCero: z.boolean().optional(),
  })
  .strict();
export type FormatoInforme = z.infer<typeof FormatoInforme>;

const comunElemento = {
  id: idNodo,
  x: mm,
  y: mm,
  ancho: mm,
  alto: mm,
  /** Estilo con nombre del informe (`estilos`). */
  estilo: idNodo.optional(),
  /** Retoques sobre el estilo con nombre. */
  estiloPropio: EstiloInforme.optional(),
  /** Formato condicional: el primer `si` que se cumple suma su estilo. */
  estiloSi: z.array(z.object({ si: formula, estilo: EstiloInforme }).strict()).max(10).optional(),
  /** Fórmula: si da falso, el elemento no se pinta. */
  visibleSi: formula.optional(),
};

// ---------------------------------------------------------------- elementos

export const ElementoTexto = z
  .object({
    tipo: z.literal("texto"),
    ...comunElemento,
    /** Texto fijo. */
    texto: z.string().max(5000).optional(),
    /** Fórmula (#CAMPO, var.total…). Si hay `valor`, manda sobre `texto`. */
    valor: formula.optional(),
    formato: FormatoInforme.optional(),
    /** El texto puede ocupar más alto del previsto: la banda crece y empuja lo de debajo. */
    crecer: z.boolean().optional(),
  })
  .strict();

export const ElementoImagen = z
  .object({
    tipo: z.literal("imagen"),
    ...comunElemento,
    /**
     * logo: el logo de la app (sistema de diseño). campo: un campo objeto (imagen) del registro, con `valor`
     * (#FOTO, datos.cabecera.FOTO). El servidor la descarga con la clave del rol y la incrusta en el documento.
     */
    origen: z.enum(["logo", "campo"]).default("logo"),
    valor: formula.optional(),
    ajuste: z.enum(["encajar", "rellenar", "estirar"]).default("encajar"),
  })
  .strict();

export const ElementoLinea = z
  .object({
    tipo: z.literal("linea"),
    ...comunElemento,
    /** Puntos. Horizontal si alto es 0; vertical si ancho es 0. */
    grosor: z.number().min(0.1).max(6).default(0.5),
    color: color.optional(),
    trazo: z.enum(["continuo", "discontinuo", "punteado"]).default("continuo"),
  })
  .strict();

export const ElementoRectangulo = z
  .object({
    tipo: z.literal("rectangulo"),
    ...comunElemento,
    grosor: z.number().min(0).max(6).default(0.5),
    color: color.optional(),
    relleno: color.optional(),
    /** Radio de las esquinas en mm. */
    radio: z.number().min(0).max(20).default(0),
  })
  .strict();

export const ElementoNumeroPagina = z
  .object({
    tipo: z.literal("numeroPagina"),
    ...comunElemento,
    /** {pagina} y {paginas} se cambian al paginar. */
    plantilla: z.string().min(1).max(200).default("Página {pagina} de {paginas}"),
  })
  .strict();

/** Código de barras o QR (los formatos de «Generar código», LECTORES.md §5). Se dibuja como SVG en el servidor. */
export const ElementoCodigo = z
  .object({
    tipo: z.literal("codigo"),
    ...comunElemento,
    formato: z.enum(FORMATOS_GENERAR).default("qr"),
    /** Fórmula con lo que se codifica (#EAN, "(01)" + #GTIN + "(10)" + #LOTE para GS1). */
    valor: formula,
    /** El texto legible debajo de las barras (no en QR, Data Matrix, PDF417 ni Aztec). */
    textoLegible: z.boolean().default(false),
  })
  .strict();

/** Una serie de un gráfico: qué se acumula por categoría. */
export const SerieGraficoInforme = z
  .object({
    nombre: z.string().min(1).max(80),
    /** Fórmula por fila (#IMPORTE). En «cuenta» puede faltar. */
    valor: formula.optional(),
    calculo: z.enum(["suma", "media", "cuenta", "minimo", "maximo"]).default("suma"),
    color: color.optional(),
  })
  .strict();
export type SerieGraficoInforme = z.infer<typeof SerieGraficoInforme>;

/**
 * Gráfico (ECharts, como en la app) sobre las filas de su ÁMBITO: en la cabecera o el pie de un grupo, las del
 * grupo; en el título, el resumen o la cabecera y el pie de página, todas las que se recorren. Con `fuente`, todas
 * las filas de otra fuente. Se dibuja como SVG en el servidor.
 */
export const ElementoGrafico = z
  .object({
    tipo: z.literal("grafico"),
    ...comunElemento,
    grafico: z.enum(["barras", "barrasHorizontales", "lineas", "area", "tarta", "anillo"]).default("barras"),
    fuente: idNodo.optional(),
    /** Fórmula de la categoría (#FAM.NAME, month(#FECHA)). */
    categoria: formula,
    series: z.array(SerieGraficoInforme).min(1).max(6),
    /** Orden de las categorías: por su valor (la primera serie) o por la categoría. */
    orden: z.enum(["categoria", "valorDesc", "valorAsc"]).default("categoria"),
    /** Solo las N primeras (tras ordenar); el resto se suma en «Otros». */
    maximo: z.number().int().min(1).max(100).optional(),
    titulo: z.string().max(120).optional(),
    leyenda: z.boolean().default(true),
    /** Valor encima de cada barra o porción. */
    etiquetas: z.boolean().default(false),
    formato: FormatoInforme.optional(),
  })
  .strict();
export type ElementoGrafico = z.infer<typeof ElementoGrafico>;

export const ElementoInforme = z.discriminatedUnion("tipo", [ElementoTexto, ElementoImagen, ElementoLinea, ElementoRectangulo, ElementoNumeroPagina, ElementoCodigo, ElementoGrafico]);
export type ElementoInforme = z.infer<typeof ElementoInforme>;

// ---------------------------------------------------------------- tabla (atajo)

export const ColumnaTabla = z
  .object({
    titulo: z.string().max(120),
    /** Fórmula (#CAMPO, var.importe…). */
    valor: formula,
    /** mm. Sin ancho, se reparte lo que sobra. */
    ancho: z.number().min(3).max(1000).optional(),
    formato: FormatoInforme.optional(),
    alineacion: z.enum(["izquierda", "centro", "derecha"]).optional(),
    /** Total en el pie de cada grupo y en el resumen. */
    total: z.enum(["suma", "media", "cuenta", "minimo", "maximo"]).optional(),
    crecer: z.boolean().optional(),
  })
  .strict();
export type ColumnaTabla = z.infer<typeof ColumnaTabla>;

/**
 * Atajo: una tabla sobre lo que se recorre. Se despliega en cabecera de columnas, detalle y totales (expandirTabla).
 * Es lo que hace el asistente y lo que el usuario final puede personalizar (columnas visibles y su orden).
 */
export const TablaInforme = z
  .object({
    columnas: z.array(ColumnaTabla).min(1).max(40),
    /** Alto de cada fila en mm. */
    alto: z.number().min(3).max(100).default(6),
    /** Filas alternas sombreadas. */
    cebra: z.boolean().default(true),
  })
  .strict();
export type TablaInforme = z.infer<typeof TablaInforme>;

/**
 * Lista de OTRA fuente dentro de una banda: se pinta debajo de los elementos de la banda, con sus columnas y sus
 * totales. Con `vinculo`, solo las filas de esa fuente cuyo `campo` vale lo que da `valor` en la fila en curso
 * (cada pedido con sus líneas: campo PED, valor #ID). Sin vínculo, todas (una sección aparte: en el título o el
 * resumen). Dentro de la lista, #CAMPO es su fila y padre.CAMPO la fila de la banda.
 */
export const SubLista = z
  .object({
    id: idNodo,
    fuente: idNodo,
    vinculo: z.object({ campo: idVelneo, valor: formula }).strict().optional(),
    /** Texto encima de la lista («Cobros»). */
    titulo: z.string().max(200).optional(),
    /** Sangría en mm desde la izquierda de la banda. */
    sangria: z.number().min(0).max(200).default(0),
    tabla: TablaInforme,
    /** Texto si no hay filas (sin él, no se pinta nada). */
    sinDatos: z.string().max(200).optional(),
    /** Espacio en mm debajo de la lista. */
    separacion: z.number().min(0).max(50).default(2),
  })
  .strict();
export type SubLista = z.infer<typeof SubLista>;

/**
 * Tabla cruzada (pivote) debajo de una banda: filas × columnas × valor acumulado, con totales. Sobre las filas del
 * ámbito de la banda (las del grupo en su pie…) o de otra `fuente`. Si pasa de página, su cabecera se repite.
 */
export const TablaCruzada = z
  .object({
    id: idNodo,
    fuente: idNodo.optional(),
    /** Fórmulas por fila: qué va en las filas y qué en las columnas (#FAM.NAME, month(#FECHA)). */
    filas: formula,
    columnas: formula,
    /** Lo que se acumula en cada celda (sin él, en «cuenta», el número de filas). */
    valor: formula.optional(),
    calculo: z.enum(["suma", "media", "cuenta", "minimo", "maximo"]).default("suma"),
    formato: FormatoInforme.optional(),
    titulo: z.string().max(200).optional(),
    /** Cabecera de la primera columna («Familia»). */
    tituloFilas: z.string().max(80).default(""),
    anchoFilas: z.number().min(10).max(200).default(40),
    /** Ancho de cada columna de valores; sin él, se reparte el sitio. */
    anchoColumna: z.number().min(8).max(200).optional(),
    totalFilas: z.boolean().default(true),
    totalColumnas: z.boolean().default(true),
    /** Tope de columnas (el resto no se pinta y se avisa). */
    maxColumnas: z.number().int().min(1).max(60).default(20),
    ordenColumnas: z.enum(["asc", "desc"]).default("asc"),
    sangria: z.number().min(0).max(200).default(0),
    separacion: z.number().min(0).max(50).default(2),
  })
  .strict();
export type TablaCruzada = z.infer<typeof TablaCruzada>;

/**
 * Otro informe de la app dentro de una banda, con sus parámetros por fórmula (param.cliente = #ID). Se pintan sus
 * bandas (título, cabecera de columnas, grupos, detalle, resumen, «sin datos»), no su página. Hasta dos niveles.
 */
export const SubInforme = z
  .object({
    id: idNodo,
    informe: idNodo,
    parametros: z.record(idNodo, formula).default({}),
    sangria: z.number().min(0).max(200).default(0),
    separacion: z.number().min(0).max(50).default(2),
  })
  .strict();
export type SubInforme = z.infer<typeof SubInforme>;

// ---------------------------------------------------------------- bandas y grupos

export const BandaInforme = z
  .object({
    alto: mm,
    /** La banda crece si algún texto suyo crece. */
    crecer: z.boolean().optional(),
    /** No se parte entre dos páginas (una banda no se parte nunca en esta versión; con esto, además, se queda con la siguiente). */
    mantenerJunto: z.boolean().optional(),
    saltoAntes: z.boolean().optional(),
    saltoDespues: z.boolean().optional(),
    visibleSi: formula.optional(),
    fondo: color.optional(),
    elementos: z.array(ElementoInforme).max(300).default([]),
    /** Listas de otras fuentes que se pintan debajo de los elementos (ver SubLista). */
    listas: z.array(SubLista).max(6).optional(),
    /** Tablas cruzadas debajo (después de las listas). */
    cruzadas: z.array(TablaCruzada).max(4).optional(),
    /** Otros informes debajo (después de las tablas cruzadas). */
    subinformes: z.array(SubInforme).max(4).optional(),
  })
  .strict();
export type BandaInforme = z.infer<typeof BandaInforme>;

export const GrupoInforme = z
  .object({
    id: idNodo,
    /** Fórmula que agrupa (#FAM, year(#FECHA)…). Filas seguidas con el mismo valor forman un grupo. */
    por: formula,
    nombre: z.string().max(80).optional(),
    /** Repite la cabecera del grupo al empezar una página a mitad de grupo («… continúa»). */
    repetirCabecera: z.boolean().default(false),
    /** Cada grupo empieza en una página nueva. */
    saltoPagina: z.boolean().default(false),
    /** La cabecera no se queda sola al final de una página: va con la primera fila. */
    mantenerJunto: z.boolean().default(true),
    cabecera: BandaInforme.optional(),
    pie: BandaInforme.optional(),
  })
  .strict();
export type GrupoInforme = z.infer<typeof GrupoInforme>;

// ---------------------------------------------------------------- variables

export const VariableInforme = z.union([
  /** Por fila: se calcula con cada registro (var.importe = #CANT * #PRECIO). */
  z.object({ formula }).strict(),
  /** Acumulada. */
  z
    .object({
      calculo: z.enum(["suma", "media", "cuenta", "minimo", "maximo", "distintos"]),
      /** Lo que se acumula (fórmula por fila). En «cuenta», opcional (cuenta filas). */
      de: formula.optional(),
      /** informe (todo), grupo:<id> (se reinicia con cada grupo) o pagina (se calcula al paginar). */
      reinicio: z.string().regex(/^(informe|pagina|grupo:[a-z][a-zA-Z0-9_]*)$/, "reinicio: informe, pagina o grupo:<id>").default("informe"),
      /**
       * Corrido: en cada fila, lo acumulado hasta ella (saldo). Por página: «suma y sigue» (en el pie, lo acumulado
       * hasta esa página; en la cabecera, hasta la anterior). Sin corrido, el total final (también en la cabecera).
       */
      corrido: z.boolean().default(false),
    })
    .strict(),
]);
export type VariableInforme = z.infer<typeof VariableInforme>;

// ---------------------------------------------------------------- datos y parámetros

/** Proceso de Velneo cuya variable de salida es un JSON: una lista de objetos (se puede recorrer) o un objeto. */
export const FuenteProceso = z
  .object({
    tipo: z.literal("proceso"),
    proceso: idVelneo,
    /** Variables de entrada (fórmulas con param, usuario y la sesión). */
    variables: z.record(z.string(), ValorExpresion).default({}),
    /** Variable de salida con el JSON. */
    salida: idVelneo.default("JSON"),
  })
  .strict();

export const FuenteInforme = z.discriminatedUnion("tipo", [FuenteLista, FuenteRegistro, FuenteBusqueda, FuenteProceso]);
export type FuenteInforme = z.infer<typeof FuenteInforme>;

export const ParametroInforme = z
  .object({
    tipo: z.enum(["texto", "numero", "fecha", "booleano"]).default("texto"),
    etiqueta: z.string().max(80).optional(),
    obligatorio: z.boolean().default(false),
    /** Fórmula con el valor inicial (currentDate()…). */
    inicial: z.string().optional(),
  })
  .strict();
export type ParametroInforme = z.infer<typeof ParametroInforme>;

// ---------------------------------------------------------------- informe

/**
 * Rejilla de etiquetas, desde la esquina de arriba a la izquierda del área útil (márgenes y cabecera de página
 * fuera). Sin `filas`, las que quepan.
 */
export const EtiquetasInforme = z
  .object({
    columnas: z.number().int().min(1).max(20),
    filas: z.number().int().min(1).max(60).optional(),
    ancho: z.number().min(5).max(1000),
    alto: z.number().min(5).max(1000),
    /** Hueco entre columnas y entre filas, en mm. */
    separacionH: z.number().min(0).max(100).default(0),
    separacionV: z.number().min(0).max(100).default(0),
    /** Fórmula: la etiqueta por la que se empieza en la primera hoja (1 = arriba a la izquierda), para aprovechar una hoja empezada. */
    empezarEn: formula.optional(),
    /** Fórmula por fila: cuántas etiquetas de esa fila (#CANTIDAD). Sin ella, una. Máximo 1000 por fila. */
    copias: formula.optional(),
    /** Se recorre por filas (de izquierda a derecha y luego abajo) o por columnas. */
    orden: z.enum(["filas", "columnas"]).default("filas"),
  })
  .strict();
export type EtiquetasInforme = z.infer<typeof EtiquetasInforme>;

export const MarcaAgua = z
  .object({
    texto: z.string().min(1).max(200),
    /** Si hay fórmula, manda sobre el texto choose(param.estado = "borrador", "BORRADOR", ""). Vacío: no se pinta. */
    valor: formula.optional(),
    tamano: z.number().min(6).max(300).default(72),
    color: color.default("#94a3b8"),
    opacidad: z.number().min(0.02).max(1).default(0.18),
    /** Grados (negativo: sube hacia la derecha). */
    angulo: z.number().min(-90).max(90).default(-40),
  })
  .strict();
export type MarcaAgua = z.infer<typeof MarcaAgua>;

export const TAMANOS_PAGINA = { A4: [210, 297], A5: [148, 210], A3: [297, 420], Carta: [215.9, 279.4], Oficio: [215.9, 355.6] } as const;

export const PaginaInforme = z
  .object({
    tamano: z.union([z.enum(Object.keys(TAMANOS_PAGINA) as [keyof typeof TAMANOS_PAGINA, ...(keyof typeof TAMANOS_PAGINA)[]]), z.object({ ancho: z.number().min(20).max(2000), alto: z.number().min(20).max(2000) }).strict()]).default("A4"),
    orientacion: z.enum(["vertical", "horizontal"]).default("vertical"),
    /** [arriba, derecha, abajo, izquierda] en mm. */
    margenes: z.tuple([mm, mm, mm, mm]).default([15, 12, 15, 12]),
    /** Hoja de etiquetas: cada fila de datos es una etiqueta (la banda de detalle es su diseño). */
    etiquetas: EtiquetasInforme.optional(),
    /** Texto grande y girado detrás de todo, en todas las páginas («BORRADOR», «COPIA»). */
    marcaAgua: MarcaAgua.optional(),
  })
  .strict();
export type PaginaInforme = z.infer<typeof PaginaInforme>;

export const LIMITE_FILAS = 20_000;
export const LIMITE_PAGINAS = 2_000;

export const Informe = z
  .object({
    nombre: z.string().min(1).max(120),
    descripcion: z.string().max(500).optional(),
    /** Carpeta del editor ("Ventas/Albaranes"). Solo organiza. */
    carpeta: z.string().max(200).optional(),
    /** Roles que pueden imprimirlo (sin roles, todos). */
    roles: z.array(idNodo).optional(),
    /** Contextos de datos (CONTEXTOS-DATOS.md) que se aplican al leer sus fuentes, como en una página. */
    contextos: z.array(idNodo).optional(),
    pagina: PaginaInforme.default({ tamano: "A4", orientacion: "vertical", margenes: [15, 12, 15, 12] }),
    parametros: z.record(idNodo, ParametroInforme).default({}),
    datos: z.record(idNodo, FuenteInforme).default({}),
    /** La fuente que repite el detalle (una lista, una búsqueda o un proceso que da una lista). */
    recorre: idNodo.optional(),
    /** Ordenar en memoria por los grupos (estable: respeta el orden de Velneo dentro de cada grupo). */
    ordenarPorGrupos: z.boolean().default(true),
    /** Tope de filas que se leen (se avisa si se llega). */
    limiteFilas: z.number().int().min(1).max(200_000).default(LIMITE_FILAS),
    variables: z.record(idNodo, VariableInforme).default({}),
    grupos: z.array(GrupoInforme).max(8).default([]),
    tabla: TablaInforme.optional(),
    bandas: z
      .object({
        titulo: BandaInforme.optional(),
        cabeceraPagina: BandaInforme.optional(),
        cabeceraColumnas: BandaInforme.optional(),
        detalle: z.array(BandaInforme).max(10).optional(),
        resumen: BandaInforme.optional(),
        piePagina: BandaInforme.optional(),
        sinDatos: BandaInforme.optional(),
      })
      .strict()
      .default({}),
    estilos: z.record(idNodo, EstiloInforme).default({}),
    /** Lo que el usuario final puede cambiar (I5a): se guarda como su preferencia; el informe no cambia. */
    personalizable: z
      .object({
        /** Ocultar y reordenar las columnas de la tabla. */
        columnas: z.boolean().optional(),
        /** Campos de la fuente que se recorre por los que puede filtrar y ordenar. */
        filtros: z.array(idVelneo).max(30).optional(),
        orden: z.array(idVelneo).max(30).optional(),
        /** Textos fijos (por su id) que puede cambiar: el título, un subtítulo… */
        textos: z.array(idNodo).max(10).optional(),
        /** Quitar el logo. */
        logo: z.boolean().optional(),
        /** Roles que pueden compartir su versión con otros roles. */
        compartir: z.array(idNodo).optional(),
      })
      .strict()
      .optional(),
    origen: z.object({ tipo: z.enum(["manual", "asistente", "ia", "importado"]), peticion: z.string().max(2000).optional() }).optional(),
  })
  .strict();
export type Informe = z.infer<typeof Informe>;
export type InformeEntrada = z.input<typeof Informe>;

/** Medidas de la página en mm, con la orientación aplicada. */
export function medidasPagina(p: PaginaInforme): { ancho: number; alto: number } {
  const [a, b] = typeof p.tamano === "string" ? TAMANOS_PAGINA[p.tamano] : [p.tamano.ancho, p.tamano.alto];
  const [menor, mayor] = [Math.min(a, b), Math.max(a, b)];
  return p.orientacion === "horizontal" ? { ancho: mayor, alto: menor } : { ancho: menor, alto: mayor };
}

/** Informes válidos de la app (los que no validan se dejan fuera; el validador ya los señala). */
export function informesDeApp(app: { informes?: Record<string, unknown> | undefined }): Record<string, Informe> {
  const out: Record<string, Informe> = {};
  for (const [id, crudo] of Object.entries(app.informes ?? {})) {
    const r = Informe.safeParse(crudo);
    if (r.success) out[id] = r.data;
  }
  return out;
}
