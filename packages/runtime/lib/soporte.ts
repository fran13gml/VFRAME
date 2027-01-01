/**
 * Soporte (E4, NUBE-MINIMA.md §10): el botón «Ayuda» de las apps publicadas. El navegador habla solo con ESTE
 * servidor; este servidor habla con la nube de Velella con el token que le entregó el editor al publicar
 * (soporte.json, junto a las versiones). Sin ese fichero, o apagado, no hay botón.
 */
import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { basePublicadas } from "./publicadas-carpeta";

export interface ConfSoporte {
  url: string;
  token: string;
  activo: boolean;
}

const fichero = () => {
  const b = basePublicadas();
  return b ? join(b, "soporte.json") : null;
};

/** El de un runtime de una app (VFRAME_PUBLICADAS) o, con `base`, el de una app del agente. */
export function leerSoporte(base?: string): ConfSoporte | null {
  const f = base ? join(base, "soporte.json") : fichero();
  if (!f || !existsSync(f)) return null;
  try {
    const d = JSON.parse(readFileSync(f, "utf8")) as Partial<ConfSoporte>;
    return typeof d.url === "string" && typeof d.token === "string" ? { url: d.url, token: d.token, activo: d.activo !== false } : null;
  } catch {
    return null;
  }
}

/** Valida y guarda lo que manda el editor. Devuelve el motivo si no vale. */
export function guardarSoporte(crudo: unknown): string | null {
  const f = fichero();
  if (!f) return "Este servidor no está en modo producción (VFRAME_PUBLICADAS)";
  return guardarEn(f, crudo);
}

/** El agente guarda el canal de cada app en su carpeta (lo da la nube en cada vuelta). */
export function guardarSoporteEn(base: string, crudo: unknown): string | null {
  return guardarEn(join(base, "soporte.json"), crudo);
}

function guardarEn(f: string, crudo: unknown): string | null {
  const d = (crudo ?? {}) as Record<string, unknown>;
  let url: URL;
  try {
    url = new URL(String(d.url));
  } catch {
    return "Dirección de soporte no válida";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "Dirección de soporte no válida";
  if (typeof d.token !== "string" || d.token.length < 30 || d.token.length > 100) return "Token de soporte no válido";
  const conf: ConfSoporte = { url: url.toString().replace(/\/$/, ""), token: d.token, activo: d.activo !== false };
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(conf), { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, f);
  return null;
}

/** Quita lo que pueda ser un dato de negocio de un mensaje de error: correos, textos entre comillas y números. */
export function sinDatos(texto: string, max = 160): string {
  return texto
    .replace(/(["'«“])[^"'»”]{0,200}(["'»”])/g, "«…»")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "«correo»")
    .replace(/\d[\d.,:/-]*/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Llama a la nube. Devuelve la respuesta tal cual (JSON) o un error legible. */
export async function llamarNube(conf: ConfSoporte, cuerpo: Record<string, unknown>, f: typeof fetch = fetch): Promise<{ status: number; datos: Record<string, unknown> }> {
  try {
    const r = await f(`${conf.url}/api/soporte`, {
      method: "POST",
      headers: { authorization: `Bearer ${conf.token}`, "content-type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    });
    const datos = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: r.status, datos };
  } catch {
    return { status: 502, datos: { ok: false, error: "No se puede hablar con el soporte ahora mismo. Inténtalo en un rato." } };
  }
}
