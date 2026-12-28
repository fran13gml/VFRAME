/**
 * Interfaz del proveedor de IA (GENERADOR-IA.md §4): el bucle no sabe si habla con Claude, con un modelo local o
 * con el simulado de las pruebas. Los mensajes siguen la forma de bloques (texto, llamada a herramienta,
 * resultado), que es la que tienen todos los proveedores con herramientas.
 */
import "server-only";
import type { BloqueSistema, HerramientaIA } from "@velneo-builder/modelo";
import { ProveedorAnthropic } from "./anthropic";
import { ProveedorSimulado } from "./simulado";

export type BloqueIA =
  | { tipo: "texto"; texto: string }
  | { tipo: "herramienta"; id: string; nombre: string; entrada: Record<string, unknown> }
  | { tipo: "resultado"; id: string; contenido: string; error?: boolean };

export interface MensajeIA {
  rol: "usuario" | "asistente";
  bloques: BloqueIA[];
}

export interface UsoIA {
  entrada: number;
  salida: number;
  /** Tokens leídos de la caché del prompt (el catálogo). */
  cache: number;
  /** Tokens escritos en la caché (la primera vez, o cuando caduca a los 5 minutos). */
  cacheEscrita?: number;
  /** Llamadas a la API en esta petición (herramientas, correcciones…). */
  llamadas?: number;
}

export interface RespuestaIA {
  bloques: BloqueIA[];
  parada: "fin" | "herramienta" | "limite";
  uso: UsoIA;
}

export interface PeticionIA {
  sistema: BloqueSistema[];
  mensajes: MensajeIA[];
  herramientas: HerramientaIA[];
  maxTokens: number;
  senal?: AbortSignal;
}

export interface ProveedorIA {
  /** Nombre para el desarrollador («Claude (claude-sonnet-5-5)»). */
  nombre: string;
  conversar(p: PeticionIA): Promise<RespuestaIA>;
}

export class ErrorProveedor extends Error {
  constructor(
    mensaje: string,
    readonly reintentable = false,
  ) {
    super(mensaje);
  }
}

/**
 * El proveedor configurado: `VFRAME_IA=simulado` (pruebas) o Claude con `ANTHROPIC_API_KEY`. Sin nada, null: el
 * editor funciona igual sin IA.
 */
export function proveedorConfigurado(): ProveedorIA | null {
  if (process.env.VFRAME_IA === "simulado") return new ProveedorSimulado();
  const clave = process.env.ANTHROPIC_API_KEY;
  if (!clave) return null;
  return new ProveedorAnthropic({
    clave,
    modelo: process.env.VFRAME_IA_MODELO || "claude-sonnet-5-5",
    url: process.env.VFRAME_IA_URL || "https://api.anthropic.com",
  });
}
