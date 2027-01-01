/**
 * Segundo factor con app (TOTP, RFC 6238): códigos de 6 cifras cada 30 s con HMAC-SHA1, como Google Authenticator,
 * Microsoft Authenticator o 1Password. Sin dependencias.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(b: Buffer): string {
  let bits = 0;
  let valor = 0;
  let out = "";
  for (const byte of b) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALFABETO[(valor << (5 - bits)) & 31];
  return out;
}

export function desdeBase32(t: string): Buffer {
  const limpio = t.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let valor = 0;
  const out: number[] = [];
  for (const c of limpio) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) throw new Error("Clave de segundo factor no válida");
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Secreto nuevo (20 bytes, como recomienda el RFC 4226), en base32 para la app. */
export const nuevoSecretoTotp = () => base32(randomBytes(20));

/** El código de un momento (segundos desde 1970). */
export function codigoTotp(secreto: Buffer, segundos: number, cifras = 6, paso = 30): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(segundos / paso)));
  const h = createHmac("sha1", secreto).update(contador).digest();
  const o = h[h.length - 1]! & 0xf;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 10 ** cifras).padStart(cifras, "0");
}

/**
 * ¿Vale el código? Se aceptan el periodo actual y el anterior o siguiente (relojes un poco desajustados). Devuelve el
 * periodo que valió, para no aceptar dos veces el mismo código.
 */
export function comprobarTotp(secretoBase32: string, codigo: string, ahora = Date.now() / 1000): number | null {
  const c = codigo.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const s = desdeBase32(secretoBase32);
  for (const d of [0, -1, 1]) {
    const t = ahora + d * 30;
    const esperado = Buffer.from(codigoTotp(s, t));
    if (timingSafeEqual(esperado, Buffer.from(c))) return Math.floor(t / 30);
  }
  return null;
}

/** El enlace que leen las apps (lo que va dentro del QR). */
export function urlOtpauth(secretoBase32: string, email: string, emisor = "Velella"): string {
  const etiqueta = encodeURIComponent(`${emisor}:${email}`);
  return `otpauth://totp/${etiqueta}?secret=${secretoBase32}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=6&period=30`;
}
