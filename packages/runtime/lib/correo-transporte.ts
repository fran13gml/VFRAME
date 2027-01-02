/**
 * Por dónde salen los correos de una app (COMUNICACIONES-APPS.md §3.5): el servidor de correo DEL CLIENTE, con los
 * datos del .env de la app (en su servidor, como las claves de Velneo). Nunca por nuestra nube ni nuestro Brevo.
 *   CORREO_MODO=smtp     → CORREO_SMTP_HOST, CORREO_SMTP_PUERTO (587), CORREO_SMTP_USUARIO, CORREO_SMTP_CLAVE,
 *                          CORREO_SMTP_TLS (por defecto exige TLS; «no» solo para un relé de la red local)
 *   CORREO_MODO=fichero  → cada correo, un .eml en CORREO_CARPETA (pruebas: se ve el correo sin enviarlo)
 *   CORREO_DE            → dirección del remitente («pedidos@acme.es» o «Pedidos ACME <pedidos@acme.es>»)
 * Sin modo o sin lo que pide, la app no envía: las filas se quedan PENDIENTE y el panel lo dice.
 */
import "server-only";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nodemailer, { type Transporter } from "nodemailer";

export interface MensajeSaliente {
  de: string;
  para: string[];
  cc: string[];
  cco: string[];
  responderA: string[];
  asunto: string;
  texto: string;
  html: string;
  adjuntos: { nombre: string; contenido: Buffer }[];
  /** Cabecera propia para encontrar el correo (la fila de la cola). */
  referencia: string;
}

export interface Transporte {
  modo: "smtp" | "fichero";
  enviar(m: MensajeSaliente): Promise<void>;
}

/** Un fallo del servidor de correo. `permanente`: 5xx (buzón que no existe, remitente rechazado…). */
export class ErrorEnvio extends Error {
  constructor(
    mensaje: string,
    readonly permanente: boolean,
  ) {
    super(mensaje);
  }
}

const RE_DE = /^(?:[^<>@]{1,120}<)?[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}>?$/;

/** El remitente: CORREO_DE tal cual si trae nombre; si no, con el nombre de la app. */
export function remitenteDe(env: Record<string, string | undefined>, nombre: string | undefined): string | null {
  const de = env.CORREO_DE?.trim();
  if (!de || !RE_DE.test(de)) return null;
  if (de.includes("<") || !nombre) return de;
  return `"${nombre.replace(/["\\\r\n]/g, "")}" <${de}>`;
}

/** Qué falta para poder enviar (para el panel), o null si está listo. */
export function faltaParaEnviar(env: Record<string, string | undefined>): string | null {
  const modo = env.CORREO_MODO?.trim();
  if (!modo) return "Falta CORREO_MODO (smtp) en el .env de la app";
  if (modo === "smtp" && !env.CORREO_SMTP_HOST?.trim()) return "Falta CORREO_SMTP_HOST en el .env de la app";
  if (modo === "fichero" && !env.CORREO_CARPETA?.trim()) return "Falta CORREO_CARPETA en el .env de la app";
  if (modo !== "smtp" && modo !== "fichero") return `CORREO_MODO no vale «${modo}» (smtp o fichero)`;
  if (!remitenteDe(env, undefined)) return "Falta CORREO_DE (la dirección del remitente) en el .env de la app";
  return null;
}

const transportes = new Map<string, Transporter>();

function nodemailerDe(env: Record<string, string | undefined>): Transporter {
  const puerto = Number(env.CORREO_SMTP_PUERTO || 587);
  const clave = [env.CORREO_SMTP_HOST, puerto, env.CORREO_SMTP_USUARIO, env.CORREO_SMTP_TLS].join("|");
  let t = transportes.get(clave);
  if (!t) {
    t = nodemailer.createTransport({
      host: env.CORREO_SMTP_HOST!.trim(),
      port: puerto,
      secure: puerto === 465,
      requireTLS: puerto !== 465 && env.CORREO_SMTP_TLS?.trim() !== "no",
      ...(env.CORREO_SMTP_USUARIO ? { auth: { user: env.CORREO_SMTP_USUARIO, pass: env.CORREO_SMTP_CLAVE ?? "" } } : {}),
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 60_000,
      pool: true,
      maxConnections: 2,
    });
    transportes.set(clave, t);
  }
  return t;
}

const sobre = (m: MensajeSaliente) => ({
  from: m.de,
  to: m.para,
  ...(m.cc.length ? { cc: m.cc } : {}),
  ...(m.cco.length ? { bcc: m.cco } : {}),
  ...(m.responderA.length ? { replyTo: m.responderA } : {}),
  subject: m.asunto,
  text: m.texto,
  html: m.html,
  attachments: m.adjuntos.map((a) => ({ filename: a.nombre, content: a.contenido, contentType: "application/pdf" })),
  headers: { "X-Velella-Correo": m.referencia },
});

/** El transporte de la app, o null si no puede enviar (faltaParaEnviar dice qué falta). */
export function transporteDe(env: Record<string, string | undefined>): Transporte | null {
  if (faltaParaEnviar(env)) return null;
  if (env.CORREO_MODO!.trim() === "fichero") {
    const carpeta = env.CORREO_CARPETA!.trim();
    const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
    return {
      modo: "fichero",
      async enviar(m) {
        const r = (await t.sendMail({ ...sobre(m), ...(m.cco.length ? { bcc: m.cco } : {}) })) as { message: Buffer };
        mkdirSync(carpeta, { recursive: true });
        const nombre = `${new Date().toISOString().replace(/[:.]/g, "-")}-${m.referencia.replace(/[^A-Za-z0-9_-]/g, "_")}.eml`;
        const tmp = join(carpeta, `.${nombre}.tmp`);
        writeFileSync(tmp, r.message);
        renameSync(tmp, join(carpeta, nombre));
      },
    };
  }
  const t = nodemailerDe(env);
  return {
    modo: "smtp",
    async enviar(m) {
      try {
        await t.sendMail(sobre(m));
      } catch (e) {
        const x = e as { responseCode?: number; code?: string; message?: string };
        // 5xx: el servidor lo rechaza para siempre (buzón inexistente, remitente no permitido). 4xx y red: reintentar.
        const permanente = typeof x.responseCode === "number" && x.responseCode >= 500 && x.responseCode < 600;
        throw new ErrorEnvio(`${x.responseCode ? `${x.responseCode} ` : ""}${x.code ?? ""} ${String(x.message ?? "").slice(0, 200)}`.trim(), permanente);
      }
    },
  };
}
