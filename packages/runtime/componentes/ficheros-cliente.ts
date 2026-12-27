"use client";
/**
 * Ficheros en el navegador (DISCO-VIRTUAL.md): subir como bytes (sin base64 en JSON) y traer como Blob. Lo usan los
 * comandos de disco (Anfitrion), el explorador de disco y los documentos.
 */
import type { Fichero } from "@velneo-builder/modelo";

export class ErrorFichero extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string | number,
  ) {
    super(mensaje);
  }
}

type Respuesta = { ok: boolean; mensaje?: string; codigo?: string | number; [k: string]: unknown };

function sesionCaducada(codigo: unknown) {
  if (codigo === "sesion") window.location.href = `/entrar?volver=${encodeURIComponent(window.location.pathname)}`;
}

async function comoJson(r: Response): Promise<Respuesta> {
  const j = (await r.json().catch(() => ({ ok: false, mensaje: `Error ${r.status}`, codigo: r.status }))) as Respuesta;
  if (!j.ok) {
    sesionCaducada(j.codigo);
    throw new ErrorFichero(j.mensaje ?? `Error ${r.status}`, j.codigo ?? r.status);
  }
  return j;
}

/**
 * Tiempo máximo de una petición de ficheros. El servidor espera a Velneo hasta 2 minutos por proceso: aquí un poco
 * más, para que llegue su mensaje; si ni así, se dice claramente en vez de quedarse en «Subiendo…».
 */
const PLAZO_MS = 150_000;
const PLAZO_JSON_MS = 60_000;

async function conPlazo(url: string, init: RequestInit, ms: number): Promise<Response> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: c.signal });
  } catch (e) {
    if (c.signal.aborted) throw new ErrorFichero(`Velneo no ha contestado en ${Math.round(ms / 1000)} s. Puede que el servidor esté ocupado: revisa en vAdmin si hay un proceso FWK_DISCO colgado y vuelve a probar`, "plazo");
    throw new ErrorFichero(e instanceof Error ? `Sin conexión con la app: ${e.message}` : "Sin conexión con la app", "red");
  } finally {
    clearTimeout(t);
  }
}

/** POST JSON → JSON (con ok). */
export async function pedirJson(url: string, cuerpo: unknown): Promise<Respuesta> {
  const r = await conPlazo(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }, PLAZO_JSON_MS);
  return comoJson(r);
}

/** Sube un fichero como bytes; los datos de la petición van en la cabecera x-vframe-ficheros. */
export async function enviarFichero(url: string, datos: Record<string, unknown>, fichero: Blob): Promise<Respuesta> {
  const r = await conPlazo(
    url,
    {
      method: "POST",
      headers: { "content-type": "application/octet-stream", "x-vframe-ficheros": encodeURIComponent(JSON.stringify(datos)) },
      body: fichero,
    },
    PLAZO_MS,
  );
  return comoJson(r);
}

/** POST JSON → fichero (Blob) con su nombre y tipo. */
export async function traerFichero(url: string, cuerpo: unknown): Promise<{ blob: Blob; nombre: string; tipo: string }> {
  const r = await conPlazo(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }, PLAZO_MS);
  if (!r.ok || (r.headers.get("content-type") ?? "").startsWith("application/json")) await comoJson(r);
  const blob = await r.blob();
  const nombre = decodeURIComponent(r.headers.get("x-vframe-nombre") ?? "fichero");
  return { blob, nombre, tipo: blob.type || "application/octet-stream" };
}

/** Variable fichero ({ nombre, tipo, tamano, datos «data:…;base64,…» }) → Blob. */
export function ficheroABlob(f: Fichero): Blob {
  const b64 = f.datos.slice(f.datos.indexOf(",") + 1);
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return new Blob([u], { type: f.tipo || "application/octet-stream" });
}

/** Blob → variable fichero. */
export function blobAFichero(blob: Blob, nombre: string, tipo = blob.type): Promise<Fichero> {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok({ nombre, tipo: tipo || "application/octet-stream", tamano: blob.size, datos: String(lector.result).replace(/^data:[^;,]*/, `data:${tipo || "application/octet-stream"}`) });
    lector.onerror = () => mal(lector.error ?? new Error("No se pudo leer el fichero"));
    lector.readAsDataURL(blob);
  });
}

export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** PDF e imágenes se enseñan en el visor; lo demás se descarga. */
export const seVe = (tipo: string) => /^(application\/pdf|image\/(png|jpeg|gif|webp))/.test(tipo);

export function textoTamano(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0).replace(".", ",")} KB`;
  return `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB`;
}

/** «2026-12-27T13:24:31…» → «27/12/2026 13:24». */
export function textoFecha(v: string | null | undefined): string {
  if (!v) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}` : v;
}

/** ¿Encaja con <input accept>? («image/*,.pdf»). */
export function aceptado(filtro: string | undefined, f: File): boolean {
  const partes = (filtro ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!partes.length) return true;
  const n = f.name.toLowerCase();
  const t = (f.type || "").toLowerCase();
  return partes.some((p) => (p.startsWith(".") ? n.endsWith(p) : p.endsWith("/*") ? t.startsWith(p.slice(0, -1)) : t === p));
}
