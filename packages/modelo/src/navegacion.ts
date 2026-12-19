/**
 * Navegación de las apps (ENTRADA-Y-NAVEGACION.md): menú lateral con grupos, inicio por rol, acciones rápidas y
 * tablas del buscador universal, más las OPERACIONES que los crean. El editor, el asistente de formularios, los
 * conceptos y la IA generan la navegación con estas mismas operaciones: todo es definición, el validador es el juez.
 */
import type { AccionRapida, App, BuscadorTabla, ElementoMenu, Pagina } from "./esquemas.js";
import type { Operacion } from "./operaciones.js";
import { idLibre } from "./operaciones.js";
import { parametrosRuta } from "./rutas.js";
import { rolPermitido } from "./visibilidad.js";

type PaginaMinima = Pick<Pagina, "id" | "ruta" | "roles" | "titulo">;

// ---------------------------------------------------------------- lo que ve cada rol

/** Página de inicio del rol: la de `inicioPorRol` si la tiene y puede abrirla; si no, `inicio`. */
export function inicioDe(app: App, rol: string, paginas: readonly PaginaMinima[]): string {
  const propia = app.navegacion?.inicioPorRol?.[rol];
  const p = propia ? paginas.find((x) => x.id === propia) : undefined;
  return p && rolPermitido(p.roles, rol) ? p.id : app.inicio;
}

/** ¿Puede el rol usar un elemento? Sus roles, o los de la página si no tiene. */
function puede(roles: string[] | undefined, pagina: PaginaMinima | undefined, rol: string): boolean {
  if (!pagina) return false;
  return rolPermitido(roles ?? pagina.roles, rol) && rolPermitido(pagina.roles, rol);
}

export interface GrupoArbol {
  nombre: string;
  /** Ruta completa del grupo («Ventas/Clientes»): clave estable para recordar si está abierto. */
  ruta: string;
  grupos: GrupoArbol[];
  elementos: ElementoMenu[];
}

/** Menú del rol como árbol de grupos, en el orden de la definición. Los grupos vacíos no salen. */
export function menuDeRol(app: App, rol: string, paginas: readonly PaginaMinima[]): GrupoArbol {
  const raiz: GrupoArbol = { nombre: "", ruta: "", grupos: [], elementos: [] };
  for (const m of app.navegacion?.menu ?? []) {
    if (!puede(m.roles, paginas.find((p) => p.id === m.pagina), rol)) continue;
    let g = raiz;
    for (const parte of (m.grupo ?? "").split("/").filter(Boolean)) {
      const ruta = g.ruta ? `${g.ruta}/${parte}` : parte;
      let h = g.grupos.find((x) => x.nombre === parte);
      if (!h) g.grupos.push((h = { nombre: parte, ruta, grupos: [], elementos: [] }));
      g = h;
    }
    g.elementos.push(m);
  }
  return raiz;
}

export const accionesDeRol = (app: App, rol: string, paginas: readonly PaginaMinima[]): AccionRapida[] =>
  (app.navegacion?.acciones ?? []).filter((a) => puede(a.roles, paginas.find((p) => p.id === a.pagina), rol));

export const buscadorDeRol = (app: App, rol: string, paginas: readonly PaginaMinima[]): BuscadorTabla[] =>
  (app.navegacion?.buscador ?? []).filter((b) => puede(b.roles, paginas.find((p) => p.id === b.pagina), rol));

/** Quita tildes y mayúsculas para comparar lo escrito con textos. */
export const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Puntuación de un texto para lo escrito (0 = no encaja): empieza por > palabra que empieza > contiene. */
export function puntuar(escrito: string, ...textos: (string | undefined)[]): number {
  const q = normalizar(escrito);
  if (!q) return 1;
  let mejor = 0;
  for (const t of textos) {
    if (!t) continue;
    const n = normalizar(t);
    if (n.startsWith(q)) mejor = Math.max(mejor, 3);
    else if (n.split(/[\s/_-]+/).some((p) => p.startsWith(q))) mejor = Math.max(mejor, 2);
    else if (n.includes(q)) mejor = Math.max(mejor, 1);
  }
  return mejor;
}

// ---------------------------------------------------------------- empresas al entrar

export interface Empresa {
  id: string;
  nombre: string;
}

/**
 * Lo que devuelve FWK_SESION_EMPRESAS en EMPRESAS: JSON [{id, nombre}] (o [{ID, NOMBRE}]), una lista de ids, o texto
 * «01|Empresa uno» por línea. Sin repetidos ni vacíos; como mucho 500.
 */
export function leerEmpresas(v: unknown): Empresa[] {
  let lista: unknown = v;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return [];
    try {
      lista = JSON.parse(t);
    } catch {
      lista = t
        .split(/\r?\n|;/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const [id, ...resto] = l.split("|");
          return { id: id!.trim(), nombre: resto.join("|").trim() || id!.trim() };
        });
    }
  }
  if (!Array.isArray(lista)) return [];
  const vistas = new Map<string, Empresa>();
  for (const x of lista) {
    const o: Record<string, unknown> = typeof x === "object" && x !== null ? (x as Record<string, unknown>) : { id: x };
    const id = String(o.id ?? o.ID ?? o.codigo ?? o.CODIGO ?? "").trim();
    if (!id || vistas.has(id)) continue;
    vistas.set(id, { id, nombre: String(o.nombre ?? o.NOMBRE ?? o.name ?? id).trim() || id });
    if (vistas.size >= 500) break;
  }
  return [...vistas.values()];
}

// ---------------------------------------------------------------- operaciones (editor, asistente, conceptos, IA)

const navegacionDe = (app: App) => app.navegacion ?? { menu: [] };

