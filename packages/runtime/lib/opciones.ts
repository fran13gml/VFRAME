/**
 * Opciones de combos y opciones (COMPONENTES-LOTE-V1.md §2 ter). Todo en el servidor:
 *   · estática: los elementos del esquema (si el rol tiene acceso a la tabla estática);
 *   · lista: la de la definición;
 *   · maestro: registros de la tabla con sus filtros fijos (fórmulas; con #CAMPO, de la ficha), ordenados por el
 *     campo que se ve; al escribir se busca en Velneo («contiene», sin tildes);
 *   · búsqueda: la búsqueda de Velneo con sus variables (fórmulas), filtrada por lo escrito.
 * Al grabar, el valor elegido se comprueba con el mismo origen: no se puede grabar algo que no se ofrece.
 */
import "server-only";
import type { Filtro, Registro } from "@velneo-builder/conector";
import { aTexto, evaluarValor, formula, sinTildes, type ContextoValores, type Nodo, type ValorExpresion } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { ejecutarBusqueda } from "@/lib/reglas";
import { clienteVelneo, reglasDe } from "@/lib/velneo";

export interface Opcion {
  valor: string;
  texto: string;
  detalle?: string;
  /** Buscador de maestro: los valores de sus columnas. */
  columnas?: string[];
}

export interface PropsOpciones {
  origen: "estatica" | "lista" | "maestro" | "busqueda";
  estatica: string;
  opciones: { valor: string; texto: string }[];
  busqueda: string;
  variables: Record<string, ValorExpresion>;
  tabla: string;
  campoValor: string;
  campoTexto: string;
  campoDetalle: string;
  filtros: Record<string, ValorExpresion>;
  /** Buscador de maestro: se busca por código O por nombre, y los resultados llevan columnas. */
  campoCodigo: string;
  columnas: string[];
}

/** Cuántas opciones se traen de una vez de un maestro (después, se busca escribiendo). */
export const OPCIONES_POR_PAGINA = 50;
const MAXIMO_BUSQUEDA = 500;

export function propsOpciones(app: AppEnEjecucion, n: Nodo): PropsOpciones {
  const p: Record<string, unknown> = { ...((n.props ?? {}) as Record<string, unknown>), ...(n.tipo === "buscadorMaestro" ? { origen: "maestro" } : {}) };
  const tabla = typeof p.tabla === "string" ? p.tabla : "";
  const t = app.esquema?.tablas.find((x) => x.id === tabla);
  const hay = (c: string) => !!t?.campos.some((x) => x.id === c);
  return {
    origen: (["estatica", "lista", "maestro", "busqueda"] as const).find((o) => o === p.origen) ?? "estatica",
    estatica: typeof p.estatica === "string" ? p.estatica : "",
    opciones: Array.isArray(p.opciones) ? (p.opciones as { valor: string; texto: string }[]) : [],
    busqueda: typeof p.busqueda === "string" ? p.busqueda : "",
    variables: (p.variables as Record<string, ValorExpresion>) ?? {},
    tabla,
    campoValor: typeof p.campoValor === "string" && p.campoValor ? p.campoValor : hay("ID") ? "ID" : "",
    campoTexto: typeof p.campoTexto === "string" && p.campoTexto ? p.campoTexto : hay("NAME") ? "NAME" : "",
    campoDetalle: typeof p.campoDetalle === "string" ? p.campoDetalle : "",
    filtros: (p.filtros as Record<string, ValorExpresion>) ?? {},
    campoCodigo: "",
    columnas: [],
  };
}

/** Lo propio del buscador de maestro: código (por defecto, el que se graba) y columnas (código y nombre). */
export function propsBuscador(app: AppEnEjecucion, n: Nodo | { props: Record<string, unknown>; tipo?: string }): PropsOpciones {
  const pr = propsOpciones(app, { id: "x", tipo: "buscadorMaestro", props: n.props ?? {} } as Nodo);
  const p = (n.props ?? {}) as Record<string, unknown>;
  pr.campoCodigo = typeof p.campoCodigo === "string" && p.campoCodigo ? p.campoCodigo : pr.campoValor;
  const cols = Array.isArray(p.columnas) ? (p.columnas as string[]).filter((c) => typeof c === "string") : [];
  pr.columnas = cols.length ? cols : [...new Set([pr.campoCodigo, pr.campoTexto])];
  return pr;
}

