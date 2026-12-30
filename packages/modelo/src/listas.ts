/**
 * Listas reutilizables (LISTAS-OBJETO.md, paso 1 del plan de excelencia).
 *
 * Una lista es un objeto de la app (`app.json › listas`): tabla, columnas, CARGA INICIAL obligatoria, búsqueda,
 * filtros, vistas y qué ficha abre cada fila. Las páginas la usan con un nodo `lista` y le pasan sus entradas.
 *
 * Funciona por EXPANSIÓN, como los componentes propios y los formularios: al cargar la app, cada nodo `lista` pasa a
 * ser una `rejilla` normal (con el id del nodo) y sus fuentes (`<id>` y `<id>_<vista>`). Así todo lo demás —permisos,
 * datos, exportar, personalización, eventos— funciona sin código nuevo. A diferencia de los formularios, una lista
 * se puede usar varias veces en la misma página: sus nombres llevan el id del uso.
 */
import { z } from "zod";
import { definirComponente, PROP_TEXTO_NUEVO, SENAL_NUEVO } from "./componentes.js";
import { prop } from "./props.js";
import { Lista, type CargaLista, type Fuente, type Nodo, type Pagina } from "./esquemas.js";
import type { Instruccion, Manejador } from "./eventos/tipos.js";

export const TIPO_LISTA = "lista";

export const NodoLista = definirComponente({
  tipo: TIPO_LISTA,
  nombre: "Lista reutilizable",
  categoria: "datos",
  descripcion: "Una lista de la app (pestaña Listas): tabla, columnas, carga inicial, búsqueda, filtros y vistas definidos una vez. Si la lista cambia, cambia en todas las páginas que la usan.",
  icono: "rejilla",
  hijos: false,
  senales: [SENAL_NUEVO],
  propiedades: z.object({
    lista: prop.listaReutilizable({ etiqueta: "Lista" }),
    textoNuevo: PROP_TEXTO_NUEVO,
    entradas: prop.entradasLista({ etiqueta: "Entradas", propLista: "lista" }),
    titulo: prop.texto({ etiqueta: "Título", ayuda: "Opcional: encima de la lista." }),
    vista: prop.texto({ etiqueta: "Vista inicial", ayuda: "Id de una de sus vistas para empezar en ella (vacío = la carga principal)." }),
  }),
  plantilla: () => ({ entradas: {} }),
});

/** Nombres de la carga para el usuario. */
export const NOMBRES_CARGA: Record<CargaLista["modo"], string> = {
  filtro: "Con un filtro de partida",
  busqueda: "Con una búsqueda de Velneo",
  indice: "Por un índice",
  buscarPrimero: "Vacía hasta que se busque",
  todo: "Todos los registros",
};

/**
 * Nombre corto de la pestaña de la carga principal: la explicación si es corta («Últimos 30 días») y si no, uno
 * por modo («Buscar», «Todos»…). La explicación larga va en «Mostrando: …», no en la pestaña.
 */
export function nombrePestanaCarga(c: CargaLista): string {
  if (c.explicacion && c.explicacion.length <= 24) return c.explicacion;
  return { filtro: "Principal", busqueda: "Búsqueda", indice: "Por índice", buscarPrimero: "Buscar", todo: "Todos" }[c.modo];
}

/** Texto que ve el usuario sobre la lista («Mostrando: …»). */
export function explicacionCarga(c: CargaLista): string {
  if (c.explicacion) return c.explicacion;
  switch (c.modo) {
    case "buscarPrimero":
      return "Busca o filtra para ver resultados";
    case "todo":
      return "Todos";
    case "busqueda":
      return `Búsqueda ${c.busqueda}`;
    case "indice":
      return `Por ${c.indice}`;
    case "filtro":
      return "Filtrados";
  }
}

/** Cambia `entradas.X` de una fórmula por el valor (fórmula) que le da el uso; sin valor, texto vacío (no filtra). */
function conEntradas(v: unknown, entradas: Record<string, unknown>): unknown {
  if (typeof v !== "string") return v;
  return v.replace(/\bentradas\.([A-Z][A-Z0-9_]*)\b/g, (_, k: string) => {
    const e = entradas[k];
    if (e === undefined || e === "") return "''";
    return typeof e === "string" ? `(${e})` : JSON.stringify(e);
  });
}

