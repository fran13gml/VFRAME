/**
 * Cuentas del calendario, sin zona horaria: Velneo da las fechas como texto ISO sin «Z» (hora local de la instancia,
 * HALLAZGOS-API-V38-FILTROS §5), así que se trabaja con el texto y se calcula en UTC solo para sumar días. La semana
 * empieza el lunes (España).
 */
export type VistaCalendario = "mes" | "semana" | "dia" | "agenda";

const ISO_DIA = /^\d{4}-\d{2}-\d{2}$/;
const aFecha = (iso: string) => new Date(`${iso}T00:00:00Z`);
const aIso = (d: Date) => d.toISOString().slice(0, 10);

export function esDia(v: unknown): v is string {
  return typeof v === "string" && ISO_DIA.test(v) && !Number.isNaN(aFecha(v).getTime());
}

export function sumarDias(iso: string, n: number): string {
  const d = aFecha(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return aIso(d);
}

/** Lunes = 0 … domingo = 6. */
export const diaSemana = (iso: string) => (aFecha(iso).getUTCDay() + 6) % 7;
export const lunesDe = (iso: string) => sumarDias(iso, -diaSemana(iso));

export function diasEntre(a: string, b: string): number {
  return Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86400000);
}

/** Días que enseña una vista (el mes: 6 semanas completas de lunes a domingo). */
export function diasVista(vista: VistaCalendario, fecha: string, finDeSemana = true): string[] {
  let desde: string;
  let n: number;
  if (vista === "mes") {
    desde = lunesDe(`${fecha.slice(0, 8)}01`);
    n = 42;
  } else if (vista === "semana") {
    desde = lunesDe(fecha);
    n = 7;
  } else if (vista === "dia") {
    desde = fecha;
    n = 1;
  } else {
    desde = fecha;
    n = 31;
  }
  const dias = Array.from({ length: n }, (_, i) => sumarDias(desde, i));
  return finDeSemana || vista === "dia" ? dias : dias.filter((d) => diaSemana(d) < 5);
}

/** Periodo anterior o siguiente de la vista. */
export function moverPeriodo(vista: VistaCalendario, fecha: string, sentido: 1 | -1): string {
  if (vista === "mes") {
    const d = aFecha(`${fecha.slice(0, 8)}01`);
    d.setUTCMonth(d.getUTCMonth() + sentido);
    return aIso(d);
  }
  return sumarDias(fecha, sentido * (vista === "semana" ? 7 : vista === "dia" ? 1 : 30));
}

/** Rango que se pide a Velneo (filtro between): del primer día a las 00:00 al último a las 23:59:59.999. */
export function rangoFiltro(dias: readonly string[], conHora: boolean): [string, string] {
  const a = dias[0]!;
  const b = dias.at(-1)!;
  return conHora ? [`${a}T00:00:00`, `${b}T23:59:59.999`] : [a, b];
}

export interface Tramo {
  dia: string;
  /** Minutos desde las 00:00 (null = todo el día o campo solo fecha). */
  desde: number | null;
  hasta: number | null;
}

const minutos = (v: string) => {
  const m = /T(\d{2}):(\d{2})/.exec(v);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Días (y horas) que ocupa un registro, recortado a los días de la vista. */
export function tramosEvento(inicio: unknown, fin: unknown, dias: readonly string[]): Tramo[] {
  if (typeof inicio !== "string" || !esDia(inicio.slice(0, 10))) return [];
  const di = inicio.slice(0, 10);
  const df = typeof fin === "string" && esDia(fin.slice(0, 10)) && fin.slice(0, 10) >= di ? fin.slice(0, 10) : di;
  const mi = minutos(inicio);
  const mf = typeof fin === "string" ? minutos(fin) : null;
  const visibles = new Set(dias);
  const out: Tramo[] = [];
  for (let d = di, i = 0; d <= df && i < 400; d = sumarDias(d, 1), i++) {
    if (!visibles.has(d)) continue;
    const unDia = di === df;
    out.push({
      dia: d,
      desde: mi === null ? null : d === di ? mi : 0,
      hasta: mi === null ? null : unDia ? (mf ?? mi + 60) : d === df ? (mf ?? 24 * 60) : 24 * 60,
    });
  }
  return out;
}

/** Nuevas fechas al mover un evento a otro día (y hora): conserva la duración y el formato de cada campo. */
export function fechasMovidas(inicio: string, fin: unknown, nuevoDia: string, nuevaHora?: string | null): { inicio: string; fin: string | null } {
  const conHora = /T\d{2}:\d{2}/.test(inicio);
  const hora = conHora ? (nuevaHora && /^\d{2}:\d{2}$/.test(nuevaHora) ? `${nuevaHora}:00` : inicio.slice(11, 19) || "00:00:00") : "";
  const nuevoInicio = conHora ? `${nuevoDia}T${hora}` : nuevoDia;
  if (typeof fin !== "string" || !fin) return { inicio: nuevoInicio, fin: null };
  if (/T\d{2}:\d{2}/.test(fin) && conHora) {
    const ms = new Date(`${fin.slice(0, 19)}Z`).getTime() - new Date(`${inicio.slice(0, 19)}Z`).getTime();
    const f = new Date(new Date(`${nuevoInicio}Z`).getTime() + Math.max(0, ms));
    return { inicio: nuevoInicio, fin: f.toISOString().slice(0, 19) };
  }
  return { inicio: nuevoInicio, fin: sumarDias(nuevoDia, Math.max(0, diasEntre(inicio.slice(0, 10), fin.slice(0, 10)))) };
}
