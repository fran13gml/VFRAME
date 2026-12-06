/**
 * Errores del conector.
 *
 * La API de instancia de Velneo 38 responde los errores en formato RFC 9457
 * (application/problem+json) con códigos HTTP reales. Ejemplo real (sondeo 1):
 *
 *   { "type": "https://velneo.com/api/problems/400", "title": "Bad Request", "status": 400,
 *     "detail": "Campo de ordenación 'X' no existe en la tabla 'ART_M'.", "error": "…", "message": "…" }
 *
 * Algunos traen además `code` (p. ej. "SCHEMA_UNKNOWN_KEY"), `unknownKeys` o `forbiddenFields`.
 */

/** Cuerpo problem+json tal como lo envía Velneo (campos conocidos; puede traer más). */
export interface ProblemaVelneo {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  error?: string;
  message?: string;
  code?: string;
  unknownKeys?: string[];
  forbiddenFields?: string[];
  [extra: string]: unknown;
}

export interface DatosVelneoError {
  status: number;
  tipo: string;
  mensaje: string;
  metodo: string;
  ruta: string;
  codigo?: string | undefined;
  campos?: string[] | undefined;
  requestId?: string | undefined;
  problema?: ProblemaVelneo | undefined;
}

/**
 * Error de una llamada a Velneo.
 * - `status` 0 = fallo de red o timeout (no llegó respuesta).
 * - `reintentable` solo indica la naturaleza del error; el cliente únicamente reintenta lecturas.
 */
export class VelneoError extends Error {
  override readonly name = "VelneoError";
  readonly status: number;
  readonly tipo: string;
  readonly mensaje: string;
  readonly metodo: string;
  readonly ruta: string;
  readonly codigo: string | undefined;
  readonly campos: string[] | undefined;
  readonly requestId: string | undefined;
  readonly problema: ProblemaVelneo | undefined;

  constructor(d: DatosVelneoError) {
    super(`[Velneo ${d.status || "red"}] ${d.metodo} ${d.ruta}: ${d.mensaje}`);
    this.status = d.status;
    this.tipo = d.tipo;
    this.mensaje = d.mensaje;
    this.metodo = d.metodo;
    this.ruta = d.ruta;
    this.codigo = d.codigo;
    this.campos = d.campos;
    this.requestId = d.requestId;
    this.problema = d.problema;
  }

  get reintentable(): boolean {
    if (this.tipo === "certificado") return false;
    return this.status === 0 || this.status === 429 || this.status === 503;
  }

  /** 504 en un proceso: Velneo sigue ejecutándolo aunque la ruta haya cortado. */
  get procesoEnCurso(): boolean {
    return this.status === 504;
  }
}

/** Error de uso del conector (argumentos inválidos). No se llega a llamar a Velneo. */
export class ErrorUsoConector extends Error {
  override readonly name = "ErrorUsoConector";
}

const TIPOS_GENERICOS: Record<number, string> = {
  400: "Petición incorrecta",
  401: "Credencial ausente o no válida",
  403: "Operación no permitida",
  404: "No encontrado o no permitido",
  405: "Método no permitido",
  409: "Clave duplicada",
  413: "Cuerpo demasiado grande",
  415: "El cuerpo debe ser JSON",
  429: "Demasiadas peticiones",
  503: "Servicio no disponible",
  504: "Tiempo máximo de la ruta superado",
};

/** Convierte una respuesta HTTP no satisfactoria en VelneoError. Nunca lanza. */
export function errorDesdeRespuesta(params: {
  status: number;
  cuerpo: string;
  metodo: string;
  ruta: string;
  requestId?: string | undefined;
}): VelneoError {
  const { status, cuerpo, metodo, ruta, requestId } = params;
  let problema: ProblemaVelneo | undefined;
  try {
    const p: unknown = cuerpo ? JSON.parse(cuerpo) : undefined;
    if (p && typeof p === "object" && !Array.isArray(p)) problema = p as ProblemaVelneo;
  } catch {
    problema = undefined;
  }

  const mensajeVelneo = problema?.detail ?? problema?.message ?? problema?.error ?? problema?.title;
  let mensaje = mensajeVelneo ?? (cuerpo.trim().slice(0, 300) || TIPOS_GENERICOS[status] || `HTTP ${status}`);
  if (status === 504) mensaje = `${mensaje} (si era un proceso, sigue ejecutándose en Velneo)`;

  const campos = problema?.forbiddenFields ?? problema?.unknownKeys;
  return new VelneoError({
    status,
    tipo: problema?.type ?? `http-${status}`,
    mensaje,
    metodo,
    ruta,
    codigo: problema?.code,
    campos: Array.isArray(campos) ? campos.map(String) : undefined,
    requestId,
    problema,
  });
}

/** Códigos de Node que indican un problema de certificado: reintentar no sirve. */
const CODIGOS_CERTIFICADO = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

/** fetch de Node envuelve el motivo real en `cause` ("fetch failed" no dice nada). */
function causaReal(causa: unknown): { codigo: string | undefined; detalle: string } {
  let e: unknown = causa;
  let codigo: string | undefined;
  let detalle = causa instanceof Error ? causa.message : String(causa);
  for (let i = 0; i < 4 && e instanceof Error; i++) {
    const c = (e as Error & { code?: unknown }).code;
    if (typeof c === "string") codigo = c;
    if (e !== causa) detalle = e.message;
    e = (e as Error & { cause?: unknown }).cause;
  }
  return { codigo, detalle };
}

export function errorDeRed(metodo: string, ruta: string, causa: unknown): VelneoError {
  const esTimeout = causa instanceof Error && (causa.name === "TimeoutError" || causa.name === "AbortError");
  if (esTimeout) {
    return new VelneoError({ status: 0, tipo: "timeout", mensaje: "Velneo no respondió a tiempo", metodo, ruta });
  }
  const { codigo, detalle } = causaReal(causa);
  const esCertificado = codigo !== undefined && CODIGOS_CERTIFICADO.has(codigo);
  return new VelneoError({
    status: 0,
    tipo: esCertificado ? "certificado" : "red",
    mensaje: esCertificado
      ? `Certificado del servidor no aceptado (${codigo}). Ver README: NODE_EXTRA_CA_CERTS`
      : `No se pudo conectar con Velneo: ${detalle}${codigo ? ` (${codigo})` : ""}`,
    metodo,
    ruta,
    codigo,
  });
}
