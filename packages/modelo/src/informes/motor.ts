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
import { medidasPagina, type BandaInforme, type ElementoInforme, type EstiloInforme, type FormatoInforme, type Informe, type VariableInforme } from "./esquema.js";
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

export type ClaseBanda = "titulo" | "cabeceraGrupo" | "detalle" | "pieGrupo" | "resumen" | "sinDatos" | "tituloLista" | "cabeceraLista" | "detalleLista" | "pieLista";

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
  const pintar = (banda: BandaInforme, clase: ClaseBanda, registro: Registro | undefined, c: Ctx, linea: number | null, marcadores: boolean, padre?: Registro): InstanciaBanda | null => {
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
  const instanciar = (banda: BandaInforme | undefined, clase: ClaseBanda, fila: number | null, hasta: number, enFila: boolean, marcadores: boolean): InstanciaBanda | null => {
    if (!banda) return null;
    const registro = fila !== null ? filas[fila] : filas[0];
    return pintar(banda, clase, registro, contexto(fila, hasta, enFila), enFila && fila !== null ? fila + 1 : null, marcadores);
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
  /** Pone una banda de la fila `fila` y, debajo, sus listas. */
  const conListas = (banda: BandaInforme | undefined, x: InstanciaBanda | null, fila: number | null, hasta: number, enFila: boolean, abiertosBase: number[]) => {
    if (!banda?.listas?.length || (banda.visibleSi && !x)) return;
    ponerListas(banda, fila !== null ? filas[fila] : undefined, contexto(fila, hasta, enFila), abiertosBase);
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
