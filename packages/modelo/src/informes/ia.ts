/**
 * IA de informes (INFORMES-DISENO.md §7, entrega I3b). Lo puro: el texto del sistema (el formato sale de los
 * propios esquemas, así no se desfasa), el contexto de la petición (SOLO estructura: tablas, campos y tipos; nunca
 * datos) y el juez de la propuesta (esquema + validador con el esquema de Velneo).
 * La IA propone; el desarrollador acepta o descarta; el validador decide si se puede proponer.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { formaDe, resumenEsquema, verTablas } from "../ia/catalogo.js";
import { tablasDePeticion } from "../ia/dominio.js";
import { BandaInforme, ColumnaTabla, ElementoCodigo, ElementoGrafico, ElementoImagen, SubInforme, TablaCruzada, ElementoLinea, ElementoNumeroPagina, ElementoRectangulo, ElementoTexto, EstiloInforme, FormatoInforme, FuenteInforme, GrupoInforme, Informe, PaginaInforme, ParametroInforme, SubLista, TablaInforme, VariableInforme } from "./esquema.js";
import { validarInformes } from "./validar.js";

/** Forma de un esquema sin el ruido de las listas anidadas (una línea por pieza). */
const forma = (nombre: string, s: Parameters<typeof formaDe>[0]) => `- ${nombre}: ${formaDe(s)}`;

export function sistemaInformes(): string {
  return `Eres el diseñador de informes de Velella, un constructor de apps web para backends Velneo (ERP).
Diseñas informes por bandas como NCReport, Jasper o Crystal. El informe es un JSON; lo propones con la herramienta proponer_informe (el informe COMPLETO y una explicación corta en español). Si solo te preguntan algo (por qué sale así, qué hace…), contesta con texto y sin herramienta.

# CÓMO ES UN INFORME
- Bandas en orden de pintado: titulo (1.ª página), cabeceraPagina y piePagina (cada página), cabeceraColumnas (cada página), por cada grupo su cabecera, detalle (una o varias bandas, se repiten por fila), pie de cada grupo, resumen (al final), sinDatos (si no hay filas).
- Cada banda tiene alto en mm y elementos colocados en mm DENTRO del ancho útil (papel menos márgenes): A4 vertical ≈ 186 mm útiles, A4 horizontal ≈ 273 mm. Ningún elemento puede salirse de su banda (y + alto ≤ alto de la banda) ni de ese ancho. Textos que no se solapen.
- datos: las fuentes (varias). recorre: la que repite el detalle. Las demás se leen como registro (datos.X.CAMPO) o como «listas» dentro de una banda (vinculadas a la fila con vinculo {campo, valor}, p. ej. las líneas de cada pedido: campo PED, valor #ID).
- tabla (atajo): columnas sobre lo que se recorre; crea sola la cabecera de columnas, el detalle con cebra y los totales por grupo y en el resumen. ÚSALA para listados; dibuja bandas a mano solo para documentos (albarán, factura, ficha).
- grupos: filas seguidas con el mismo valor (por: "#FAM"); cabecera y pie propios.
- variables: por fila ({formula}) o acumuladas ({calculo, de, reinicio: informe|pagina|grupo:<id>, corrido}). Se usan como var.X. Las de página solo solas en un texto de cabecera o pie de página.
- parametros: se usan como param.X; los obligatorios se preguntan al abrir.
- Etiquetas (pagina.etiquetas): cada fila es una etiqueta y la banda de detalle es su diseño (alto = alto de la etiqueta, elementos dentro de ancho × alto). Sin título, grupos ni tabla. copias: #CANTIDAD; empezarEn: param.empezar.
- marcaAgua: texto girado detrás de todo («BORRADOR», «COPIA»).

# FÓRMULAS (sintaxis de Velneo)
- #CAMPO (fila en curso de lo que se recorre), #PUNTERO.CAMPO (campo del maestro), param.X, var.X, datos.X.CAMPO, grupo.X.valor / .cuenta, usuario.nombre, linea (nº de fila), padre.CAMPO (dentro de una lista: la fila de la banda).
- Texto entre comillas simples; + concatena. Funciones: currentDate(), addDays(f, n), dateToString(f, 'dd/MM/yyyy'), round(x, n), choose(condición, siSí, siNo)…
- Con operadores distintos, PARÉNTESIS siempre: (#CANT * #PRECIO) + #PORTES, (linea % 2) = 0.
- Los campos que uses TIENEN que existir en la tabla de su fuente (mira TABLAS). Si falta algo, dilo en la explicación en vez de inventarlo.

# FORMATO (cada pieza)
${[
  forma("Informe (raíz)", Informe.pick({ nombre: true, descripcion: true, roles: true, contextos: true, recorre: true, ordenarPorGrupos: true, limiteFilas: true })),
  forma("pagina", PaginaInforme),
  forma("parametros.<id>", ParametroInforme),
  forma("datos.<id>", FuenteInforme),
  forma("variables.<id>", VariableInforme),
  forma("grupos[]", GrupoInforme.omit({ cabecera: true, pie: true })),
  forma("banda (titulo, detalle[], cabecera y pie de grupo…)", BandaInforme.omit({ elementos: true, listas: true })),
  forma("elemento texto", ElementoTexto),
  forma("elemento linea", ElementoLinea),
  forma("elemento rectangulo", ElementoRectangulo),
  forma("elemento imagen (origen logo: el de la app; origen campo: un campo objeto, valor #FOTO)", ElementoImagen),
  forma("elemento codigo (barras o QR; GS1 con paréntesis: '(01)' + #GTIN)", ElementoCodigo),
  forma("elemento numeroPagina (solo cabecera o pie de página)", ElementoNumeroPagina),
  forma("elemento grafico (filas del ámbito: las del grupo en su cabecera/pie; todas en título y resumen; o las de fuente)", ElementoGrafico),
  forma("banda.listas[]", SubLista.omit({ tabla: true })),
  forma("banda.cruzadas[] (pivote filas × columnas)", TablaCruzada),
  forma("banda.subinformes[] (otro informe de la app, param por fórmula)", SubInforme),
  forma("tabla (atajo) y lista.tabla", TablaInforme.omit({ columnas: true })),
  forma("columna de tabla", ColumnaTabla),
  forma("estiloPropio / estilos.<id>", EstiloInforme),
  forma("formato", FormatoInforme),
].join("\n")}

# ESTILO DE LA CASA (si no piden otro)
Sobrio y legible: título 14–16 pt en negrita; cuerpo 8,5–9 pt; gris #5b6472 para textos secundarios; rayas finas #c3cad4; importes alineados a la derecha con formato numero y 2 decimales; fechas con formato fecha; pie de página con el nombre del informe a la izquierda y «Página X de Y» a la derecha; logo (imagen origen logo) arriba a la izquierda en documentos.

# AL CAMBIAR UN INFORME QUE YA EXISTE
Devuelve el informe entero con el cambio, conservando todo lo demás tal cual (ids, posiciones, textos).`;
}

