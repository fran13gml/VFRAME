"use client";
/**
 * La propuesta de la IA en curso de cada ámbito (IA-EN-CONTEXTO): mientras no se acepte o se descarte, el lienzo y
 * el editor de eventos la enseñan en fantasma. Solo hay una a la vez (pedir otra cosa sustituye a la anterior).
 * También guarda lo hablado en cada ámbito, para que «y ahora ponlo en rojo» sepa de qué se habla.
 */
import { useSyncExternalStore } from "react";
import type { AmbitoIA, AppCargada, DeclaradoVelneo, Impacto, Operacion, Problema, TareaVelneo } from "@velneo-builder/modelo";

/** Lo que entrega la ruta /api/ia (bucle.ts › PropuestaIA). */
export interface PropuestaIAContexto {
  resumen: string;
  ops: Operacion[];
  creadas: string[];
  tocadas: string[];
  problemas: Problema[];
  tareasVelneo: TareaVelneo[];
  declarado: DeclaradoVelneo;
  impactos: Impacto[];
  notaIA?: string;
  esbozo: unknown;
  fuera: string[];
}

export interface PropuestaEnCurso {
  ambito: AmbitoIA;
  clave: string;
  propuesta: PropuestaIAContexto;
  /** La app con la propuesta aplicada (lo que se pinta en fantasma). */
  app: AppCargada;
  costeUSD?: number;
}

let actual: PropuestaEnCurso | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export function ponerPropuesta(p: PropuestaEnCurso | null) {
  actual = p;
  avisar();
}
export function ponerCoste(clave: string, costeUSD: number) {
  if (actual?.clave !== clave) return;
  actual = { ...actual, costeUSD };
  avisar();
}
export const quitarPropuesta = (clave: string) => {
  if (actual?.clave === clave) ponerPropuesta(null);
};

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};
/** La propuesta en curso, si es de ese ámbito. */
export function usePropuestaEnCurso(clave: string | null): PropuestaEnCurso | null {
  const p = useSyncExternalStore(
    suscribir,
    () => actual,
    () => null,
  );
  return p && p.clave === clave ? p : null;
}
/** La propuesta en curso que cambia esta página (de la página entera o de uno de sus componentes): para el lienzo. */
export function usePropuestaDePagina(pagina: string | null): PropuestaEnCurso | null {
  const p = useSyncExternalStore(
    suscribir,
    () => actual,
    () => null,
  );
  return p && pagina && (p.ambito.tipo === "pagina" || p.ambito.tipo === "nodo") && p.ambito.pagina === pagina ? p : null;
}

// ---------------------------------------------------------------- lo hablado en cada ámbito

export interface TurnoIA {
  rol: "usuario" | "asistente";
  texto: string;
}
const historiales = new Map<string, TurnoIA[]>();
export const historialDe = (clave: string): TurnoIA[] => historiales.get(clave) ?? [];
export function anotarTurno(clave: string, t: TurnoIA) {
  historiales.set(clave, [...historialDe(clave), t].slice(-8));
}