/** La fuente de datos de una carga. */
export function fuenteDeCarga(l: Lista, c: CargaLista, entradas: Record<string, unknown>): Fuente {
  const base = { tipo: "lista" as const, tabla: l.tabla, campos: "auto" as const, pagina: l.pagina };
  switch (c.modo) {
    case "filtro":
      return { ...base, filtros: c.filtros.map((f) => ({ ...f, ...(f.valor !== undefined ? { valor: (Array.isArray(f.valor) ? f.valor.map((x) => conEntradas(x, entradas)) : conEntradas(f.valor, entradas)) as never } : {}) })), orden: c.orden };
    case "todo":
      return { ...base, filtros: [], orden: c.orden };
    case "buscarPrimero":
      return { ...base, filtros: [], orden: c.orden, esperarBusqueda: true };
    case "indice": {
      // Sin el kit FWK_LISTA: el orden del índice son sus campos; el desde-hasta, sobre el primero.
      const primero = c.campos[0];
      const filtros = primero
        ? [
            ...(c.desde !== undefined ? [{ campo: primero, op: "gte" as const, valor: conEntradas(c.desde, entradas) as never }] : []),
            ...(c.hasta !== undefined ? [{ campo: primero, op: "lte" as const, valor: conEntradas(c.hasta, entradas) as never }] : []),
          ]
        : [];
      return { ...base, filtros, orden: c.campos.map((x) => (c.invertir ? `-${x}` : x)) };
    }
    case "busqueda":
      return {
        tipo: "busqueda",
        busqueda: c.busqueda,
        tabla: l.tabla,
        variables: Object.fromEntries(Object.entries(c.variables).map(([k, v]) => [k, conEntradas(v, entradas) as never])),
        ...(c.preguntar ? { preguntar: c.preguntar } : {}),
        buscarAlAbrir: c.buscarAlAbrir,
        pagina: l.pagina,
      } as Fuente;
  }
}

export interface ProblemaLista {
  nodo: string;
  mensaje: string;
  nivel: "error" | "aviso";
}

/** Lee la definición con sus valores por defecto (el editor trabaja con la definición tal cual). */
export function leerLista(def: unknown): Lista | null {
  const r = Lista.safeParse(def);
  return r.success ? r.data : null;
}

/**
 * Expande los nodos `lista` de una página en rejillas y fuentes. `listas` es `app.listas`. Las páginas sin nodos
 * `lista` vuelven tal cual (el mismo objeto).
 */
