/**
 * La tabla (atajo) se despliega en bandas normales antes de pintar: cabecera de columnas, detalle (con cebra),
 * totales en el pie de cada grupo y en el resumen, y una cabecera para los grupos que no la tienen.
 * Lo que el desarrollador ya haya puesto en esas bandas manda: solo se crea lo que falta.
 * Las listas de otra fuente dentro de una banda (SubLista) usan las mismas piezas (`piezasTabla`).
 */
import { medidasPagina, type BandaInforme, type ColumnaTabla, type ElementoInforme, type Informe, type SubLista, type TablaInforme } from "./esquema.js";

type Elemento = ElementoInforme;

/** Anchos de las columnas en mm: las que no dicen el suyo se reparten lo que sobra (mínimo 10 mm). */
export function anchosColumnas(columnas: readonly Pick<ColumnaTabla, "ancho">[], disponible: number): number[] {
  const fijos = columnas.reduce((s, c) => s + (c.ancho ?? 0), 0);
  const libres = columnas.filter((c) => c.ancho === undefined).length;
  const cada = libres ? Math.max(10, (disponible - fijos) / libres) : 0;
  return columnas.map((c) => c.ancho ?? cada);
}

const esNumerica = (c: ColumnaTabla) => !!c.formato && ["numero", "moneda", "porcentaje"].includes(c.formato.tipo);
const alineacionDe = (c: ColumnaTabla) => c.alineacion ?? (esNumerica(c) ? "derecha" : "izquierda");

/** Ancho útil de la página (sin márgenes). */
export function anchoUtil(informe: Pick<Informe, "pagina">): number {
  const { ancho } = medidasPagina(informe.pagina);
  return ancho - informe.pagina.margenes[1] - informe.pagina.margenes[3];
}

export interface PiezasTabla {
  total: number;
  cabecera: BandaInforme;
  detalle: BandaInforme;
  /** Fila de totales: cada columna con total lee `var.t<i><sufijo>`. Vacía si ninguna columna tiene total. */
  totales(sufijo: string, etiqueta: string): Elemento[];
  conTotal: { c: ColumnaTabla; i: number }[];
}

/** Las bandas de una tabla, empezando en x = `desde` (sangría) y con `ancho` disponible. */
export function piezasTabla(t: TablaInforme, ancho: number, prefijo = "tabla", desde = 0): PiezasTabla {
  const anchos = anchosColumnas(t.columnas, ancho);
  const xs = anchos.map((_, i) => desde + anchos.slice(0, i).reduce((s, a) => s + a, 0));
  const total = Math.min(ancho, xs.at(-1)! - desde + anchos.at(-1)!);
  const cabecera: BandaInforme = {
    alto: 7,
    elementos: [
      { tipo: "rectangulo", id: `${prefijo}_fondo`, x: desde, y: 0, ancho: total, alto: 7, grosor: 0, relleno: "#eef1f5", radio: 0 },
      ...t.columnas.map((c, i): Elemento => ({ tipo: "texto", id: `${prefijo}_t${i}`, x: xs[i]!, y: 0, ancho: anchos[i]!, alto: 7, texto: c.titulo, estilo: "titulosColumna", estiloPropio: { alineacion: alineacionDe(c), vertical: "centro", relleno: 1 } })),
      { tipo: "linea", id: `${prefijo}_raya`, x: desde, y: 7, ancho: total, alto: 0, grosor: 0.5, color: "#9aa4b2", trazo: "continuo" },
    ],
  };
  const elementos: Elemento[] = [];
  if (t.cebra) elementos.push({ tipo: "rectangulo", id: `${prefijo}_cebra`, x: desde, y: 0, ancho: total, alto: t.alto, grosor: 0, relleno: "#f6f7f9", radio: 0, visibleSi: "(linea % 2) = 0" });
  t.columnas.forEach((c, i) => {
    const e: Elemento = { tipo: "texto", id: `${prefijo}_c${i}`, x: xs[i]!, y: 0, ancho: anchos[i]!, alto: t.alto, valor: c.valor, estilo: "celda", estiloPropio: { alineacion: alineacionDe(c), vertical: "centro", relleno: 1 } };
    if (c.formato) e.formato = c.formato;
    if (c.crecer) e.crecer = true;
    elementos.push(e);
  });
  const detalle: BandaInforme = { alto: t.alto, crecer: t.columnas.some((c) => c.crecer), elementos };
  const conTotal = t.columnas.map((c, i) => ({ c, i })).filter((x) => x.c.total);
  const totales = (sufijo: string, etiqueta: string): Elemento[] => {
    if (!conTotal.length) return [];
    const els: Elemento[] = [{ tipo: "linea", id: `tot${sufijo}_raya`, x: desde, y: 0, ancho: total, alto: 0, grosor: 0.5, color: "#9aa4b2", trazo: "continuo" }];
    const primera = conTotal[0]!.i;
    if (primera > 0) els.push({ tipo: "texto", id: `tot${sufijo}_et`, x: desde, y: 0.5, ancho: xs[primera]! - desde, alto: 6, texto: etiqueta, estilo: "total", estiloPropio: { vertical: "centro", relleno: 1 } });
    for (const { c, i } of conTotal) {
      const e: Elemento = { tipo: "texto", id: `tot${sufijo}_c${i}`, x: xs[i]!, y: 0.5, ancho: anchos[i]!, alto: 6, valor: `var.t${i}${sufijo}`, estilo: "total", estiloPropio: { alineacion: alineacionDe(c), vertical: "centro", relleno: 1 } };
      if (c.formato) e.formato = c.formato;
      else if (c.total === "cuenta") e.formato = { tipo: "numero", decimales: 0 };
      els.push(e);
    }
    return els;
  };
  return { total, cabecera, detalle, totales, conTotal };
}

