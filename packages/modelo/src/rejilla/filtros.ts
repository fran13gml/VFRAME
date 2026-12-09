/**
 * Filtros, búsqueda rápida y orden que el USUARIO aplica a una rejilla (FILTROS-REJILLA §3–§4).
 *
 * El estado vive en la URL, por fuente (`art.q`, `art.f.PVP.d`…). Esta función, pura, lo convierte en filtros de la
 * API de Velneo. Reglas de seguridad:
 *   - solo cuentan los campos DECLARADOS en la rejilla: cualquier otro parámetro de la URL se ignora;
 *   - los valores se convierten aquí según el tipo del campo (sondeo 5): texto sin tildes, coma decimal → punto,
 *     fechas ISO sin `Z` y un día de fecha-hora → rango 00:00–23:59:59.999;
 *   - el resultado se SUMA a los filtros fijos de la fuente (AND); nunca los sustituye.
 */
import type { TablaEsquema, TipoSemantico } from "@velneo-builder/conector";

export type ControlFiltro = "texto" | "rango" | "fechas" | "sino";
export type OperadorTexto = "contains" | "eq" | "empty";
export type AtajoFecha = "hoy" | "ayer" | "semana" | "mes" | "anio" | "30d";

export const ATAJOS_FECHA: Record<AtajoFecha, string> = {
  hoy: "Hoy",
  ayer: "Ayer",
  semana: "Esta semana",
  mes: "Este mes",
  anio: "Este año",
  "30d": "Últimos 30 días",
};
export const OPERADORES_TEXTO: Record<OperadorTexto, string> = { contains: "contiene", eq: "es exactamente", empty: "está vacío" };

export interface FiltroUsuarioDecl {
  campo: string;
  titulo?: string;
  control?: ControlFiltro;
}
export interface ConfigFiltrosRejilla {
  /** Campos de la búsqueda rápida: el usuario elige en cuál busca (el primero por defecto). */
  busquedaRapida?: string[];
  /** Forma corta: el id del campo. */
  filtrosUsuario?: (string | FiltroUsuarioDecl)[];
  ordenUsuario?: string[];
}

/** Mismo formato que el `Filtro` del conector. */
export type FiltroApi =
  | { campo: string; op: "eq" | "contains" | "gte" | "lte"; valor: string | number | boolean }
  | { campo: string; op: "between"; valor: readonly [string | number, string | number] }
  | { campo: string; op: "empty" };

/** Un filtro activo, para pintarlo como chip. `quitar` = parámetros de la URL que hay que borrar. */
export interface FiltroActivo {
  campo: string;
  texto: string;
  quitar: string[];
}

export interface ResultadoFiltrosRejilla {
  filtros: FiltroApi[];
  /** Orden elegido por el usuario (sustituye al de la fuente), o null si no ha elegido. */
  orden: string[] | null;
  activos: FiltroActivo[];
  /** Valores que no se han podido usar (número mal escrito…): se ignoran y se avisa. */
  avisos: string[];
}

/** Control que corresponde a un tipo de campo; null = no se puede filtrar (objetos, imágenes…). */
export function controlPorTipo(tipo: TipoSemantico): ControlFiltro | null {
  switch (tipo) {
    case "texto":
    case "formula":
      return "texto";
    case "numero":
    case "hora":
      return "rango";
    case "fecha":
    case "fechaHora":
      return "fechas";
    case "booleano":
      return "sino";
    default:
      return null;
  }
}

/** Quita las tildes (Velneo, sin tilde, encuentra las dos formas: sondeo 5) pero conserva la ñ. */
export function sinTildes(texto: string): string {
  return [...texto].map((c) => (c === "ñ" || c === "Ñ" ? c : c.normalize("NFD").replace(/[̀-ͯ]/g, ""))).join("");
}

