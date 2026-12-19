/**
 * La documentación oficial de Velneo como referencia de la IA (GENERADOR-IA.md §10): «la biblia». doc.velneo.com
 * publica un índice para agentes (llms.txt, la raíz es Velneo 38) y cada página en Markdown (`.md`). La IA busca en
 * el índice y lee las páginas que necesite antes de escribir pasos de vDevelop o vAdmin.
 * Solo se lee doc.velneo.com (nada de URLs libres) y se cachea un día. Lo que sale hacia allí es lo que la IA busca
 * (nombres de comandos y objetos de Velneo), nunca datos de la app.
 */
import "server-only";

const BASE = (process.env.VFRAME_IA_DOC_URL || "https://doc.velneo.com").replace(/\/$/, "");
const DIA = 24 * 3600 * 1000;
const MAX_PAGINA = 15_000;

export interface EntradaDoc {
  titulo: string;
  url: string;
  /** Títulos de las secciones que la contienen («vDevelop › Proceso › Base de datos»). */
  ruta: string;
  descripcion?: string;
}

interface CacheDoc {
  indice?: { cuando: number; entradas: EntradaDoc[] };
  paginas: Map<string, { cuando: number; texto: string }>;
}
const g = globalThis as unknown as { __vframeDocVelneo?: CacheDoc };
const cache: CacheDoc = (g.__vframeDocVelneo ??= { paginas: new Map() });

/** Pruebas: empezar sin caché. */
export function vaciarCacheDocVelneo() {
  delete cache.indice;
  cache.paginas.clear();
}

export const docVelneoActiva = () => process.env.VFRAME_IA_DOC !== "0";

/** Lee el llms.txt: viñetas Markdown anidadas «- [Título](url): descripción». */
export function leerIndice(texto: string): EntradaDoc[] {
  const pila: { nivel: number; titulo: string }[] = [];
  const out: EntradaDoc[] = [];
  let seccion = "";
  for (const linea of texto.split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.*)$/.exec(linea);
    if (h) {
      seccion = h[1]!.trim();
      pila.length = 0;
      continue;
    }
    const m = /^(\s*)[-*]\s+\[([^\]]+)\]\(([^)\s]+)\)(?::\s*(.*))?$/.exec(linea);
    if (!m) continue;
    const nivel = m[1]!.replace(/\t/g, "  ").length;
    while (pila.length && pila.at(-1)!.nivel >= nivel) pila.pop();
    const titulo = m[2]!.trim();
    out.push({ titulo, url: m[3]!, ruta: [seccion, ...pila.map((p) => p.titulo)].filter(Boolean).join(" › "), ...(m[4] ? { descripcion: m[4].trim() } : {}) });
    pila.push({ nivel, titulo });
  }
  return out;
}

const normal = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Las entradas del índice que mejor encajan con lo buscado (todas las palabras puntúan; el título más). */
export function buscarEnIndice(entradas: readonly EntradaDoc[], texto: string, max = 12): EntradaDoc[] {
  const palabras = normal(texto)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  if (!palabras.length) return [];
  return entradas
    .map((e) => {
      const t = normal(e.titulo);
      const r = normal(`${e.ruta} ${e.descripcion ?? ""} ${e.url}`);
      const p = palabras.reduce((s, w) => s + (t.includes(w) ? 3 : r.includes(w) ? 1 : 0), 0);
      return { e, p, todas: palabras.every((w) => t.includes(w) || r.includes(w)) };
    })
    .filter((x) => x.p > 0)
    .sort((a, b) => Number(b.todas) - Number(a.todas) || b.p - a.p)
    .slice(0, max)
    .map((x) => x.e);
}

/** Solo páginas de la documentación de Velneo; siempre en su versión Markdown. */
export function urlDocValida(url: string): string | null {
  try {
    const u = new URL(url, BASE);
    if (u.origin !== new URL(BASE).origin || u.search || u.hash) return null;
    if (!u.pathname.endsWith(".md")) u.pathname = `${u.pathname.replace(/\/$/, "")}.md`;
    return u.toString();
  } catch {
    return null;
  }
}

async function traer(url: string, f: typeof fetch): Promise<string> {
  const r = await f(url, { headers: { accept: "text/markdown, text/plain" }, signal: AbortSignal.timeout(20_000), redirect: "error" });
  if (!r.ok) throw new Error(`doc.velneo.com respondió ${r.status}`);
  return r.text();
}

export async function indiceDocVelneo(f: typeof fetch = fetch): Promise<EntradaDoc[]> {
  if (cache.indice && Date.now() - cache.indice.cuando < DIA) return cache.indice.entradas;
  const entradas = leerIndice(await traer(`${BASE}/llms.txt`, f));
  cache.indice = { cuando: Date.now(), entradas };
  return entradas;
}

/** Herramienta «buscar_doc_velneo». */
export async function buscarDocVelneo(texto: string, f: typeof fetch = fetch): Promise<string> {
  try {
    const r = buscarEnIndice(await indiceDocVelneo(f), texto);
    return r.length ? r.map((e) => `${e.titulo} — ${e.ruta} — ${e.url}${e.descripcion ? ` (${e.descripcion})` : ""}`).join("\n") : `Nada en la documentación de Velneo con «${texto}». Prueba con otras palabras (nombre del comando o del objeto).`;
  } catch (e) {
    return `No se puede consultar la documentación de Velneo ahora (${e instanceof Error ? e.message : String(e)}). Sigue con lo que sabes y márcalo como [VALIDAR] en los pasos.`;
  }
}

/** Herramienta «leer_doc_velneo»: la página en Markdown, sin el pie para agentes y recortada. */
export async function leerDocVelneo(url: string, f: typeof fetch = fetch): Promise<string> {
  const u = urlDocValida(url);
  if (!u) return "Solo se pueden leer páginas de doc.velneo.com (usa las URL de buscar_doc_velneo).";
  const c = cache.paginas.get(u);
  if (c && Date.now() - c.cuando < DIA) return c.texto;
  try {
    let t = await traer(u, f);
    t = t.replace(/\n-{3,}\n+#\s*Agent Instructions[\s\S]*$/i, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "");
    t = t.trimEnd();
    if (t.length > MAX_PAGINA) t = `${t.slice(0, MAX_PAGINA)}\n… (recortada: hay más en ${u})`;
    const texto = `Fuente: ${u}\n\n${t}`;
    if (cache.paginas.size > 300) cache.paginas.clear();
    cache.paginas.set(u, { cuando: Date.now(), texto });
    return texto;
  } catch (e) {
    return `No se puede leer ${u} (${e instanceof Error ? e.message : String(e)}).`;
  }
}
