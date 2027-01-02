/**
 * Motor de informes, fase pura (INFORMES-DISENO.md §5.2): datos ya leídos → DOCUMENTO LÓGICO.
 *
 * Ordena y agrupa, calcula las variables (las finales antes de maquetar, así un total puede ir en una cabecera; las
 * corridas fila a fila) e instancia cada banda con sus textos ya formateados. Lo que depende de la página (número
 * de página, totales por página, suma y sigue) queda como MARCADOR para el paginador.
 * Sin red ni DOM: se prueba sin navegador y da lo mismo en el servidor, el navegador y el impresor.
 */
import { comparar, aNumero, esVerdadero, type ValorFormula, evaluarFormula, comoValor } from "../formulas/index.js";
import { formula as compilar } from "../valores.js";
import { anchoUtil, expandirTabla, piezasTabla } from "./expandir.js";
import type { FormatoGenerar } from "../codigos/formatos.js";
import { medidasPagina, type BandaInforme, type ColumnaTabla, type ElementoGrafico, type ElementoInforme, type TablaCruzada, type EstiloInforme, type FormatoInforme, type Informe, type VariableInforme } from "./esquema.js";
import { formatearValor } from "./formato.js";

type Registro = Record<string, unknown>;

export interface DatosInforme {
  /** Por fuente: las filas (lista, búsqueda, proceso que da una lista) o el registro (registro, proceso que da un objeto). */
  [fuente: string]: { filas?: Registro[]; registro?: Registro | null; recortado?: boolean; error?: string };
}

export interface EntornoInforme {
  parametros?: Record<string, unknown>;
  sesion?: Record<string, unknown>;
  usuario?: { rol: string; id?: string; nombre?: string };
  zonaHoraria?: string;
  ahora?: () => Date;
  /** Imagen del logo de la app (URL o data:). */
  logo?: string | null;
  /**
   * Subinformes: el informe y sus datos para esos parámetros. `undefined`: aún no leídos (se apuntan en
   * `pendientes` y quien llama los lee y vuelve a construir); `null`: no existe o el rol no puede.
   */
  subinformes?: (informe: string, parametros: Record<string, unknown>) => { informe: Informe; datos: DatosInforme } | null | undefined;
  /** Nivel de subinforme (0 el principal) y los informes de la cadena (para no entrar en bucle). */
  profundidad?: number;
  cadena?: string[];
}

/** Lo que un subinforme pide leer: su informe y sus parámetros ya calculados. */
export interface PeticionSubinforme {
  informe: string;
  parametros: Record<string, unknown>;
}

/** Niveles de subinforme como mucho (un informe dentro de otro dentro del principal). */
export const MAXIMO_NIVELES_SUBINFORME = 2;

/** Lo que hace falta para dibujar un gráfico (puro: categorías y valores ya calculados y formateados). */
export interface EspecGrafico {
  grafico: ElementoGrafico["grafico"];
  titulo: string | null;
  leyenda: boolean;
  etiquetas: boolean;
  categorias: string[];
  series: { nombre: string; color: string | null; valores: (number | null)[]; textos: string[] }[];
  /** Tamaño en mm (el pintor lo pasa a píxeles). */
  ancho: number;
  alto: number;
}

export type Marcador = { clase: "pagina"; plantilla: string } | { clase: "variable"; variable: string; formato?: FormatoInforme };

interface BaseResuelto {
  id: string;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  estilo: EstiloInforme;
}
export type ElementoResuelto = BaseResuelto &
  (
    | { tipo: "texto"; texto: string; crecer: boolean; /** Número sin formatear (para el Excel). */ crudo?: number }
    | { tipo: "marcador"; marcador: Marcador }
    | { tipo: "linea"; grosor: number; color: string; trazo: "continuo" | "discontinuo" | "punteado" }
    | { tipo: "rectangulo"; grosor: number; color: string; relleno: string | null; radio: number }
    | { tipo: "imagen"; src: string | null; ajuste: "encajar" | "rellenar" | "estirar"; /** Campo objeto: la URL que dio Velneo; el servidor la cambia por `src` (completarDocumento). */ objeto?: string }
    | { tipo: "codigo"; formato: FormatoGenerar; texto: string; textoLegible: boolean; /** SVG ya dibujado (completarDocumento); sin él, un recuadro con el texto. */ src: string | null }
    | { tipo: "grafico"; espec: EspecGrafico; /** SVG ya dibujado (completarDocumento); sin él, un recuadro. */ src: string | null }
  );

/** La rejilla de etiquetas ya resuelta (con la etiqueta por la que se empieza). */
export interface EtiquetasResueltas {
  columnas: number;
  filas: number | null;
  ancho: number;
  alto: number;
  separacionH: number;
  separacionV: number;
  empezarEn: number;
  orden: "filas" | "columnas";
}
export interface MarcaAguaResuelta {
  texto: string;
  tamano: number;
  color: string;
  opacidad: number;
  angulo: number;
}

export type ClaseBanda = "titulo" | "cabeceraGrupo" | "detalle" | "pieGrupo" | "resumen" | "sinDatos" | "tituloLista" | "cabeceraLista" | "detalleLista" | "pieLista" | "subinforme";

