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
]);
export type AmbitoIA = z.infer<typeof AmbitoIA>;

/** Clave estable del ámbito (para el historial de peticiones de cada sitio). */
export const claveAmbito = (a: AmbitoIA): string => (a.tipo === "app" ? "app" : a.tipo === "pagina" ? `pagina:${a.pagina}` : `manejador:${a.pagina}:${a.manejador}`);

/** Si el ámbito existe en la app (la página y, si es un manejador, el manejador). */
export function ambitoValido(app: AppCargada, a: AmbitoIA): boolean {
  if (a.tipo === "app") return true;
  const p = app.paginas.find((x) => x.id === a.pagina);
  if (!p) return false;
  return a.tipo === "pagina" || !!p.manejadores[a.manejador];
}

/** La página que la IA debe tener delante con este ámbito. */
export const paginaDeAmbito = (a: AmbitoIA | undefined): string | undefined => (a && a.tipo !== "app" ? a.pagina : undefined);

const nombreConexion = (c: { control: string; subcontrol?: string | undefined; senal: string }) => `${c.control || "la página"}${c.subcontrol ? `.${c.subcontrol}` : ""} › ${c.senal}`;

/** Lo que la IA tiene que saber del ámbito (va en el mensaje de sistema, sin caché: cambia en cada petición). */
export function textoAmbito(app: AppCargada, a: AmbitoIA): string {
  if (a.tipo === "app") return "";
  const p = app.paginas.find((x) => x.id === a.pagina);
  if (!p) return "";
  if (a.tipo === "pagina")
    return `# ÁMBITO: página ${p.id}
Trabajas SOBRE ESTA PÁGINA (la tienes arriba, en PÁGINA ABIERTA). Entrega solo «retoques» con "pagina":"${p.id}": no crees páginas
nuevas ni toques otras salvo que sin ello no funcione. Si de verdad hace falta algo fuera de la página (otra página, el menú,
la app), inclúyelo igualmente: VFRAME se lo enseña aparte al desarrollador, marcado como «fuera de esta página».
Cambia lo justo: conserva ids, textos y eventos de lo que no te pidan cambiar.`;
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
página, un proceso en Velneo…), inclúyelo con su retoque o en procesosNecesarios: VFRAME lo enseña aparte, marcado.`;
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

/** Si la operación cae dentro del ámbito. */
export function dentroDeAmbito(a: AmbitoIA, o: Operacion): boolean {
  if (a.tipo === "app") return true;
  if (o.op === "cambiarApp" || o.op === "crearPagina" || o.op === "borrarPagina") return false;
  if (o.pagina !== a.pagina) return false;
  if (a.tipo === "pagina") return true;
  // Manejador: sus líneas y variables (y conectarlo, si la IA tuvo que hacerlo).
  return o.op === "cambiarPagina" && o.ruta[0] === "manejadores" && o.ruta[1] === a.manejador;
}

/** Lo que la propuesta cambia fuera del ámbito, en palabras (sin repetir). Vacío si todo cae dentro. */
export function fueraDeAmbito(a: AmbitoIA | undefined, ops: Operacion[]): string[] {
  if (!a || a.tipo === "app") return [];
  return [...new Set(ops.filter((o) => !dentroDeAmbito(a, o)).map(describirOperacion))];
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
