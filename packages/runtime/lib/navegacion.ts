/**
 * Navegación del marco (ENTRADA-Y-NAVEGACION.md §4–5), en el servidor: menú del rol con sus enlaces, acciones
 * rápidas, páginas que se pueden buscar, favoritos y recientes del usuario. Todo sale de la definición y se filtra
 * por el rol aquí; los favoritos y recientes guardados se vuelven a comprobar al leerlos (una página que el rol ya
 * no puede abrir desaparece sola).
 */
import "server-only";
import { accionesDeRol, buscadorDeRol, construirRuta, esFormulario, menuDeRol, rolPermitido, type GrupoArbol } from "@velneo-builder/modelo";
import { buscarPagina, type AppEnEjecucion } from "./app";
import { almacenPreferencias } from "./preferencias";

export const CLAVE_NAVEGACION = "_navegacion";
const MAX_RECIENTES = 12;
const MAX_FAVORITOS = 30;

export interface Enlace {
  texto: string;
  href: string;
  icono?: string;
}
export interface GrupoMarco {
  nombre: string;
  ruta: string;
  grupos: GrupoMarco[];
  elementos: (Enlace & { id: string; pagina: string })[];
}
export interface AccionMarco extends Enlace {
  id: string;
  palabras: string[];
}
export interface DatosNavegacion {
  arbol: GrupoMarco;
  acciones: AccionMarco[];
  /** Páginas que se pueden abrir sin parámetros (buscador). */
  paginas: (Enlace & { id: string })[];
  tablas: { id: string; texto: string; icono?: string; minimo: number }[];
  favoritos: Enlace[];
  recientes: Enlace[];
  inicio: string;
}

const hrefDe = (ruta: string, parametros?: Record<string, string>) => {
  try {
    return construirRuta(ruta, parametros ?? {});
  } catch {
    return null;
  }
};

/** Un enlace guardado sigue valiendo si lleva a una página que el rol puede abrir (y no a un formulario). */
function enlaceValido(app: AppEnEjecucion, rol: string, v: unknown): Enlace | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const href = typeof o.href === "string" ? o.href : "";
  if (!href.startsWith("/") || href.startsWith("//") || href.length > 300) return null;
  const e = buscarPagina(app, href.split("?")[0]!);
  if (!e || esFormulario(e.pagina) || !rolPermitido(e.pagina.roles, rol)) return null;
  return { href, texto: String(o.texto ?? e.pagina.titulo ?? e.pagina.id).slice(0, 120), ...(typeof o.icono === "string" ? { icono: o.icono } : {}) };
}

interface Guardado {
  favoritos?: unknown[];
  recientes?: unknown[];
}
const leerGuardado = (app: AppEnEjecucion, usuario: string): Guardado => {
  const v = almacenPreferencias().leerTodas(app.dir, usuario)[CLAVE_NAVEGACION];
  return v && typeof v === "object" ? (v as Guardado) : {};
};

/** Texto de la página actual para recientes y favoritos: el del menú si está, si no su título (+ el parámetro). */
export function textoDePagina(app: AppEnEjecucion, paginaId: string, param: Record<string, string>): string {
  const p = app.paginas.find((x) => x.id === paginaId);
  const delMenu = app.app.navegacion?.menu.find((m) => m.pagina === paginaId && !m.parametros)?.texto;
  const base = delMenu ?? p?.titulo ?? paginaId;
  const valores = Object.values(param).filter(Boolean);
  return (valores.length ? `${base} · ${valores.join(" · ")}` : base).slice(0, 120);
}

/** Apunta la página en los recientes del usuario (la más nueva primero, sin repetidos). Solo escribe si cambia. */
export function apuntarReciente(app: AppEnEjecucion, usuario: string, enlace: Enlace): void {
  const g = leerGuardado(app, usuario);
  const previos = Array.isArray(g.recientes) ? g.recientes : [];
  if ((previos[0] as Enlace | undefined)?.href === enlace.href) return;
  const recientes = [enlace, ...previos.filter((x) => (x as Enlace)?.href !== enlace.href)].slice(0, MAX_RECIENTES);
  almacenPreferencias().guardar(app.dir, usuario, CLAVE_NAVEGACION, { ...g, recientes });
}

/** Quita o pone un favorito (comprobado contra el rol). Devuelve si queda puesto. */
export function alternarFavoritoDe(app: AppEnEjecucion, usuario: string, rol: string, href: string): boolean | null {
  const e = enlaceValido(app, rol, { href });
  if (!e) return null;
  const encontrada = buscarPagina(app, href.split("?")[0]!)!;
  const g = leerGuardado(app, usuario);
  const previos = (Array.isArray(g.favoritos) ? g.favoritos : []) as Enlace[];
  const esta = previos.some((x) => x?.href === href);
  const favoritos = esta ? previos.filter((x) => x?.href !== href) : [...previos, { href, texto: textoDePagina(app, encontrada.pagina.id, encontrada.param) }].slice(-MAX_FAVORITOS);
  almacenPreferencias().guardar(app.dir, usuario, CLAVE_NAVEGACION, { ...g, favoritos });
  return !esta;
}

function aMarco(app: AppEnEjecucion, g: GrupoArbol): GrupoMarco {
  return {
    nombre: g.nombre,
    ruta: g.ruta,
    grupos: g.grupos.map((h) => aMarco(app, h)).filter((h) => h.elementos.length || h.grupos.length),
    elementos: g.elementos.flatMap((m) => {
      const p = app.paginas.find((x) => x.id === m.pagina);
      const href = p && hrefDe(p.ruta, m.parametros);
      return href ? [{ id: m.id, pagina: m.pagina, texto: m.texto, href, ...(m.icono ? { icono: m.icono } : {}) }] : [];
    }),
  };
}

export function datosNavegacion(app: AppEnEjecucion, rol: string, usuario: string, inicio: string): DatosNavegacion {
  const arbol = aMarco(app, menuDeRol(app.app, rol, app.paginas));
  const acciones = accionesDeRol(app.app, rol, app.paginas).flatMap((a) => {
    const p = app.paginas.find((x) => x.id === a.pagina);
    const href = p && hrefDe(p.ruta, a.parametros);
    return href ? [{ id: a.id, texto: a.texto, href, palabras: a.palabras ?? [], ...(a.icono ? { icono: a.icono } : {}) }] : [];
  });
  const paginas = app.paginas.flatMap((p) => {
    if (esFormulario(p) || !rolPermitido(p.roles, rol) || /:[a-z0-9_]+(\/|$)/i.test(p.ruta)) return [];
    const href = hrefDe(p.ruta);
    return href ? [{ id: p.id, texto: textoDePagina(app, p.id, {}), href }] : [];
  });
  const tablas = buscadorDeRol(app.app, rol, app.paginas).map((b) => ({ id: b.id, texto: b.texto, minimo: b.minimo, ...(b.icono ? { icono: b.icono } : {}) }));
  const g = leerGuardado(app, usuario);
  const limpiar = (l: unknown[] | undefined) => (Array.isArray(l) ? l : []).map((x) => enlaceValido(app, rol, x)).filter((x): x is Enlace => !!x);
  return { arbol, acciones, paginas, tablas, favoritos: limpiar(g.favoritos), recientes: limpiar(g.recientes).slice(0, 8), inicio };
}
