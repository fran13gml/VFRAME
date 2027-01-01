/**
 * Catálogo de comandos (CATALOGO-COMANDOS.md §2). Cada comando se declara una vez y de ahí salen:
 *   · el selector del editor (carpetas, filtro, comandos en gris), el panel de parámetros y la ayuda F1;
 *   · el validador (parámetros, orden de las líneas, dónde vale);
 *   · la vista de texto Velneo y la vista TypeScript;
 * y el runtime lo ejecuta con la función de la API `vf` que lleva su nombre (`implementacion`).
 * Un comando propio se declara igual que uno de serie (extensibilidad uniforme).
 */
import type { z } from "zod";
import type { Instruccion } from "./tipos.js";
import type { EsquemaLock } from "@velneo-builder/conector";

/** Dónde corre: navegador, servidor de la app (con la clave), vServer, agente. */
export type DondeCorre = "navegador" | "servidor" | "velneo" | "agente";

export interface Subrama {
  /** Clave en la instrucción: "cuerpo", "siOk", "si"… */
  clave: string;
  /** Rótulo de la subrama en el editor ("Si va bien"); sin rótulo, los hijos cuelgan directamente de la línea. */
  etiqueta?: string;
  /** Qué camino es (color en el editor). Sin él, sale de la clave (subramas.ts). */
  tipo?: "repite" | "bien" | "mal" | "otro";
  /** Ayuda corta al lado del rótulo. Sin ella, la de subramas.ts. */
  ayuda?: string;
}

/** Lo que el validador y el generador de código necesitan saber de la instrucción en su sitio. */
export interface EntornoTexto {
  /** Fórmula → texto tal cual (vista Velneo). */
  f: (v: unknown) => string;
}

export interface EntornoTs {
  /** Fórmula → expresión TypeScript. */
  f: (v: unknown) => string;
  /** Texto entre comillas de TS. */
  cadena: (s: string) => string;
  /** Nombre de variable → destino en TS (local: `X`; de página: `pagina.vars.X`). */
  v: (nombre: string) => string;
}

export interface DeclaracionComando {
  id: string;
  /**
   * Como se lee en el editor y en la vista de texto. Si el comando existe en Velneo tal cual, es su nombre de Velneo
   * («If», «Else», «Interfaz: mostrar»): los desarrolladores de Velneo los reconocen sin traducir (decisión de Frankie,
   * 2026-12-30). Los nuevos de la web y los que en Velneo son varios comandos llevan nombre propio.
   */
  nombre: string;
  /** Otros nombres por los que se busca (el que tuvo en Velella antes de usar el de Velneo). */
  alias?: readonly string[];
  /** Equivalente en Velneo (null si es nuevo de la web 🆕). */
  velneo: string | null;
  /** Carpeta del selector (Shift+F4). */
  carpeta: readonly string[];
  descripcion: string;
  /** Parámetros declarados con prop.* (validan y describen su edición). */
  parametros: z.ZodType;
  subramas?: readonly Subrama[];
  /** Solo puede ir justo después de una línea de estos comandos (Si no → Si / Si no si). */
  sigueA?: readonly string[];
  /** Crea un bucle (para Salir del bucle / Siguiente vuelta). */
  bucle?: boolean;
  /** Solo dentro de un bucle. */
  enBucle?: boolean;
  /** Solo tiene sentido en señales que se pueden cancelar ("antes de…"). */
  soloCancelable?: boolean;
  corre: DondeCorre;
  /** La línea siguiente espera a que termine (procesos, preguntas…). */
  espera?: boolean;
  /** Nombre de la función de la API `vf` que lo implementa. */
  implementacion: string;
  /** Variables locales que crea (para el validador y la vista TS): nombres de parámetros que contienen un nombre de variable. */
  creaVariables?: readonly string[];
  /** Resumen en una línea, como el texto plano de vDevelop: "Ejecutar proceso ( PED_RESERVAR, CANT = #CANT ) → RES". */
  texto: (i: Instruccion, e: EntornoTexto) => string;
  /** Código TypeScript de la línea (sin las subramas, que añade el generador con `{{subrama}}`). */
  ts: (i: Instruccion, e: EntornoTs) => string;
  ejemplo?: string;
  /**
   * Parámetros que el editor rellena solo al cambiar otro (con el esquema): p. ej. la tabla del maestro al elegir
   * el puntero. Devuelve solo lo que cambia. Sirve para que lo que va a Velneo esté en la definición (seguridad).
   */
  completar?: (i: Instruccion, c: { esquema: EsquemaLock | null; tabla: string | null }) => Record<string, unknown>;
}

const registro = new Map<string, DeclaracionComando>();

export function definirComando(d: DeclaracionComando): DeclaracionComando {
  if (registro.has(d.id)) throw new Error(`Comando duplicado: ${d.id}`);
  registro.set(d.id, d);
  return d;
}

export function buscarComando(id: string): DeclaracionComando | undefined {
  return registro.get(id);
}

export function comandosRegistrados(): DeclaracionComando[] {
  return [...registro.values()];
}

/** Ruta a una instrucción dentro de un manejador: índices y claves de subrama alternados ([2, "siOk", 0]). */
export type RutaInstruccion = (number | string)[];

export function instruccionEn(lista: readonly Instruccion[], ruta: RutaInstruccion): Instruccion | undefined {
  let actual: unknown = lista;
  for (const paso of ruta) {
    if (actual === null || typeof actual !== "object") return undefined;
    actual = (actual as Record<string | number, unknown>)[paso];
  }
  return actual && typeof actual === "object" && "cmd" in actual ? (actual as Instruccion) : undefined;
}

/** Subramas de una instrucción (las declaradas por su comando que existan en ella). */
export function subramasDe(i: Instruccion): { clave: string; etiqueta?: string; lista: Instruccion[] }[] {
  const d = buscarComando(i.cmd);
  return (d?.subramas ?? []).map((s) => ({ ...s, lista: Array.isArray(i[s.clave]) ? (i[s.clave] as Instruccion[]) : [] }));
}

/** Recorre todas las instrucciones (profundidad primero), con su ruta y sus antepasadas. */
export function recorrerInstrucciones(lista: readonly Instruccion[], f: (i: Instruccion, ruta: RutaInstruccion, antepasadas: Instruccion[]) => void, base: RutaInstruccion = [], antes: Instruccion[] = []) {
  lista.forEach((i, n) => {
    const ruta = [...base, n];
    f(i, ruta, antes);
    for (const s of subramasDe(i)) recorrerInstrucciones(s.lista, f, [...ruta, s.clave], [...antes, i]);
  });
}
