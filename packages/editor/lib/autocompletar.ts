/**
 * Autocompletado y ayuda de las fórmulas (lógica pura, sin React). Se prueba en test/autocompletar.test.ts.
 *
 *   #pv|         → campos de la tabla que empiezan o contienen "pv"   → #PVP
 *   $em|         → variables de sesión                                → $EMPRESA
 *   usuario.|    → miembros de usuario                                → usuario.nombre
 *   cho|         → funciones y raíces (usuario, param…)               → choose(|)
 *   choose(a, |  → firma: choose(condicion, «datoSi», datoNo)
 *
 * Dentro de un texto entre comillas no se propone nada.
 */
import type { DeclaracionFuncion } from "@velneo-builder/modelo";

export type TipoSugerencia = "campo" | "variable" | "funcion" | "contexto" | "valor";

export interface Sugerencia {
  tipo: TipoSugerencia;
  /** Lo que se ve en la lista: "#PVP", "choose(condicion, datoSi, datoNo)". */
  etiqueta: string;
  /** Lo que se escribe en la fórmula. */
  insertar: string;
  /** Dónde queda el cursor dentro de `insertar` (por defecto, al final). */
  cursor?: number;
  /** Segunda línea: nombre del campo, tipo, descripción corta. */
  detalle: string;
  descripcion?: string;
  ejemplo?: string;
}

/** Lo que se puede usar en la fórmula donde se está editando. */
export interface Insertables {
  campos: { id: string; nombre: string; tipo: string }[];
  variables: { id: string; nombre: string }[];
  /** usuario.rol, param.clave, resultado.x… */
  contexto: { texto: string; detalle: string }[];
  funciones: DeclaracionFuncion[];
}

