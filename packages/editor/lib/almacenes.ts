/**
 * Todo lo que el editor guarda, detrás de una interfaz (NUBE-MINIMA.md N1.1). Hoy: ficheros en la carpeta de trabajo
 * (`lib/ficheros.ts`). Con la nube: PostgreSQL, aislado por espacio de trabajo (N1.2). El resto del editor no sabe
 * cuál hay: solo habla con `almacenes()`.
 *
 * Todo es asíncrono (una base de datos lo es). Ninguna interfaz devuelve claves al navegador: los secretos de una app
 * (`secretos`) solo los leen el servidor del editor y la vista previa.
 */
import "server-only";
import type { EsquemaLock } from "@velneo-builder/conector";
import type { EntradaDiario, GuardadoHistorial, PaqueteVersion, Propuesta, SistemaDiseno } from "@velneo-builder/modelo";
import type { Almacen } from "./almacen";
import { almacenesFicheros } from "./ficheros";
import { almacenesPostgres } from "./postgres/almacenes-postgres";
import { contextoActual } from "./sesion";

export type { Almacen, Definicion, OpcionesGuardar, ResultadoAlmacen } from "./almacen";
export { ConflictoGuardado } from "./almacen";

/** Resumen de una app para la pantalla de inicio. */
export interface ResumenApp {
  id: string;
  nombre: string;
  paginas: number;
  /** Instancia a la que se conecta (del esquema), si se sabe. */
  instancia: string | null;
  conEsquema: boolean;
  conClave: boolean;
  modificada: string;
  activa: boolean;
}

/** Una app nueva, tal cual se crea (todo o nada). */
export interface NuevaApp {
  app: Record<string, unknown>;
  /** Páginas con su fichero relativo (paginas/inicio.json). */
  paginas: { fichero: string; datos: Record<string, unknown> }[];
  esquema: EsquemaLock | null;
  /** Conexión de desarrollo (VELNEO_URL, VELNEO_KEY…). */
  secretos: Record<string, string>;
}

export interface Destino {
  id: string;
  nombre: string;
  url: string;
}

/** Una línea del registro de la IA (AGENTES-Y-MCP.md §1.6): solo cifras y estructura. */
export interface EntradaRegistroIA {
  /** ISO. */
  cuando: string;
  /** Quién la pidió (EQUIPO-Y-NEGOCIO: gasto por persona y día). Las antiguas no lo llevan. */
  autor?: string;
  /** Qué agente o flujo: «generador», y con el generador por agentes «desglosar», «pagina:<id>», «rubrica:<id>»… */
  agente: string;
  /** Ámbito de la petición (IA-EN-CONTEXTO): app, pagina, manejador… Sin él, la app. */
  ambito?: string;
  /** «explicar» cuando solo se pidió una explicación. */
  modo?: string;
  modelo: string;
  llamadas: number;
  entrada: number;
  salida: number;
  cache: number;
  cacheEscrita: number;
  /** null: modelo sin precio conocido. */
  costeUSD: number | null;
  ms: number;
  resultado: "propuesta" | "plan" | "preguntas" | "texto" | "formula" | "error" | "tope" | "cancelada";
  /** Problemas que quedan en la propuesta (errores). */
  errores?: number;
  /** Vueltas de corrección. */
  vueltas?: number;
  /** Nota de la rúbrica (1–5), cuando la haya. */
  nota?: number;
}

export interface AlmacenPropuestas {
  listar(): Promise<Propuesta[]>;
  leer(id: string): Promise<Propuesta | null>;
  guardar(p: Propuesta): Promise<void>;
}

/** Ajustes del flujo de trabajo del equipo: no son de la app (el runtime no los ve). */
export interface AjustesEquipo {
  /** Con la app protegida, los cambios van siempre en una propuesta. */
  proteger: boolean;
}

