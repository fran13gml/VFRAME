/**
 * Contraseñas y testigos (NUBE-MINIMA.md §8.1 y §8.3). Solo con el crypto de Node: sin dependencias nativas.
 *
 * - Contraseñas: scrypt (N=2¹⁷, r=8, p=1, sal de 16 bytes, 64 bytes de salida). El texto guardado lleva sus
 *   parámetros («scrypt$17$8$1$sal$hash»): se pueden subir más adelante sin romper las cuentas que ya existen.
 * - Testigos (sesión, invitación, enlace de contraseña): 32 bytes aleatorios en base64url. En la base de datos solo
 *   se guarda su huella SHA-256.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

const scrypt = (clave: string, sal: Buffer, largo: number, o: ScryptOptions) =>
  new Promise<Buffer>((ok, mal) => scryptCb(clave, sal, largo, o, (e, k) => (e ? mal(e) : ok(k))));

/** Parámetros actuales. `logN` se puede bajar en las pruebas (VFRAME_SCRYPT_LOGN) para que vayan rápido. */
const logN = () => Number(process.env.VFRAME_SCRYPT_LOGN ?? 17);
const opciones = (n: number, r: number, p: number): ScryptOptions => ({ N: 2 ** n, r, p, maxmem: 2 ** n * r * 256 });

/** Reglas mínimas (OWASP): al menos 10 caracteres y que no sea solo espacios. */
export function claveValida(clave: string): string | null {
  if (typeof clave !== "string" || clave.trim().length < 10) return "La contraseña tiene que tener al menos 10 caracteres";
  if (clave.length > 200) return "La contraseña es demasiado larga";
  return null;
}

export async function hashClave(clave: string): Promise<string> {
  const n = logN();
  const sal = randomBytes(16);
  const h = await scrypt(clave.normalize("NFKC"), sal, 64, opciones(n, 8, 1));
  return `scrypt$${n}$8$1$${sal.toString("base64")}$${h.toString("base64")}`;
}

/** Compara en tiempo constante. Un texto con otro formato no vale nunca. */
export async function comprobarClave(clave: string, guardado: string | null): Promise<boolean> {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(guardado ?? "");
  if (!m) {
    // Igual de lento que una comprobación de verdad: no se sabe por el tiempo si la cuenta existe.
    await scrypt(clave, randomBytes(16), 64, opciones(logN(), 8, 1));
    return false;
  }
  const esperado = Buffer.from(m[5]!, "base64");
  const h = await scrypt(clave.normalize("NFKC"), Buffer.from(m[4]!, "base64"), esperado.length, opciones(Number(m[1]), Number(m[2]), Number(m[3])));
  return h.length === esperado.length && timingSafeEqual(h, esperado);
}

/** ¿Hay que rehacer el hash con los parámetros actuales? (al entrar, se rehace en silencio). */
export const claveAnticuada = (guardado: string) => !guardado.startsWith(`scrypt$${logN()}$8$1$`);

export function nuevoTestigo(): string {
  return randomBytes(32).toString("base64url");
}

export function huellaTestigo(testigo: string): Buffer {
  return createHash("sha256").update(testigo, "utf8").digest();
}
