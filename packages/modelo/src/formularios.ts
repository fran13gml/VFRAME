/**
 * Formularios reutilizables (LIENZO.md §4, COMPONENTES-LOTE-V1.md §2 septies).
 *
 * Un formulario es una página sin ruta (`tipo: "formulario"`, en `formularios/<id>.json`) que se usa dentro de
 * otras: en una subvista, una pestaña, un elemento de pila o una sección de acordeón (`props.formulario`).
 *
 * Al cargar la app, cada uso se EXPANDE: el contenido del formulario pasa a ser hijo del componente que lo usa y
 * sus fuentes, variables, manejadores y conexiones se suman a los de la página. Así todo lo demás (datos, fichas,
 * eventos, permisos, acciones del servidor) funciona igual que con contenido puesto directamente, y al cambiar el
 * formulario cambia en todas partes. Reglas:
 *   - con tabla y dentro de una ficha de esa tabla: MISMO registro y mismo «Guardar» (sus campos son de la ficha);
 *   - con tabla fuera de una ficha: su propia ficha, con el registro de la `clave` del uso;
 *   - con tabla dentro de una ficha de OTRA tabla: error (no hay fichas dentro de fichas);
 *   - sus variables de entrada toman el valor de las `entradas` del uso (fórmulas de la página);
 *   - sus señales propias («Emitir señal») llegan al componente que lo usa;
 *   - cada formulario, una vez por página (sus nombres se suman tal cual; un nombre repetido es un error).
 */
import type { Nodo, Pagina } from "./esquemas.js";
import type { ValorExpresion } from "./esquemas.js";

/** Ruta en memoria de un formulario reutilizable (solo se sirve como objeto o en el lienzo); con tabla, su clave. */
export const rutaFormulario = (id: string, conTabla: boolean) => `/_formulario/${id.toLowerCase()}${conTabla ? "/:clave?" : ""}`;
export const esFormulario = (p: { tipo?: string | undefined }) => p.tipo === "formulario";
/** Fichero donde se guarda: `formularios/<id>.json` o `paginas/<id>.json`. */
export const ficheroDe = (p: { id?: unknown; tipo?: unknown }) => `${p.tipo === "formulario" ? "formularios" : "paginas"}/${String(p.id ?? "")}.json`;

export const CONTENEDORES_FORMULARIO = new Set(["subvista", "pestana", "elementoPila", "seccionAcordeon", "paso"]);

export interface ProblemaUso {
  /** Componente que usa el formulario. */
  nodo: string;
  mensaje: string;
  nivel: "error" | "aviso";
}

export interface PaginaExpandida {
  pagina: Pagina;
  /** Variables de entrada de los formularios usados → fórmula del uso (se evalúan con los valores de la página). */
  entradas: Record<string, { formula: ValorExpresion | null; inicial?: string }>;
  problemas: ProblemaUso[];
  /** Formularios usados (directa o indirectamente). */
  usados: string[];
}

const idsDe = (n: Nodo, out = new Set<string>()) => {
  out.add(n.id);
  for (const h of n.hijos ?? []) idsDe(h, out);
  return out;
};

/** Nombre de la fuente del registro de un formulario con tabla usado fuera de una ficha. */
export const fuenteRegistroFormulario = (formulario: string) => `${formulario}Registro`;

/** Marca `control` en las instrucciones «Emitir señal» (a quién llega la señal). */
function marcarSenales(instrucciones: unknown, control: string): unknown {
  if (Array.isArray(instrucciones)) return instrucciones.map((x) => marcarSenales(x, control));
  if (!instrucciones || typeof instrucciones !== "object") return instrucciones;
  const i = instrucciones as Record<string, unknown>;
  const n: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(i)) n[k] = Array.isArray(v) ? marcarSenales(v, control) : v;
  if (i.cmd === "emitirSenal" && !i.control) n.control = control;
  return n;
}

/**
 * Expande los usos de formularios de una página. `formularios`: los de la app, por id. Puro; no cambia nada.
 * Los usos dentro de formularios también se expanden (sin ciclos: cada formulario, una vez).
 */
