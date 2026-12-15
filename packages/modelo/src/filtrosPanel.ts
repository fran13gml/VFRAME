/**
 * Panel de filtros (componente `filtros`, COMPONENTES-LOTE-V1.md §2 sexies): un mismo filtro mueve varias fuentes
 * de la página (indicadores, gráficos, tarjetas, rejillas).
 *
 * El estado vive en la URL, por panel y filtro (`f.fecha`, `f.fecha.d`, `f.fecha.h`). Esta función, pura, lo
 * convierte en filtros de la API para cada fuente afectada, en valores para las fórmulas (`filtros.fecha.desde`)
 * y en el periodo de comparación de los indicadores. Las reglas son las de la rejilla (FILTROS-REJILLA §4):
 *   - del navegador solo cuentan el id de un filtro DECLARADO y su valor; el campo lo pone la definición;
 *   - los valores se convierten según el tipo del campo de cada fuente;
 *   - el resultado se SUMA a los filtros fijos de la fuente; nunca los quita.
 * Un filtro con valor por defecto se quita con `*` («todos»): sin parámetro volvería el defecto.
 */
import type { TablaEsquema, TipoSemantico } from "@velneo-builder/conector";
import type { AtajoPanel, FiltroPanel } from "./props.js";
import { controlPorTipo, hoyEn, numeroDeTexto, rangoDeAtajo, sinTildes, type ControlFiltro, type FiltroApi } from "./rejilla/filtros.js";

export const ETIQUETAS_ATAJO_PANEL: Record<AtajoPanel, string> = {
  hoy: "Hoy",
  ayer: "Ayer",
  semana: "Esta semana",
  mes: "Este mes",
  mesAnterior: "El mes pasado",
  trimestre: "Este trimestre",
  anio: "Este año",
  anioAnterior: "El año pasado",
  "30d": "Últimos 30 días",
  "90d": "Últimos 90 días",
};
export const TODOS = "*";

export type ControlPanel = ControlFiltro | "opciones";

/** Nombre de un parámetro de la URL de un filtro de un panel. */
export const paramPanel = (panel: string, filtro: string, parte?: "d" | "h") => `${panel}.${filtro}${parte ? `.${parte}` : ""}`;

/** Valor de un filtro para las fórmulas: `filtros.<id>.valor`, `.desde`, `.hasta`, `.anteriorDesde`… */
export interface ValorFiltroPanel {
  activo: boolean;
  valor: string | number | boolean | null;
  desde: string | number | null;
  hasta: string | number | null;
  anteriorDesde: string | null;
  anteriorHasta: string | null;
  texto: string;
}

export interface ChipPanel {
  panel: string;
  filtro: string;
  texto: string;
  /** Parámetros de la URL que cambian al quitarlo (null = borrar). */
  quitar: Record<string, string | null>;
}

