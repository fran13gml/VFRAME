/**
 * Importar desde el editor de la nube (N1.4): un .zip con la carpeta de una app (o la carpeta de trabajo entera, con
 * varias apps y sus temas), tal cual está en el ordenador. Se lee como una carpeta de trabajo temporal y se pasa al
 * espacio con `importarApp` (la misma que `npm run nube -- importar`): definición, esquema, conexión de desarrollo,
 * versiones, imágenes, diario, historial y propuestas. Las apps que ya existen en el espacio no se tocan.
 */
import "server-only";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import type { Almacenes } from "./almacenes";
import { conCarpetaApps } from "./carpetas";
import { almacenesFicheros } from "./ficheros";
import { idAppValido } from "./id-app";
import { importarApp, type ResumenImportacion } from "./importar";
import { leerZip, ZipNoValido, type FicheroZip } from "./leer-zip";

export interface ResultadoZip {
  importadas: ResumenImportacion[];
  saltadas: { app: string; motivo: string }[];
  temas: number;
}

const valido = (id: string) => {
  try {
    idAppValido(id);
    return true;
  } catch {
    return false;
  }
};

/** Dónde empieza cada app en el zip (la carpeta de su app.json) y con qué identificador. */
export function appsDelZip(ficheros: FicheroZip[], idSuelta?: string): { prefijo: string; id: string }[] {
  const prefijos = ficheros
    .filter((f) => /(^|\/)app\.json$/.test(f.ruta) && !/(^|\/)\.vframe(\/|$)/.test(f.ruta) && f.ruta.split("/").length <= 4)
    .map((f) => f.ruta.slice(0, -"app.json".length))
    .sort((a, b) => a.length - b.length);
  // Si hay apps dentro de otras (p. ej. copias), vale la de fuera.
  const elegidos = prefijos.filter((p, i) => !prefijos.slice(0, i).some((q) => p.startsWith(q)));
  return elegidos.map((prefijo) => {
    const carpeta = prefijo.replace(/\/$/, "").split("/").pop() ?? "";
    let id = carpeta;
    if (!prefijo) {
      // app.json suelto en la raíz: el id que diga, o el que se indique.
      try {
        const a = JSON.parse(ficheros.find((f) => f.ruta === "app.json")!.datos.toString("utf8")) as { id?: unknown };
        id = idSuelta || (typeof a.id === "string" ? a.id : "");
      } catch {
        id = idSuelta ?? "";
      }
    }
    return { prefijo, id: id.toLowerCase() };
  });
}

export async function importarZip(zip: Buffer, destino: Almacenes, idSuelta?: string): Promise<ResultadoZip> {
  const ficheros = leerZip(zip);
  const apps = appsDelZip(ficheros, idSuelta);
  if (!apps.length) throw new ZipNoValido("En el zip no hay ninguna app (falta app.json)");
  const tmp = mkdtempSync(join(tmpdir(), "vframe-importar-"));
  const raiz = join(tmp, "apps");
  const r: ResultadoZip = { importadas: [], saltadas: [], temas: 0 };
  try {
    const escribir = (rel: string, datos: Buffer) => {
      const f = resolve(raiz, rel);
      if (!f.startsWith(raiz + sep)) throw new ZipNoValido(`Ruta no válida en el zip: ${rel}`);
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, datos);
    };
    const buenas: string[] = [];
    for (const a of apps) {
      if (!valido(a.id)) {
        r.saltadas.push({ app: a.id || "(sin nombre)", motivo: "Nombre de app no válido (minúsculas, números y guiones)" });
        continue;
      }
      if (buenas.includes(a.id)) {
        r.saltadas.push({ app: a.id, motivo: "Está dos veces en el zip" });
        continue;
      }
      buenas.push(a.id);
      for (const f of ficheros) if (f.ruta.startsWith(a.prefijo)) escribir(join(a.id, f.ruta.slice(a.prefijo.length)), f.datos);
    }
    // Temas de la carpeta de trabajo (junto a las apps): «temas/x.json».
    const padres = new Set(apps.map((a) => a.prefijo.replace(/[^/]+\/$/, "")));
    for (const f of ficheros) for (const p of padres) if (new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}temas/[a-z0-9-]+\\.json$`).test(f.ruta)) escribir(join("temas", f.ruta.split("/").pop()!), f.datos);

    await conCarpetaApps(raiz, async () => {
      const origen = almacenesFicheros();
      for (const id of buenas) {
        if (await destino.apps.existe(id)) {
          r.saltadas.push({ app: id, motivo: "Ya hay una app con ese nombre en el espacio" });
          continue;
        }
        try {
          r.importadas.push(await importarApp(origen, destino, id));
        } catch (e) {
          r.saltadas.push({ app: id, motivo: e instanceof Error ? e.message : String(e) });
        }
      }
      // Los sistemas de diseño que el espacio aún no tiene (los que ya tiene no se pisan).
      if (r.importadas.length) for (const t of await origen.temas.listar()) if (!(await destino.temas.leer(t.id))) {
        await destino.temas.guardar(t);
        r.temas++;
      }
    });
    return r;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
