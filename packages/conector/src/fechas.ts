/**
 * Fechas de Velneo 38.
 *
 * Sondeo 2: la API devuelve fecha-hora en HORA LOCAL de la instancia y SIN zona
 * ("2026-12-06T21:44:24.000" para un alta hecha a las 21:44 en Madrid). Las fechas puras
 * llegan con el mismo formato. El conector NO las convierte por su cuenta: estas utilidades
 * lo hacen solo cuando se les da la zona horaria IANA de la instancia (configuración de la app).
 */

const PATRON = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;

export type FechaVelneo = string;

function desfaseMs(zona: string, instante: number): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instante));
  const v = (t: string) => Number(partes.find((p) => p.type === t)?.value);
  const comoUtc = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second"));
  return comoUtc - Math.floor(instante / 1000) * 1000;
}

/** "2026-12-06T21:44:24.000" + "Europe/Madrid" → Date (instante real). null si el texto está vacío. */
export function fechaVelneoADate(texto: FechaVelneo | null | undefined, zona: string): Date | null {
  if (!texto) return null;
  const m = PATRON.exec(texto);
  if (!m) throw new RangeError(`Fecha de Velneo no reconocida: "${texto}"`);
  const [, a, mes, d, h = "0", mi = "0", s = "0", ms = "0"] = m;
  const pared = Date.UTC(+a!, +mes! - 1, +d!, +h, +mi, +s, +ms.padEnd(3, "0"));
  // Dos pasadas para acertar en los cambios de horario.
  let instante = pared - desfaseMs(zona, pared);
  instante = pared - desfaseMs(zona, instante);
  return new Date(instante);
}

/** Date → texto Velneo en la zona de la instancia ("YYYY-MM-DDTHH:mm:ss.sss"). */
export function dateAFechaVelneo(fecha: Date, zona: string): FechaVelneo {
  const instante = fecha.getTime();
  const local = new Date(instante + desfaseMs(zona, instante));
  return local.toISOString().slice(0, 23);
}