/**
 * Props de opciones de un nodo: combo u opciones; buscador de maestro; o la columna `columna` de unas líneas
 * que busca en un maestro (`buscarEn`). null si ese nodo o columna no ofrece opciones.
 */
export function propsDeNodo(app: AppEnEjecucion, n: Nodo, columna?: number): PropsOpciones | null {
  if (n.tipo === "combo" || n.tipo === "opciones") return propsOpciones(app, n);
  if (n.tipo === "buscadorMaestro") return propsBuscador(app, n);
  // Un filtro de un panel con opciones de un maestro o una búsqueda (`columna` = su posición en el panel).
  if (n.tipo === "filtros" && columna !== undefined) {
    const f = ((n.props?.filtros as Record<string, unknown>[] | undefined) ?? [])[columna];
    return f && (f.origen === "maestro" || f.origen === "busqueda") ? propsOpciones(app, { id: n.id, tipo: "combo", props: f } as Nodo) : null;
  }
  if (n.tipo === "subrejilla" && columna !== undefined) {
    const c = ((n.props?.columnas as { buscarEn?: Record<string, unknown> }[] | undefined) ?? [])[columna];
    return c?.buscarEn ? propsBuscador(app, { props: c.buscarEn }) : null;
  }
  return null;
}

/** Campos de la ficha de los que dependen las opciones (#CAMPO en filtros o variables): al cambiar, se piden otra vez. */
export function dependenciasOpciones(pr: PropsOpciones): string[] {
  if (pr.origen !== "maestro" && pr.origen !== "busqueda") return [];
  const r = new Set<string>();
  for (const v of Object.values(pr.origen === "maestro" ? pr.filtros : pr.variables)) {
    if (typeof v !== "string") continue;
    const f = formula(v);
    if (f.ok) for (const c of f.dependencias.campos) r.add(c.split(".")[0]!);
  }
  return [...r];
}

const txt = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "Sí" : "No") : aTexto(v as never));
const opcionDe = (pr: PropsOpciones, r: Registro): Opcion => {
  const o: Opcion = { valor: txt(r[pr.campoValor]), texto: txt(r[pr.campoTexto]) };
  const d = pr.campoDetalle ? txt(r[pr.campoDetalle]) : pr.campoCodigo && pr.campoCodigo !== pr.campoTexto ? txt(r[pr.campoCodigo]) : "";
  if (d) o.detalle = d;
  if (pr.columnas.length) o.columnas = pr.columnas.map((c) => txt(r[c]));
  return o;
};

/** Opciones que no dependen de Velneo en cada petición (estática y lista); null si el origen es de datos. */
export function opcionesFijas(app: AppEnEjecucion, pr: PropsOpciones, rol: string): Opcion[] | null {
  if (pr.origen === "lista") return pr.opciones.map((o) => ({ valor: String(o.valor), texto: String(o.texto) }));
  if (pr.origen === "estatica") {
    const permisos = app.esquema?.roles[rol];
    // Seguridad: con permisos importados, solo las tablas estáticas a las que el rol tiene acceso.
    if (permisos && !permisos.tablasEstaticas.includes(pr.estatica)) return [];
    return (app.esquema?.tablasEstaticas.find((t) => t.id === pr.estatica)?.items ?? []).map((i) => ({ valor: i.id, texto: i.nombre }));
  }
  return null;
}

const coincide = (o: Opcion, texto: string) => {
  const q = sinTildes(texto.trim().toLowerCase());
  return !q || sinTildes(`${o.texto} ${o.detalle ?? ""} ${o.valor}`.toLowerCase()).includes(q);
};

/**
 * Opciones de datos (maestro o búsqueda). `ctx.fila` = lo que hay en la ficha (para los #CAMPO de filtros y
 * variables). `texto` = lo escrito para buscar. `valor` = limitar a ese valor (comprobar o poner su texto).
 */
