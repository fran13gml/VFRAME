/**
 * El ámbito de una petición a la IA (IA-EN-CONTEXTO.md §2): sobre qué trabaja (la app, una página, un manejador),
 * qué se le cuenta de más y qué se sale de él. Lo que se sale NO se prohíbe (decisión del 2026-12-30): se enseña
 * aparte en la tarjeta de la propuesta, para que el desarrollador lo vea antes de aceptar.
 */
import { z } from "zod";
import type { Instruccion } from "../eventos/tipos.js";
import type { Nodo, Pagina } from "../esquemas.js";
import type { Operacion } from "../operaciones.js";
import type { AppCargada } from "../validar.js";

export const AmbitoIA = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("app") }),
  z.object({ tipo: z.literal("pagina"), pagina: z.string().min(1) }),
  z.object({ tipo: z.literal("manejador"), pagina: z.string().min(1), manejador: z.string().regex(/^[A-Z][A-Z0-9_]*$/) }),
  /** Un componente (nodo) y lo que tiene dentro. */
  z.object({ tipo: z.literal("nodo"), pagina: z.string().min(1), nodo: z.string().min(1) }),
  /**
   * Una fórmula, donde se esté escribiendo (una propiedad, un parámetro de un comando…). Lleva lo que se puede usar en
   * ese sitio (los campos y variables que ofrece el editor de fórmulas); la IA entrega una fórmula, no operaciones.
   */
  z.object({
    tipo: z.literal("formula"),
    pagina: z.string().min(1).optional(),
    para: z.string().min(1).max(200),
    actual: z.string().max(4000).default(""),
    tabla: z.string().max(80).nullable().optional(),
    campos: z.array(z.string().max(120)).max(400).default([]),
    variables: z.array(z.string().max(120)).max(200).default([]),
  }),
]);
export type AmbitoIA = z.infer<typeof AmbitoIA>;

/** Clave estable del ámbito (para el historial de peticiones de cada sitio). */
export const claveAmbito = (a: AmbitoIA): string =>
  a.tipo === "app" ? "app" : a.tipo === "pagina" ? `pagina:${a.pagina}` : a.tipo === "manejador" ? `manejador:${a.pagina}:${a.manejador}` : a.tipo === "nodo" ? `nodo:${a.pagina}:${a.nodo}` : `formula:${a.pagina ?? ""}:${a.para}`;

/** Si el ámbito existe en la app (la página y, si es un manejador, el manejador). */
export function ambitoValido(app: AppCargada, a: AmbitoIA): boolean {
  if (a.tipo === "app") return true;
  if (a.tipo === "formula" && !a.pagina) return true;
  const p = app.paginas.find((x) => x.id === a.pagina);
  if (!p) return false;
  if (a.tipo === "manejador") return !!p.manejadores[a.manejador];
  if (a.tipo === "nodo") return porId(p.raiz).has(a.nodo);
  return true;
}

/** La página que la IA debe tener delante con este ámbito. */
export const paginaDeAmbito = (a: AmbitoIA | undefined): string | undefined => (a && a.tipo !== "app" ? a.pagina : undefined);

/** Lo que se pide al modo «explicar» (IA-EN-CONTEXTO §2): solo texto, sin cambiar nada. */
export const TEXTO_EXPLICAR = `# MODO EXPLICAR
NO propongas cambios ni llames a «proponer», «corregir», «proponer_plan» ni «proponer_formula». Explica, en castellano
llano y para un desarrollador de Velneo, qué hace lo que está en el ÁMBITO (qué datos usa, qué pasa en cada señal, qué
hace cada línea importante) y, si ves algo raro o que puede fallar, dilo al final en una frase. Máximo 10 frases, sin
repetir el JSON. Puedes consultar tablas o procesos si te hace falta.`;

const nombreConexion = (c: { control: string; subcontrol?: string | undefined; senal: string }) => `${c.control || "la página"}${c.subcontrol ? `.${c.subcontrol}` : ""} › ${c.senal}`;