export function expandirPagina(p: Pagina, formularios: Map<string, Pagina>): PaginaExpandida {
  const problemas: ProblemaUso[] = [];
  const entradas: PaginaExpandida["entradas"] = {};
  const usados: string[] = [];
  const fuentes = { ...(p.fuentes ?? {}) };
  const variables = { ...(p.variables ?? {}) };
  const manejadores = { ...(p.manejadores ?? {}) };
  const conexiones = [...(p.conexiones ?? [])];
  const ids = idsDe(p.raiz);
  // Un formulario que se abre directamente (lienzo, objeto) también es «usado»: no puede incluirse a sí mismo.
  if (esFormulario(p)) usados.push(p.id);

  const tablaDeFicha = (n: Nodo): string | null => {
    const f = fuentes[String(n.props?.fuente ?? "")];
    return f && "tabla" in f ? String(f.tabla) : null;
  };

  const visitar = (n: Nodo, ficha: string | null): Nodo => {
    const props = (n.props ?? {}) as Record<string, unknown>;
    const fid = typeof props.formulario === "string" ? props.formulario : "";
    if (CONTENEDORES_FORMULARIO.has(n.tipo) && fid) {
      const f = formularios.get(fid);
      const mal = (mensaje: string, nivel: "error" | "aviso" = "error") => problemas.push({ nodo: n.id, mensaje, nivel });
      if (!f || !esFormulario(f)) {
        mal(`El formulario "${fid}" no existe`);
        return { ...n, hijos: [] };
      }
      if (usados.includes(f.id)) {
        mal(f.id === p.id ? `El formulario ${f.id} no puede usarse dentro de sí mismo` : `El formulario ${f.id} ya se usa en esta página (cada formulario, una vez por página)`);
        return { ...n, hijos: [] };
      }
      usados.push(f.id);
      if (n.hijos?.length) mal("Con un formulario, lo que hay dentro del componente no se pinta: quítalo o deja el formulario vacío", "aviso");
      // Nombres que se suman a los de la página: ninguno puede repetirse.
      const choques: string[] = [];
      for (const k of Object.keys(f.fuentes ?? {})) if (k in fuentes) choques.push(`la fuente ${k}`);
      for (const k of Object.keys(f.variables ?? {})) if (k in variables) choques.push(`la variable ${k}`);
      // CMD_<ID>: los comandos propios de la app, iguales en todas las páginas (propios.ts): no chocan.
      for (const k of Object.keys(f.manejadores ?? {})) if (k in manejadores && !k.startsWith("CMD_")) choques.push(`el manejador ${k}`);
      for (const k of idsDe(f.raiz)) if (ids.has(k)) choques.push(`el componente ${k}`);
      if (choques.length) {
        mal(`El formulario ${f.id} y la página tienen nombres repetidos: ${choques.slice(0, 4).join(", ")}${choques.length > 4 ? "…" : ""}. Renombra en uno de los dos`);
        return { ...n, hijos: [] };
      }
      Object.assign(fuentes, f.fuentes ?? {});
      for (const k of idsDe(f.raiz)) ids.add(k);
      for (const [k, m] of Object.entries(f.manejadores ?? {})) manejadores[k] = { ...m, instrucciones: marcarSenales(m.instrucciones, n.id) as typeof m.instrucciones };
      conexiones.push(...(f.conexiones ?? []));
      // Variables: las de entrada valen lo que diga el uso; el resto, como siempre (del navegador).
      const dadas = (props.entradas as Record<string, ValorExpresion> | undefined) ?? {};
      for (const [k, d] of Object.entries(f.variables ?? {})) {
        // Para la página que lo usa no son entradas suyas (no salen en su interfaz de objeto).
        variables[k] = { ...d, entrada: false, salida: false, obligatoria: false };
        if (d.entrada) {
          entradas[k] = { formula: dadas[k] ?? null, ...(d.inicial !== undefined ? { inicial: d.inicial } : {}) };
          if (d.obligatoria && !(k in dadas)) mal(`Falta la entrada obligatoria ${k} del formulario ${f.id}`);
        }
      }
      for (const k of Object.keys(dadas)) if (!f.variables?.[k]?.entrada) mal(`${k} no es una entrada del formulario ${f.id}`);
      // Registro: el mismo de la ficha, el de la clave o ninguno.
      let contenido: Nodo = f.raiz;
      let fichaDentro = ficha;
      if (f.tabla) {
        if (ficha === f.tabla) {
          if (props.clave) mal("Dentro de una ficha de su tabla, el formulario trabaja con el mismo registro: la clave no se usa", "aviso");
        } else if (ficha) {
          mal(`El formulario ${f.id} es de ${f.tabla} y está dentro de una ficha de ${ficha}: no hay fichas dentro de fichas. Ponlo fuera de la ficha (con su clave)`);
          return { ...n, hijos: [] };
        } else {
          if (!props.clave) mal(`El formulario ${f.id} es de ${f.tabla}: fuera de una ficha de ${f.tabla}, indica la clave del registro`);
          const nombre = fuenteRegistroFormulario(f.id);
          if (nombre in fuentes) {
            mal(`La fuente ${nombre} ya existe: renómbrala`);
            return { ...n, hijos: [] };
          }
          fuentes[nombre] = { tipo: "registro", tabla: f.tabla, clave: (props.clave as string | undefined) ?? "''", campos: "auto" } as unknown as (typeof fuentes)[string];
          const idFicha = `${n.id}Ficha`;
          contenido = { id: idFicha, tipo: "formulario", props: { fuente: nombre }, hijos: [f.raiz] };
          ids.add(idFicha);
          fichaDentro = f.tabla;
        }
      }
      return { ...n, hijos: [visitar(contenido, fichaDentro)] };
    }
    const fichaH = n.tipo === "formulario" ? tablaDeFicha(n) : ficha;
    return n.hijos ? { ...n, hijos: n.hijos.map((h) => visitar(h, fichaH)) } : n;
  };

  let raiz = p.raiz;
  // Un formulario con tabla abierto solo (lienzo, objeto): su propia ficha con el registro del parámetro `clave`.
  if (esFormulario(p) && p.tabla) {
    const nombre = fuenteRegistroFormulario(p.id);
    if (!(nombre in fuentes)) {
      fuentes[nombre] = { tipo: "registro", tabla: p.tabla, clave: "param.clave", campos: "auto" } as unknown as (typeof fuentes)[string];
      raiz = { id: `${p.id}Ficha`, tipo: "formulario", props: { fuente: nombre }, hijos: [p.raiz] };
    }
  }
  raiz = visitar(raiz, null);
  return { pagina: { ...p, raiz, fuentes, variables, manejadores, conexiones }, entradas, problemas, usados };
}