export function expandirListas(p: Pagina, listas: Record<string, unknown> | undefined): { pagina: Pagina; problemas: ProblemaLista[] } {
  const problemas: ProblemaLista[] = [];
  let hay = false;
  const fuentes: Record<string, Fuente> = { ...p.fuentes };
  const manejadores: Record<string, Manejador> = { ...(p.manejadores ?? {}) };
  const conexiones = [...(p.conexiones ?? [])];

  const visitar = (n: Nodo): Nodo => {
    const hijos = n.hijos?.map(visitar);
    const base: Nodo = hijos ? { ...n, hijos } : n;
    if (n.tipo !== TIPO_LISTA) return base;
    hay = true;
    const id = String(n.props?.lista ?? "");
    const crudo = listas?.[id];
    if (!crudo) {
      problemas.push({ nodo: n.id, mensaje: id ? `La lista "${id}" no existe (pestaña Listas)` : "Elige la lista", nivel: "error" });
      return base;
    }
    const l = leerLista(crudo);
    if (!l) {
      problemas.push({ nodo: n.id, mensaje: `La definición de la lista "${id}" no es válida (app.json › listas)`, nivel: "error" });
      return base;
    }
    const entradas = (n.props?.entradas ?? {}) as Record<string, unknown>;
    for (const [k, e] of Object.entries(l.entradas)) if (e.obligatoria && (entradas[k] === undefined || entradas[k] === "")) problemas.push({ nodo: n.id, mensaje: `Falta la entrada ${k} de la lista «${l.nombre}»`, nivel: "error" });
    for (const k of Object.keys(entradas)) if (!l.entradas[k]) problemas.push({ nodo: n.id, mensaje: `La lista «${l.nombre}» no tiene la entrada ${k}`, nivel: "error" });

    // Vista inicial: la elegida pasa a ser la carga principal y la principal, una vista más.
    const pedida = String(n.props?.vista ?? "");
    const inicial = l.vistas.find((v) => v.id === pedida);
    if (pedida && !inicial) problemas.push({ nodo: n.id, mensaje: `La lista «${l.nombre}» no tiene la vista ${pedida}`, nivel: "aviso" });
    const principal = inicial ? inicial.carga : l.carga;
    const otras = inicial ? [{ id: "principal", nombre: explicacionCarga(l.carga), carga: l.carga }, ...l.vistas.filter((v) => v !== inicial)] : l.vistas;

    for (const nombre of [n.id, ...otras.map((v) => `${n.id}_${v.id}`)]) if (p.fuentes[nombre]) problemas.push({ nodo: n.id, mensaje: `La página ya tiene una fuente "${nombre}": cambia el id de la lista o de la fuente`, nivel: "error" });
    fuentes[n.id] = fuenteDeCarga(l, principal, entradas);
    for (const v of otras) fuentes[`${n.id}_${v.id}`] = fuenteDeCarga(l, v.carga, entradas);

    const acciones: { id: string; texto: string }[] = [];
    if (l.fila.abrir) {
      const M = `${n.id.toUpperCase()}_ABRIR`;
      const clave = l.campoClave ?? "ID";
      manejadores[M] = { lenguaje: "velneo", variables: {}, instrucciones: [{ cmd: "navegar", pagina: l.fila.abrir, parametros: { clave: `#${clave}` } } as Instruccion] } as Manejador;
      acciones.push({ id: "abrir", texto: "Abrir" });
      conexiones.push({ control: n.id, subcontrol: "abrir", senal: "alPulsar", manejador: M }, { control: n.id, senal: "alDobleClic", manejador: M });
    }
    const { tipo: _t, props: _p, ...comun } = n;
    const rejilla: Nodo = {
      ...comun,
      id: n.id,
      tipo: "rejilla",
      props: {
        fuente: n.id,
        columnas: l.columnas,
        mostrando: explicacionCarga(principal),
        ...(otras.length ? { textoVistaPrincipal: nombrePestanaCarga(principal), vistas: otras.map((v) => ({ id: v.id, texto: v.nombre, fuente: `${n.id}_${v.id}`, mostrando: explicacionCarga(v.carga), ...(v.roles ? { roles: v.roles } : {}) })) } : {}),
        ...(l.buscar.length ? { busquedaRapida: l.buscar } : {}),
        ...(l.filtros.length ? { filtrosUsuario: l.filtros } : {}),
        ...(acciones.length ? { accionesFila: acciones } : {}),
        ...(l.fila.seleccion ? { seleccion: l.fila.seleccion } : {}),
        ...(l.fila.exportar !== undefined ? { exportar: l.fila.exportar } : {}),
        ...(n.props?.textoNuevo ? { textoNuevo: String(n.props.textoNuevo) } : {}),
        listaOrigen: id,
      },
    } as Nodo;
    const titulo = String(n.props?.titulo ?? "");
    return titulo ? ({ id: `${n.id}_caja`, tipo: "seccion", props: { titulo }, hijos: [rejilla] } as Nodo) : rejilla;
  };
  const raiz = visitar(p.raiz);
  if (!hay) return { pagina: p, problemas };
  return { pagina: { ...p, raiz, fuentes, manejadores, conexiones } as Pagina, problemas };
}

/** Páginas (y nodos) que usan una lista. */
export function usosDeLista(paginas: readonly Pagina[], id: string): { pagina: string; nodo: string }[] {
  const r: { pagina: string; nodo: string }[] = [];
  for (const p of paginas) {
    const ver = (n: Nodo) => {
      if (n.tipo === TIPO_LISTA && n.props?.lista === id) r.push({ pagina: p.id, nodo: n.id });
      for (const h of n.hijos ?? []) ver(h);
    };
    ver(p.raiz);
  }
  return r;
}

/** Umbral a partir del cual «todo» es mala idea (el editor mide la carga y lo guarda en `medida`). */
export const UMBRAL_TODO = 2000;

/**
 * Comprueba las listas de la app contra el esquema: tabla, columnas, búsqueda, filtros, carga y ficha que abren.
 * Las columnas de maestros («FAM.NAME») se comprueban en su primer salto (el resto, al expandir en la rejilla).
 */
