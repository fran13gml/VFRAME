/**
 * Correo saliente (NUBE-MINIMA.md §11). Tres modos, con VFRAME_CORREO:
 *   · smtp     → por el proveedor (Brevo): VFRAME_SMTP_HOST, VFRAME_SMTP_PUERTO (587), VFRAME_SMTP_USUARIO,
 *                VFRAME_SMTP_CLAVE y VFRAME_CORREO_DE («Velella <avisos@tentacode.es>»);
 *   · fichero  → cada correo, un .json en VFRAME_CORREO_CARPETA (pruebas);
 *   · apagado  → no se envía nada (por defecto): todo funciona igual, con enlaces para copiar.
 * Un correo que no se puede enviar nunca rompe lo que lo provocó: se apunta en el registro del proceso y sigue.
 * Lo que escribe un cliente en «Ayuda» no va nunca en un correo (pasa por un tercero): solo números y nombres de apps.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nodemailer, { type Transporter } from "nodemailer";

export type ModoCorreo = "smtp" | "fichero" | "apagado";

export interface Correo {
  para: string;
  asunto: string;
  /** Párrafos del cuerpo (texto plano; se escapan para el HTML). */
  parrafos: string[];
  /** Botón con el enlace principal. */
  enlace?: { texto: string; url: string };
  /** Pie (por qué le llega). */
  pie?: string;
}

export function modoCorreo(): ModoCorreo {
  const m = process.env.VFRAME_CORREO;
  if (m === "smtp" && process.env.VFRAME_SMTP_HOST) return "smtp";
  if (m === "fichero" && process.env.VFRAME_CORREO_CARPETA) return "fichero";
  return "apagado";
}

export const correoActivo = () => modoCorreo() !== "apagado";

const escapar = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Texto plano y HTML sencillo (se lee bien en cualquier cliente de correo, sin imágenes externas). */
export function componer(c: Correo): { texto: string; html: string } {
  const texto = [...c.parrafos, ...(c.enlace ? [`${c.enlace.texto}: ${c.enlace.url}`] : []), ...(c.pie ? ["", "—", c.pie] : [])].join("\n\n");
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4f5f7;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 18px;font-weight:700;letter-spacing:.08em;font-size:13px">VELELLA</p>
${c.parrafos.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${escapar(p)}</p>`).join("\n")}
${c.enlace ? `<p style="margin:22px 0"><a href="${escapar(c.enlace.url)}" style="background:#c2410c;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;display:inline-block">${escapar(c.enlace.texto)}</a></p><p style="margin:0 0 14px;font-size:12px;color:#6b7280;word-break:break-all">${escapar(c.enlace.url)}</p>` : ""}
${c.pie ? `<p style="margin:22px 0 0;font-size:12px;color:#6b7280">${escapar(c.pie)}</p>` : ""}
</div></body></html>`;
  return { texto, html };
}

let transporte: Transporter | null = null;
function smtp(): Transporter {
  if (!transporte) {
    const puerto = Number(process.env.VFRAME_SMTP_PUERTO ?? 587);
    transporte = nodemailer.createTransport({
      host: process.env.VFRAME_SMTP_HOST,
      port: puerto,
      secure: puerto === 465,
      requireTLS: puerto !== 465,
      ...(process.env.VFRAME_SMTP_USUARIO ? { auth: { user: process.env.VFRAME_SMTP_USUARIO, pass: process.env.VFRAME_SMTP_CLAVE ?? "" } } : {}),
    });
  }
  return transporte;
}

const valido = (email: string) => /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email);

/** Envía y espera. Devuelve si salió (false si está apagado, la dirección no vale o el proveedor falla). */
export async function enviarCorreo(c: Correo): Promise<boolean> {
  const modo = modoCorreo();
  if (modo === "apagado" || !valido(c.para)) return false;
  const { texto, html } = componer(c);
  const de = process.env.VFRAME_CORREO_DE ?? "Velella <no-responder@localhost>";
  try {
    if (modo === "fichero") {
      const dir = process.env.VFRAME_CORREO_CARPETA!;
      mkdirSync(dir, { recursive: true });
      const nombre = `${Date.now()}-${randomBytes(4).toString("hex")}.json`;
      // Se escribe entero y luego se renombra: quien lea la carpeta nunca ve uno a medias.
      writeFileSync(join(dir, `.${nombre}`), JSON.stringify({ de, para: c.para, asunto: c.asunto, texto, html, enlace: c.enlace?.url ?? null }), { mode: 0o600 });
      renameSync(join(dir, `.${nombre}`), join(dir, nombre));
      return true;
    }
    await smtp().sendMail({ from: de, to: c.para, subject: c.asunto, text: texto, html });
    return true;
  } catch (e) {
    console.error(`[velella] correo a ${c.para.replace(/^(.).*@/, "$1…@")}: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

/** Para avisos: no se espera ni puede fallar. */
export function enviarSinEsperar(c: Correo): void {
  void enviarCorreo(c).catch(() => undefined);
}