export interface InstanciaBanda {
  clase: ClaseBanda;
  /** Grupo (cabecera y pie). */
  grupo?: string;
  alto: number;
  crecer: boolean;
  mantenerJunto: boolean;
  saltoAntes: boolean;
  saltoDespues: boolean;
  fondo: string | null;
  elementos: ElementoResuelto[];
  /** Detalle: lo que suma a cada variable por página. */
  aportes?: Record<string, ValorFormula>;
  /** Cabeceras de grupo abiertas que se repiten si esta banda empieza página (índices en `instancias`). */
  abiertos?: number[];
  /** Cabecera de grupo que se repite al empezar página a mitad del grupo. */
  repetible?: boolean;
}

export interface DocumentoLogico {
  pagina: { ancho: number; alto: number; margenes: [number, number, number, number] };
  cabeceraPagina: InstanciaBanda | null;
  piePagina: InstanciaBanda | null;
  cabeceraColumnas: InstanciaBanda | null;
  instancias: InstanciaBanda[];
  /** Variables que calcula el paginador. */
  variablesPagina: Record<string, { calculo: Extract<VariableInforme, { calculo: string }>["calculo"]; corrido: boolean }>;
  filas: number;
  avisos: string[];
  /** Hoja de etiquetas: el paginador pone cada detalle en una celda. */
  etiquetas?: EtiquetasResueltas | null;
  marcaAgua?: MarcaAguaResuelta | null;
  /** Subinformes sin datos todavía (ver EntornoInforme.subinformes). */
  pendientes?: PeticionSubinforme[];
}

/** Tope de etiquetas de una fila (copias). */
export const MAXIMO_COPIAS = 1000;

const ESTILO_BASE: EstiloInforme = { fuente: "cuerpo", tamano: 9, color: "#1f2937" };

type Calculo = Extract<VariableInforme, { calculo: string }>;
const esCalculo = (v: VariableInforme): v is Calculo => "calculo" in v;
const vacio = (v: unknown) => v === undefined || v === null || v === "";

/** Acumula una lista de valores (los vacíos no cuentan, salvo en «cuenta» sin `de`, que ya llegan como 1). */
export function acumular(calculo: Calculo["calculo"], valores: readonly ValorFormula[]): ValorFormula {
  const llenos = valores.filter((v) => !vacio(v));
  switch (calculo) {
    case "suma":
      return llenos.reduce<number>((s, v) => s + aNumero(v), 0);
    case "media":
      return llenos.length ? llenos.reduce<number>((s, v) => s + aNumero(v), 0) / llenos.length : null;
    case "cuenta":
      return llenos.length;
    case "minimo":
      return llenos.length ? llenos.reduce((a, b) => (comparar(b, a) < 0 ? b : a)) : null;
    case "maximo":
      return llenos.length ? llenos.reduce((a, b) => (comparar(b, a) > 0 ? b : a)) : null;
    case "distintos":
      return new Set(llenos.map((v) => JSON.stringify(v))).size;
  }
}

/** Variable que solo es `var.X` (un total por página se pinta como marcador, no como fórmula). */
function soloVariable(texto: string): string | null {
  const m = /^\s*var\.([a-z][a-zA-Z0-9_]*)\s*$/.exec(texto);
  return m ? m[1]! : null;
}