export interface ResultadoPanel {
  /** Filtros para cada fuente de lista: los de ahora y los del periodo anterior (fechas con comparación). */
  porFuente: Map<string, { actual: FiltroApi[]; anterior: FiltroApi[] }>;
  valores: Record<string, ValorFiltroPanel>;
  /** Como `valores`, con `desde` y `hasta` del periodo anterior (para «Comparar con el periodo anterior»). */
  valoresAnterior: Record<string, ValorFiltroPanel>;
  activos: ChipPanel[];
  avisos: string[];
  /** Hay algún filtro de fechas activo con comparación: «del 1 al 30 nov 2026». */
  periodoAnterior: { desde: string; hasta: string; texto: string } | null;
}

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const ultimoDelMes = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const dia = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, "0")}-${String(Math.min(d, ultimoDelMes(a, m))).padStart(2, "0")}`;
const mesCompleto = (a: number, m: number): [string, string] => [dia(a, m, 1), dia(a, m, 31)];
const partes = (d: string) => d.split("-").map(Number) as [number, number, number];
/** Mismo día del año anterior (el 29 de febrero pasa a 28). */
const anioAntes = (d: string) => {
  const [a, m, x] = partes(d);
  return dia(a - 1, m, x);
};

/** Rango [desde, hasta] (días incluidos) de un atajo del panel. */
export function rangoPanel(atajo: AtajoPanel, hoy: string): [string, string] {
  const [a, m] = partes(hoy);
  switch (atajo) {
    case "mesAnterior":
      return m === 1 ? mesCompleto(a - 1, 12) : mesCompleto(a, m - 1);
    case "trimestre": {
      const t = Math.floor((m - 1) / 3) * 3 + 1;
      return [dia(a, t, 1), dia(a, t + 2, 31)];
    }
    case "anioAnterior":
      return [`${a - 1}-01-01`, `${a - 1}-12-31`];
    case "90d":
      return [sumarDias(hoy, -89), hoy];
    default:
      return rangoDeAtajo(atajo, hoy);
  }
}

/** Periodo con el que se compara: el inmediatamente anterior (de la misma forma) o el mismo del año pasado. */
export function periodoAnterior(atajo: AtajoPanel | null, desde: string, hasta: string, modo: "anterior" | "anioAnterior"): [string, string] {
  if (modo === "anioAnterior") return [anioAntes(desde), anioAntes(hasta)];
  const [a, m] = partes(desde);
  switch (atajo) {
    case "mes":
    case "mesAnterior":
      return m === 1 ? mesCompleto(a - 1, 12) : mesCompleto(a, m - 1);
    case "trimestre":
      return m <= 3 ? [`${a - 1}-10-01`, `${a - 1}-12-31`] : [dia(a, m - 3, 1), dia(a, m - 1, 31)];
    case "anio":
    case "anioAnterior":
      return [`${a - 1}-01-01`, `${a - 1}-12-31`];
    default: {
      // Hoy, ayer, semana, 30 o 90 días y rangos a mano: los mismos días justo antes.
      const n = diasEntre(desde, hasta) + 1;
      return [sumarDias(desde, -n), sumarDias(desde, -1)];
    }
  }
}

/** 2026-11-01 → 1/11/2026. */
export const fechaCorta = (d: string) => {
  const [a, m, x] = partes(d);
  return `${x}/${m}/${a}`;
};
const textoRango = (d: string, h: string) => (d === h ? fechaCorta(d) : `${fechaCorta(d)} – ${fechaCorta(h)}`);

/** Control de un filtro: el declarado, «opciones» si tiene origen, o el del tipo del primer campo al que afecta. */
export function controlDeFiltro(f: FiltroPanel, tipoDe: (fuente: string, campo: string) => TipoSemantico | undefined): ControlPanel | null {
  if (f.control && f.control !== "auto") return f.control;
  if (f.origen) return "opciones";
  for (const [fu, c] of Object.entries(f.aplicaA)) {
    const t = tipoDe(fu, c);
    if (t) return controlPorTipo(t);
  }
  return null;
}

/** Valor de una opción convertido al tipo del campo de esa fuente. */
function convertir(v: string, tipo: TipoSemantico | undefined): string | number | boolean | null {
  if (tipo === "numero") return numeroDeTexto(v);
  if (tipo === "booleano") return v === "si" || v === "true" || v === "1";
  return v;
}

export function filtrosDePanel(
  paneles: { id: string; filtros: FiltroPanel[] }[],
  tablaDe: (fuente: string) => TablaEsquema | undefined,
  query: Record<string, string>,
  opciones: { zonaHoraria: string; ahora: Date },
): ResultadoPanel {
  const res: ResultadoPanel = { porFuente: new Map(), valores: {}, valoresAnterior: {}, activos: [], avisos: [], periodoAnterior: null };
  const tipoDe = (fu: string, c: string) => tablaDe(fu)?.campos.find((x) => x.id === c)?.tipo;
  const hoy = hoyEn(opciones.zonaHoraria, opciones.ahora);
  const poner = (fu: string, actual: FiltroApi, anterior: FiltroApi = actual) => {
    const e = res.porFuente.get(fu) ?? { actual: [], anterior: [] };
    e.actual.push(actual);
    e.anterior.push(anterior);
    res.porFuente.set(fu, e);
  };

  for (const panel of paneles) {
    for (const f of panel.filtros) {
      const k = (parte?: "d" | "h") => paramPanel(panel.id, f.id, parte);
      const crudo = query[k()];
      const leer = (parte?: "d" | "h") => (query[k(parte)] ?? "").trim();
      const hayEnUrl = crudo !== undefined || query[k("d")] !== undefined || query[k("h")] !== undefined;
      // Sin nada en la URL vale el defecto; «*» = todos (quita el defecto).
      const v = (crudo ?? (hayEnUrl ? "" : (f.defecto ?? ""))).trim();
      const quitar = (): Record<string, string | null> => ({ [k()]: f.defecto ? TODOS : null, [k("d")]: null, [k("h")]: null });
      const vacio: ValorFiltroPanel = { activo: false, valor: null, desde: null, hasta: null, anteriorDesde: null, anteriorHasta: null, texto: "" };
      res.valores[f.id] = vacio;
      res.valoresAnterior[f.id] = vacio;
      if (v === TODOS) continue;
      const campos = Object.entries(f.aplicaA).filter(([fu, c]) => tipoDe(fu, c) !== undefined);
      const control = controlDeFiltro(f, tipoDe);
      const chip = (texto: string) => res.activos.push({ panel: panel.id, filtro: f.id, texto, quitar: quitar() });

      if (control === "texto") {
        if (!v) continue;
        for (const [fu, c] of campos) poner(fu, { campo: c, op: "contains", valor: sinTildes(v) });
        res.valores[f.id] = res.valoresAnterior[f.id] = { ...vacio, activo: true, valor: v, texto: `${f.titulo} contiene «${v}»` };
        chip(`${f.titulo} contiene «${v}»`);
      } else if (control === "sino") {
        if (v !== "si" && v !== "no") continue;
        for (const [fu, c] of campos) poner(fu, { campo: c, op: "eq", valor: v === "si" });
        const t = `${f.titulo}: ${v === "si" ? "sí" : "no"}`;
        res.valores[f.id] = res.valoresAnterior[f.id] = { ...vacio, activo: true, valor: v === "si", texto: t };
        chip(t);
      } else if (control === "opciones") {
        if (!v) continue;
        let ok = true;
        for (const [fu, c] of campos) {
          const x = convertir(v, tipoDe(fu, c));
          if (x === null) {
            ok = false;
            continue;
          }
          poner(fu, { campo: c, op: "eq", valor: x });
        }
        if (!ok) res.avisos.push(`${f.titulo}: «${v}» no es válido`);
        const texto = f.opciones?.find((o) => o.valor === v)?.texto ?? (query[`${k()}.t`] || v);
        const t = `${f.titulo}: ${texto}`;
        res.valores[f.id] = res.valoresAnterior[f.id] = { ...vacio, activo: true, valor: v, texto: t };
        chip(t);
      } else if (control === "rango") {
        const [dt, ht] = [leer("d"), leer("h")];
        if (!dt && !ht) continue;
        const conv = (t: string, tipo: TipoSemantico | undefined): number | string | null => (tipo === "hora" ? (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t) ? t : null) : numeroDeTexto(t));
        let algun = false;
        for (const [fu, c] of campos) {
          const tipo = tipoDe(fu, c);
          const [d, h] = [dt ? conv(dt, tipo) : null, ht ? conv(ht, tipo) : null];
          if (d !== null && h !== null) poner(fu, { campo: c, op: "between", valor: [d, h] });
          else if (d !== null) poner(fu, { campo: c, op: "gte", valor: d });
          else if (h !== null) poner(fu, { campo: c, op: "lte", valor: h });
          else continue;
          algun = true;
        }
        if (dt && numeroDeTexto(dt) === null && !/:/.test(dt)) res.avisos.push(`${f.titulo}: «${dt}» no es válido`);
        if (ht && numeroDeTexto(ht) === null && !/:/.test(ht)) res.avisos.push(`${f.titulo}: «${ht}» no es válido`);
        if (!algun) continue;
        const t = dt && ht ? `${f.titulo} entre ${dt} y ${ht}` : dt ? `${f.titulo} ≥ ${dt}` : `${f.titulo} ≤ ${ht}`;
        const val = { ...vacio, activo: true, desde: dt ? numeroDeTexto(dt) ?? dt : null, hasta: ht ? numeroDeTexto(ht) ?? ht : null, texto: t };
        res.valores[f.id] = res.valoresAnterior[f.id] = val;
        chip(t);
      } else if (control === "fechas") {
        const atajo = (Object.keys(ETIQUETAS_ATAJO_PANEL) as AtajoPanel[]).find((a) => a === v) ?? null;
        let [d, h] = atajo ? rangoPanel(atajo, hoy) : [leer("d"), leer("h")];
        for (const [t, x] of [["desde", d], ["hasta", h]] as const) if (x && !RE_DIA.test(x)) res.avisos.push(`${f.titulo}: la fecha ${t} «${x}» no es válida`);
        if (d && !RE_DIA.test(d)) d = "";
        if (h && !RE_DIA.test(h)) h = "";
        if (!d && !h) continue;
        const modo = f.comparacion ?? "anterior";
        const ant = modo !== "ninguna" && d && h ? periodoAnterior(atajo, d, h, modo) : null;
        const filtro = (tipo: TipoSemantico | undefined, c: string, a: string, b: string): FiltroApi => {
          // En fecha-hora, un día es de 00:00 a 23:59:59.999 (sondeo 5).
          const conHora = tipo === "fechaHora";
          const ini = a && (conHora ? `${a}T00:00:00` : a);
          const fin = b && (conHora ? `${b}T23:59:59.999` : b);
          return ini && fin ? { campo: c, op: "between", valor: [ini, fin] } : ini ? { campo: c, op: "gte", valor: ini } : { campo: c, op: "lte", valor: fin };
        };
        for (const [fu, c] of campos) {
          const tipo = tipoDe(fu, c);
          poner(fu, filtro(tipo, c, d, h), ant ? filtro(tipo, c, ant[0], ant[1]) : undefined);
        }
        const t = atajo ? `${f.titulo}: ${ETIQUETAS_ATAJO_PANEL[atajo].toLowerCase()}` : d && h ? `${f.titulo}: ${textoRango(d, h)}` : d ? `${f.titulo} desde ${fechaCorta(d)}` : `${f.titulo} hasta ${fechaCorta(h)}`;
        const val: ValorFiltroPanel = { ...vacio, activo: true, valor: atajo, desde: d || null, hasta: h || null, anteriorDesde: ant?.[0] ?? null, anteriorHasta: ant?.[1] ?? null, texto: t };
        res.valores[f.id] = val;
        res.valoresAnterior[f.id] = ant ? { ...val, desde: ant[0], hasta: ant[1] } : val;
        if (ant && !res.periodoAnterior) res.periodoAnterior = { desde: ant[0], hasta: ant[1], texto: textoRango(ant[0], ant[1]) };
        chip(t);
      }
    }
  }
  return res;
}
