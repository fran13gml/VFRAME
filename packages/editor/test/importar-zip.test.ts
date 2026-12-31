import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));
const { crc32, crearZip } = await import("../lib/zip");
const { leerZip, ZipNoValido } = await import("../lib/leer-zip");
const { appsDelZip, importarZip } = await import("../lib/importar-zip");
const { conCarpetaApps, carpetaApps } = await import("../lib/carpetas");

/** Zip con deflate (como el del Explorador de Windows). */
function zipDeflate(ficheros: { nombre: string; datos: Buffer }[]): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let pos = 0;
  for (const f of ficheros) {
    const nombre = Buffer.from(f.nombre);
    const comp = deflateRawSync(f.datos);
    const crc = crc32(f.datos);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(20, 4);
    l.writeUInt16LE(0x0800, 6);
    l.writeUInt16LE(8, 8);
    l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(comp.length, 18);
    l.writeUInt32LE(f.datos.length, 22);
    l.writeUInt16LE(nombre.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20);
    c.writeUInt32LE(f.datos.length, 24);
    c.writeUInt16LE(nombre.length, 28);
    c.writeUInt32LE(pos, 42);
    locales.push(l, nombre, comp);
    centrales.push(c, nombre);
    pos += 30 + nombre.length + comp.length;
  }
  const central = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(ficheros.length, 8);
  fin.writeUInt16LE(ficheros.length, 10);
  fin.writeUInt32LE(central.length, 12);
  fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...locales, central, fin]);
}

const APP = (id: string) => ({ modelo: "0.5", id, nombre: `App ${id}`, roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "VELNEO_KEY" }] });
const PAGINA = { id: "inicio", ruta: "/", titulo: "Inicio", raiz: { id: "r", tipo: "contenedor", hijos: [] } };

describe("leer un .zip", () => {
  it("sin comprimir y con deflate; salta carpetas y basura de macOS", () => {
    const a = leerZip(Buffer.from(crearZip([{ nombre: "x/a.txt", contenido: "hola" }])));
    expect(a.map((f) => [f.ruta, f.datos.toString()])).toEqual([["x/a.txt", "hola"]]);
    const b = leerZip(zipDeflate([{ nombre: "x/", datos: Buffer.alloc(0) }, { nombre: "__MACOSX/x/._a", datos: Buffer.from("z") }, { nombre: "x/b.json", datos: Buffer.from("{}".repeat(500)) }]));
    expect(b.map((f) => f.ruta)).toEqual(["x/b.json"]);
  });

  it("rechaza rutas que salen, ficheros dañados, bombas y lo que no es un zip", () => {
    expect(() => leerZip(zipDeflate([{ nombre: "../fuera.txt", datos: Buffer.from("x") }]))).toThrow(ZipNoValido);
    expect(() => leerZip(zipDeflate([{ nombre: "/etc/passwd", datos: Buffer.from("x") }]))).toThrow(ZipNoValido);
    expect(() => leerZip(Buffer.from("esto no es un zip"))).toThrow(/No es un fichero .zip/);
    const roto = zipDeflate([{ nombre: "a.txt", datos: Buffer.from("hola hola hola") }]);
    roto[36] = roto[36]! ^ 0xff; // un byte de los datos comprimidos (30 de cabecera + 5 del nombre)
    expect(() => leerZip(roto)).toThrow();
    const grande = zipDeflate([{ nombre: "a.txt", datos: Buffer.alloc(2_000_000) }]);
    expect(() => leerZip(grande, { ficheros: 10, total: 1_000_000, porFichero: 1_000_000 })).toThrow(/demasiado/);
  });

  it("encuentra las apps: una carpeta, varias (carpeta de trabajo) o app.json suelto", () => {
    const f = (ruta: string, datos = "{}") => ({ ruta, datos: Buffer.from(datos) });
    expect(appsDelZip([f("art/app.json"), f("art/paginas/a.json"), f("art/.vframe/x/app.json")])).toEqual([{ prefijo: "art/", id: "art" }]);
    expect(appsDelZip([f("VFRAME-apps/uno/app.json"), f("VFRAME-apps/dos/app.json"), f("VFRAME-apps/temas/t.json")]).map((x) => x.id)).toEqual(["uno", "dos"]);
    expect(appsDelZip([f("app.json", JSON.stringify({ id: "suelta" }))])).toEqual([{ prefijo: "", id: "suelta" }]);
    expect(appsDelZip([f("app.json", "{}")], "otra")).toEqual([{ prefijo: "", id: "otra" }]);
  });

  it("la carpeta de trabajo de otra raíz solo vale dentro (no toca la de siempre)", async () => {
    const antes = carpetaApps();
    await conCarpetaApps("/tmp/otra-raiz", async () => {
      await Promise.resolve();
      expect(carpetaApps()).toBe("/tmp/otra-raiz");
    });
    expect(carpetaApps()).toBe(antes);
  });
});

describe.skipIf(!hayPg)("importar un .zip en un espacio (PostgreSQL)", () => {
  let borrar: () => Promise<void> = async () => undefined;
  beforeAll(async () => {
    ({ borrar } = await prepararPg());
  });
  afterAll(() => borrar());

  it("importa la app con su conexión e imágenes; las que ya existen o tienen mal nombre se saltan", async () => {
    const { almacenesPostgres, crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const E = randomUUID();
    await crearEspacio(E, "Zip");
    const destino = almacenesPostgres(E);
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const zip = zipDeflate([
      { nombre: "trabajo/art/app.json", datos: Buffer.from(JSON.stringify(APP("art"))) },
      { nombre: "trabajo/art/paginas/inicio.json", datos: Buffer.from(JSON.stringify(PAGINA)) },
      { nombre: "trabajo/art/.env", datos: Buffer.from("VELNEO_URL=https://v/fwk_api\nVELNEO_KEY=k\n") },
      { nombre: "trabajo/art/recursos/logo.png", datos: png },
      { nombre: "trabajo/Mal_Nombre/app.json", datos: Buffer.from(JSON.stringify(APP("x"))) },
      { nombre: "trabajo/temas/corporativo.json", datos: Buffer.from(JSON.stringify({ id: "corporativo", nombre: "Corporativo", tokens: {} })) },
    ]);
    const r = await importarZip(zip, destino);
    expect(r.importadas.map((x) => [x.app, x.paginas, x.recursos])).toEqual([["art", 1, 1]]);
    expect(r.saltadas).toEqual([{ app: "mal_nombre", motivo: expect.stringContaining("no válido") }]);
    expect(await destino.app("art").secretos.leer()).toMatchObject({ VELNEO_URL: "https://v/fwk_api", VELNEO_KEY: "k" });
    expect((await destino.app("art").recursos.leer("logo.png"))?.equals(png)).toBe(true);
    // Otra vez: ya existe y no se pisa.
    const otra = await importarZip(zip, destino);
    expect(otra.importadas).toEqual([]);
    expect(otra.saltadas.find((x) => x.app === "art")?.motivo).toMatch(/Ya hay/);
  });

  it("la carpeta temporal no se queda", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vframe-zip-"));
    mkdirSync(join(dir, "x"));
    writeFileSync(join(dir, "x", "a"), "");
    const { readdirSync } = await import("node:fs");
    const antes = readdirSync(tmpdir()).filter((n) => n.startsWith("vframe-importar-")).length;
    await expect(importarZip(Buffer.from(crearZip([{ nombre: "nada.txt", contenido: "x" }])), {} as never)).rejects.toThrow(/ninguna app/);
    expect(readdirSync(tmpdir()).filter((n) => n.startsWith("vframe-importar-")).length).toBe(antes);
  });
});
