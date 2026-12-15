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
import { clienteVelneo } from "@/lib/velneo";

export interface Opcion {
  valor: string;
  texto: string;
  detalle?: string;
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
}

/** Cuántas opciones se traen de una vez de un maestro (después, se busca escribiendo). */
export const OPCIONES_POR_PAGINA = 50;
const MAXIMO_BUSQUEDA = 500;

export function propsOpciones(app: AppEnEjecucion, n: Nodo): PropsOpciones {
  const p = (n.props ?? {}) as Record<string, unknown>;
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
  };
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

const txt = (v: unknown) => (v === null || v === undefined ? "" : aTexto(v as never));
const opcionDe = (pr: PropsOpciones, r: Registro): Opcion => {
  const o: Opcion = { valor: txt(r[pr.campoValor]), texto: txt(r[pr.campoTexto]) };
  const d = pr.campoDetalle ? txt(r[pr.campoDetalle]) : "";
  if (d) o.detalle = d;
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
  const velneo = clienteVelneo(app, rol);
  const campos = [...new Set([pr.campoValor, pr.campoTexto, ...(pr.campoDetalle ? [pr.campoDetalle] : [])])];
  if (pr.origen === "maestro") {
    const filtros: Filtro[] = [];
    for (const [campo, expr] of Object.entries(pr.filtros)) {
      const v = evaluarValor(expr, ctx);
      // Un filtro que no da valor (p. ej. #PAIS vacío) no ofrece nada: así no salen las de todos los países.
      if (v === null || v === undefined || v === "") return { opciones: [], hayMas: false };
      filtros.push({ campo, op: "eq", valor: typeof v === "number" || typeof v === "boolean" ? v : aTexto(v) });
    }
    if (op.valor !== undefined) filtros.push({ campo: pr.campoValor, op: "eq", valor: op.valor });
    else if (op.texto?.trim()) filtros.push({ campo: pr.campoTexto, op: "contains", valor: sinTildes(op.texto.trim()) });
    const p = await velneo.tablas.listar(pr.tabla, { campos, filtros, orden: [pr.campoTexto], limite: op.valor !== undefined ? 1 : (op.limite ?? OPCIONES_POR_PAGINA) });
    return { opciones: p.registros.map((r) => opcionDe(pr, r)), hayMas: p.hayMas };
  }
  // Búsqueda: con sus variables evaluadas aquí; lo escrito filtra el resultado.
  const vars: Record<string, string | number | boolean> = {};
  for (const [k, expr] of Object.entries(pr.variables)) {
    const v = evaluarValor(expr, ctx);
    if (v !== null && v !== undefined && v !== "") vars[k] = typeof v === "number" || typeof v === "boolean" ? v : aTexto(v);
  }
  const p = await velneo.busquedas.ejecutar(pr.busqueda, vars, { limite: MAXIMO_BUSQUEDA });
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
