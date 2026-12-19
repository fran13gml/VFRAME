/**
 * Sistemas de diseño de la carpeta de trabajo (ESTILOS.md §2): `temas/<id>.json` al lado de las apps. El runtime
 * los lee del mismo sitio; al publicar, el tema viaja ya resuelto.
 */
import "server-only";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { resolverTema, SistemaDiseno, temaParaPublicar, TemaApp, TEMAS_DE_SERIE } from "@velneo-builder/modelo";
import { carpetaApps, carpetaDe, listarApps } from "./apps";

export const carpetaTemas = () => join(carpetaApps(), "temas");

export function leerSistema(id: string): SistemaDiseno | null {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return null;
  const f = join(carpetaTemas(), `${id}.json`);
  if (!existsSync(f)) return null;
  try {
    const r = SistemaDiseno.safeParse(JSON.parse(readFileSync(f, "utf8")));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Qué apps usan cada sistema (por su app.json). */
function usos(): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const a of listarApps()) {
    try {
      const app = JSON.parse(readFileSync(join(carpetaDe(a.id), "app.json"), "utf8")) as { tema?: { sistema?: string } };
      const s = app.tema?.sistema;
      if (s) m.set(s, [...(m.get(s) ?? []), a.id]);
    } catch {
      /* app ilegible: no cuenta */
    }
  }
  return m;
}

export interface SistemasDisponibles {
  serie: SistemaDiseno[];
  propios: (SistemaDiseno & { usadoPor: string[] })[];
}

export function sistemasDisponibles(): SistemasDisponibles {
  const d = carpetaTemas();
  const u = usos();
  const propios = existsSync(d)
    ? readdirSync(d)
        .filter((f) => f.endsWith(".json"))
        .map((f) => leerSistema(f.slice(0, -5)))
        .filter((s): s is SistemaDiseno => !!s)
        .map((s) => ({ ...s, usadoPor: u.get(s.id) ?? [] }))
    : [];
  return { serie: TEMAS_DE_SERIE.map((s) => ({ ...s })), propios };
}

export function guardarSistema(crudo: unknown): { ok: true; id: string } | { ok: false; mensaje: string } {
  const r = SistemaDiseno.safeParse(crudo);
  if (!r.success) return { ok: false, mensaje: `${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message}` };
  if (TEMAS_DE_SERIE.some((s) => s.id === r.data.id)) return { ok: false, mensaje: "Ese id es de un tema de serie: elige otro" };
  mkdirSync(carpetaTemas(), { recursive: true });
  const f = join(carpetaTemas(), `${r.data.id}.json`);
  writeFileSync(`${f}.tmp`, `${JSON.stringify(r.data, null, 2)}\n`, "utf8");
  renameSync(`${f}.tmp`, f);
  return { ok: true, id: r.data.id };
}

/** El tema de una app resuelto para publicar (no depende de la carpeta de temas en el servidor). */
export function temaResueltoParaPublicar(tema: unknown): TemaApp | undefined {
  if (!tema) return undefined;
  const t = TemaApp.safeParse(tema);
  if (!t.success) return undefined;
  return temaParaPublicar(resolverTema(t.data, leerSistema).tema);
}

/** Imágenes de recursos/ de la app (para elegir logo y favicon). */
export function imagenesDe(appId: string): string[] {
  const raiz = join(carpetaDe(appId), "recursos");
  if (!existsSync(raiz)) return [];
  const out: string[] = [];
  const ver = (d: string) => {
    for (const f of readdirSync(d)) {
      const r = join(d, f);
      if (statSync(r).isDirectory()) ver(r);
      else {
        const rel = relative(raiz, r).split(sep).join("/");
        if (/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i.test(rel)) out.push(rel);
      }
    }
  };
  ver(raiz);
  return out.sort();
}

const TIPOS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif" };

/** Una imagen de recursos/ como data: URL (para leer sus colores en el navegador sin depender del runtime). */
export function imagenComoDatos(appId: string, ruta: string): string | null {
  if (!imagenesDe(appId).includes(ruta)) return null;
  const f = join(carpetaDe(appId), "recursos", ...ruta.split("/"));
  if (statSync(f).size > 2 * 1024 * 1024) return null;
  const tipo = TIPOS[ruta.split(".").pop()!.toLowerCase()]!;
  return `data:${tipo};base64,${readFileSync(f).toString("base64")}`;
}