/** Lo que se guarda de una app. */
export interface AlmacenDeApp {
  definicion: Almacen;
  esquema: {
    leer(): Promise<EsquemaLock | null>;
    guardar(e: EsquemaLock): Promise<void>;
  };
  /** Conexión de desarrollo y tokens de los destinos. Nunca salen del servidor. */
  secretos: {
    /** null: la app no tiene conexión de desarrollo. */
    leer(): Promise<Record<string, string> | null>;
    poner(nombre: string, valor: string | null): Promise<void>;
  };
  destinos: {
    leer(): Promise<Destino[]>;
    guardar(lista: Destino[]): Promise<void>;
  };
  /** Versiones congeladas y firmadas (el historial de publicaciones). */
  versiones: {
    listar(): Promise<PaqueteVersion[]>;
    leer(n: number): Promise<PaqueteVersion | null>;
    guardar(p: PaqueteVersion): Promise<void>;
  };
  /** Imágenes de la app (logo, favicon…). Rutas relativas con «/». */
  recursos: {
    listar(): Promise<{ ruta: string; bytes: number }[]>;
    leer(ruta: string): Promise<Buffer | null>;
    /** Ruta con «/», solo imágenes (png, jpg, gif, webp, svg, avif). */
    guardar(ruta: string, datos: Buffer): Promise<void>;
  };
  diario: {
    anotar(e: EntradaDiario): Promise<void>;
    leer(meses?: number): Promise<EntradaDiario[]>;
  };
  historial: {
    anotar(g: GuardadoHistorial): Promise<void>;
    leer(desde?: string): Promise<GuardadoHistorial[]>;
    inicio(): Promise<string | null>;
  };
  ia: {
    anotar(e: EntradaRegistroIA): Promise<void>;
    leer(dias?: number): Promise<EntradaRegistroIA[]>;
  };
  propuestas: AlmacenPropuestas;
  equipo: {
    leer(): Promise<AjustesEquipo>;
    guardar(a: AjustesEquipo): Promise<void>;
  };
}

/** Todo lo del espacio de trabajo (en modo ficheros, la carpeta de trabajo). */
export interface Almacenes {
  /** Dónde está (para enseñarlo): una carpeta o el nombre del espacio. */
  origen: string;
  apps: {
    listar(): Promise<ResumenApp[]>;
    existe(id: string): Promise<boolean>;
    crear(id: string, a: NuevaApp): Promise<void>;
    /** La app que sigue la vista previa del runtime (solo tiene sentido en modo ficheros). */
    marcarActiva(id: string): Promise<void>;
  };
  app(id: string): AlmacenDeApp;
  temas: {
    leer(id: string): Promise<SistemaDiseno | null>;
    listar(): Promise<SistemaDiseno[]>;
    guardar(s: SistemaDiseno): Promise<void>;
  };
  /** Clave privada con la que el espacio firma sus versiones (se crea la primera vez). */
  clavePrivada(): Promise<string>;
  /** Gasto de IA de hoy (USD) de una persona, en todas las apps del espacio. */
  gastoDeHoyPersona(autor: string): Promise<number>;
}

export { idAppValido } from "./id-app";

let deFicheros: Almacenes | null = null;
const porEspacio = new Map<string, Almacenes>();

/**
 * El almacén de la petición en curso. `VFRAME_ALMACEN`: «ficheros» (por defecto) o «postgres» (la nube,
 * NUBE-MINIMA.md §7). En la nube el espacio sale de la sesión comprobada (`lib/sesion.ts`): fuera de una acción,
 * página o ruta comprobada no hay espacio y esto falla. Así nada puede leer ni escribir sin sesión.
 */
export function almacenes(): Almacenes {
  const tipo = process.env.VFRAME_ALMACEN ?? "ficheros";
  if (tipo === "ficheros") return (deFicheros ??= almacenesFicheros());
  if (tipo !== "postgres") throw new Error(`VFRAME_ALMACEN=${tipo}: tiene que ser «ficheros» o «postgres»`);
  const espacio = contextoActual()?.espacio?.id;
  if (!espacio) throw new Error("Sin espacio de trabajo: esta operación necesita una sesión comprobada");
  let a = porEspacio.get(espacio);
  if (!a) porEspacio.set(espacio, (a = almacenesPostgres(espacio)));
  return a;
}

/** Para las pruebas: vuelve a elegir el almacén (p. ej. al cambiar VFRAME_APPS). */
export function reiniciarAlmacenes() {
  deFicheros = null;
  porEspacio.clear();
}