/** Tablas que se le dan a la IA: las del informe que ya existe y las que nombra la petición (estructura, no datos). */
export function contextoInformeIA(esquema: EsquemaLock | null, peticion: string, actual: unknown): string {
  if (!esquema) return "Sin esquema de Velneo importado: no hay tablas que usar. Dilo en la explicación.";
  const del = new Set<string>();
  const r = Informe.safeParse(actual);
  if (r.success)
    for (const f of Object.values(r.data.datos)) {
      const t = f.tipo === "proceso" ? undefined : f.tabla;
      if (t) del.add(t);
    }
  for (const t of tablasDePeticion(esquema, peticion, 8)) del.add(t);
  // Los maestros de esas tablas, para poder escribir #PUNTERO.CAMPO.
  for (const id of [...del]) for (const c of esquema.tablas.find((x) => x.id === id)?.campos ?? []) if (c.enlace && c.enlace.tipo !== "estatica") del.add(c.enlace.tabla);
  const ids = [...del].slice(0, 12);
  return `# ESQUEMA\n${resumenEsquema(esquema, { texto: peticion })}\n\n# TABLAS (campos: id:tipo →maestro «nombre»)\n${ids.length ? verTablas(esquema, ids) : "Ninguna tabla se parece a la petición: usa el resumen de arriba."}`;
}

export const HERRAMIENTA_INFORME = {
  nombre: "proponer_informe",
  descripcion: "Propone el informe completo (JSON de Velella) y una explicación corta en español de qué hace o qué ha cambiado.",
  entrada: {
    type: "object",
    additionalProperties: false,
    required: ["informe", "explicacion"],
    properties: {
      informe: { type: "object", description: "El informe entero (formato de Velella)" },
      explicacion: { type: "string", description: "Qué hace el informe o qué se ha cambiado, y lo que falte en Velneo" },
    },
  },
};

export type JuicioInforme = { ok: true; informe: Informe; avisos: string[] } | { ok: false; errores: string[] };

/** El juez: el esquema del informe y el validador (errores; los avisos se enseñan pero no impiden proponerlo). */
export function juzgarInforme(crudo: unknown, esquema: EsquemaLock | null, roles: readonly string[], contextos: readonly string[] = []): JuicioInforme {
  const r = Informe.safeParse(crudo);
  if (!r.success) return { ok: false, errores: r.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "informe"}: ${i.message}`) };
  const ps = validarInformes({ propuesto: crudo }, esquema, roles, contextos);
  const quitar = (d: string) => d.replace(/^app\.json › informes › propuesto( › )?/, "") || "informe";
  const errores = ps.filter((p) => p.nivel === "error").map((p) => `${quitar(p.donde)}: ${p.mensaje}`);
  if (errores.length) return { ok: false, errores: errores.slice(0, 12) };
  return { ok: true, informe: r.data, avisos: ps.filter((p) => p.nivel === "aviso").map((p) => `${quitar(p.donde)}: ${p.mensaje}`) };
}
