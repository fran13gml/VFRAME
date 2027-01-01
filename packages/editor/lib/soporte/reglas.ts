/**
 * Soporte (E4): las reglas del tablero, sin base de datos (NUBE-MINIMA.md §10). Se prueban solas.
 *
 * Columnas: Nueva → En análisis → En curso → En revisión → Publicada → Cerrada.
 * Pasos automáticos:
 *   · crear una propuesta desde la incidencia → En curso (si estaba antes);
 *   · «Pedir revisión» en la propuesta → En revisión;
 *   · publicar una versión con la propuesta fusionada → Publicada (y se avisa al cliente);
 *   · el cliente confirma → Cerrada; dice que sigue → En análisis (+1 reapertura);
 *   · 7 días en Publicada sin que el cliente conteste → Cerrada;
 *   · el cliente escribe en una cerrada → se reabre (En análisis, +1 reapertura).
 */

export const ESTADOS = ["nueva", "analisis", "curso", "revision", "publicada", "cerrada"] as const;
export type EstadoIncidencia = (typeof ESTADOS)[number];
export const NOMBRE_ESTADO: Record<EstadoIncidencia, string> = {
  nueva: "Nueva",
  analisis: "En análisis",
  curso: "En curso",
  revision: "En revisión",
  publicada: "Publicada",
  cerrada: "Cerrada",
};

export const TIPOS = ["sin-clasificar", "fallo-app", "fallo-velneo", "datos", "duda", "peticion"] as const;
export type TipoIncidencia = (typeof TIPOS)[number];
export const NOMBRE_TIPO: Record<TipoIncidencia, string> = {
  "sin-clasificar": "Sin clasificar",
  "fallo-app": "Fallo de la app",
  "fallo-velneo": "Fallo de Velneo",
  datos: "Datos",
  duda: "Duda",
  peticion: "Petición",
};

/** Lo que elige quien informa desde la app. */
export const MOTIVOS = ["no-funciona", "duda", "cambio"] as const;
export type MotivoIncidencia = (typeof MOTIVOS)[number];
export const NOMBRE_MOTIVO: Record<MotivoIncidencia, string> = { "no-funciona": "Algo no funciona", duda: "Tengo una duda", cambio: "Quiero pedir un cambio" };
/** Clasificación de partida según lo que eligió el cliente (el equipo la cambia). */
export const TIPO_INICIAL: Record<MotivoIncidencia, TipoIncidencia> = { "no-funciona": "sin-clasificar", duda: "duda", cambio: "peticion" };

export const DIAS_CIERRE = 7;

const orden = (e: EstadoIncidencia) => ESTADOS.indexOf(e);

/** Al crear una propuesta enlazada: En curso, si la incidencia estaba antes en el tablero. */
export const trasCrearPropuesta = (e: EstadoIncidencia): EstadoIncidencia => (orden(e) < orden("curso") ? "curso" : e);

/** Al pedir revisión de la propuesta: En revisión, si no está ya más adelante. */
export const trasPedirRevision = (e: EstadoIncidencia): EstadoIncidencia => (orden(e) < orden("revision") ? "revision" : e);

/** ¿Pasa a Publicada al publicar una versión? Solo las que esperan su propuesta, y si esta ya está fusionada. */
export const sePublica = (e: EstadoIncidencia, propuestaFusionada: boolean) => propuestaFusionada && (e === "curso" || e === "revision" || e === "analisis");

export type RespuestaCliente = "mensaje" | "resuelto" | "sigue";

/** Lo que pasa cuando el cliente escribe. */
export function trasCliente(e: EstadoIncidencia, r: RespuestaCliente): { estado: EstadoIncidencia; reabre: boolean } {
  if (e === "publicada" && r === "resuelto") return { estado: "cerrada", reabre: false };
  if ((e === "publicada" && r === "sigue") || e === "cerrada") return { estado: "analisis", reabre: true };
  return { estado: e, reabre: false };
}

/** ¿Se cierra sola? En Publicada más de DIAS_CIERRE días sin que el cliente haya escrito después. */
export function caduca(e: EstadoIncidencia, publicada: Date | null, ultimoCliente: Date | null, ahora = new Date()): boolean {
  if (e !== "publicada" || !publicada) return false;
  if (ultimoCliente && ultimoCliente > publicada) return false;
  return ahora.getTime() - publicada.getTime() > DIAS_CIERRE * 86_400_000;
}

/**
 * Quita lo que parece un dato de un texto técnico (errores para el contexto): números, correos y lo que va entre
 * comillas. Así el contexto lleva la forma del error, no los valores del cliente.
 */
export function sinDatos(texto: string, max = 160): string {
  return texto
    .replace(/(["'«“])[^"'»”]{0,200}(["'»”])/g, "«…»")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "«correo»")
    .replace(/\d[\d.,:/-]*/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export interface Metricas {
  abiertas: number;
  /** Horas hasta la primera respuesta del equipo (mediana), de las que la tienen. */
  primeraRespuestaHoras: number | null;
  /** Días hasta Publicada (mediana), de las publicadas o cerradas. */
  resolucionDias: number | null;
  reaperturas: number;
  porTipo: Record<string, number>;
  porApp: Record<string, number>;
}

const mediana = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Métricas del SERVICIO (no de personas): por app y por tipo, sin nombres. */
export function metricas(
  lista: readonly { estado: EstadoIncidencia; tipo: string; app: string; creada: Date; primeraRespuesta: Date | null; publicada: Date | null; reaperturas: number }[],
): Metricas {
  const porTipo: Record<string, number> = {};
  const porApp: Record<string, number> = {};
  for (const i of lista) {
    porTipo[i.tipo] = (porTipo[i.tipo] ?? 0) + 1;
    porApp[i.app] = (porApp[i.app] ?? 0) + 1;
  }
  const r1 = lista.filter((i) => i.primeraRespuesta).map((i) => (i.primeraRespuesta!.getTime() - i.creada.getTime()) / 3_600_000);
  const res = lista.filter((i) => i.publicada).map((i) => (i.publicada!.getTime() - i.creada.getTime()) / 86_400_000);
  const redondear = (n: number | null, d = 1) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
  return {
    abiertas: lista.filter((i) => i.estado !== "cerrada").length,
    primeraRespuestaHoras: redondear(mediana(r1)),
    resolucionDias: redondear(mediana(res)),
    reaperturas: lista.reduce((t, i) => t + i.reaperturas, 0),
    porTipo,
    porApp,
  };
}
