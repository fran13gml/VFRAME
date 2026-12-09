/**
 * Biblioteca de funciones de las fórmulas, con los nombres y el comportamiento de Velneo (FORMULAS.md §4).
 * Cada función se DECLARA (nombre, categoría, parámetros, descripción, ejemplo): de ahí salen el panel del
 * editor de fórmulas, la comprobación de parámetros y lo que sabe la IA. Las funciones propias de cada
 * desarrollador se registran igual con `definirFuncion` (extensibilidad uniforme).
 */

/** Valor de una fórmula: los simples de Velneo y, para la web, listas y objetos (JSON). */
export type ValorFormula = string | number | boolean | null | ValorFormula[] | { [clave: string]: ValorFormula };

export const esLista = (v: ValorFormula | undefined): v is ValorFormula[] => Array.isArray(v);
export const esObjeto = (v: ValorFormula | undefined): v is { [clave: string]: ValorFormula } => v !== null && typeof v === "object" && !Array.isArray(v);

export interface ContextoFunciones {
  /** Momento actual (se puede fijar en pruebas). */
  ahora: () => Date;
  /** Zona horaria IANA de la instancia Velneo (las fechas llegan en hora local). */
  zonaHoraria: string;
}

export type TipoParametro = "texto" | "numero" | "fecha" | "booleano" | "lista" | "objeto" | "cualquiera";

export interface DeclaracionFuncion {
  nombre: string;
  categoria: "basicas" | "numericas" | "cadenas" | "fechas" | "listas" | "json" | "propias";
  parametros: { nombre: string; tipo: TipoParametro; opcional?: boolean }[];
  /** Admite cualquier número de argumentos a partir de los declarados (listNew, objNew). */
  variadica?: boolean;
  resultado: TipoParametro;
  descripcion: string;
  ejemplo?: string;
  implementar: (args: ValorFormula[], ctx: ContextoFunciones) => ValorFormula;
}

// ---------------------------------------------------------------- conversiones (como Velneo)

