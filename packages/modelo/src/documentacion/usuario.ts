/**
 * Guía de usuario de un rol (D2): sus páginas con la ayuda de cada una y sus guías. Para el editor (todo, con los
 * borradores de la IA marcados) y para la app (`soloRevisado`: lo que no está revisado no llega al usuario final).
 */
import type { Nodo, Pagina } from "../esquemas.js";
import type { AppCargada } from "../validar.js";
import type { BloqueDoc, DocumentoApp, SeccionDoc } from "./tecnica.js";
import { bloquesDeTexto, estaRevisado, type GuiaApp } from "./textos.js";

const NOMBRE_TIPO: Record<string, string> = { boton: "Botón", rejilla: "Rejilla", formulario: "Ficha", texto: "Texto", seccion: "Sección", campo: "Campo", pestanas: "Pestañas", lista: "Lista" };

export function recorrerNodos(n: Nodo | undefined, f: (n: Nodo) => void) {
  if (!n) return;
  f(n);
  (n.hijos ?? []).forEach((h) => recorrerNodos(h, f));
}

/** Cómo se llama un componente para una persona: «Botón Facturar», «Campo Cliente». */
export function nombreComponente(n: Nodo): string {
  const p = (n.props ?? {}) as Record<string, unknown>;
  const t = p.texto ?? p.titulo ?? p.etiqueta ?? p.campo;
  return `${NOMBRE_TIPO[n.tipo] ?? n.tipo}${typeof t === "string" && t ? ` ${t}` : ""}`;
}

export function nodosDePagina(p: Pagina): Map<string, Nodo> {
  const m = new Map<string, Nodo>();
  recorrerNodos(p.raiz, (n) => m.set(n.id, n));
  return m;
}

const veRol = (roles: readonly string[] | undefined, rol: string) => !roles?.length || roles.includes(rol);

/** Páginas que ve un rol (no los formularios reutilizables: no se abren solos). */
export function paginasDeRol(c: AppCargada, rol: string): Pagina[] {
  return c.paginas.filter((p) => p.tipo !== "formulario" && veRol(p.roles, rol));
}

export function guiasDeRol(c: AppCargada, rol: string, soloRevisado = false): [string, GuiaApp][] {
  return Object.entries(c.app.guias ?? {}).filter(([, g]) => veRol(g.roles, rol) && (!soloRevisado || estaRevisado(g.origen)));
}

/** La ayuda de una página en bloques (texto y notas por componente), o null si no hay nada que enseñar. */
export function bloquesAyudaPagina(p: Pagina, soloRevisado = false): BloqueDoc[] | null {
  const a = p.ayuda;
  if (!a || (soloRevisado && !estaRevisado(a.origen))) return null;
  const nodos = nodosDePagina(p);
  const bloques: BloqueDoc[] = [...(a.captura ? [{ tipo: "imagen" as const, recurso: a.captura, alt: `Pantalla «${p.titulo ?? p.id}»` }] : []), ...bloquesDeTexto(a.texto)];
  const notas = Object.entries(a.componentes ?? {}).filter(([id, t]) => t.trim() && nodos.has(id));
  if (notas.length) bloques.push({ tipo: "lista", items: notas.map(([id, t]) => `**${nombreComponente(nodos.get(id)!)}**: ${t}`) });
  return bloques.length ? bloques : null;
}

const BORRADOR: BloqueDoc = { tipo: "aviso", texto: "Borrador de la IA sin revisar: no lo ven los usuarios hasta que lo marques como revisado." };

export function documentacionUsuario(c: AppCargada, rol: string, o: { soloRevisado?: boolean; generado?: string } = {}): DocumentoApp {
  const nombreRol = c.app.roles.find((r) => r.id === rol)?.nombre ?? rol;
  const soloRevisado = !!o.soloRevisado;
  const paginas = paginasDeRol(c, rol);
  const titulo = (id: string | undefined) => (id ? (c.paginas.find((p) => p.id === id)?.titulo ?? id) : undefined);
  const secciones: SeccionDoc[] = [];

  const guias = guiasDeRol(c, rol, soloRevisado);
  if (guias.length) {
    const bloques: BloqueDoc[] = [];
    for (const [id, g] of guias) {
      bloques.push({ tipo: "subtitulo", texto: g.titulo, id: `guia-${id}` });
      if (!estaRevisado(g.origen)) bloques.push(BORRADOR);
      if (g.resumen) bloques.push({ tipo: "parrafo", texto: g.resumen });
      const paso = (x: GuiaApp["pasos"][number], i: number) => `${i + 1}. ${x.texto}${x.pagina ? ` (en «${titulo(x.pagina)}»)` : ""}`;
      // Con capturas, cada paso con la suya debajo; sin ellas, una lista.
      if (g.pasos.some((x) => x.captura))
        g.pasos.forEach((x, i) => {
          bloques.push({ tipo: "parrafo", texto: paso(x, i) });
          if (x.captura) bloques.push({ tipo: "imagen", recurso: x.captura, alt: `Paso ${i + 1}: ${x.texto.replace(/\*\*/g, "")}` });
        });
      else bloques.push({ tipo: "lista", items: g.pasos.map(paso) });
    }
    secciones.push({ id: "guias", titulo: "Cómo hacer las tareas", bloques });
  }

  const bloquesPag: BloqueDoc[] = [];
  for (const p of paginas) {
    const b = bloquesAyudaPagina(p, soloRevisado);
    bloquesPag.push({ tipo: "subtitulo", texto: p.titulo ?? p.id, id: `pagina-${p.id}` });
    if (p.ayuda && !estaRevisado(p.ayuda.origen)) bloquesPag.push(BORRADOR);
    bloquesPag.push(...(b ?? [{ tipo: "parrafo" as const, texto: "Sin ayuda escrita todavía." }]));
  }
  secciones.push({ id: "paginas", titulo: "Las pantallas", bloques: bloquesPag.length ? bloquesPag : [{ tipo: "parrafo", texto: "Este rol no ve ninguna página." }] });

  return { titulo: `${c.app.nombre} — Guía de usuario`, subtitulo: `Para el rol ${nombreRol}`, generado: o.generado ?? new Date().toISOString(), secciones };
}
