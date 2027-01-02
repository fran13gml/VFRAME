/**
 * Sistemas de diseño del espacio (ESTILOS.md §2) e imágenes de cada app. Se guardan en el almacén (en modo ficheros,
 * `temas/<id>.json` al lado de las apps, donde también los lee el runtime); al publicar, el tema viaja ya resuelto.
 */
import "server-only";
import { EstiloCasaInformes, resolverTema, SistemaDiseno, temaParaPublicar, TemaApp, TEMAS_DE_SERIE } from "@velneo-builder/modelo";
import { almacenes } from "./almacenes";

export async function leerSistema(id: string): Promise<SistemaDiseno | null> {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return null;
  return almacenes().temas.leer(id);
}

/** Qué apps usan cada sistema (por su app.json). */
async function usos(): Promise<Map<string, string[]>> {
  const m = new Map<string, string[]>();
  const a = almacenes();
  for (const r of await a.apps.listar()) {
    try {
      const app = (await a.app(r.id).definicion.cargar()).app as { tema?: { sistema?: string } };
      const s = app.tema?.sistema;
      if (s) m.set(s, [...(m.get(s) ?? []), r.id]);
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

export async function sistemasDisponibles(): Promise<SistemasDisponibles> {
  const [lista, u] = await Promise.all([almacenes().temas.listar(), usos()]);
  return { serie: TEMAS_DE_SERIE.map((s) => ({ ...s })), propios: lista.map((s) => ({ ...s, usadoPor: u.get(s.id) ?? [] })) };
}

export async function guardarSistema(crudo: unknown): Promise<{ ok: true; id: string } | { ok: false; mensaje: string }> {
  const r = SistemaDiseno.safeParse(crudo);
  if (!r.success) return { ok: false, mensaje: `${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message}` };
  if (TEMAS_DE_SERIE.some((s) => s.id === r.data.id)) return { ok: false, mensaje: "Ese id es de un tema de serie: elige otro" };
  if (r.data.informes) {
    const c = EstiloCasaInformes.safeParse(r.data.informes);
    if (!c.success) return { ok: false, mensaje: `informes › ${c.error.issues[0]?.path.join(" › ")}: ${c.error.issues[0]?.message}` };
  }
  await almacenes().temas.guardar(r.data);
  return { ok: true, id: r.data.id };
}

/** El tema de una app resuelto para publicar (no depende de la carpeta de temas en el servidor). */
export async function temaResueltoParaPublicar(tema: unknown): Promise<TemaApp | undefined> {
  if (!tema) return undefined;
  const t = TemaApp.safeParse(tema);
  if (!t.success) return undefined;
  const propios = new Map((await almacenes().temas.listar()).map((s) => [s.id, s]));
  return temaParaPublicar(resolverTema(t.data, (id) => propios.get(id) ?? null).tema);
}

/** Imágenes de la app (para elegir logo y favicon). */
export async function imagenesDe(appId: string): Promise<string[]> {
  return (await almacenes().app(appId).recursos.listar()).map((r) => r.ruta);
}

const TIPOS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif" };

/** Una imagen de la app como data: URL (para leer sus colores en el navegador sin depender del runtime). */
export async function imagenComoDatos(appId: string, ruta: string): Promise<string | null> {
  const r = almacenes().app(appId).recursos;
  const info = (await r.listar()).find((x) => x.ruta === ruta);
  if (!info || info.bytes > 2 * 1024 * 1024) return null;
  const datos = await r.leer(ruta);
  if (!datos) return null;
  const tipo = TIPOS[ruta.split(".").pop()!.toLowerCase()]!;
  return `data:${tipo};base64,${datos.toString("base64")}`;
}
