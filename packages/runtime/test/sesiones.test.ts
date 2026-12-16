import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AlmacenSesiones, claveSesiones, huellaDe, PersistenciaCifrada } from "../lib/sesiones";

const usuario = { id: "7", nombre: "Ana", roles: ["admin"], rol: "admin" };
const HORA = 3_600_000;

describe("sesiones duraderas", () => {
  it("sobreviven a un reinicio (fichero cifrado) y en el disco no está el identificador de la cookie", () => {
    const dir = mkdtempSync(join(tmpdir(), "vframe-ses-"));
    const clave = claveSesiones(dir, undefined);
    const fichero = join(dir, "sesiones.json");
    const a = new AlmacenSesiones(Date.now, { persistencia: new PersistenciaCifrada(fichero, clave) });
    const s = a.crear(usuario, { EMPRESA: "001" }, "/apps/art");
    a.guardarYa();
    const crudo = readFileSync(fichero, "utf8");
    expect(crudo).not.toContain(s.id);
    expect(crudo).not.toContain("Ana");
    expect(crudo).not.toContain("EMPRESA");
    expect(statSync(fichero).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, "clave")).mode & 0o777).toBe(0o600);
    // «Reinicio»: otro almacén con el mismo fichero y la misma clave.
    const b = new AlmacenSesiones(Date.now, { persistencia: new PersistenciaCifrada(fichero, claveSesiones(dir, undefined)) });
    const r = b.obtener(s.id, 8);
    expect(r).toMatchObject({ usuario, variables: { EMPRESA: "001" }, app: "/apps/art", huella: huellaDe(s.id) });
    expect(b.obtener("otro", 8)).toBeNull();
  });

  it("un fichero manipulado o una clave distinta no se cargan: se empieza sin sesiones", () => {
    const dir = mkdtempSync(join(tmpdir(), "vframe-ses-"));
    const fichero = join(dir, "sesiones.json");
    const a = new AlmacenSesiones(Date.now, { persistencia: new PersistenciaCifrada(fichero, claveSesiones(dir, undefined)) });
    const s = a.crear(usuario, {});
    a.guardarYa();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const otra = new AlmacenSesiones(Date.now, { persistencia: new PersistenciaCifrada(fichero, Buffer.alloc(32, 1)) });
    expect(otra.obtener(s.id, 8)).toBeNull();
    const f = JSON.parse(readFileSync(fichero, "utf8"));
    f.datos = Buffer.from("x".repeat(40)).toString("base64");
    writeFileSync(fichero, JSON.stringify(f));
    expect(new AlmacenSesiones(Date.now, { persistencia: new PersistenciaCifrada(fichero, claveSesiones(dir, undefined)) }).obtener(s.id, 8)).toBeNull();
    expect(aviso).toHaveBeenCalledTimes(2);
    aviso.mockRestore();
    expect(() => claveSesiones(dir, "corta")).toThrow(/32 bytes/);
  });

  it("caducidad absoluta: ni usándola sin parar dura más del máximo", () => {
    let t = 0;
    const a = new AlmacenSesiones(() => t, { maximaHoras: 12 });
    const s = a.crear(usuario, {});
    for (let h = 1; h <= 11; h++) {
      t = h * HORA;
      expect(a.obtener(s.id, 8)).not.toBeNull();
    }
    t = 12 * HORA + 1;
    expect(a.obtener(s.id, 8)).toBeNull();
  });

  it("salir en todos los dispositivos: cierra todas las del usuario en esa app, no las de otros", () => {
    const a = new AlmacenSesiones();
    const portatil = a.crear(usuario, {}, "/apps/art");
    const movil = a.crear(usuario, {}, "/apps/art");
    const otraApp = a.crear(usuario, {}, "/apps/otra");
    const otro = a.crear({ ...usuario, id: "8" }, {}, "/apps/art");
    expect(a.borrarDeUsuario("7", "/apps/art")).toBe(2);
    expect(a.obtener(portatil.id, 8)).toBeNull();
    expect(a.obtener(movil.id, 8)).toBeNull();
    expect(a.obtener(otraApp.id, 8)).not.toBeNull();
    expect(a.obtener(otro.id, 8)).not.toBeNull();
  });
});
