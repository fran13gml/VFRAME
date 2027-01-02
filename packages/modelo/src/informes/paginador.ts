/**
 * Paginador (INFORMES-DISENO.md §2.2 y §5.3): documento lógico → páginas con cada elemento en su sitio (mm).
 *
 * Mide los textos que crecen (con `medirTexto`, que pone quien pinta: el DOM en el navegador y en el impresor, una
 * estimación en las pruebas), hace crecer la banda y baja lo que hay debajo; reparte en páginas respetando «saltar
 * antes/después» y «mantener junto»; repite la cabecera de columnas y las cabeceras de grupo marcadas; y al final
 * calcula «Página X de Y» y las variables por página (total de la página y suma y sigue).
 * Una banda no se parte: si no cabe en una página vacía, se pone igual (y se avisa).
 */
import type { ValorFormula } from "../formulas/index.js";
import { LIMITE_PAGINAS, type EstiloInforme } from "./esquema.js";
import { formatearValor } from "./formato.js";
import { acumular, type DocumentoLogico, type ElementoResuelto, type InstanciaBanda, type MarcaAguaResuelta } from "./motor.js";

/** Alto en mm que ocupa un texto con ese ancho y ese estilo (relleno incluido). */
export type MedirTexto = (texto: string, anchoMm: number, estilo: EstiloInforme) => number;

export type ElementoColocado = Exclude<ElementoResuelto, { tipo: "marcador" }>;

export interface PaginaColocada {
  numero: number;
  elementos: ElementoColocado[];
  marcaAgua?: MarcaAguaResuelta;
}

export interface ResultadoPaginar {
  paginas: PaginaColocada[];
  avisos: string[];
}

const EPS = 0.01;

/** Estimación sin DOM (pruebas y servidor): ancho medio de letra ≈ 0,5 × tamaño; alto de línea 1,2 × tamaño. */
export const medirEstimado: MedirTexto = (texto, ancho, estilo) => {
  const pt = estilo.tamano ?? 9;
  const mmPorPt = 25.4 / 72;
  const relleno = (estilo.relleno ?? 0) * 2;
  const porLinea = Math.max(1, Math.floor((ancho - relleno) / (pt * 0.5 * mmPorPt)));
  const lineas = texto.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / porLinea)), 0);
  return lineas * pt * 1.2 * mmPorPt + relleno;
};

/** La banda con sus textos crecidos: alto final y elementos con su y/alto (relativos a la banda). */
export function maquetarBanda(b: InstanciaBanda, medir: MedirTexto): { alto: number; elementos: ElementoResuelto[] } {
  if (!b.crecer) return { alto: b.alto, elementos: b.elementos };
  const crecen = b.elementos.map((e) => (e.tipo === "texto" && e.crecer ? Math.max(0, medir(e.texto, e.ancho, e.estilo) - e.alto) : 0));
  const solapan = (a: ElementoResuelto, c: ElementoResuelto) => a.x < c.x + c.ancho - EPS && c.x < a.x + a.ancho - EPS;
  const bajada = b.elementos.map((e) => {
    let d = 0;
    b.elementos.forEach((g, k) => {
      if (crecen[k]! > 0 && g !== e && g.y + g.alto <= e.y + EPS && solapan(g, e)) d = Math.max(d, crecen[k]!);
    });
    return d;
  });
  const movidos = b.elementos.map((e, k) => ({ ...e, y: e.y + bajada[k]!, alto: e.alto + crecen[k]! }));
  const alto = Math.max(b.alto, ...movidos.map((e) => e.y + e.alto));
  // Lo que ocupaba toda la banda (fondos, cebra, rayas verticales) la sigue ocupando.
  const elementos = movidos.map((e, k) => (b.elementos[k]!.y <= EPS && Math.abs(b.elementos[k]!.alto - b.alto) <= EPS && e.tipo !== "texto" ? { ...e, alto } : e));
  return { alto, elementos };
}