export function validarListas(
  listas: Record<string, unknown> | undefined,
  esquema: { tablas: { id: string; campos: { id: string; enlace?: { tabla: string } | null }[]; indices: { id: string }[] }[]; busquedas: { id: string }[] } | null,
  paginas: readonly { id: string }[],
): { donde: string; mensaje: string; nivel: "error" | "aviso" }[] {
  const out: { donde: string; mensaje: string; nivel: "error" | "aviso" }[] = [];
  for (const [id, crudo] of Object.entries(listas ?? {})) {
    const d = `app.json › listas › ${id}`;
    const r = Lista.safeParse(crudo);
    if (!r.success) {
      for (const i of r.error.issues) out.push({ donde: `${d} › ${i.path.join(" › ")}`, mensaje: i.message, nivel: "error" });
      continue;
    }
    const l = r.data;
    if (l.fila.abrir && !paginas.some((p) => p.id === l.fila.abrir)) out.push({ donde: `${d} › fila`, mensaje: `La página ${l.fila.abrir} (al abrir una fila) no existe`, nivel: "error" });
    const vistas = new Set<string>();
    for (const v of l.vistas) {
      if (vistas.has(v.id)) out.push({ donde: `${d} › vistas`, mensaje: `Vista repetida: ${v.id}`, nivel: "error" });
      vistas.add(v.id);
    }
    if (l.carga.modo === "todo" && l.medida && l.medida.registros > UMBRAL_TODO)
      out.push({ donde: `${d} › carga`, mensaje: `Abre con todos los registros y hay ${l.medida.registros}: mejor un filtro de partida, un índice o «buscar primero»`, nivel: "aviso" });
    if (!esquema) continue;
    const t = esquema.tablas.find((x) => x.id === l.tabla);
    if (!t) {
      out.push({ donde: `${d} › tabla`, mensaje: `La tabla ${l.tabla} no existe o no tiene acceso web`, nivel: "error" });
      continue;
    }
    const existe = (c: string) => {
      const [primero, ...resto] = c.split(".");
      const f = t.campos.find((x) => x.id === primero);
      if (!f) return false;
      return !resto.length || !!f.enlace;
    };
    l.columnas.forEach((c, i) => {
      const campo = typeof c === "string" ? c : c.campo;
      if (!existe(campo)) out.push({ donde: `${d} › columnas › ${i}`, mensaje: `${l.tabla}.${campo} no existe${campo.includes(".") ? " (o no es un puntero a otra tabla)" : ""}`, nivel: "error" });
    });
    for (const c of [...l.buscar, ...l.filtros]) if (!existe(c)) out.push({ donde: `${d} › ${l.buscar.includes(c) ? "buscar" : "filtros"}`, mensaje: `${l.tabla}.${c} no existe`, nivel: "error" });
    for (const [donde, c] of [["carga", l.carga] as const, ...l.vistas.map((v) => [`vistas › ${v.id}`, v.carga] as const)]) {
      const dc = `${d} › ${donde}`;
      if (c.modo === "filtro") for (const f of c.filtros) if (!existe(f.campo)) out.push({ donde: dc, mensaje: `Filtro por ${l.tabla}.${f.campo}, que no existe`, nivel: "error" });
      if (c.modo === "filtro" || c.modo === "todo" || c.modo === "buscarPrimero") for (const o of c.orden) if (!existe(o.replace(/^-/, ""))) out.push({ donde: dc, mensaje: `Orden por ${l.tabla}.${o.replace(/^-/, "")}, que no existe`, nivel: "error" });
      if (c.modo === "busqueda" && !esquema.busquedas.some((b) => b.id === c.busqueda)) out.push({ donde: dc, mensaje: `La búsqueda ${c.busqueda} no existe o no tiene acceso web`, nivel: "error" });
      if (c.modo === "indice") {
        if (!t.indices.some((x) => x.id === c.indice)) out.push({ donde: dc, mensaje: `El índice ${c.indice} no existe en ${l.tabla}`, nivel: "error" });
        out.push({ donde: dc, mensaje: `Por índice: sin el kit FWK_LISTA, se ordena${c.desde !== undefined || c.hasta !== undefined ? " y se filtra" : ""} por los campos del índice (${c.campos.join(", ") || "ninguno"})`, nivel: "aviso" });
      }
      if (c.modo === "buscarPrimero" && !l.buscar.length && !l.filtros.length) out.push({ donde: dc, mensaje: "«Buscar primero» sin búsqueda ni filtros: el usuario no tendría cómo ver nada", nivel: "error" });
    }
  }
  return out;
}
