/**
 * Leer un .zip (para importar apps en la nube, N1.4). Sin dependencias: Node trae deflate. Solo lo que hacen el
 * Explorador de Windows, macOS y `zip`: métodos 0 (sin comprimir) y 8 (deflate), sin cifrar y sin zip64.
 * Con límites (número de ficheros, tamaño total y por fichero) contra las bombas zip, y sin rutas que salgan.
 */
import "server-only";
import { inflateRawSync } from "node:zlib";
import { crc32 } from "./zip";

export interface FicheroZip {
  ruta: string;
  datos: Buffer;
}

export class ZipNoValido extends Error {}

export interface LimitesZip {
  ficheros: number;
  total: number;
  porFichero: number;
}
const LIMITES: LimitesZip = { ficheros: 5000, total: 200 * 1024 * 1024, porFichero: 25 * 1024 * 1024 };

/** Ruta segura y normalizada (con «/»), o null si hay que saltarla (carpetas, __MACOSX, .DS_Store) o es peligrosa. */
function rutaSegura(nombre: string): string | null {
  const r = nombre.replace(/\\/g, "/");
  if (r.endsWith("/")) return null;
  if (r.startsWith("/") || /^[A-Za-z]:/.test(r) || r.split("/").some((p) => p === ".." || p === "")) throw new ZipNoValido(`Ruta no válida en el zip: ${nombre}`);
  if (r.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(r) || /(^|\/)Thumbs\.db$/i.test(r)) return null;
  return r;
}

export function leerZip(zip: Buffer, l: LimitesZip = LIMITES): FicheroZip[] {
  // Fin del directorio central: firma 0x06054b50 en los últimos 64 KB + 22 bytes.
  let fin = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65_535); i--)
    if (zip.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  if (fin < 0) throw new ZipNoValido("No es un fichero .zip");
  const n = zip.readUInt16LE(fin + 10);
  let p = zip.readUInt32LE(fin + 16);
  if (n === 0xffff || p === 0xffffffff) throw new ZipNoValido("Zip demasiado grande (zip64): comprime solo la carpeta de la app");
  if (n > l.ficheros) throw new ZipNoValido(`El zip tiene más de ${l.ficheros} ficheros`);
  const out: FicheroZip[] = [];
  let total = 0;
  for (let k = 0; k < n; k++) {
    if (p + 46 > zip.length || zip.readUInt32LE(p) !== 0x02014b50) throw new ZipNoValido("Zip dañado (directorio central)");
    const bandera = zip.readUInt16LE(p + 8);
    const metodo = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const comprimido = zip.readUInt32LE(p + 20);
    const tam = zip.readUInt32LE(p + 24);
    const ln = zip.readUInt16LE(p + 28);
    const le = zip.readUInt16LE(p + 30);
    const lc = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const nombre = zip.subarray(p + 46, p + 46 + ln).toString(bandera & 0x0800 ? "utf8" : "latin1");
    p += 46 + ln + le + lc;
    const ruta = rutaSegura(nombre);
    if (!ruta) continue;
    if (bandera & 1) throw new ZipNoValido("El zip está cifrado");
    if (tam > l.porFichero) throw new ZipNoValido(`${ruta} ocupa demasiado (${Math.round(tam / 1048576)} MB)`);
    total += tam;
    if (total > l.total) throw new ZipNoValido(`El contenido del zip pasa de ${Math.round(l.total / 1048576)} MB`);
    if (zip.readUInt32LE(local) !== 0x04034b50) throw new ZipNoValido("Zip dañado (cabecera local)");
    const ini = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const bruto = zip.subarray(ini, ini + comprimido);
    let datos: Buffer;
    if (metodo === 0) datos = Buffer.from(bruto);
    else if (metodo === 8) datos = inflateRawSync(bruto, { maxOutputLength: l.porFichero });
    else throw new ZipNoValido(`Método de compresión no admitido (${metodo}) en ${ruta}`);
    if (datos.length !== tam || crc32(datos) !== crc) throw new ZipNoValido(`${ruta} está dañado en el zip`);
    out.push({ ruta, datos });
  }
  return out;
}