export const ESTILOS_TABLA = { celda: { tamano: 8.5 }, titulosColumna: { tamano: 8.5, negrita: true }, total: { tamano: 8.5, negrita: true }, grupo: { tamano: 9.5, negrita: true } } as const;

export function expandirTabla(informe: Informe): Informe {
  const t = informe.tabla;
  const r: Informe = structuredClone(informe);
  // Las listas de dentro de las bandas usan los mismos estilos de tabla.
  r.estilos = { ...ESTILOS_TABLA, ...r.estilos };
  if (!t) return r;
  const pz = piezasTabla(t, anchoUtil(informe));
  const b = r.bandas;
  b.cabeceraColumnas ??= pz.cabecera;
  if (!b.detalle?.length) b.detalle = [pz.detalle];

  const variable = (c: ColumnaTabla, reinicio: string) => ({ calculo: c.total!, ...(c.total === "cuenta" ? {} : { de: c.valor }), reinicio, corrido: false });
  for (const g of r.grupos) {
    const etiqueta = g.nombre ?? g.id;
    g.cabecera ??= {
      alto: 7,
      mantenerJunto: true,
      elementos: [{ tipo: "texto", id: `grupo_${g.id}_t`, x: 0, y: 0.5, ancho: pz.total, alto: 6, valor: `'${etiqueta.replace(/['"]/g, "")}: ' + grupo.${g.id}.valor`, estilo: "grupo", estiloPropio: { vertical: "centro", relleno: 1 } }],
    };
    if (pz.conTotal.length && !g.pie) {
      for (const { c, i } of pz.conTotal) r.variables[`t${i}_${g.id}`] = variable(c, `grupo:${g.id}`);
      g.pie = { alto: 8, elementos: pz.totales(`_${g.id}`, `Total ${etiqueta}`) };
    }
  }
  if (pz.conTotal.length && !b.resumen) {
    for (const { c, i } of pz.conTotal) r.variables[`t${i}`] = variable(c, "informe");
    b.resumen = { alto: 9, elementos: pz.totales("", "Total") };
  }
  delete r.tabla;
  return r;
}

/** Bandas en orden de pintado (para recorrer todos los elementos). `conFila`: la banda tiene una fila en curso. */
export function bandasDe(informe: Informe): { donde: string; banda: BandaInforme; conFila: boolean }[] {
  const out: { donde: string; banda: BandaInforme; conFila: boolean }[] = [];
  const b = informe.bandas;
  const una = (donde: string, x: BandaInforme | undefined, conFila: boolean) => x && out.push({ donde, banda: x, conFila });
  una("bandas › titulo", b.titulo, false);
  una("bandas › cabeceraPagina", b.cabeceraPagina, false);
  una("bandas › cabeceraColumnas", b.cabeceraColumnas, false);
  informe.grupos.forEach((g, i) => una(`grupos › ${i} › cabecera`, g.cabecera, true));
  (b.detalle ?? []).forEach((x, i) => una(`bandas › detalle › ${i}`, x, true));
  [...informe.grupos].reverse().forEach((g) => una(`grupos › ${informe.grupos.indexOf(g)} › pie`, g.pie, true));
  una("bandas › resumen", b.resumen, false);
  una("bandas › piePagina", b.piePagina, false);
  una("bandas › sinDatos", b.sinDatos, false);
  return out;
}

/** Las listas de otra fuente que hay dentro de las bandas, con dónde están y si tienen fila padre. */
export function listasDe(informe: Informe): { donde: string; lista: SubLista; conFila: boolean }[] {
  return bandasDe(informe).flatMap((x) => (x.banda.listas ?? []).map((lista, i) => ({ donde: `${x.donde} › listas › ${i}`, lista, conFila: x.conFila })));
}