export function paginar(doc: DocumentoLogico, medir: MedirTexto): ResultadoPaginar {
  const avisos: string[] = [];
  const [mArriba, , mAbajo, mIzq] = doc.pagina.margenes;
  const cache = new Map<InstanciaBanda, { alto: number; elementos: ElementoResuelto[] }>();
  const maq = (b: InstanciaBanda) => {
    let r = cache.get(b);
    if (!r) cache.set(b, (r = maquetarBanda(b, medir)));
    return r;
  };
  const alturaFija = (b: InstanciaBanda | null) => (b ? maq(b).alto : 0);
  const arriba = mArriba + alturaFija(doc.cabeceraPagina);
  const abajo = doc.pagina.alto - mAbajo - alturaFija(doc.piePagina);
  const disponible = abajo - arriba;

  interface Hoja {
    elementos: ElementoResuelto[];
    y: number;
    vacia: boolean;
    aportes: Record<string, ValorFormula>[];
  }
  const hojas: Hoja[] = [];
  const colocar = (h: Hoja, b: InstanciaBanda) => {
    const m = maq(b);
    if (b.fondo) h.elementos.push({ tipo: "rectangulo", id: "_fondo", x: mIzq, y: h.y, ancho: doc.pagina.ancho - mIzq - doc.pagina.margenes[1], alto: m.alto, estilo: {}, grosor: 0, color: b.fondo, relleno: b.fondo, radio: 0 });
    for (const e of m.elementos) h.elementos.push({ ...e, x: e.x + mIzq, y: e.y + h.y });
    h.y += m.alto;
  };
  const nueva = (siguiente: InstanciaBanda | null): Hoja => {
    const h: Hoja = { elementos: [], y: arriba, vacia: true, aportes: [] };
    hojas.push(h);
    if (doc.cabeceraColumnas) colocar(h, doc.cabeceraColumnas);
    // Cabeceras de grupo abiertas que se repiten (la banda que empieza la página no es una de ellas).
    for (const k of siguiente?.abiertos ?? []) {
      const c = doc.instancias[k]!;
      if (c !== siguiente && c.repetible) colocar(h, c);
    }
    return h;
  };

  if (doc.etiquetas) {
    // Hoja de etiquetas: cada detalle va a su celda; lo demás no se pinta (el validador lo avisa).
    const e = doc.etiquetas;
    const filasHoja = e.filas ?? Math.max(1, Math.floor((disponible + e.separacionV + EPS) / (e.alto + e.separacionV)));
    const porHoja = e.columnas * filasHoja;
    if (arriba + filasHoja * e.alto + (filasHoja - 1) * e.separacionV > abajo + EPS) avisos.push(`Las ${filasHoja} filas de etiquetas de ${e.alto} mm no caben en el alto útil de la página (${disponible.toFixed(1)} mm)`);
    let k = Math.min(Math.max(0, e.empezarEn - 1), porHoja - 1);
    let h: Hoja | null = null;
    for (const b of doc.instancias) {
      if (b.clase !== "detalle") continue;
      if (k >= porHoja) {
        k = 0;
        h = null;
      }
      if (!h) {
        h = { elementos: [], y: arriba, vacia: false, aportes: [] };
        hojas.push(h);
        if (hojas.length > LIMITE_PAGINAS) {
          avisos.push(`El informe pasa de ${LIMITE_PAGINAS} páginas: se corta ahí`);
          hojas.pop();
          break;
        }
      }
      const col = e.orden === "filas" ? k % e.columnas : Math.floor(k / filasHoja);
      const fila = e.orden === "filas" ? Math.floor(k / e.columnas) : k % filasHoja;
      const x0 = mIzq + col * (e.ancho + e.separacionH);
      const y0 = arriba + fila * (e.alto + e.separacionV);
      if (b.fondo) h.elementos.push({ tipo: "rectangulo", id: "_fondo", x: x0, y: y0, ancho: e.ancho, alto: e.alto, estilo: {}, grosor: 0, color: b.fondo, relleno: b.fondo, radio: 0 });
      for (const el of b.elementos) h.elementos.push({ ...el, x: el.x + x0, y: el.y + y0 });
      if (b.aportes) h.aportes.push(b.aportes);
      k++;
    }
  } else {
    let hoja: Hoja | null = null;
    let saltar = false;
    for (let i = 0; i < doc.instancias.length; i++) {
      const b = doc.instancias[i]!;
      if (!hoja) hoja = nueva(b);
      const m = maq(b);
      const sig = doc.instancias[i + 1];
      const junto = b.mantenerJunto && sig ? maq(sig).alto : 0;
      if (!hoja.vacia && (saltar || b.saltoAntes || hoja.y + m.alto + junto > abajo + EPS)) hoja = nueva(b);
      if (hojas.length > LIMITE_PAGINAS) {
        avisos.push(`El informe pasa de ${LIMITE_PAGINAS} páginas: se corta ahí`);
        hojas.pop();
        break;
      }
      saltar = false;
      if (m.alto > disponible + EPS) avisos.push(`Una banda (${b.clase}) mide ${m.alto.toFixed(1)} mm y en la página caben ${disponible.toFixed(1)} mm: se corta`);
      colocar(hoja, b);
      hoja.vacia = false;
      if (b.aportes) hoja.aportes.push(b.aportes);
      if (b.saltoDespues) saltar = true;
    }
  }
  if (!hojas.length) nueva(null);

  // Variables por página: la de cada página y, para el «suma y sigue», lo acumulado hasta ella (y hasta la anterior).
  const total = hojas.length;
  const valores = hojas.map((h, p) => {
    const de = (id: string, hs: Hoja[]) => hs.flatMap((x) => x.aportes.map((a) => a[id] ?? null));
    const pie: Record<string, ValorFormula> = {};
    const cab: Record<string, ValorFormula> = {};
    for (const [id, v] of Object.entries(doc.variablesPagina)) {
      if (v.corrido) {
        pie[id] = acumular(v.calculo, de(id, hojas.slice(0, p + 1)));
        cab[id] = acumular(v.calculo, de(id, hojas.slice(0, p)));
      } else pie[id] = cab[id] = acumular(v.calculo, de(id, [h]));
    }
    return { pie, cab };
  });
  const resolver = (e: ElementoResuelto, p: number, vals: Record<string, ValorFormula>): ElementoColocado => {
    if (e.tipo !== "marcador") return e;
    const { marcador, ...resto } = e;
    const texto = marcador.clase === "pagina" ? marcador.plantilla.replace(/\{pagina\}/g, String(p + 1)).replace(/\{paginas\}/g, String(total)) : formatearValor(vals[marcador.variable] ?? null, marcador.formato);
    return { ...resto, tipo: "texto", texto, crecer: false };
  };

  const paginas = hojas.map((h, p): PaginaColocada => {
    const elementos: ElementoResuelto[] = [];
    const fija = (b: InstanciaBanda | null, y: number, vals: Record<string, ValorFormula>) => {
      if (!b) return;
      const m = maq(b);
      if (b.fondo) elementos.push({ tipo: "rectangulo", id: "_fondo", x: mIzq, y, ancho: doc.pagina.ancho - mIzq - doc.pagina.margenes[1], alto: m.alto, estilo: {}, grosor: 0, color: b.fondo, relleno: b.fondo, radio: 0 });
      for (const e of m.elementos) elementos.push(resolver({ ...e, x: e.x + mIzq, y: e.y + y }, p, vals));
    };
    fija(doc.cabeceraPagina, mArriba, valores[p]!.cab);
    elementos.push(...h.elementos);
    fija(doc.piePagina, abajo, valores[p]!.pie);
    return { numero: p + 1, elementos: elementos.map((e) => resolver(e, p, valores[p]!.pie)), ...(doc.marcaAgua ? { marcaAgua: doc.marcaAgua } : {}) };
  });
  return { paginas, avisos };
}