export function construirDocumento(entrada: Informe, datos: DatosInforme, entorno: EntornoInforme = {}): DocumentoLogico {
  const informe = expandirTabla(entrada);
  const avisos: string[] = [];
  const avisados = new Set<string>();
  const avisar = (clave: string, texto: string) => {
    if (avisados.has(clave)) return;
    avisados.add(clave);
    avisos.push(texto);
  };

  // --- contexto de las fórmulas
  const datosCtx: Record<string, unknown> = {};
  for (const [id, d] of Object.entries(datos)) {
    if (d.error) avisar(`datos:${id}`, `No se pudieron leer los datos de «${id}»: ${d.error}`);
    if (d.recortado) avisar(`recorte:${id}`, `«${id}» tiene más filas de las que se leen (${informe.limiteFilas}): el informe sale incompleto`);
    datosCtx[id] = d.registro ? { ...d.registro } : d.filas ? { total: d.filas.length } : null;
  }
  const ev = (texto: string, fila: Registro | undefined, vars: Record<string, unknown>, grupo: Record<string, unknown>, linea: number | null, padre?: Registro): ValorFormula => {
    const f = compilar(texto);
    if (!f.ok) {
      avisar(`f:${texto}`, `Fórmula con error: ${texto} (${f.error.message})`);
      return null;
    }
    try {
      return evaluarFormula(f, {
        registro: fila,
        sesion: entorno.sesion,
        contexto: { param: entorno.parametros ?? {}, var: vars, datos: datosCtx, grupo, usuario: entorno.usuario, linea, padre: padre ?? null },
        zonaHoraria: entorno.zonaHoraria,
        ahora: entorno.ahora,
      });
    } catch (e) {
      avisar(`e:${texto}`, `No se pudo calcular ${texto}: ${(e as Error).message}`);
      return null;
    }
  };

  // --- filas, variables por fila y claves de grupo
  const fuente = informe.recorre ? datos[informe.recorre] : undefined;
  const originales = (fuente?.filas ?? []).map((f) => f);
  const variables = Object.entries(informe.variables);
  const porFila = variables.filter((e): e is [string, { formula: string }] => !esCalculo(e[1]));
  const calculos = variables.filter((e): e is [string, Calculo] => esCalculo(e[1]));
  const deFila = originales.map((fila, i) => {
    const v: Record<string, ValorFormula> = {};
    for (const [id, x] of porFila) v[id] = ev(x.formula, fila, v, {}, i + 1);
    return v;
  });
  const grupos = informe.grupos;
  const claves = originales.map((fila, i) => grupos.map((g) => ev(g.por, fila, deFila[i]!, {}, i + 1)));
  let orden = originales.map((_, i) => i);
  if (informe.ordenarPorGrupos && grupos.length)
    orden = orden.sort((a, b) => {
      for (let n = 0; n < grupos.length; n++) {
        const c = comparar(claves[a]![n] ?? null, claves[b]![n] ?? null);
        if (c) return c;
      }
      return a - b;
    });
  const filas = orden.map((i) => originales[i]!);
  const vf = orden.map((i) => deFila[i]!);
  const cl = orden.map((i) => claves[i]!);
  const n = filas.length;

  // --- instancias de grupo por nivel: [inicio, fin)
  const instanciasGrupo: { inicio: number; fin: number; valor: ValorFormula; numero: number }[][] = grupos.map(() => []);
  const enInstancia: number[][] = grupos.map(() => new Array<number>(n));
  for (let i = 0; i < n; i++) {
    for (let g = 0; g < grupos.length; g++) {
      const lista = instanciasGrupo[g]!;
      const cambia = i === 0 || grupos.slice(0, g + 1).some((_, k) => comparar(cl[i]![k] ?? null, cl[i - 1]![k] ?? null) !== 0);
      if (cambia) lista.push({ inicio: i, fin: i + 1, valor: cl[i]![g] ?? null, numero: lista.length + 1 });
      else lista.at(-1)!.fin = i + 1;
      enInstancia[g]![i] = lista.length - 1;
    }
  }
  const nivel = (reinicio: string) => (reinicio.startsWith("grupo:") ? grupos.findIndex((g) => g.id === reinicio.slice(6)) : -1);

  // --- variables acumuladas: el valor de cada fila para `de`, el final de cada ámbito y el corrido por fila
  const aporte = (c: Calculo, i: number): ValorFormula => (c.de ? ev(c.de, filas[i], vf[i]!, {}, i + 1) : 1);
  const finales = new Map<string, ValorFormula[]>();
  const corridos = new Map<string, ValorFormula[]>();
  const variablesPagina: DocumentoLogico["variablesPagina"] = {};
  const aportesPagina: Record<string, ValorFormula>[] = filas.map(() => ({}));
  for (const [id, c] of calculos) {
    const valores = filas.map((_, i) => aporte(c, i));
    if (c.reinicio === "pagina") {
      variablesPagina[id] = { calculo: c.calculo, corrido: c.corrido };
      valores.forEach((v, i) => (aportesPagina[i]![id] = v));
      continue;
    }
    const g = nivel(c.reinicio);
    if (c.reinicio.startsWith("grupo:") && g < 0) {
      avisar(`r:${id}`, `La variable ${id} se reinicia con un grupo que no existe (${c.reinicio})`);
      continue;
    }
    const ambitos = g < 0 ? [{ inicio: 0, fin: n }] : instanciasGrupo[g]!;
    finales.set(id, ambitos.map((a) => acumular(c.calculo, valores.slice(a.inicio, a.fin))));
    if (c.corrido) {
      const r = new Array<ValorFormula>(n);
      for (const a of ambitos) for (let i = a.inicio; i < a.fin; i++) r[i] = acumular(c.calculo, valores.slice(a.inicio, i + 1));
      corridos.set(id, r);
    }
  }

  /**
   * Variables y grupos que ve una banda. `fila`: la de referencia (la propia en el detalle; la primera del grupo en su
   * cabecera, la última en su pie). `hasta`: grupos que se ven (todos en el detalle; hasta el suyo en cabecera y pie;
   * ninguno en título y resumen). `enFila`: detalle (los corridos dan el valor hasta la fila).
   */
  const contexto = (fila: number | null, hasta: number, enFila: boolean) => {
    const vars: Record<string, unknown> = fila !== null ? { ...vf[fila] } : {};
    for (const [id, c] of calculos) {
      if (c.reinicio === "pagina") continue;
      const g = nivel(c.reinicio);
      if (g >= 0 && (fila === null || g > hasta)) {
        vars[id] = null;
        continue;
      }
      const f = finales.get(id);
      if (!f) continue;
      if (enFila && c.corrido && fila !== null) vars[id] = corridos.get(id)![fila] ?? null;
      else vars[id] = g < 0 ? f[0] ?? null : fila !== null ? f[enInstancia[g]![fila]!] ?? null : null;
    }
    const grupo: Record<string, unknown> = {};
    if (fila !== null)
      for (let g = 0; g <= hasta && g < grupos.length; g++) {
        const inst = instanciasGrupo[g]![enInstancia[g]![fila]!]!;
        grupo[grupos[g]!.id] = { valor: inst.valor, cuenta: inst.fin - inst.inicio, numero: inst.numero };
      }
    return { vars, grupo };
  };

  // --- bandas
  type Ctx = { vars: Record<string, unknown>; grupo: Record<string, unknown> };
  const resolverEstilo = (e: ElementoInforme, fila: Registro | undefined, c: Ctx, linea: number | null, padre?: Registro): EstiloInforme => {
    let s: EstiloInforme = { ...ESTILO_BASE, ...(e.estilo ? informe.estilos[e.estilo] : {}), ...e.estiloPropio };
    for (const x of e.estiloSi ?? [])
      if (esVerdadero(ev(x.si, fila, c.vars, c.grupo, linea, padre))) {
        s = { ...s, ...x.estilo };
        break;
      }
    return s;
  };
  /** Pinta una banda con su contexto ya decidido (sin sus listas). */
  const pintar = (banda: BandaInforme, clase: ClaseBanda, registro: Registro | undefined, c: Ctx, linea: number | null, marcadores: boolean, padre?: Registro, ambito?: Registro[]): InstanciaBanda | null => {
    if (banda.visibleSi && !esVerdadero(ev(banda.visibleSi, registro, c.vars, c.grupo, linea, padre))) return null;
    const elementos: ElementoResuelto[] = [];
    for (const e of banda.elementos) {
      if (e.visibleSi && !esVerdadero(ev(e.visibleSi, registro, c.vars, c.grupo, linea, padre))) continue;
      const base = { id: e.id, x: e.x, y: e.y, ancho: e.ancho, alto: e.alto, estilo: resolverEstilo(e, registro, c, linea, padre) };
      switch (e.tipo) {
        case "texto": {
          const v = e.valor ? soloVariable(e.valor) : null;
          if (v && variablesPagina[v]) {
            if (!marcadores) avisar(`m:${v}`, `${v} es una variable por página: solo se puede poner en la cabecera o el pie de página`);
            else elementos.push({ ...base, tipo: "marcador", marcador: { clase: "variable", variable: v, ...(e.formato ? { formato: e.formato } : {}) } });
            continue;
          }
          const bruto = e.valor !== undefined ? comoValor(ev(e.valor, registro, c.vars, c.grupo, linea, padre)) : null;
          const texto = e.valor !== undefined ? formatearValor(bruto, e.formato) : (e.texto ?? "");
          const numerico = typeof bruto === "number" && Number.isFinite(bruto) && (!e.formato || ["numero", "moneda", "porcentaje"].includes(e.formato.tipo));
          elementos.push({ ...base, tipo: "texto", texto, crecer: !!e.crecer, ...(numerico ? { crudo: bruto } : {}) });
          break;
        }
        case "numeroPagina":
          elementos.push({ ...base, tipo: "marcador", marcador: { clase: "pagina", plantilla: e.plantilla } });
          break;
        case "linea":
          elementos.push({ ...base, tipo: "linea", grosor: e.grosor, color: e.color ?? "#1f2937", trazo: e.trazo });
          break;
        case "rectangulo":
          elementos.push({ ...base, tipo: "rectangulo", grosor: e.grosor, color: e.color ?? "#1f2937", relleno: e.relleno ?? null, radio: e.radio });
          break;
        case "imagen": {
          if (e.origen === "campo") {
            const v = e.valor ? comoValor(ev(e.valor, registro, c.vars, c.grupo, linea, padre)) : null;
            if (typeof v !== "string" || !v) break; // campo vacío: nada
            elementos.push({ ...base, tipo: "imagen", src: /^data:image\//.test(v) ? v : null, ajuste: e.ajuste, objeto: v });
          } else elementos.push({ ...base, tipo: "imagen", src: entorno.logo ?? null, ajuste: e.ajuste });
          break;
        }
        case "grafico": {
          const filasG = e.fuente ? (datos[e.fuente]?.filas ?? (datos[e.fuente]?.registro ? [datos[e.fuente]!.registro!] : [])) : (ambito ?? filas);
          elementos.push({ ...base, tipo: "grafico", espec: especGrafico(e, filasG, c, registro), src: null });
          break;
        }
        case "codigo": {
          const v = comoValor(ev(e.valor, registro, c.vars, c.grupo, linea, padre));
          if (vacio(v)) break;
          elementos.push({ ...base, tipo: "codigo", formato: e.formato, texto: typeof v === "string" ? v : String(v), textoLegible: e.textoLegible, src: null });
          break;
        }
      }
    }
    return {
      clase,
      alto: banda.alto,
      crecer: !!banda.crecer || elementos.some((x) => x.tipo === "texto" && x.crecer),
      mantenerJunto: !!banda.mantenerJunto,
      saltoAntes: !!banda.saltoAntes,
      saltoDespues: !!banda.saltoDespues,
      fondo: banda.fondo ?? null,
      elementos,
    };
  };
  /** Filas del ámbito de una banda (para gráficos y tablas cruzadas): las del grupo en su cabecera y pie; la suya en el detalle; todas en lo demás. */
  const ambitoDe = (fila: number | null, hasta: number, enFila: boolean): Registro[] => {
    if (fila === null || hasta < 0) return filas;
    if (enFila) return [filas[fila]!];
    const inst = instanciasGrupo[hasta]![enInstancia[hasta]![fila]!]!;
    return filas.slice(inst.inicio, inst.fin);
  };
  const instanciar = (banda: BandaInforme | undefined, clase: ClaseBanda, fila: number | null, hasta: number, enFila: boolean, marcadores: boolean): InstanciaBanda | null => {
    if (!banda) return null;
    const registro = fila !== null ? filas[fila] : filas[0];
    return pintar(banda, clase, registro, contexto(fila, hasta, enFila), enFila && fila !== null ? fila + 1 : null, marcadores, undefined, ambitoDe(fila, hasta, enFila));
  };

  /** Categorías y series de un gráfico, acumuladas sobre sus filas. */
  const especGrafico = (e: ElementoGrafico, filasG: Registro[], c: Ctx, padre: Registro | undefined): EspecGrafico => {
    const cats = new Map<string, { valor: ValorFormula; etiqueta: string; series: ValorFormula[][] }>();
    filasG.forEach((r, i) => {
      const cat = comoValor(ev(e.categoria, r, c.vars, c.grupo, i + 1, padre));
      const k = JSON.stringify(cat);
      let x = cats.get(k);
      if (!x) cats.set(k, (x = { valor: cat, etiqueta: vacio(cat) ? "(vacío)" : formatearValor(cat, undefined), series: e.series.map(() => []) }));
      e.series.forEach((s, j) => x!.series[j]!.push(s.valor ? ev(s.valor, r, c.vars, c.grupo, i + 1, padre) : 1));
    });
    let lista = [...cats.values()].map((x) => ({ ...x, totales: e.series.map((s, j) => acumular(s.calculo, x.series[j]!)) }));
    if (e.orden === "categoria") lista.sort((a, b) => comparar(a.valor, b.valor));
    else lista.sort((a, b) => (e.orden === "valorDesc" ? -1 : 1) * (aNumero(a.totales[0] ?? null) - aNumero(b.totales[0] ?? null)));
    if (e.maximo && lista.length > e.maximo) {
      const resto = lista.slice(e.maximo);
      const otros = { valor: null, etiqueta: "Otros", series: e.series.map((_, j) => resto.flatMap((x) => x.series[j]!)) };
      lista = [...lista.slice(0, e.maximo), { ...otros, totales: e.series.map((s, j) => acumular(s.calculo, otros.series[j]!)) }];
    }
    return {
      grafico: e.grafico,
      titulo: e.titulo ?? null,
      leyenda: e.leyenda,
      etiquetas: e.etiquetas,
      categorias: lista.map((x) => x.etiqueta),
      series: e.series.map((s, j) => {
        const valores = lista.map((x) => {
          const v = x.totales[j] ?? null;
          return v === null ? null : aNumero(v);
        });
        return { nombre: s.nombre, color: s.color ?? null, valores, textos: valores.map((v) => (v === null ? "" : formatearValor(v, e.formato ?? { tipo: "numero", decimales: s.calculo === "cuenta" ? 0 : 2 }))) };
      }),
      ancho: e.ancho,
      alto: e.alto,
    };
  };

  const b = informe.bandas;
  const ultimo = grupos.length - 1;
  const etq = informe.pagina.etiquetas;
  const instancias: InstanciaBanda[] = [];
  const poner = (x: InstanciaBanda | null) => {
    if (x) instancias.push(x);
    return x ? instancias.length - 1 : -1;
  };

  /**
   * Listas de otra fuente dentro de una banda, justo debajo de ella. `padre`: la fila de la banda (para el vínculo y
   * padre.CAMPO); sin fila, solo listas sin vínculo. Cabecera repetible si la lista sigue en otra página.
   */
  const util = anchoUtil(informe);
  const ponerListas = (banda: BandaInforme | undefined, padre: Registro | undefined, c: Ctx, abiertosBase: number[]) => {
    for (const sub of banda?.listas ?? []) {
      const d = datos[sub.fuente];
      if (!d || d.error) continue; // el aviso de la fuente ya está
      let propias = d.filas ?? (d.registro ? [d.registro] : []);
      if (sub.vinculo) {
        if (!padre) {
          avisar(`v:${sub.id}`, `La lista ${sub.id} está vinculada pero su banda no tiene fila en curso`);
          continue;
        }
        const v = comoValor(ev(sub.vinculo.valor, padre, c.vars, c.grupo, null));
        const campo = sub.vinculo.campo;
        propias = vacio(v) ? [] : propias.filter((r) => !vacio(r[campo]) && comparar(comoValor(r[campo]), v) === 0);
      }
      if (!propias.length && !sub.sinDatos) continue;
      const pz = piezasTabla(sub.tabla, Math.max(10, util - sub.sangria), `l_${sub.id}`, sub.sangria);
      const texto = (t: string, clase: ClaseBanda, estilo: EstiloInforme): InstanciaBanda => ({
        clase, alto: 6, crecer: false, mantenerJunto: true, saltoAntes: false, saltoDespues: false, fondo: null, abiertos: abiertosBase,
        elementos: [{ id: `l_${sub.id}_x`, tipo: "texto", texto: t, crecer: false, x: sub.sangria, y: 0, ancho: pz.total, alto: 6, estilo: { ...ESTILO_BASE, vertical: "centro", ...estilo } }],
      });
      if (sub.titulo) poner(texto(sub.titulo, "tituloLista", { negrita: true, tamano: 9 }));
      if (!propias.length) {
        poner(texto(sub.sinDatos!, "pieLista", { cursiva: true, color: "#5b6472" }));
        continue;
      }
      const cab = pintar(pz.cabecera, "cabeceraLista", padre, c, null, false, padre)!;
      cab.mantenerJunto = true;
      cab.repetible = true;
      cab.abiertos = abiertosBase;
      const k = poner(cab);
      propias.forEach((r, i) => {
        const x = pintar(pz.detalle, "detalleLista", r, { vars: {}, grupo: c.grupo }, i + 1, false, padre);
        if (x) poner({ ...x, abiertos: [...abiertosBase, k] });
      });
      if (pz.conTotal.length) {
        const vars: Record<string, unknown> = {};
        for (const { c: col, i } of pz.conTotal) vars[`t${i}`] = acumular(col.total!, col.total === "cuenta" && !col.valor ? propias.map(() => 1) : propias.map((r, j) => ev(col.valor, r, {}, c.grupo, j + 1, padre)));
        const pie = pintar({ alto: 7, elementos: pz.totales("", "Total") }, "pieLista", padre, { vars, grupo: c.grupo }, null, false, padre);
        if (pie) poner({ ...pie, abiertos: abiertosBase });
      }
      if (sub.separacion > 0) poner({ clase: "pieLista", alto: sub.separacion, crecer: false, mantenerJunto: false, saltoAntes: false, saltoDespues: false, fondo: null, elementos: [], abiertos: abiertosBase });
    }
  };
  /** Tabla cruzada debajo de una banda: el pivote de sus filas (las del ámbito o las de otra fuente). */
  const ponerCruzadas = (banda: BandaInforme, padre: Registro | undefined, c: Ctx, ambito: Registro[], abiertosBase: number[]) => {
    for (const cz of banda.cruzadas ?? []) {
      const d = cz.fuente ? datos[cz.fuente] : undefined;
      if (cz.fuente && (!d || d.error)) continue;
      const fuenteFilas = cz.fuente ? (d!.filas ?? []) : ambito;
      const pv = pivotar(cz, fuenteFilas, (t, r, i) => ev(t, r, c.vars, c.grupo, i, padre));
      if (pv.cortadas) avisar(`cz:${cz.id}`, `La tabla cruzada ${cz.id} tiene ${pv.cortadas + pv.columnas.length} columnas: se pintan las ${pv.columnas.length} primeras (maxColumnas)`);
      const disponible = Math.max(20, util - cz.sangria);
      const conTotal = cz.totalFilas ? 1 : 0;
      const ancho = cz.anchoColumna ?? Math.max(8, Math.min(30, (disponible - cz.anchoFilas) / Math.max(1, pv.columnas.length + conTotal)));
      if (cz.anchoFilas + ancho * (pv.columnas.length + conTotal) > disponible + 0.05) avisar(`czw:${cz.id}`, `La tabla cruzada ${cz.id} no cabe a lo ancho: baja anchoColumna o maxColumnas, o pon la página en horizontal`);
      const formato = cz.formato ?? { tipo: "numero" as const, decimales: cz.calculo === "cuenta" ? 0 : 2 };
      const columnas: ColumnaTabla[] = [
        { titulo: cz.tituloFilas, valor: "#F", ancho: cz.anchoFilas },
        ...pv.columnas.map((k, j) => ({ titulo: k.etiqueta, valor: `#C${j}`, ancho, formato, alineacion: "derecha" as const })),
        ...(conTotal ? [{ titulo: "Total", valor: "#T", ancho, formato, alineacion: "derecha" as const }] : []),
      ];
      const pz = piezasTabla({ columnas, alto: 6, cebra: true }, disponible, `x_${cz.id}`, cz.sangria);
      if (cz.titulo) poner({ clase: "tituloLista", alto: 6, crecer: false, mantenerJunto: true, saltoAntes: false, saltoDespues: false, fondo: null, abiertos: abiertosBase, elementos: [{ id: `x_${cz.id}_t`, tipo: "texto", texto: cz.titulo, crecer: false, x: cz.sangria, y: 0, ancho: pz.total, alto: 6, estilo: { ...ESTILO_BASE, vertical: "centro", negrita: true } }] });
      if (!pv.filas.length) continue;
      const cab = pintar(pz.cabecera, "cabeceraLista", padre, c, null, false, padre)!;
      cab.mantenerJunto = true;
      cab.repetible = true;
      cab.abiertos = abiertosBase;
      const k = poner(cab);
      const fila = (f: { etiqueta: string; celdas: ValorFormula[]; total: ValorFormula }): Registro => ({ F: f.etiqueta, T: f.total, ...Object.fromEntries(f.celdas.map((v, j) => [`C${j}`, v])) });
      pv.filas.forEach((f, i) => {
        const x = pintar(pz.detalle, "detalleLista", fila(f), { vars: {}, grupo: c.grupo }, i + 1, false, padre);
        if (x) poner({ ...x, abiertos: [...abiertosBase, k] });
      });
      if (cz.totalColumnas) {
        const x = pintar(pz.detalle, "pieLista", fila({ etiqueta: "Total", celdas: pv.totalesColumna, total: pv.total }), { vars: {}, grupo: c.grupo }, 1, false, padre);
        if (x) poner({ ...x, fondo: "#eef1f5", abiertos: abiertosBase, elementos: x.elementos.map((e) => (e.tipo === "texto" ? { ...e, estilo: { ...e.estilo, negrita: true } } : e)).filter((e) => e.tipo !== "rectangulo") });
      }
      if (cz.separacion > 0) poner({ clase: "pieLista", alto: cz.separacion, crecer: false, mantenerJunto: false, saltoAntes: false, saltoDespues: false, fondo: null, elementos: [], abiertos: abiertosBase });
    }
  };

  /** Subinformes debajo de una banda: sus bandas (no su página), con la sangría, como si fueran de aquí. */
  const pendientes: PeticionSubinforme[] = [];
  const ponerSubinformes = (banda: BandaInforme, padre: Registro | undefined, c: Ctx, abiertosBase: number[]) => {
    for (const si of banda.subinformes ?? []) {
      const parametros: Record<string, unknown> = {};
      for (const [k, f] of Object.entries(si.parametros)) parametros[k] = comoValor(ev(f, padre, c.vars, c.grupo, null));
      if (!entorno.subinformes) continue; // sin quien los lea (p. ej. una prueba): no se pintan
      const nivel = (entorno.profundidad ?? 0) + 1;
      if (nivel > MAXIMO_NIVELES_SUBINFORME) {
        avisar(`sn:${si.id}`, `El subinforme ${si.informe} pasa de ${MAXIMO_NIVELES_SUBINFORME} niveles: no se pinta`);
        continue;
      }
      if (entorno.cadena?.includes(si.informe)) {
        avisar(`sc:${si.id}`, `El subinforme ${si.informe} se contiene a sí mismo: no se pinta`);
        continue;
      }
      const r = entorno.subinformes(si.informe, parametros);
      if (r === undefined) {
        pendientes.push({ informe: si.informe, parametros });
        continue;
      }
      if (r === null) {
        avisar(`sx:${si.informe}`, `El subinforme ${si.informe} no existe o no se puede imprimir con este rol`);
        continue;
      }
      const sub = construirDocumento(r.informe, r.datos, { ...entorno, parametros, profundidad: nivel, cadena: [...(entorno.cadena ?? []), si.informe] });
      pendientes.push(...(sub.pendientes ?? []));
      for (const a of sub.avisos) avisar(`s:${si.informe}:${a}`, `Subinforme ${si.informe}: ${a}`);
      const mover = (x: InstanciaBanda): InstanciaBanda => ({ ...x, elementos: x.elementos.map((e) => ({ ...e, x: e.x + si.sangria })) });
      let cab = -1;
      if (sub.cabeceraColumnas) cab = poner({ ...mover(sub.cabeceraColumnas), clase: "cabeceraLista", repetible: true, mantenerJunto: true, abiertos: abiertosBase });
      const base = instancias.length;
      const propios = [...abiertosBase, ...(cab >= 0 ? [cab] : [])];
      for (const x of sub.instancias) {
        const { aportes: _aportes, ...resto } = mover(x);
        poner({ ...resto, abiertos: [...propios, ...(x.abiertos ?? []).map((k) => k + base)] });
      }
      if (si.separacion > 0) poner({ clase: "subinforme", alto: si.separacion, crecer: false, mantenerJunto: false, saltoAntes: false, saltoDespues: false, fondo: null, elementos: [], abiertos: abiertosBase });
    }
  };

  /** Pone, debajo de una banda ya puesta, sus listas, sus tablas cruzadas y sus subinformes. */
  const conListas = (banda: BandaInforme | undefined, x: InstanciaBanda | null, fila: number | null, hasta: number, enFila: boolean, abiertosBase: number[]) => {
    if (!banda || (!banda.listas?.length && !banda.cruzadas?.length && !banda.subinformes?.length) || (banda.visibleSi && !x)) return;
    const padre = fila !== null ? filas[fila] : undefined;
    const c = contexto(fila, hasta, enFila);
    if (banda.listas?.length) ponerListas(banda, padre, c, abiertosBase);
    if (banda.cruzadas?.length) ponerCruzadas(banda, padre, c, ambitoDe(fila, hasta, enFila), abiertosBase);
    if (banda.subinformes?.length) ponerSubinformes(banda, padre, c, abiertosBase);
  };

  const titulo = instanciar(b.titulo, "titulo", null, -1, false, false);
  poner(titulo);
  conListas(b.titulo, titulo, null, -1, false, []);
  if (!n) {
    if (informe.recorre) {
      const x = instanciar(b.sinDatos, "sinDatos", null, -1, false, false);
      poner(x);
      conListas(b.sinDatos, x, null, -1, false, []);
    }
  } else {
    const abiertos: number[] = new Array(grupos.length).fill(-1);
    for (let i = 0; i < n; i++) {
      // Cabeceras de los grupos que empiezan en esta fila, de fuera adentro.
      for (let g = 0; g < grupos.length; g++) {
        const inst = instanciasGrupo[g]![enInstancia[g]![i]!]!;
        if (inst.inicio !== i) continue;
        const gr = grupos[g]!;
        const x = instanciar(gr.cabecera, "cabeceraGrupo", i, g, false, false);
        const fuera = abiertos.slice(0, g).filter((k) => k >= 0);
        if (x) {
          x.grupo = gr.id;
          x.saltoAntes ||= gr.saltoPagina && i > 0;
          x.mantenerJunto ||= gr.mantenerJunto;
          x.repetible = gr.repetirCabecera;
          x.abiertos = fuera;
        }
        abiertos[g] = x && gr.repetirCabecera ? poner(x) : (poner(x), -1);
        for (let k = g + 1; k < grupos.length; k++) abiertos[k] = -1;
        conListas(gr.cabecera, x, i, g, false, abiertos.slice(0, g + 1).filter((k) => k >= 0));
      }
      let copias = 1;
      if (etq?.copias) {
        const cx = contexto(i, ultimo, true);
        const v = aNumero(comoValor(ev(etq.copias, filas[i], cx.vars, cx.grupo, i + 1)));
        copias = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 1;
        if (copias > MAXIMO_COPIAS) {
          avisar("copias", `Una fila pide ${copias} etiquetas: se sacan ${MAXIMO_COPIAS}`);
          copias = MAXIMO_COPIAS;
        }
      }
      for (const d of b.detalle ?? []) {
        const x = instanciar(d, "detalle", i, ultimo, true, false);
        if (x) {
          x.aportes = aportesPagina[i]!;
          x.abiertos = abiertos.filter((k) => k >= 0);
          for (let k = 0; k < copias; k++) poner(x);
        }
        conListas(d, x, i, ultimo, true, abiertos.filter((k) => k >= 0));
      }
      // Pies de los grupos que terminan en esta fila, de dentro afuera.
      for (let g = ultimo; g >= 0; g--) {
        const inst = instanciasGrupo[g]![enInstancia[g]![i]!]!;
        if (inst.fin !== i + 1) continue;
        const x = instanciar(grupos[g]!.pie, "pieGrupo", i, g, false, false);
        const abiertosPie = abiertos.slice(0, g + 1).filter((k) => k >= 0);
        if (x) {
          x.grupo = grupos[g]!.id;
          x.abiertos = abiertosPie;
          poner(x);
        }
        conListas(grupos[g]!.pie, x, i, g, false, abiertosPie);
        abiertos[g] = -1;
      }
    }
  }
  const resumen = instanciar(b.resumen, "resumen", n ? n - 1 : null, -1, false, false);
  poner(resumen);
  conListas(b.resumen, resumen, null, -1, false, []);
  const { ancho, alto } = medidasPagina(informe.pagina);
  let etiquetas: EtiquetasResueltas | null = null;
  if (etq) {
    let empezar = 1;
    if (etq.empezarEn) {
      const v = aNumero(comoValor(ev(etq.empezarEn, undefined, {}, {}, null)));
      empezar = Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1;
    }
    etiquetas = { columnas: etq.columnas, filas: etq.filas ?? null, ancho: etq.ancho, alto: etq.alto, separacionH: etq.separacionH, separacionV: etq.separacionV, empezarEn: empezar, orden: etq.orden };
  }
  let marcaAgua: MarcaAguaResuelta | null = null;
  const ma = informe.pagina.marcaAgua;
  if (ma) {
    const texto = ma.valor ? formatearValor(comoValor(ev(ma.valor, undefined, {}, {}, null)), undefined) : ma.texto;
    if (texto.trim()) marcaAgua = { texto, tamano: ma.tamano, color: ma.color, opacidad: ma.opacidad, angulo: ma.angulo };
  }
  return {
    etiquetas,
    marcaAgua,
    ...(pendientes.length ? { pendientes } : {}),
    pagina: { ancho, alto, margenes: informe.pagina.margenes },
    cabeceraPagina: instanciar(b.cabeceraPagina, "titulo", null, -1, false, true),
    piePagina: instanciar(b.piePagina, "titulo", null, -1, false, true),
    cabeceraColumnas: n ? instanciar(b.cabeceraColumnas, "titulo", null, -1, false, false) : null,
    instancias,
    variablesPagina,
    filas: n,
    avisos,
  };
}

/**
 * Pivote de una tabla cruzada: claves de fila y de columna (ordenadas; las columnas, hasta `maxColumnas`), el valor
 * acumulado de cada celda y los totales por fila, por columna y general (acumulados sobre las filas, no sobre las
 * celdas: una media total es la media de todo).
 */
export function pivotar(cz: TablaCruzada, filasFuente: readonly Registro[], ev: (texto: string, fila: Registro, linea: number) => ValorFormula) {
  const claveDe = (v: ValorFormula) => JSON.stringify(v);
  const fs = new Map<string, { valor: ValorFormula; etiqueta: string }>();
  const cs = new Map<string, { valor: ValorFormula; etiqueta: string }>();
  const celdas = new Map<string, ValorFormula[]>();
  const porFila = new Map<string, ValorFormula[]>();
  const porColumna = new Map<string, ValorFormula[]>();
  const todos: ValorFormula[] = [];
  filasFuente.forEach((r, i) => {
    const f = comoValor(ev(cz.filas, r, i + 1));
    const c = comoValor(ev(cz.columnas, r, i + 1));
    const v = cz.valor ? ev(cz.valor, r, i + 1) : 1;
    const kf = claveDe(f);
    const kc = claveDe(c);
    if (!fs.has(kf)) fs.set(kf, { valor: f, etiqueta: vacio(f) ? "(vacío)" : formatearValor(f, undefined) });
    if (!cs.has(kc)) cs.set(kc, { valor: c, etiqueta: vacio(c) ? "(vacío)" : formatearValor(c, undefined) });
    const k = `${kf}\u0000${kc}`;
    (celdas.get(k) ?? celdas.set(k, []).get(k)!).push(v);
    (porFila.get(kf) ?? porFila.set(kf, []).get(kf)!).push(v);
    (porColumna.get(kc) ?? porColumna.set(kc, []).get(kc)!).push(v);
    todos.push(v);
  });
  const ordenar = (m: Map<string, { valor: ValorFormula; etiqueta: string }>, desc = false) => [...m.entries()].sort((a, b) => (desc ? -1 : 1) * comparar(a[1].valor, b[1].valor));
  const columnasTodas = ordenar(cs, cz.ordenColumnas === "desc");
  const columnas = columnasTodas.slice(0, cz.maxColumnas);
  const filasP = ordenar(fs).map(([kf, x]) => ({
    etiqueta: x.etiqueta,
    celdas: columnas.map(([kc]) => {
      const vs = celdas.get(`${kf}\u0000${kc}`);
      return vs ? acumular(cz.calculo, vs) : null;
    }),
    total: acumular(cz.calculo, porFila.get(kf) ?? []),
  }));
  return {
    columnas: columnas.map(([, x]) => x),
    cortadas: columnasTodas.length - columnas.length,
    filas: filasP,
    totalesColumna: columnas.map(([kc]) => acumular(cz.calculo, porColumna.get(kc) ?? [])),
    total: acumular(cz.calculo, todos),
  };
}
