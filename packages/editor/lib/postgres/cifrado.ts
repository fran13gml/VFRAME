/**
 * Cifrado de secretos en la base de datos (NUBE-MINIMA.md §3.4): AES-256-GCM con una clave maestra que solo está en
 * el servidor (`VFRAME_CLAVE_MAESTRA`, 32 bytes en base64). Cada valor lleva su vector aleatorio y su etiqueta; además
 * va ligado a su sitio (espacio, app, nombre): un valor copiado a otra fila no se puede descifrar.
 *
 *   formato: 1 byte de versión (1) · 12 de vector · 16 de etiqueta · cifrado
 */
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function clave(): Buffer {
  const b = Buffer.from(process.env.VFRAME_CLAVE_MAESTRA ?? "", "base64");
  if (b.length !== 32) throw new Error("VFRAME_CLAVE_MAESTRA tiene que ser 32 bytes en base64 (openssl rand -base64 32)");
  return b;
}

export function cifrar(texto: string, sitio: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave(), iv);
  c.setAAD(Buffer.from(sitio, "utf8"));
  const cifrado = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), cifrado]);
}

export function descifrar(datos: Buffer, sitio: string): string {
  if (datos[0] !== 1 || datos.length < 29) throw new Error("Secreto con un formato desconocido");
  const d = createDecipheriv("aes-256-gcm", clave(), datos.subarray(1, 13));
  d.setAAD(Buffer.from(sitio, "utf8"));
  d.setAuthTag(datos.subarray(13, 29));
  return Buffer.concat([d.update(datos.subarray(29)), d.final()]).toString("utf8");
}