export async function buscarOpciones(app: AppEnEjecucion, pr: PropsOpciones, rol: string, ctx: ContextoValores, op: { texto?: string; valor?: string; limite?: number } = {}): Promise<{ opciones: Opcion[]; hayMas: boolean }> {
  const fijas = opcionesFijas(app, pr, rol);
  if (fijas) {
    const l = fijas.filter((o) => (op.valor !== undefined ? o.valor === op.valor : coincide(o, op.texto ?? "")));
    return { opciones: l, hayMas: false };
  }
  if (!pr.tabla || !pr.campoValor || !pr.campoTexto) return { opciones: [], hayMas: false };
  const velneo = clienteVelneo(app, rol, ctx);
  const campos = [...new Set([pr.campoValor, pr.campoTexto, ...(pr.campoDetalle ? [pr.campoDetalle] : []), ...(pr.campoCodigo ? [pr.campoCodigo] : []), ...pr.columnas])];
  if (pr.origen === "maestro") {
    const filtros: Filtro[] = [];
    for (const [campo, expr] of Object.entries(pr.filtros)) {
      const v = evaluarValor(expr, ctx);
      // Un filtro que no da valor (p. ej. #PAIS vacío) no ofrece nada: así no salen las de todos los países.
      if (v === null || v === undefined || v === "") return { opciones: [], hayMas: false };
      filtros.push({ campo, op: "eq", valor: typeof v === "number" || typeof v === "boolean" ? v : aTexto(v) });
    }
    const limite = op.limite ?? OPCIONES_POR_PAGINA;
    const pedir = (extra: Filtro[], lim: number) => velneo.tablas.listar(pr.tabla, { campos, filtros: [...filtros, ...extra], orden: [pr.campoTexto], limite: lim });
    if (op.valor !== undefined) {
      const p = await pedir([{ campo: pr.campoValor, op: "eq", valor: op.valor }], 1);
      return { opciones: p.registros.map((r) => opcionDe(pr, r)), hayMas: false };
    }
    const q = op.texto?.trim() ?? "";
    // Buscador de maestro: por código O por nombre (dos consultas; primero lo que coincide por código).
    if (q && pr.campoCodigo) {
      const defCodigo = app.esquema?.tablas.find((t) => t.id === pr.tabla)?.campos.find((c) => c.id === pr.campoCodigo);
      const numerico = defCodigo?.tipo === "numero";
      const porCodigo = numerico ? (/^\d+$/.test(q) ? pedir([{ campo: pr.campoCodigo, op: "eq", valor: Number(q) }], limite) : null) : pedir([{ campo: pr.campoCodigo, op: "contains", valor: sinTildes(q) }], limite);
      const [a, b] = await Promise.all([porCodigo, pedir([{ campo: pr.campoTexto, op: "contains", valor: sinTildes(q) }], limite)]);
      const vistos = new Set<string>();
      const l: Opcion[] = [];
      for (const r of [...(a?.registros ?? []), ...b.registros]) {
        const o = opcionDe(pr, r);
        if (vistos.has(o.valor)) continue;
        vistos.add(o.valor);
        l.push(o);
      }
      return { opciones: l.slice(0, limite), hayMas: l.length > limite || !!a?.hayMas || b.hayMas };
    }
    const p = await pedir(q ? [{ campo: pr.campoTexto, op: "contains", valor: sinTildes(q) }] : [], limite);
    return { opciones: p.registros.map((r) => opcionDe(pr, r)), hayMas: p.hayMas };
  }
  // Búsqueda: con sus variables evaluadas aquí; lo escrito filtra el resultado.
  const vars: Record<string, string | number | boolean> = {};
  for (const [k, expr] of Object.entries(pr.variables)) {
    const v = evaluarValor(expr, ctx);
    if (v !== null && v !== undefined && v !== "") vars[k] = typeof v === "number" || typeof v === "boolean" ? v : aTexto(v);
  }
  const p = await ejecutarBusqueda(velneo, reglasDe(app, rol, ctx), pr.busqueda, pr.tabla, vars, { limite: MAXIMO_BUSQUEDA });
  const todas = p.registros.map((r) => opcionDe(pr, r as Registro));
  const l = todas.filter((o) => (op.valor !== undefined ? o.valor === op.valor : coincide(o, op.texto ?? "")));
  const lim = op.limite ?? OPCIONES_POR_PAGINA;
  return { opciones: l.slice(0, lim), hayMas: l.length > lim || p.hayMas };
}

/** ¿Se puede grabar este valor? (está entre las opciones que se ofrecen con lo que hay en la ficha). */
export async function valorPermitido(app: AppEnEjecucion, pr: PropsOpciones, rol: string, ctx: ContextoValores, valor: string): Promise<boolean> {
  if (valor === "") return true;
  const r = await buscarOpciones(app, pr, rol, ctx, { valor });
  return r.opciones.some((o) => o.valor === valor);
}
