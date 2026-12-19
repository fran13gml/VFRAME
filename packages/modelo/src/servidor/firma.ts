/**
 * Firma de las versiones publicadas (Ed25519, con node:crypto: sin dependencias). Solo servidor (editor y runtime):
 * el navegador nunca ve la clave privada. La clave pública se pasa como base64 de su forma SPKI (DER).
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { contenidoFirmado, type PaqueteSinFirmar, type PaqueteVersion } from "../publicacion.js";

export interface ParClaves {
  /** PEM PKCS#8: solo en el editor (o en la nube), nunca en el servidor de producción. */
  privada: string;
  /** base64 de la clave pública SPKI: la que se pone en el servidor de producción. */
  publica: string;
}

export function generarClaves(): ParClaves {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    privada: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publica: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
  };
}

/** Huella corta de una clave pública (sha256, 16 hex): identifica la clave sin enseñarla. */
export const huellaClave = (publica: string) => createHash("sha256").update(Buffer.from(publica, "base64")).digest("hex").slice(0, 16);

export function publicaDe(privada: string): string {
  return createPublicKey(createPrivateKey(privada)).export({ type: "spki", format: "der" }).toString("base64");
}

export function firmarPaquete(p: PaqueteSinFirmar, privada: string): PaqueteVersion {
  const clave = createPrivateKey(privada);
  const valor = sign(null, Buffer.from(contenidoFirmado(p), "utf8"), clave).toString("base64");
  return { ...p, firma: { algoritmo: "ed25519", clave: huellaClave(publicaDe(privada)), valor } };
}

/** ¿Está firmado por esta clave y sin tocar? (cualquier cambio en cualquier byte del contenido lo invalida). */
export function verificarPaquete(p: PaqueteVersion, publica: string): boolean {
  try {
    const clave = createPublicKey({ key: Buffer.from(publica, "base64"), format: "der", type: "spki" });
    return p.firma.algoritmo === "ed25519" && verify(null, Buffer.from(contenidoFirmado(p), "utf8"), clave, Buffer.from(p.firma.valor, "base64"));
  } catch {
    return false;
  }
}