export function aNumero(v: ValorFormula): number {
  if (v === null || v === "") return 0;
  if (typeof v === "object") return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function aTexto(v: ValorFormula): string {
  if (v === null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return String(v);
}

export function esVerdadero(v: ValorFormula): boolean {
  if (typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.length > 0;
  if (v !== null && typeof v === "object") return Object.keys(v).length > 0;
  if (typeof v === "number") return v !== 0;
  if (v === null) return false;
  return v !== "" && v !== "0";
}

// ---------------------------------------------------------------- fechas (texto "AAAA-MM-DD[THH:mm:ss.sss]", hora local)

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})/;

function leerFecha(v: ValorFormula): { a: number; m: number; d: number } | null {
  const r = RE_FECHA.exec(aTexto(v));
  if (!r) return null;
  return { a: Number(r[1]), m: Number(r[2]), d: Number(r[3]) };
}

function escribirFecha(a: number, m: number, d: number): string {
  return `${String(a).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function sumarDias(f: { a: number; m: number; d: number }, dias: number): string {
  const t = new Date(Date.UTC(f.a, f.m - 1, f.d + Math.trunc(dias)));
  return escribirFecha(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["do.", "lu.", "ma.", "mi.", "ju.", "vi.", "sá."];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."];

/** dateToString: d dd ddd dddd · M MM MMM MMMM · yy yyyy · 'texto literal' (formato CLDR, como Velneo). */
function formatearFecha(f: { a: number; m: number; d: number }, formato: string): string {
  const diaSemana = new Date(Date.UTC(f.a, f.m - 1, f.d)).getUTCDay();
  let out = "";
  let i = 0;
  while (i < formato.length) {
    const c = formato[i]!;
    if (c === "'") {
      const cierre = formato.indexOf("'", i + 1);
      if (cierre === -1) {
        out += formato.slice(i + 1);
        break;
      }
      out += cierre === i + 1 ? "'" : formato.slice(i + 1, cierre);
      i = cierre + 1;
      continue;
    }
    let n = 1;
    while (formato[i + n] === c) n++;
    if (c === "d") out += n === 1 ? String(f.d) : n === 2 ? String(f.d).padStart(2, "0") : n === 3 ? DIAS_CORTOS[diaSemana] : DIAS[diaSemana];
    else if (c === "M") out += n === 1 ? String(f.m) : n === 2 ? String(f.m).padStart(2, "0") : n === 3 ? MESES_CORTOS[f.m - 1] : MESES[f.m - 1];
    else if (c === "y") out += n <= 2 ? String(f.a % 100).padStart(2, "0") : String(f.a).padStart(4, "0");
    else out += c.repeat(n);
    i += n;
  }
  return out;
}

function hoyEnZona(ctx: ContextoFunciones): string {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.zonaHoraria, year: "numeric", month: "2-digit", day: "2-digit" }).format(ctx.ahora());
  return partes; // en-CA da AAAA-MM-DD
}

// ---------------------------------------------------------------- redondeo (evita 1.005 → 1.00 por coma flotante)

function escalar(x: number, decimales: number, f: (n: number) => number): number {
  const d = Math.max(0, Math.min(Math.trunc(decimales), 10));
  const factor = 10 ** d;
  const signo = x < 0 ? -1 : 1;
  return (signo * f(Number((Math.abs(x) * factor).toPrecision(15)))) / factor;
}

// ---------------------------------------------------------------- catálogo

const catalogo = new Map<string, DeclaracionFuncion>();

/** Registra una función (de serie o propia). Los nombres no distinguen mayúsculas. */
export function definirFuncion(d: DeclaracionFuncion): DeclaracionFuncion {
  const clave = d.nombre.toLowerCase();
  if (catalogo.has(clave)) throw new Error(`Función duplicada: ${d.nombre}`);
  catalogo.set(clave, d);
  return d;
}

export function buscarFuncion(nombre: string): DeclaracionFuncion | undefined {
  return catalogo.get(nombre.toLowerCase());
}

export function funcionesRegistradas(): DeclaracionFuncion[] {
  return [...catalogo.values()];
}

const p = (nombre: string, tipo: TipoParametro, opcional = false) => ({ nombre, tipo, opcional });

// Básicas
definirFuncion({
  nombre: "choose",
  categoria: "basicas",
  parametros: [p("condicion", "booleano"), p("datoSi", "cualquiera"), p("datoNo", "cualquiera")],
  resultado: "cualquiera",
  descripcion: "Devuelve datoSi si la condición se cumple y datoNo si no. Como en Velneo, se evalúan siempre los tres parámetros.",
  ejemplo: "choose(#PVP > 100, 'Caro', 'Normal')",
  implementar: ([c, si, no]) => (esVerdadero(c ?? null) ? (si ?? null) : (no ?? null)),
});

// Numéricas
definirFuncion({
  nombre: "abs",
  categoria: "numericas",
  parametros: [p("x", "numero")],
  resultado: "numero",
  descripcion: "Valor absoluto.",
  ejemplo: "abs(-5) = 5",
  implementar: ([x]) => Math.abs(aNumero(x ?? null)),
});
definirFuncion({
  nombre: "round",
  categoria: "numericas",
  parametros: [p("x", "numero"), p("decimales", "numero", true)],
  resultado: "numero",
  descripcion: "Redondea x al número de decimales indicado (0 si se omite). Los medios se redondean alejándose de cero.",
  ejemplo: "round(2.345, 2) = 2.35",
  implementar: ([x, d]) => escalar(aNumero(x ?? null), aNumero(d ?? 0), Math.round),
});
definirFuncion({
  nombre: "cut",
  categoria: "numericas",
  parametros: [p("x", "numero"), p("decimales", "numero", true)],
  resultado: "numero",
  descripcion: "Trunca los decimales de x (0 si se omite), sin redondear.",
  ejemplo: "cut(2.349, 2) = 2.34",
  implementar: ([x, d]) => escalar(aNumero(x ?? null), aNumero(d ?? 0), Math.floor),
});
definirFuncion({
  nombre: "max",
  categoria: "numericas",
  parametros: [p("dato1", "numero"), p("dato2", "numero")],
  resultado: "numero",
  descripcion: "El mayor de los dos valores.",
  ejemplo: "max(3, 7) = 7",
  implementar: ([a, b]) => Math.max(aNumero(a ?? null), aNumero(b ?? null)),
});
definirFuncion({
  nombre: "min",
  categoria: "numericas",
  parametros: [p("dato1", "numero"), p("dato2", "numero")],
  resultado: "numero",
  descripcion: "El menor de los dos valores.",
  ejemplo: "min(3, 7) = 3",
  implementar: ([a, b]) => Math.min(aNumero(a ?? null), aNumero(b ?? null)),
});

// Cadenas
definirFuncion({
  nombre: "len",
  categoria: "cadenas",
  parametros: [p("cadena", "texto")],
  resultado: "numero",
  descripcion: "Número de caracteres.",
  ejemplo: "len('velneo') = 6",
  implementar: ([s]) => aTexto(s ?? null).length,
});
definirFuncion({
  nombre: "left",
  categoria: "cadenas",
  parametros: [p("cadena", "texto"), p("longitud", "numero")],
  resultado: "texto",
  descripcion: "Los primeros caracteres de la cadena.",
  ejemplo: "left('velneo', 3) = 'vel'",
  implementar: ([s, n]) => aTexto(s ?? null).slice(0, Math.max(0, aNumero(n ?? null))),
});
definirFuncion({
  nombre: "right",
  categoria: "cadenas",
  parametros: [p("cadena", "texto"), p("longitud", "numero")],
  resultado: "texto",
  descripcion: "Los últimos caracteres de la cadena.",
  ejemplo: "right('velneo', 3) = 'neo'",
  implementar: ([s, n]) => {
    const t = aTexto(s ?? null);
    const k = Math.max(0, aNumero(n ?? null));
    return k === 0 ? "" : t.slice(-k);
  },
});
definirFuncion({
  nombre: "mid",
  categoria: "cadenas",
  parametros: [p("cadena", "texto"), p("posicion", "numero", true), p("longitud", "numero", true)],
  resultado: "texto",
  descripcion: "Extrae caracteres desde una posición (la primera es la 0). Sin longitud, hasta el final.",
  ejemplo: "mid('velneo', 3, 2) = 'ne'",
  implementar: ([s, pos, n]) => {
    const t = aTexto(s ?? null);
    const desde = Math.max(0, aNumero(pos ?? 0));
    return n === undefined ? t.slice(desde) : t.slice(desde, desde + Math.max(0, aNumero(n)));
  },
});
definirFuncion({
  nombre: "toUpper",
  categoria: "cadenas",
  parametros: [p("cadena", "texto")],
  resultado: "texto",
  descripcion: "Pasa a mayúsculas.",
  ejemplo: "toUpper('velneo') = 'VELNEO'",
  implementar: ([s]) => aTexto(s ?? null).toUpperCase(),
});
definirFuncion({
  nombre: "toLower",
  categoria: "cadenas",
  parametros: [p("cadena", "texto")],
  resultado: "texto",
  descripcion: "Pasa a minúsculas.",
  ejemplo: "toLower('VELNEO') = 'velneo'",
  implementar: ([s]) => aTexto(s ?? null).toLowerCase(),
});
definirFuncion({
  nombre: "isEmpty",
  categoria: "cadenas",
  parametros: [p("parametro", "cualquiera")],
  resultado: "booleano",
  descripcion: "Verdadero si el valor está vacío.",
  ejemplo: "isEmpty(#OBS)",
  implementar: ([v]) => v === null || v === undefined || aTexto(v) === "",
});

// Fechas
definirFuncion({
  nombre: "currentDate",
  categoria: "fechas",
  parametros: [],
  resultado: "fecha",
  descripcion: "Fecha de hoy (en la zona horaria de la instancia).",
  ejemplo: "currentDate()",
  implementar: (_a, ctx) => hoyEnZona(ctx),
});
definirFuncion({
  nombre: "addDays",
  categoria: "fechas",
  parametros: [p("fecha", "fecha"), p("dias", "numero")],
  resultado: "fecha",
  descripcion: "Suma días a una fecha (negativo para restar).",
  ejemplo: "addDays(#FECHA, 11)",
  implementar: ([f, n]) => {
    const x = leerFecha(f ?? null);
    return x ? sumarDias(x, aNumero(n ?? null)) : null;
  },
});
definirFuncion({
  nombre: "dateToString",
  categoria: "fechas",
  parametros: [p("fecha", "fecha"), p("formato", "texto")],
  resultado: "texto",
  descripcion: "Fecha como texto: d dd ddd dddd (día), M MM MMM MMMM (mes), yy yyyy (año); el texto literal va entre comillas simples.",
  ejemplo: "dateToString(#FECHA, 'dd/MM/yyyy')",
  implementar: ([f, fmt]) => {
    const x = leerFecha(f ?? null);
    return x ? formatearFecha(x, aTexto(fmt ?? null)) : "";
  },
});
for (const [nombre, campo, desc] of [
  ["year", "a", "Año de la fecha."],
  ["month", "m", "Mes de la fecha (1-12)."],
  ["day", "d", "Día de la fecha (1-31)."],
] as const) {
  definirFuncion({
    nombre,
    categoria: "fechas",
    parametros: [p("fecha", "fecha")],
    resultado: "numero",
    descripcion: desc,
    ejemplo: `${nombre}(#FECHA)`,
    implementar: ([f]) => leerFecha(f ?? null)?.[campo] ?? 0,
  });
}