/** Pone una página en el menú (o cambia su entrada). */
export function ponerEnMenu(app: App, e: Omit<ElementoMenu, "id"> & { id?: string }): Operacion {
  const menu = [...(navegacionDe(app).menu ?? [])];
  const i = menu.findIndex((m) => (e.id ? m.id === e.id : m.pagina === e.pagina && !m.parametros && !e.parametros));
  const id = e.id ?? (i >= 0 ? menu[i]!.id : idLibre(e.pagina, menu.map((m) => m.id)));
  const nuevo: ElementoMenu = { ...e, id };
  if (i >= 0) menu[i] = nuevo;
  else menu.push(nuevo);
  return { op: "cambiarApp", ruta: ["navegacion", "menu"], valor: menu };
}

export function quitarDelMenu(app: App, pagina: string): Operacion {
  return { op: "cambiarApp", ruta: ["navegacion", "menu"], valor: (navegacionDe(app).menu ?? []).filter((m) => m.pagina !== pagina) };
}

export function ponerAccionRapida(app: App, a: Omit<AccionRapida, "id"> & { id?: string }): Operacion {
  const lista = [...(navegacionDe(app).acciones ?? [])];
  const i = a.id ? lista.findIndex((x) => x.id === a.id) : -1;
  const nuevo: AccionRapida = { ...a, id: a.id ?? idLibre(a.texto, lista.map((x) => x.id)) };
  if (i >= 0) lista[i] = nuevo;
  else lista.push(nuevo);
  return { op: "cambiarApp", ruta: ["navegacion", "acciones"], valor: lista };
}

export function ponerEnBuscador(app: App, b: Omit<BuscadorTabla, "id" | "minimo"> & { id?: string; minimo?: number }): Operacion {
  const lista = [...(navegacionDe(app).buscador ?? [])];
  const i = lista.findIndex((x) => (b.id ? x.id === b.id : x.tabla === b.tabla && x.pagina === b.pagina));
  const nuevo: BuscadorTabla = { minimo: 2, ...b, id: b.id ?? (i >= 0 ? lista[i]!.id : idLibre(b.texto, lista.map((x) => x.id))) };
  if (i >= 0) lista[i] = nuevo;
  else lista.push(nuevo);
  return { op: "cambiarApp", ruta: ["navegacion", "buscador"], valor: lista };
}

/** Lo que el asistente (o un concepto, o la IA) sabe de la página que acaba de generar. */
export interface DatosPaginaGenerada {
  pagina: PaginaMinima;
  /** Tabla de la página (ficha o lista). */
  tabla?: string;
  /** Nombre en plural y en singular para los textos («Clientes», «cliente»). */
  plural?: string;
  singular?: string;
  /** Carpeta del editor: será el grupo del menú. */
  carpeta?: string;
  icono?: string;
  /** Es una ficha que admite altas: acción «Nuevo …», con los parámetros que abren la ficha vacía (normalmente ninguno). */
  alta?: { parametros?: Record<string, string> };
  /** Una lista para el menú (no la ficha). */
  esLista?: boolean;
  /** Campo de búsqueda y columnas para el buscador universal (página de ficha con clave en `parametro`). */
  buscador?: { campo?: string; busqueda?: string; variable?: string; columnas: string[]; parametro: string };
}

/**
 * La navegación que corresponde a una página generada: entrada de menú (las listas), acción rápida «Nuevo …» (las
 * fichas con alta) y tabla del buscador universal (las fichas por clave). Son operaciones normales: el editor las
 * enseña, el usuario las acepta o las quita, y el validador las juzga.
 */
export function navegacionPropuesta(app: App, d: DatosPaginaGenerada): Operacion[] {
  const ops: Operacion[] = [];
  let actual: App = app;
  const aplicar = (o: Operacion) => {
    ops.push(o);
    // Encadenar: la siguiente operación se calcula sobre la navegación ya cambiada.
    const nav = { ...navegacionDe(actual), [String((o as { ruta: readonly unknown[] }).ruta[1])]: (o as { valor: unknown }).valor };
    actual = { ...actual, navegacion: nav as App["navegacion"] };
  };
  const titulo = d.pagina.titulo ?? d.plural ?? d.pagina.id;
  if (d.esLista) aplicar(ponerEnMenu(actual, { texto: titulo, pagina: d.pagina.id, ...(d.icono ? { icono: d.icono } : {}), ...(d.carpeta ? { grupo: d.carpeta } : {}) }));
  const parametrosAlta = d.alta?.parametros ?? {};
  if (d.alta && Object.keys(parametrosAlta).every((k) => parametrosRuta(d.pagina.ruta).includes(k))) {
    const texto = `Nuevo ${d.singular ?? titulo.toLowerCase()}`;
    const igual = (a: AccionRapida) => a.pagina === d.pagina.id && JSON.stringify(a.parametros ?? {}) === JSON.stringify(parametrosAlta);
    if (!(navegacionDe(actual).acciones ?? []).some(igual))
      aplicar(ponerAccionRapida(actual, { texto, icono: "plus", palabras: ["alta", "crear", "nuevo"], pagina: d.pagina.id, ...(Object.keys(parametrosAlta).length ? { parametros: parametrosAlta } : {}) }));
  }
  if (d.buscador && d.tabla && parametrosRuta(d.pagina.ruta).includes(d.buscador.parametro)) {
    aplicar(
      ponerEnBuscador(actual, {
        texto: d.plural ?? titulo,
        ...(d.icono ? { icono: d.icono } : {}),
        tabla: d.tabla,
        ...(d.buscador.busqueda ? { busqueda: d.buscador.busqueda, variable: d.buscador.variable } : { campo: d.buscador.campo }),
        columnas: d.buscador.columnas.slice(0, 3),
        pagina: d.pagina.id,
        parametro: d.buscador.parametro,
      }),
    );
  }
  return ops;
}
