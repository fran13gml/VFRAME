import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, crearZip } from "../lib/zip";

describe("zip de las tareas de Velneo", () => {
  it("CRC-32 estándar y un zip que abre cualquier descompresor", () => {
    expect(crc32(new TextEncoder().encode("hello"))).toBe(0x3610a686);
    const z = crearZip([
      { nombre: "TAREAS-VELNEO.md", contenido: "# Tareas\n" },
      { nombre: "FWK_DISCO.js", contenido: "var a = 'ñ';\n" },
    ]);
    const dir = mkdtempSync(join(tmpdir(), "zip-"));
    const f = join(dir, "t.zip");
    writeFileSync(f, z);
    // python3 está en el entorno de pruebas (y en CI): zipfile comprueba cabeceras y CRC.
    const salida = execFileSync("python3", ["-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(z.read('FWK_DISCO.js').decode())", f]).toString();
    expect(salida).toContain("var a = 'ñ';");
  });
});
