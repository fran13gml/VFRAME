/**
 * ZIP sin comprimir (método 0, «stored»): para bajar de una vez los ficheros de las tareas de Velneo (JS y guías).
 * Son ficheros de texto pequeños: comprimir no compensa una dependencia. Nombres en UTF-8 (bit 11).
 */
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function crearZip(ficheros: { nombre: string; contenido: string }[], fecha = new Date()): Uint8Array {
  const enc = new TextEncoder();
  const hora = ((fecha.getHours() << 11) | (fecha.getMinutes() << 5) | Math.floor(fecha.getSeconds() / 2)) & 0xffff;
  const dia = (((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate()) & 0xffff;
  const locales: Uint8Array[] = [];
  const centrales: Uint8Array[] = [];
  let desplazamiento = 0;
  for (const f of ficheros) {
    const nombre = enc.encode(f.nombre);
    const datos = enc.encode(f.contenido);
    const crc = crc32(datos);
    const cab = new Uint8Array(30 + nombre.length);
    const v = new DataView(cab.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true);
    v.setUint16(8, 0, true);
    v.setUint16(10, hora, true);
    v.setUint16(12, dia, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, datos.length, true);
    v.setUint32(22, datos.length, true);
    v.setUint16(26, nombre.length, true);
    cab.set(nombre, 30);
    const cen = new Uint8Array(46 + nombre.length);
    const w = new DataView(cen.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x0800, true);
    w.setUint16(12, hora, true);
    w.setUint16(14, dia, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, datos.length, true);
    w.setUint32(24, datos.length, true);
    w.setUint16(28, nombre.length, true);
    w.setUint32(42, desplazamiento, true);
    cen.set(nombre, 46);
    locales.push(cab, datos);
    centrales.push(cen);
    desplazamiento += cab.length + datos.length;
  }
  const tamCentral = centrales.reduce((n, x) => n + x.length, 0);
  const fin = new Uint8Array(22);
  const z = new DataView(fin.buffer);
  z.setUint32(0, 0x06054b50, true);
  z.setUint16(8, ficheros.length, true);
  z.setUint16(10, ficheros.length, true);
  z.setUint32(12, tamCentral, true);
  z.setUint32(16, desplazamiento, true);
  const total = new Uint8Array(desplazamiento + tamCentral + 22);
  let o = 0;
  for (const x of [...locales, ...centrales, fin]) {
    total.set(x, o);
    o += x.length;
  }
  return total;
}
