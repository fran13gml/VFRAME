/**
 * La tabla (atajo) se despliega en bandas normales antes de pintar: cabecera de columnas, detalle (con cebra),
 * totales en el pie de cada grupo y en el resumen, y una cabecera para los grupos que no la tienen.
 * Lo que el desarrollador ya haya puesto en esas bandas manda: solo se crea lo que falta.
 */
import { medidasPagina, type BandaInforme, type ColumnaTabla, type ElementoInforme, type Informe } from "./esquema.js";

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

export function expandirTabla(informe: Informe): Informe {
  const t = informe.tabla;
  if (!t) return informe;
  const { ancho } = medidasPagina(informe.pagina);
  const util = ancho - informe.pagina.margenes[1] - informe.pagina.margenes[3];
  const anchos = anchosColumnas(t.columnas, util);
  const xs = anchos.map((_, i) => anchos.slice(0, i).reduce((s, a) => s + a, 0));
  const total = Math.min(util, xs.at(-1)! + anchos.at(-1)!);
  const r: Informe = structuredClone(informe);
  const b = r.bandas;

  if (!b.cabeceraColumnas) {
    b.cabeceraColumnas = {
      alto: 7,
      elementos: [
        { tipo: "rectangulo", id: "tabla_fondo", x: 0, y: 0, ancho: total, alto: 7, grosor: 0, relleno: "#eef1f5", radio: 0 },
        ...t.columnas.map((c, i): Elemento => ({ tipo: "texto", id: `tabla_t${i}`, x: xs[i]!, y: 0, ancho: anchos[i]!, alto: 7, texto: c.titulo, estilo: "titulosColumna", estiloPropio: { alineacion: alineacionDe(c), vertical: "centro", relleno: 1 } })),
        { tipo: "linea", id: "tabla_raya", x: 0, y: 7, ancho: total, alto: 0, grosor: 0.5, color: "#9aa4b2", trazo: "continuo" },
      ],
    };
  }
  if (!b.detalle?.length) {
    const elementos: Elemento[] = [];
    if (t.cebra) elementos.push({ tipo: "rectangulo", id: "tabla_cebra", x: 0, y: 0, ancho: total, alto: t.alto, grosor: 0, relleno: "#f6f7f9", radio: 0, visibleSi: "(linea % 2) = 0" });
    t.columnas.forEach((c, i) => {
      const e: Elemento = { tipo: "texto", id: `tabla_c${i}`, x: xs[i]!, y: 0, ancho: anchos[i]!, alto: t.alto, valor: c.valor, estilo: "celda", estiloPropio: { alineacion: alineacionDe(c), vertical: "centro", relleno: 1 } };
      if (c.formato) e.formato = c.formato;
      if (c.crecer) e.crecer = true;
      elementos.push(e);
    });
    b.detalle = [{ alto: t.alto, crecer: t.columnas.some((c) => c.crecer), elementos }];
  }

  // Totales: una variable por columna y ámbito.
  const conTotal = t.columnas.map((c, i) => ({ c, i })).filter((x) => x.c.total);
  const filaTotales = (sufijo: string, etiqueta: string): Elemento[] => {
    const els: Elemento[] = [{ tipo: "linea", id: `tot${sufijo}_raya`, x: 0, y: 0, ancho: total, alto: 0, grosor: 0.5, color: "#9aa4b2", trazo: "continuo" }];
    const primera = conTotal[0]?.i ?? 0;
    if (primera > 0) els.push({ tipo: "texto", id: `tot${sufijo}_et`, x: 0, y: 0.5, ancho: xs[primera]!, alto: 6, texto: etiqueta, estilo: "total", estiloPropio: { vertical: "centro", relleno: 1 } });
    for (const { c, i } of conTotal) {
      const v = `t${i}${sufijo}`;
      const e: Elemento = { tipo: "texto", id: `tot${sufijo}_c${i}`, x: xs[i]!, y: 0.5, ancho: anchos[i]!, alto: 6, valor: `var.${v}`, estilo: "total", estiloPropio: { alineacion: alineacionDe(c), vertical: "centro", relleno: 1 } };
      if (c.formato) e.formato = c.formato;
      else if (c.total === "cuenta") e.formato = { tipo: "numero", decimales: 0 };
      els.push(e);
    }
    return els;
  };
  const variable = (c: ColumnaTabla, reinicio: string) => ({ calculo: c.total!, ...(c.total === "cuenta" ? {} : { de: c.valor }), reinicio, corrido: false });

  for (const g of r.grupos) {
    const etiqueta = g.nombre ?? g.id;
    g.cabecera ??= {
      alto: 7,
      mantenerJunto: true,
      elementos: [{ tipo: "texto", id: `grupo_${g.id}_t`, x: 0, y: 0.5, ancho: total, alto: 6, valor: `'${etiqueta.replace(/['"]/g, "")}: ' + grupo.${g.id}.valor`, estilo: "grupo", estiloPropio: { vertical: "centro", relleno: 1 } }],
    };
    if (conTotal.length && !g.pie) {
      for (const { c, i } of conTotal) r.variables[`t${i}_${g.id}`] = variable(c, `grupo:${g.id}`);
      g.pie = { alto: 8, elementos: filaTotales(`_${g.id}`, `Total ${etiqueta}`) };
    }
  }
  if (conTotal.length && !b.resumen) {
    for (const { c, i } of conTotal) r.variables[`t${i}`] = variable(c, "informe");
    b.resumen = { alto: 9, elementos: filaTotales("", "Total") };
  }
  r.estilos = { celda: { tamano: 8.5 }, titulosColumna: { tamano: 8.5, negrita: true }, total: { tamano: 8.5, negrita: true }, grupo: { tamano: 9.5, negrita: true }, ...r.estilos };
  delete r.tabla;
  return r;
}

/** Bandas vacías en orden de pintado (para recorrer todos los elementos). */
export function bandasDe(informe: Informe): { donde: string; banda: BandaInforme }[] {
  const out: { donde: string; banda: BandaInforme }[] = [];
  const b = informe.bandas;
  const una = (donde: string, x: BandaInforme | undefined) => x && out.push({ donde, banda: x });
  una("bandas › titulo", b.titulo);
  una("bandas › cabeceraPagina", b.cabeceraPagina);
  una("bandas › cabeceraColumnas", b.cabeceraColumnas);
  informe.grupos.forEach((g, i) => una(`grupos › ${i} › cabecera`, g.cabecera));
  (b.detalle ?? []).forEach((x, i) => una(`bandas › detalle › ${i}`, x));
  [...informe.grupos].reverse().forEach((g) => una(`grupos › ${informe.grupos.indexOf(g)} › pie`, g.pie));
  una("bandas › resumen", b.resumen);
  una("bandas › piePagina", b.piePagina);
  una("bandas › sinDatos", b.sinDatos);
  return out;
}
