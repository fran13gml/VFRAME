/**
 * Certificado del vServer POR CONEXIÓN (N1.4). Sustituye a poner NODE_TLS_REJECT_UNAUTHORIZED=0 en todo el proceso,
 * que apagaba la comprobación para cualquier otra conexión (la IA, otros vServer, otras apps del mismo editor).
 *
 * Variables del .env de la app (o del servidor):
 *   · VELNEO_CA=<PEM o PEM en base64>  → se confía en ESA autoridad (o certificado) para esta conexión. Lo bueno para el certificado propio del vServer.
 *   · VELNEO_CERTIFICADO=sin-comprobar → no se comprueba el certificado de esta conexión. Solo para pruebas.
 *   · NODE_TLS_REJECT_UNAUTHORIZED=0   → se lee como la anterior (.env antiguos), pero ya NO toca el proceso.
 * Sin ninguna: fetch normal, con la comprobación de siempre.
 *
 * Solo servidor (Node): va en su propia entrada (`@velneo-builder/conector/certificado`) para no meter undici en el navegador.
 */
import { Agent, fetch as fetchUndici } from "undici";

export type ModoCertificado = { tipo: "normal" } | { tipo: "autoridad"; ca: string } | { tipo: "sin-comprobar" };

/** Qué hacer con el certificado según las variables de una conexión. */
export function modoCertificado(env: Record<string, string | undefined>): ModoCertificado {
  const ca = env.VELNEO_CA?.trim();
  if (ca) return { tipo: "autoridad", ca: ca.includes("BEGIN CERTIFICATE") ? ca.replace(/\\n/g, "\n") : Buffer.from(ca, "base64").toString("utf8") };
  if (env.VELNEO_CERTIFICADO === "sin-comprobar" || env.NODE_TLS_REJECT_UNAUTHORIZED === "0") return { tipo: "sin-comprobar" };
  return { tipo: "normal" };
}

export const sinComprobar = (env: Record<string, string | undefined>): boolean => modoCertificado(env).tipo === "sin-comprobar";

const agentes = new Map<string, Agent>();

function agente(m: Exclude<ModoCertificado, { tipo: "normal" }>): Agent {
  const k = m.tipo === "autoridad" ? `ca:${m.ca}` : "sin-comprobar";
  let a = agentes.get(k);
  if (!a) {
    if (m.tipo === "autoridad") {
      if (!m.ca.includes("BEGIN CERTIFICATE")) throw new Error("VELNEO_CA no es un certificado PEM (ni en texto ni en base64)");
      // El certificado propio de Velneo suele no llevar el nombre del servidor: se comprueba la firma, no el nombre.
      a = new Agent({ connect: { ca: m.ca, checkServerIdentity: () => undefined } });
    } else a = new Agent({ connect: { rejectUnauthorized: false } });
    agentes.set(k, a);
  }
  return a;
}

/** fetch para una conexión a Velneo según sus variables; `undefined` = el fetch normal. */
export function fetchDeConexion(env: Record<string, string | undefined>): typeof fetch | undefined {
  const m = modoCertificado(env);
  if (m.tipo === "normal") return undefined;
  const dispatcher = agente(m);
  return ((input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    fetchUndici(input as Parameters<typeof fetchUndici>[0], { ...(init as object), dispatcher } as Parameters<typeof fetchUndici>[1])) as unknown as typeof fetch;
}
