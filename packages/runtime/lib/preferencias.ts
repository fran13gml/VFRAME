/**
 * Almacén de preferencias de usuario (PERSONALIZACION-REJILLA §1): detrás de una interfaz para que en producción
 * las guarde el AGENTE Velella (junto al vServer, en casa del cliente). Mientras no exista el agente, un fichero
 * JSON por usuario fuera de la carpeta de la app (para que nunca acabe en git con la definición).
 *   VFRAME_PREFERENCIAS = carpeta (por defecto ~/.vframe/preferencias)
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface AlmacenPreferencias {
  leerTodas(app: string, usuario: string): Record<string, unknown>;
  guardar(app: string, usuario: string, clave: string, valor: unknown | null): void;
}

const h = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 24);

class AlmacenFichero implements AlmacenPreferencias {
  constructor(private readonly dir: string) {}
  private fichero(app: string, usuario: string) {
    const d = join(this.dir, h(app));
    mkdirSync(d, { recursive: true });
    return join(d, `${h(usuario || "_desarrollo")}.json`);
  }
  leerTodas(app: string, usuario: string): Record<string, unknown> {
    try {
      const v = JSON.parse(readFileSync(this.fichero(app, usuario), "utf8")) as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  guardar(app: string, usuario: string, clave: string, valor: unknown | null): void {
    const f = this.fichero(app, usuario);
    const todas = this.leerTodas(app, usuario);
    if (valor === null) delete todas[clave];
    else todas[clave] = valor;
    // Escritura atómica: nunca queda un fichero a medias.
    const tmp = `${f}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(todas, null, 1), "utf8");
    renameSync(tmp, f);
  }
}

let almacen: AlmacenPreferencias | null = null;
export function almacenPreferencias(): AlmacenPreferencias {
  almacen ??= new AlmacenFichero(process.env.VFRAME_PREFERENCIAS ?? join(homedir(), ".vframe", "preferencias"));
  return almacen;
}