/** Formularios de la app por id. */
export const formulariosDe = (paginas: Pagina[]) => new Map(paginas.filter(esFormulario).map((f) => [f.id, f]));

/** Dónde se usa cada formulario: id → [{ pagina, nodo }]. */
export function usosDeFormularios(paginas: Pagina[]): Map<string, { pagina: string; nodo: string }[]> {
  const r = new Map<string, { pagina: string; nodo: string }[]>();
  const ver = (p: Pagina, n: Nodo) => {
    const f = n.props?.formulario;
    if (CONTENEDORES_FORMULARIO.has(n.tipo) && typeof f === "string" && f) r.set(f, [...(r.get(f) ?? []), { pagina: p.id, nodo: n.id }]);
    for (const h of n.hijos ?? []) ver(p, h);
  };
  for (const p of paginas) ver(p, p.raiz);
  return r;
}

/**
 * Ids de componente que no se deben repetir al añadir algo en `paginaId`: los de la propia página y los de las
 * páginas y formularios con los que se junta (los formularios que usa y las páginas que lo usan, en cadena),
 * porque al expandir comparten página.
 */
export function idsReservados(paginas: readonly Pagina[], paginaId: string): Set<string> {
  const usos = usosDeFormularios([...paginas]);
  const vecinos = new Map<string, Set<string>>();
  const unir = (a: string, b: string) => {
    if (!vecinos.has(a)) vecinos.set(a, new Set());
    if (!vecinos.has(b)) vecinos.set(b, new Set());
    vecinos.get(a)!.add(b);
    vecinos.get(b)!.add(a);
  };
  for (const [f, lista] of usos) for (const u of lista) unir(f, u.pagina);
  const vistas = new Set([paginaId]);
  const cola = [paginaId];
  while (cola.length) for (const v of vecinos.get(cola.shift()!) ?? []) if (!vistas.has(v)) (vistas.add(v), cola.push(v));
  const ids = new Set<string>();
  for (const p of paginas) if (vistas.has(p.id)) for (const k of idsDe(p.raiz)) ids.add(k);
  return ids;
}

/**
 * «Desvincular»: el uso de un formulario pasa a ser una copia puesta en la página (deja de cambiar con el
 * formulario). Sus fuentes, variables, manejadores y conexiones pasan a la página; sus entradas, a variables de
 * entrada de la página con el valor del uso como inicial. Devuelve las operaciones o el motivo de no poder.
 */
