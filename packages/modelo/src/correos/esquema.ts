/**
 * Correos de las apps (COMUNICACIONES-APPS.md): plantillas que la app envía por el servidor de correo del CLIENTE.
 * Quien quiere enviar (un trigger de Velneo o la web) escribe una fila en la bandeja de salida de la solución
 * (FWK_CORREO_COLA); el cartero (agente o runtime de producción) la lee, rellena la plantilla y la envía. La
 * dirección del remitente y el servidor de correo van en el .env de la app, nunca en la definición.
 */
import { z } from "zod";

const idNodo = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/, "minúscula inicial, letras, números y _");
const idTabla = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "id de tabla de Velneo (mayúsculas, números y _)");

/** La bandeja de salida por defecto. */
export const TABLA_COLA_CORREO = "FWK_CORREO_COLA";

/** Un informe de la app en PDF, adjunto al correo. */
export const AdjuntoCorreo = z
  .object({
    informe: idNodo,
    /** Parámetros del informe: fórmulas con el registro (#CAMPO) y los datos (datos.X). */
    parametros: z.record(idNodo, z.string().max(500)).default({}),
    /** Nombre del fichero, con {{ fórmulas }} (sin «.pdf»). Por defecto, el nombre del informe. */
    nombre: z.string().max(200).optional(),
    /** Si el informe falla: el correo queda en error (por defecto) o sale sin el adjunto. */
    siFalla: z.enum(["error", "sinAdjunto"]).default("error"),
  })
  .strict();
export type AdjuntoCorreo = z.infer<typeof AdjuntoCorreo>;

export const PlantillaCorreo = z
  .object({
    nombre: z.string().min(1).max(120),
    /** Tabla del registro del que sale el correo (TABLA/CLAVE de la fila de la cola): para #CAMPO. */
    tabla: idTabla.optional(),
    /** Texto con {{ fórmulas }}: «Pedido {{ #NUM }} recibido». */
    asunto: z.string().min(1).max(300),
    /** Como la ayuda: párrafos, listas con «- », títulos con «## » y **negrita**; con {{ fórmulas }}. Nunca HTML. */
    cuerpo: z.string().min(1).max(20000),
    /** «Responder a», con {{ fórmulas }} (p. ej. el comercial del cliente). */
    responderA: z.string().max(300).optional(),
    adjunto: AdjuntoCorreo.optional(),
  })
  .strict();
export type PlantillaCorreo = z.infer<typeof PlantillaCorreo>;

export const CorreosApp = z
  .object({
    /** Rol cuya clave usa el cartero (leer la cola y los registros, hacer los informes). Por defecto, el primero. */
    rol: idNodo.optional(),
    /** Nombre que ven los destinatarios («Pedidos ACME»). La dirección va en el .env (CORREO_DE). */
    remitente: z.string().min(1).max(120).optional(),
    /** Como mucho, correos por minuto de esta app (para no quemar el servidor de correo del cliente). */
    porMinuto: z.number().int().min(1).max(600).default(30),
    /** La bandeja de salida en Velneo. */
    tabla: idTabla.default(TABLA_COLA_CORREO),
    plantillas: z.record(idNodo, PlantillaCorreo).default({}),
  })
  .strict();
export type CorreosApp = z.infer<typeof CorreosApp>;

/** Estados de una fila de la cola. */
export const ESTADOS_COLA = ["PENDIENTE", "ENVIANDO", "ENVIADO", "ERROR", "DESCARTADO"] as const;
export type EstadoCola = (typeof ESTADOS_COLA)[number];

/** Minutos de espera antes de cada reintento; después, ERROR. */
export const REINTENTOS_CORREO = [1, 5, 15, 60, 360] as const;
/** Lo que queda ENVIANDO más de esto vuelve a la cola (el cartero se cayó a mitad). */
export const CERROJO_CORREO_MIN = 10;
/** Destinatarios como mucho en cada campo (PARA, CC, CCO). */
export const MAXIMO_DESTINATARIOS = 50;
/** Destinatarios como mucho en un «Enviar correo» desde la web. */
export const MAXIMO_DESTINATARIOS_WEB = 10;

/** El rol del cartero: el que se dice o el primero de la app. */
export const rolCartero = (app: { correos?: CorreosApp | undefined; roles: { id: string }[] }) => app.correos?.rol ?? app.roles[0]?.id ?? null;