const ID = /[A-Za-z0-9_ÁÉÍÓÚÜÑáéíóúüñ]/;
const ES_PALABRA = /[A-Za-z0-9_ÁÉÍÓÚÜÑáéíóúüñ.#$]/;

/** ¿Está la posición dentro de un texto entre comillas? */
export function dentroDeTexto(texto: string, posicion: number): boolean {
  let abierta: string | null = null;
  for (let i = 0; i < posicion; i++) {
    const c = texto[i]!;
    if (abierta) {
      if (c === "\\") i++;
      else if (c === abierta) abierta = null;
    } else if (c === "'" || c === '"') abierta = c;
  }
  return abierta !== null;
}

/** Palabra que se está escribiendo: desde dónde empieza, hasta dónde llega y qué hay antes del cursor. */
export function palabraEnCursor(texto: string, cursor: number): { desde: number; hasta: number; prefijo: string } | null {
  if (dentroDeTexto(texto, cursor)) return null;
  let desde = cursor;
  while (desde > 0 && ES_PALABRA.test(texto[desde - 1]!)) desde--;
  // # y $ solo valen al principio de la palabra.
  const previa = texto.slice(desde, cursor);
  const corte = Math.max(previa.lastIndexOf("#"), previa.lastIndexOf("$"));
  if (corte > 0) desde += corte;
  let hasta = cursor;
  while (hasta < texto.length && ID.test(texto[hasta]!)) hasta++;
  const prefijo = texto.slice(desde, cursor);
  // Un número no se autocompleta.
  if (/^[0-9.]/.test(prefijo)) return null;
  return { desde, hasta, prefijo };
}

const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** 0: empieza por el filtro · 1: lo contiene en el identificador · 2: lo contiene en la descripción · -1: no encaja. */
function encaje(filtro: string, id: string, descripcion: string): number {
  if (!filtro) return 0;
  const f = normal(filtro);
  const i = normal(id);
  if (i.startsWith(f)) return 0;
  if (i.includes(f)) return 1;
  if (normal(descripcion).includes(f)) return 2;
  return -1;
}

function ordenar<T extends { e: number; s: Sugerencia }>(l: T[]): Sugerencia[] {
  return l
    .filter((x) => x.e >= 0)
    .sort((a, b) => a.e - b.e)
    .map((x) => x.s);
}

export function firmaFuncion(f: DeclaracionFuncion): string {
  return `${f.nombre}(${f.parametros.map((p) => (p.opcional ? `[${p.nombre}]` : p.nombre)).join(", ")})`;
}

export function sugerenciaFuncion(f: DeclaracionFuncion, conParentesis = true): Sugerencia {
  return {
    tipo: "funcion",
    etiqueta: firmaFuncion(f),
    insertar: conParentesis ? `${f.nombre}()` : f.nombre,
    cursor: f.nombre.length + (conParentesis ? 1 : 0),
    detalle: f.descripcion,
    descripcion: f.descripcion,
    ...(f.ejemplo ? { ejemplo: f.ejemplo } : {}),
  };
}

export function sugerenciaCampo(c: Insertables["campos"][number]): Sugerencia {
  return { tipo: "campo", etiqueta: `#${c.id}`, insertar: `#${c.id}`, detalle: `${c.nombre} · ${c.tipo}` };
}

export function sugerenciaVariable(v: Insertables["variables"][number]): Sugerencia {
  return { tipo: "variable", etiqueta: `$${v.id}`, insertar: `$${v.id}`, detalle: v.nombre };
}

const VALORES: Sugerencia[] = [
  { tipo: "valor", etiqueta: "true", insertar: "true", detalle: "Verdadero" },
  { tipo: "valor", etiqueta: "false", insertar: "false", detalle: "Falso" },
];

export interface ResultadoSugerencias {
  desde: number;
  hasta: number;
  prefijo: string;
  lista: Sugerencia[];
}

/**
 * Sugerencias para la posición del cursor. `forzar` (Ctrl+Espacio) propone aunque no se haya escrito nada.
 * Devuelve null si no hay nada que proponer.
 */
export function sugerencias(texto: string, cursor: number, ins: Insertables, forzar = false): ResultadoSugerencias | null {
  const w = palabraEnCursor(texto, cursor);
  if (!w) return null;
  const { prefijo } = w;
  if (!prefijo && !forzar) return null;
  const siguePar = texto[w.hasta] === "(";
  let lista: Sugerencia[];

  if (prefijo.startsWith("#")) {
    const f = prefijo.slice(1);
    lista = ordenar(ins.campos.map((c) => ({ e: encaje(f, c.id, c.nombre), s: sugerenciaCampo(c) })));
  } else if (prefijo.startsWith("$")) {
    const f = prefijo.slice(1);
    lista = ordenar(ins.variables.map((v) => ({ e: encaje(f, v.id, v.nombre), s: sugerenciaVariable(v) })));
  } else if (prefijo.includes(".")) {
    // usuario.no → miembros de "usuario."
    const raiz = prefijo.slice(0, prefijo.lastIndexOf(".") + 1);
    const f = prefijo.slice(raiz.length);
    lista = ordenar(
      ins.contexto
        .filter((c) => c.texto.toLowerCase().startsWith(raiz.toLowerCase()))
        .map((c) => ({ e: encaje(f, c.texto.slice(raiz.length), c.detalle), s: { tipo: "contexto" as const, etiqueta: c.texto, insertar: c.texto, detalle: c.detalle } })),
    );
  } else {
    // Palabra suelta: funciones, raíces del contexto (usuario., param.…), true/false.
    const raices = new Map<string, string[]>();
    for (const c of ins.contexto) {
      const r = c.texto.split(".")[0]!;
      raices.set(r, [...(raices.get(r) ?? []), c.texto]);
    }
    const deContexto = [...raices.entries()].map(([r, miembros]) => ({
      e: encaje(prefijo, r, ""),
      s: { tipo: "contexto" as const, etiqueta: `${r}.`, insertar: `${r}.`, detalle: miembros.map((m) => m.slice(r.length + 1)).join(", ") },
    }));
    lista = ordenar([
      ...ins.funciones.map((f) => ({ e: encaje(prefijo, f.nombre, f.descripcion), s: sugerenciaFuncion(f, !siguePar) })),
      ...deContexto,
      ...VALORES.map((v) => ({ e: prefijo ? encaje(prefijo, v.etiqueta, "") : 3, s: v })),
    ]);
    // Con el cursor en una palabra vacía (Ctrl+Espacio) se ofrecen también campos y variables.
    if (!prefijo) lista = [...ins.campos.map(sugerenciaCampo), ...ins.variables.map(sugerenciaVariable), ...lista];
  }
  // Si lo escrito ya es exactamente la única sugerencia, no molestar.
  if (lista.length === 1 && lista[0]!.insertar === texto.slice(w.desde, w.hasta)) return null;
  return lista.length ? { ...w, lista: lista.slice(0, 60) } : null;
}

/** Aplica una sugerencia: devuelve el texto nuevo y dónde queda el cursor. */
export function aplicarSugerencia(texto: string, r: Pick<ResultadoSugerencias, "desde" | "hasta">, s: Sugerencia): { texto: string; cursor: number } {
  const nuevo = texto.slice(0, r.desde) + s.insertar + texto.slice(r.hasta);
  return { texto: nuevo, cursor: r.desde + (s.cursor ?? s.insertar.length) };
}

/** Inserta un trozo en la posición (o reemplazando la selección). Si es una función "f()", el cursor queda dentro. */
export function insertarEn(texto: string, ini: number, fin: number, trozo: string): { texto: string; cursor: number } {
  const nuevo = texto.slice(0, ini) + trozo + texto.slice(fin);
  const dentro = /^[A-Za-z_]\w*\(\)$/.test(trozo) ? trozo.length - 1 : trozo.length;
  return { texto: nuevo, cursor: ini + dentro };
}

/**
 * Función cuyos paréntesis rodean al cursor y qué parámetro se está escribiendo (desde 0).
 * `choose(#A > 1, |` → { funcion: choose, indice: 1 }.
 */
export function firmaEnCursor(texto: string, cursor: number, funciones: readonly DeclaracionFuncion[]): { funcion: DeclaracionFuncion; indice: number } | null {
  let profundidad = 0;
  let comas = 0;
  let comilla: string | null = null;
  // Se recorre hacia atrás; las comillas se resuelven hacia delante para no confundirse con escapes.
  const enTexto: boolean[] = [];
  for (let i = 0; i < cursor; i++) {
    const c = texto[i]!;
    if (comilla) {
      enTexto[i] = true;
      if (c === "\\") {
        enTexto[i + 1] = true;
        i++;
      } else if (c === comilla) comilla = null;
    } else if (c === "'" || c === '"') {
      comilla = c;
      enTexto[i] = true;
    }
  }
  if (comilla) return null;
  for (let i = cursor - 1; i >= 0; i--) {
    if (enTexto[i]) continue;
    const c = texto[i]!;
    if (c === ")") profundidad++;
    else if (c === "(") {
      if (profundidad === 0) {
        let fin = i;
        while (fin > 0 && texto[fin - 1] === " ") fin--;
        let ini = fin;
        while (ini > 0 && ID.test(texto[ini - 1]!)) ini--;
        const nombre = texto.slice(ini, fin);
        const f = funciones.find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
        return f ? { funcion: f, indice: comas } : null;
      }
      profundidad--;
    } else if (c === "," && profundidad === 0) comas++;
  }
  return null;
}

export const OPERADORES_AYUDA: { simbolo: string; detalle: string; ejemplo: string }[] = [
  { simbolo: "=", detalle: "Igual (también ==)", ejemplo: "#ESTADO = 'A'" },
  { simbolo: "!=", detalle: "Distinto", ejemplo: "#TIPO != 0" },
  { simbolo: ">", detalle: "Mayor que", ejemplo: "#PVP > 100" },
  { simbolo: ">=", detalle: "Mayor o igual", ejemplo: "#STOCK >= 1" },
  { simbolo: "<", detalle: "Menor que", ejemplo: "#PVP < 10" },
  { simbolo: "<=", detalle: "Menor o igual", ejemplo: "#DTO <= 50" },
  { simbolo: "&", detalle: "Y (también &&)", ejemplo: "(#A > 1) & (#B < 5)" },
  { simbolo: "|", detalle: "O (también ||)", ejemplo: "(#A = 1) | (#A = 2)" },
  { simbolo: "!", detalle: "No", ejemplo: "!isEmpty(#OBS)" },
  { simbolo: "+", detalle: "Suma, o une textos si el primero es texto", ejemplo: "'Hola ' + #NAME" },
  { simbolo: "-", detalle: "Resta", ejemplo: "#PVP - #DTO" },
  { simbolo: "*", detalle: "Multiplica", ejemplo: "#PVP * 1.21" },
  { simbolo: "/", detalle: "Divide", ejemplo: "#TOTAL / #UDS" },
  { simbolo: "%", detalle: "Resto de la división", ejemplo: "#NUM % 2" },
  { simbolo: "( )", detalle: "Agrupa. Al mezclar niveles distintos son obligatorios", ejemplo: "(#A + #B) * 2" },
];

export const CATEGORIAS_FUNCIONES: Record<DeclaracionFuncion["categoria"], string> = {
  basicas: "Básicas",
  numericas: "Numéricas",
  cadenas: "Cadenas",
  fechas: "Fechas",
  listas: "Listas",
  json: "JSON (objetos)",
  propias: "Propias",
};