export function operacionesDesvincular(paginas: readonly Pagina[], paginaId: string, nodoId: string): { ops: import("./operaciones.js").Operacion[] } | { error: string } {
  const p = paginas.find((x) => x.id === paginaId);
  if (!p) return { error: "No existe la página" };
  const buscar = (n: Nodo): Nodo | null => (n.id === nodoId ? n : (n.hijos ?? []).reduce<Nodo | null>((r, h) => r ?? buscar(h), null));
  const nodo = buscar(p.raiz);
  const fid = nodo?.props?.formulario;
  if (!nodo || typeof fid !== "string" || !fid) return { error: "Ese componente no usa ningún formulario" };
  const f = paginas.find((x) => x.id === fid && esFormulario(x));
  if (!f) return { error: `El formulario ${fid} no existe` };
  const propias = new Set((f.senales ?? []).map((s) => s.id));
  if (p.conexiones.some((c) => c.control === nodoId && propias.has(c.senal))) return { error: `La página usa señales propias del formulario (${[...propias].join(", ")}): en una copia no hay quien las emita. Quita esas conexiones antes de desvincular` };
  const e = expandirPagina(p, new Map([[f.id, f]]));
  const errores = e.problemas.filter((x) => x.nodo === nodoId && x.nivel === "error");
  if (errores.length) return { error: errores.map((x) => x.mensaje).join(" · ") };
  const nuevo = (function b(n: Nodo): Nodo | null {
    return n.id === nodoId ? n : (n.hijos ?? []).reduce<Nodo | null>((r, h) => r ?? b(h), null);
  })(e.pagina.raiz)!;
  const { formulario: _f, entradas: _e, clave: _c, ...props } = (nodo.props ?? {}) as Record<string, unknown>;
  // Las entradas del formulario: variables de entrada de la página, con lo que daba el uso como valor inicial.
  const variables = { ...e.pagina.variables };
  for (const [k, d] of Object.entries(f.variables ?? {})) {
    if (!d.entrada) continue;
    const dada = e.entradas[k]?.formula;
    variables[k] = { ...d, entrada: true, obligatoria: false, ...(dada !== null && dada !== undefined ? { inicial: String(dada) } : {}) };
  }
  // «Emitir señal» ya no tiene sentido en la página: se quita (las conexiones a ella no existen, ver arriba).
  const limpiar = (l: unknown): unknown => (Array.isArray(l) ? l.filter((i) => (i as { cmd?: string }).cmd !== "emitirSenal").map((i) => Object.fromEntries(Object.entries(i as object).map(([k, v]) => [k, Array.isArray(v) ? limpiar(v) : v]))) : l);
  const manejadores = Object.fromEntries(Object.entries(e.pagina.manejadores).map(([k, m]) => [k, k in (f.manejadores ?? {}) ? { ...m, instrucciones: limpiar(m.instrucciones) as typeof m.instrucciones } : m]));
  // Una subvista no tiene hijos: su contenido ocupa su sitio. Pestaña, elemento y sección se quedan con él dentro.
  let nodos: import("./operaciones.js").Operacion[];
  if (nodo.tipo === "subvista") {
    const padreDe = (n: Nodo): Nodo | null => ((n.hijos ?? []).some((h) => h.id === nodoId) ? n : (n.hijos ?? []).reduce<Nodo | null>((r, h) => r ?? padreDe(h), null));
    const padre = padreDe(p.raiz);
    if (!padre) return { error: "La subvista no está dentro de nada" };
    const pos = (padre.hijos ?? []).findIndex((h) => h.id === nodoId);
    nodos = [{ op: "borrarNodo", pagina: p.id, nodo: nodoId }, ...(nuevo.hijos ?? []).map((h, i) => ({ op: "insertarNodo" as const, pagina: p.id, padre: padre.id, posicion: pos + i, nodo: h }))];
  } else
    nodos = [
      { op: "cambiarNodo", pagina: p.id, nodo: nodoId, ruta: ["props"], valor: props },
      ...(nodo.hijos ?? []).map((h) => ({ op: "borrarNodo" as const, pagina: p.id, nodo: h.id })),
      ...(nuevo.hijos ?? []).map((h, i) => ({ op: "insertarNodo" as const, pagina: p.id, padre: nodoId, posicion: i, nodo: h })),
    ];
  return {
    ops: [
      ...nodos,
      { op: "cambiarPagina", pagina: p.id, ruta: ["fuentes"], valor: e.pagina.fuentes },
      { op: "cambiarPagina", pagina: p.id, ruta: ["variables"], valor: variables },
      { op: "cambiarPagina", pagina: p.id, ruta: ["manejadores"], valor: manejadores },
      { op: "cambiarPagina", pagina: p.id, ruta: ["conexiones"], valor: e.pagina.conexiones },
    ],
  };
}