/** Lo que la IA tiene que saber del ámbito (va en el mensaje de sistema, sin caché: cambia en cada petición). */
export function textoAmbito(app: AppCargada, a: AmbitoIA): string {
  if (a.tipo === "app") return "";
  if (a.tipo === "formula")
    return `# ÁMBITO: fórmula «${a.para}»${a.pagina ? ` (página ${a.pagina})` : ""}
Escribes UNA fórmula para ese sitio. Fórmula actual: ${a.actual.trim() ? a.actual : "(vacía)"}
${a.tabla ? `Registro en curso: tabla ${a.tabla}. Campos que se pueden usar (#CAMPO): ${a.campos.join(", ") || "ninguno"}.` : "Aquí no hay registro en curso: no uses campos (#)."}
Variables que se pueden usar: ${a.variables.join(", ") || "ninguna"}.
Entrégala con la herramienta «proponer_formula» (la fórmula y una explicación corta). Sintaxis de Velneo: textos entre
comillas simples, funciones de Velneo y de Velella. Velella la compila: si no compila, te devuelve el error para corregirla.`;
  const p = app.paginas.find((x) => x.id === a.pagina);
  if (!p) return "";
  if (a.tipo === "nodo") {
    const n = porId(p.raiz).get(a.nodo);
    if (!n) return "";
    const ids = porId(n);
    const con = p.conexiones.filter((c) => ids.has(c.control));
    const def = JSON.stringify(n);
    return `# ÁMBITO: componente ${n.id} (${n.tipo}) de la página ${p.id}
Trabajas SOBRE ESTE COMPONENTE y lo que tiene dentro. Entrega «retoques» con "pagina":"${p.id}" que toquen solo este nodo o
sus hijos: «cambiar» (props y propiedades comunes como visibleSi, activoSi, estiloSi…), «insertar» dentro de él, «borrar» o
«mover» dentro de él y «evento» sobre él o sus hijos. Si de verdad hace falta algo fuera (una fuente o una variable de la
página, otra parte de la página), inclúyelo: Velella lo enseña aparte, marcado. Cambia lo justo.
Definición actual: ${def.length > 8000 ? `${def.slice(0, 8000)}…` : def}
Sus eventos: ${con.length ? con.map((c) => `${nombreConexion(c)} → ${c.manejador} ${JSON.stringify(p.manejadores[c.manejador]?.instrucciones ?? [])}`).join("; ").slice(0, 4000) : "ninguno"}.`;
  }
  if (a.tipo === "pagina")
    return `# ÁMBITO: página ${p.id}
Trabajas SOBRE ESTA PÁGINA (la tienes arriba, en PÁGINA ABIERTA). Entrega solo «retoques» con "pagina":"${p.id}": no crees páginas
nuevas ni toques otras salvo que sin ello no funcione. Si de verdad hace falta algo fuera de la página (otra página, el menú,
la app), inclúyelo igualmente: Velella se lo enseña aparte al desarrollador, marcado como «fuera de esta página».
Cambia lo justo: conserva ids, textos y eventos de lo que no te pidan cambiar.`;
  if (a.tipo !== "manejador") return `# ÁMBITO: página ${p.id}`;
  const m = p.manejadores[a.manejador]!;
  const con = p.conexiones.filter((c) => c.manejador === a.manejador);
  return `# ÁMBITO: manejador ${a.manejador} de la página ${p.id}
Trabajas SOBRE ESTE MANEJADOR. Se ejecuta en: ${con.length ? con.map((c) => nombreConexion(c)).join("; ") : "ninguna señal (lo llaman otros)"}.
Variables del manejador: ${Object.keys(m.variables).length ? JSON.stringify(m.variables) : "ninguna"}.
Variables de la página: ${Object.keys(p.variables ?? {}).length ? Object.keys(p.variables).join(", ") : "ninguna"}.
INSTRUCCIONES ACTUALES: ${JSON.stringify(m.instrucciones)}
Entrega UN retoque {"tipo":"manejador","pagina":"${p.id}","manejador":"${a.manejador}","variables"?:{…},"instrucciones":[…]}
con la lista COMPLETA de instrucciones tal como debe quedar: conserva las actuales (iguales, en su sitio) salvo que pidan
cambiarlas y añade las nuevas donde toque. Solo comandos del catálogo, con sus parámetros y subramas; las variables locales
nuevas, declaradas en "variables" (se suman a las que ya tiene). Si hace falta algo fuera del manejador (una variable de
página, un proceso en Velneo…), inclúyelo con su retoque o en procesosNecesarios: Velella lo enseña aparte, marcado.`;
}

// ---------------------------------------------------------------- qué se sale del ámbito

/** Una operación en palabras del desarrollador. */
export function describirOperacion(o: Operacion): string {
  switch (o.op) {
    case "crearPagina":
      return `Página nueva ${o.pagina.titulo ?? o.pagina.id}`;
    case "borrarPagina":
      return `Borra la página ${o.pagina}`;
    case "insertarNodo":
      return `Añade ${o.nodo.tipo} «${o.nodo.id}» en ${o.pagina}`;
    case "borrarNodo":
      return `Quita «${o.nodo}» de ${o.pagina}`;
    case "moverNodo":
      return `Mueve «${o.nodo}» en ${o.pagina}`;
    case "cambiarNodo":
      return `Cambia ${o.ruta.join(".")} de «${o.nodo}» en ${o.pagina}`;
    case "cambiarPagina": {
      const [a, b] = o.ruta.map(String);
      const que = a === "variables" ? `Variable de página ${b}` : a === "manejadores" ? `Manejador ${b}` : a === "fuentes" ? `Fuente de datos ${b}` : a === "conexiones" ? "Conexiones de eventos" : a;
      return `${que} en ${o.pagina}`;
    }
    case "cambiarApp": {
      const [a, b] = o.ruta.map(String);
      if (a === "navegacion") return b === "menu" ? "El menú de la app" : `La navegación de la app${b ? ` (${b})` : ""}`;
      const que: Record<string, string> = { menu: "El menú de la app", roles: "Los roles de la app", pendientesVelneo: "Tareas en Velneo", contextos: "Contexto", listas: "Lista", componentes: "Componente propio", comandos: "Comando propio", logica: "Lógica de negocio", documentos: "Ficheros de la app" };
      return `${que[a ?? ""] ?? `App › ${a}`}${b ? ` ${b}` : ""}`;
    }
  }
}

/**
 * Reparte las operaciones entre las que caen dentro del ámbito y las que se salen. Con un componente, «dentro» es él y
 * su subárbol (también lo que se inserte en él), y los eventos de la página (los que genera un retoque «evento»).
 * `app` es la app ANTES de la propuesta (para saber qué hay dentro del componente).
 */
export function clasificarOperaciones(a: AmbitoIA, ops: Operacion[], app?: AppCargada): { dentro: Operacion[]; fuera: Operacion[] } {
  const dentro: Operacion[] = [];
  const fuera: Operacion[] = [];
  if (a.tipo === "app") return { dentro: [...ops], fuera };
  if (a.tipo === "formula") return { dentro, fuera: [...ops] };
  const raiz = app?.paginas.find((p) => p.id === a.pagina)?.raiz;
  const sub = a.tipo === "nodo" ? new Set(raiz ? [...porId(porId(raiz).get(a.nodo) ?? { id: a.nodo, tipo: "" }).keys()] : [a.nodo]) : null;
  for (const o of ops) {
    let en: boolean;
    if (o.op === "cambiarApp" || o.op === "crearPagina" || o.op === "borrarPagina" || o.pagina !== a.pagina) en = false;
    else if (a.tipo === "pagina") en = true;
    else if (a.tipo === "manejador") en = o.op === "cambiarPagina" && o.ruta[0] === "manejadores" && o.ruta[1] === a.manejador;
    else {
      // Componente.
      const s = sub!;
      if (o.op === "insertarNodo") {
        en = s.has(o.padre);
        if (en) for (const id of porId(o.nodo).keys()) s.add(id);
      } else if (o.op === "cambiarNodo" || o.op === "borrarNodo") en = s.has(o.nodo) && !(o.op === "borrarNodo" && o.nodo === a.nodo);
      else if (o.op === "moverNodo") en = s.has(o.nodo) && s.has(o.padre);
      else en = o.op === "cambiarPagina" && (o.ruta[0] === "manejadores" || o.ruta[0] === "conexiones");
    }
    (en ? dentro : fuera).push(o);
  }
  return { dentro, fuera };
}

/** Si la operación cae dentro del ámbito (sin contexto: para un componente, solo el nodo mismo). */
export const dentroDeAmbito = (a: AmbitoIA, o: Operacion): boolean => clasificarOperaciones(a, [o]).dentro.length === 1;

/** Lo que la propuesta cambia fuera del ámbito, en palabras (sin repetir). Vacío si todo cae dentro. */
export function fueraDeAmbito(a: AmbitoIA | undefined, ops: Operacion[], app?: AppCargada): string[] {
  if (!a || a.tipo === "app") return [];
  return [...new Set(clasificarOperaciones(a, ops, app).fuera.map(describirOperacion))];
}

/** Las propiedades de un nodo que cambian (props y comunes), con su valor antes y después (para la tarjeta). */
export function diferenciaNodo(antes: Nodo | undefined, despues: Nodo | undefined): { clave: string; antes: unknown; despues: unknown }[] {
  const plano = (n: Nodo | undefined): Record<string, unknown> => {
    if (!n) return {};
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n)) if (k !== "hijos" && k !== "props" && k !== "id" && k !== "tipo") r[k] = v;
    for (const [k, v] of Object.entries(n.props ?? {})) r[k] = v;
    return r;
  };
  const a = plano(antes);
  const d = plano(despues);
  return [...new Set([...Object.keys(a), ...Object.keys(d)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(d[k])).map((k) => ({ clave: k, antes: a[k], despues: d[k] }));
}

// ---------------------------------------------------------------- diferencias (para enseñar en fantasma)

function porId(raiz: Nodo, m = new Map<string, Nodo>()): Map<string, Nodo> {
  m.set(raiz.id, raiz);
  for (const h of raiz.hijos ?? []) porId(h, m);
  return m;
}
/** Un nodo sin sus hijos (para saber si cambió él, no lo de dentro). */
const sinHijos = (n: Nodo) => JSON.stringify({ ...n, hijos: undefined });

/** Nodos nuevos, cambiados (sus propiedades, no sus hijos) y quitados entre dos versiones de una página. */
export function diferenciaPagina(antes: Pagina | undefined, despues: Pagina | undefined): { nuevos: string[]; cambiados: string[]; quitados: string[] } {
  const a = antes ? porId(antes.raiz) : new Map<string, Nodo>();
  const d = despues ? porId(despues.raiz) : new Map<string, Nodo>();
  const nuevos: string[] = [];
  const cambiados: string[] = [];
  for (const [id, n] of d) {
    const x = a.get(id);
    if (!x) nuevos.push(id);
    else if (sinHijos(x) !== sinHijos(n)) cambiados.push(id);
  }
  return { nuevos, cambiados, quitados: [...a.keys()].filter((id) => !d.has(id)) };
}

/**
 * Líneas de primer nivel nuevas o cambiadas de un manejador (índices en `despues`) y cuántas se quitan: subsecuencia
 * común más larga sobre cada instrucción entera (con sus subramas). Una línea que cambia por dentro cuenta como nueva.
 */
export function diferenciaLineas(antes: Instruccion[], despues: Instruccion[]): { nuevas: number[]; quitadas: number; quitadasEn: number[] } {
  const A = antes.map((x) => JSON.stringify(x));
  const D = despues.map((x) => JSON.stringify(x));
  const n = A.length;
  const m = D.length;
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i]![j] = A[i] === D[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const comunes = new Set<number>();
  const usadas = new Set<number>();
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (A[i] === D[j]) {
      comunes.add(j);
      usadas.add(i);
      i++;
      j++;
    } else if (t[i + 1]![j]! >= t[i]![j + 1]!) i++;
    else j++;
  }
  const quitadasEn = A.map((_, i) => i).filter((i) => !usadas.has(i));
  return { nuevas: D.map((_, j) => j).filter((j) => !comunes.has(j)), quitadas: quitadasEn.length, quitadasEn };
}
