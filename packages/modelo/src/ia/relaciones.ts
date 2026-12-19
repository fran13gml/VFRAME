/**
 * Cómo se relacionan las partes de la app (GENERADOR-IA.md §9): qué tablas, procesos y búsquedas usa cada página,
 * a qué páginas lleva y qué formularios reutiliza. Para que la IA vea la app como un todo antes de cambiarla.
 */
import { usosDeFormularios } from "../formularios.js";
import type { Pagina } from "../esquemas.js";
import { calcularMapa } from "../mapa.js";
import type { AppCargada } from "../validar.js";

export interface RelacionesPagina {
  tablas: string[];
  procesos: string[];
  busquedas: string[];
  abre: string[];
  abiertaDesde: string[];
  formularios: string[];
}

/** Recorre todo el JSON de la página buscando valores de ciertas claves («proceso», «busqueda», «tabla»). */
function valoresDe(p: Pagina, claves: readonly string[]): Map<string, Set<string>> {
  const out = new Map(claves.map((k) => [k, new Set<string>()]));
  const ver = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(ver);
    if (!v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === "string" && x && out.has(k)) out.get(k)!.add(x);
      else ver(x);
    }
  };
  ver(p);
  return out;
}

export function relacionesApp(c: AppCargada): Map<string, RelacionesPagina> {
  const mapa = calcularMapa(c);
  const usos = usosDeFormularios(c.paginas);
  const out = new Map<string, RelacionesPagina>();
  for (const p of c.paginas) {
    const v = valoresDe(p, ["tabla", "tablaBusqueda", "proceso", "busqueda"]);
    out.set(p.id, {
      tablas: [...new Set([...v.get("tabla")!, ...v.get("tablaBusqueda")!])],
      procesos: [...v.get("proceso")!],
      busquedas: [...v.get("busqueda")!],
      abre: [...new Set(mapa.flechas.filter((f) => f.desde === p.id && f.hasta).map((f) => f.hasta))],
      abiertaDesde: [...new Set(mapa.flechas.filter((f) => f.hasta === p.id).map((f) => f.desde))],
      formularios: [...usos.entries()].filter(([, u]) => u.some((x) => x.pagina === p.id)).map(([f]) => f),
    });
  }
  return out;
}

/** Una línea por página (para el resumen de la app que recibe la IA). */
export function relacionesComoTexto(c: AppCargada): string {
  const r = relacionesApp(c);
  return c.paginas
    .map((p) => {
      const x = r.get(p.id)!;
      const partes = [x.tablas.length ? `tablas ${x.tablas.join(",")}` : "", x.procesos.length ? `procesos ${x.procesos.join(",")}` : "", x.busquedas.length ? `búsquedas ${x.busquedas.join(",")}` : "", x.abre.length ? `abre ${x.abre.join(",")}` : "", x.abiertaDesde.length ? `la abren ${x.abiertaDesde.join(",")}` : "", x.formularios.length ? `usa formularios ${x.formularios.join(",")}` : ""].filter(Boolean);
      return `- ${p.id}: ${partes.join("; ") || "—"}`;
    })
    .join("\n");
}

/** Herramienta «ver_relaciones»: quién usa un objeto. */
export function verRelaciones(c: AppCargada, objeto: string): string {
  if (!objeto) return "Indica el objeto.";
  const r = relacionesApp(c);
  const l: string[] = [];
  const pag = c.paginas.find((p) => p.id === objeto);
  if (pag) {
    const x = r.get(objeto)!;
    l.push(`Página ${objeto} (${pag.ruta}): la abren ${x.abiertaDesde.join(", ") || "nadie"}; abre ${x.abre.join(", ") || "nada"}.`);
    const menu = c.app.navegacion?.menu.filter((m) => m.pagina === objeto) ?? [];
    if (menu.length) l.push(`En el menú: ${menu.map((m) => `${m.grupo ? `${m.grupo}/` : ""}${m.texto}`).join(", ")}.`);
    const acc = c.app.navegacion?.acciones?.filter((a) => a.pagina === objeto) ?? [];
    if (acc.length) l.push(`Acciones rápidas: ${acc.map((a) => a.texto).join(", ")}.`);
    const usos = [...r.entries()].filter(([, y]) => y.formularios.includes(objeto)).map(([k]) => k);
    if (usos.length) l.push(`Es un formulario reutilizable usado en: ${usos.join(", ")}.`);
  }
  const por = (k: keyof RelacionesPagina, que: string) => {
    const usan = [...r.entries()].filter(([, y]) => y[k].includes(objeto)).map(([p]) => p);
    if (usan.length) l.push(`${que} ${objeto}: lo usan ${usan.join(", ")}.`);
  };
  por("tablas", "Tabla");
  por("procesos", "Proceso");
  por("busquedas", "Búsqueda");
  return l.join("\n") || `Nada de la app usa ${objeto}.`;
}