/** Número escrito por una persona: «1.234,5», «12,5», «12.5». null si no es un número. */
export function numeroDeTexto(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha de hoy (aaaa-mm-dd) en la zona de la app. */
export function hoyEn(zona: string, ahora: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(ahora);
  const v = (t: string) => p.find((x) => x.type === t)!.value;
  return `${v("year")}-${v("month")}-${v("day")}`;
}

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Rango [desde, hasta] (días incluidos) de un atajo. */
export function rangoDeAtajo(atajo: AtajoFecha, hoy: string): [string, string] {
  const [a, m] = hoy.split("-").map(Number) as [number, number];
  switch (atajo) {
    case "hoy":
      return [hoy, hoy];
    case "ayer":
      return [sumarDias(hoy, -1), sumarDias(hoy, -1)];
    case "semana": {
      const dow = (new Date(`${hoy}T00:00:00Z`).getUTCDay() + 6) % 7; // lunes = 0
      return [sumarDias(hoy, -dow), sumarDias(hoy, 6 - dow)];
    }
    case "mes": {
      const primero = `${a}-${String(m).padStart(2, "0")}-01`;
      const siguiente = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
      return [primero, sumarDias(siguiente, -1)];
    }
    case "anio":
      return [`${a}-01-01`, `${a}-12-31`];
    case "30d":
      return [sumarDias(hoy, -29), hoy];
  }
}

/** Prefijo de los parámetros de una fuente en la URL. */
export const paramRejilla = {
  pagina: (f: string) => `${f}.p`,
  busqueda: (f: string) => `${f}.q`,
  buscarEn: (f: string) => `${f}.en`,
  orden: (f: string) => `${f}.o`,
  filtro: (f: string, campo: string, parte?: "op" | "d" | "h") => `${f}.f.${campo}${parte ? `.${parte}` : ""}`,
};

/** Todos los parámetros de filtros de una fuente (para «Limpiar»). */
export function paramsDeFiltros(query: Record<string, string>, fuente: string): string[] {
  return Object.keys(query).filter((k) => k === `${fuente}.q` || k === `${fuente}.en` || k.startsWith(`${fuente}.f.`));
}

export function filtrosDeRejilla(
  cfg: ConfigFiltrosRejilla,
  tabla: TablaEsquema | undefined,
  query: Record<string, string>,
  fuente: string,
  opciones: { zonaHoraria: string; ahora: Date },
): ResultadoFiltrosRejilla {
  const res: ResultadoFiltrosRejilla = { filtros: [], orden: null, activos: [], avisos: [] };
  const campo = (id: string) => tabla?.campos.find((c) => c.id === id);
  const nombre = (id: string, titulo?: string) => titulo || campo(id)?.nombre || id;
  const leer = (k: string) => (query[k] ?? "").trim();

  // Búsqueda rápida: contains sobre UN campo (la API no tiene OR).
  const camposBusqueda = cfg.busquedaRapida?.filter((c) => campo(c)) ?? [];
  const texto = leer(paramRejilla.busqueda(fuente));
  if (texto && camposBusqueda.length) {
    const en = leer(paramRejilla.buscarEn(fuente));
    const c = camposBusqueda.includes(en) ? en : camposBusqueda[0]!;
    res.filtros.push({ campo: c, op: "contains", valor: sinTildes(texto) });
    res.activos.push({ campo: c, texto: `${nombre(c)} contiene «${texto}»`, quitar: [paramRejilla.busqueda(fuente)] });
  }

  for (const fu of cfg.filtrosUsuario ?? []) {
    const f: FiltroUsuarioDecl = typeof fu === "string" ? { campo: fu } : fu;
    const def = campo(f.campo);
    if (!def) continue;
    const control = f.control ?? controlPorTipo(def.tipo);
    const titulo = nombre(f.campo, f.titulo);
    const k = (parte?: "op" | "d" | "h") => paramRejilla.filtro(fuente, f.campo, parte);

    if (control === "texto") {
      const op = (leer(k("op")) || "contains") as OperadorTexto;
      const v = leer(k());
      if (op === "empty" && query[k("op")] !== undefined) {
        res.filtros.push({ campo: f.campo, op: "empty" });
        res.activos.push({ campo: f.campo, texto: `${titulo} está vacío`, quitar: [k(), k("op")] });
      } else if (v && (op === "contains" || op === "eq")) {
        res.filtros.push({ campo: f.campo, op, valor: op === "contains" ? sinTildes(v) : v });
        res.activos.push({ campo: f.campo, texto: `${titulo} ${OPERADORES_TEXTO[op]} «${v}»`, quitar: [k(), k("op")] });
      }
    } else if (control === "sino") {
      const v = leer(k());
      if (v === "si" || v === "no") {
        res.filtros.push({ campo: f.campo, op: "eq", valor: v === "si" });
        res.activos.push({ campo: f.campo, texto: `${titulo}: ${v === "si" ? "sí" : "no"}`, quitar: [k()] });
      }
    } else if (control === "rango") {
      const conv = (t: string): number | string | null => (def.tipo === "hora" ? (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t) ? t : null) : numeroDeTexto(t));
      const [dt, ht] = [leer(k("d")), leer(k("h"))];
      const [d, h] = [dt ? conv(dt) : null, ht ? conv(ht) : null];
      if (dt && d === null) res.avisos.push(`${titulo}: «${dt}» no es válido`);
      if (ht && h === null) res.avisos.push(`${titulo}: «${ht}» no es válido`);
      if (d !== null && h !== null) {
        res.filtros.push({ campo: f.campo, op: "between", valor: [d, h] });
        res.activos.push({ campo: f.campo, texto: `${titulo} entre ${dt} y ${ht}`, quitar: [k("d"), k("h")] });
      } else if (d !== null) {
        res.filtros.push({ campo: f.campo, op: "gte", valor: d });
        res.activos.push({ campo: f.campo, texto: `${titulo} ≥ ${dt}`, quitar: [k("d"), k("h")] });
      } else if (h !== null) {
        res.filtros.push({ campo: f.campo, op: "lte", valor: h });
        res.activos.push({ campo: f.campo, texto: `${titulo} ≤ ${ht}`, quitar: [k("d"), k("h")] });
      }
    } else if (control === "fechas") {
      const atajo = leer(k()) as AtajoFecha;
      let [d, h]: [string, string] = [leer(k("d")), leer(k("h"))];
      let etiqueta: string | null = null;
      if (atajo in ATAJOS_FECHA) {
        [d, h] = rangoDeAtajo(atajo, hoyEn(opciones.zonaHoraria, opciones.ahora));
        etiqueta = `${titulo}: ${ATAJOS_FECHA[atajo].toLowerCase()}`;
      }
      for (const [t, v] of [["desde", d], ["hasta", h]] as const) if (v && !RE_DIA.test(v)) res.avisos.push(`${titulo}: la fecha ${t} «${v}» no es válida`);
      if (d && !RE_DIA.test(d)) d = "";
      if (h && !RE_DIA.test(h)) h = "";
      if (!d && !h) continue;
      // En fecha-hora, un día es de 00:00 a 23:59:59.999 (sondeo 5: «eq día» y «between día,día» dan 0).
      const conHora = def.tipo === "fechaHora";
      const ini = d && (conHora ? `${d}T00:00:00` : d);
      const fin = h && (conHora ? `${h}T23:59:59.999` : h);
      if (ini && fin) res.filtros.push({ campo: f.campo, op: "between", valor: [ini, fin] });
      else if (ini) res.filtros.push({ campo: f.campo, op: "gte", valor: ini });
      else res.filtros.push({ campo: f.campo, op: "lte", valor: fin });
      etiqueta ??= d && h ? (d === h ? `${titulo}: ${d}` : `${titulo} del ${d} al ${h}`) : d ? `${titulo} desde ${d}` : `${titulo} hasta ${h}`;
      res.activos.push({ campo: f.campo, texto: etiqueta, quitar: [k(), k("d"), k("h")] });
    }
  }

  // Orden: solo por columnas declaradas (Velneo ignora sin avisar un orden por índice).
  const o = leer(paramRejilla.orden(fuente));
  const c = o.replace(/^-/, "");
  if (c && (cfg.ordenUsuario ?? []).includes(c) && campo(c)) res.orden = [o];
  return res;
}
