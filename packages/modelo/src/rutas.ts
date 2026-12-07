/**
 * Rutas de las páginas: "/articulos", "/articulo/:clave" y "/articulo/:clave?" (parámetro opcional, solo al final).
 * Puro: lo usan el runtime (resolver la URL) y el motor (construir la URL de `navegar`).
 */

export interface SegmentoRuta {
  texto: string;
  parametro: string | null;
  opcional: boolean;
}

export function segmentosRuta(ruta: string): SegmentoRuta[] {
  return ruta
    .split("/")
    .filter(Boolean)
    .map((s) => {
      if (!s.startsWith(":")) return { texto: s, parametro: null, opcional: false };
      const opcional = s.endsWith("?");
      return { texto: s, parametro: s.slice(1, opcional ? -1 : undefined), opcional };
    });
}

/** Nombres de los parámetros de una ruta. */
export function parametrosRuta(ruta: string): string[] {
  return segmentosRuta(ruta)
    .map((s) => s.parametro)
    .filter((p): p is string => p !== null);
}

/** Si el camino encaja con la ruta, sus parámetros; si no, null. */
export function encajarRuta(ruta: string, camino: string): Record<string, string> | null {
  const patron = segmentosRuta(ruta);
  const partes = camino.split("/").filter(Boolean);
  const minimo = patron.filter((s) => !s.opcional).length;
  if (partes.length < minimo || partes.length > patron.length) return null;
  const param: Record<string, string> = {};
  for (let i = 0; i < patron.length; i++) {
    const seg = patron[i]!;
    const parte = partes[i];
    if (parte === undefined) {
      if (!seg.opcional) return null;
      continue;
    }
    if (seg.parametro) {
      try {
        param[seg.parametro] = decodeURIComponent(parte);
      } catch {
        return null;
      }
    } else if (seg.texto !== parte) return null;
  }
  return param;
}

/**
 * URL de una página con sus parámetros: los de la ruta van en el camino; el resto, en la query.
 * Un parámetro obligatorio sin valor da error (lo detecta antes el validador).
 */
export function construirRuta(ruta: string, parametros: Record<string, string>): string {
  const usados = new Set<string>();
  const partes: string[] = [];
  for (const seg of segmentosRuta(ruta)) {
    if (!seg.parametro) {
      partes.push(seg.texto);
      continue;
    }
    usados.add(seg.parametro);
    const v = parametros[seg.parametro];
    if (v === undefined || v === "") {
      if (seg.opcional) continue;
      throw new Error(`Falta el parámetro "${seg.parametro}" para la ruta ${ruta}`);
    }
    partes.push(encodeURIComponent(v));
  }
  const extra = Object.entries(parametros).filter(([k, v]) => !usados.has(k) && v !== "");
  const q = extra.length ? `?${new URLSearchParams(extra).toString()}` : "";
  return `/${partes.join("/")}${q}`;
}
