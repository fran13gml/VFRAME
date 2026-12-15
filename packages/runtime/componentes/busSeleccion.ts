"use client";
/**
 * Selección de filas compartida entre una rejilla y su barra de acciones (en el navegador, por id de rejilla).
 * Solo viajan CLAVES; lo que hagan los botones lo decide su manejador (y el servidor lo vuelve a comprobar).
 */
import { useEffect, useState } from "react";

type Clave = string | number;
const actual = new Map<string, Clave[]>();
const oyentes = new Map<string, Set<(c: Clave[]) => void>>();
const quitadores = new Map<string, Set<() => void>>();

export const busSeleccion = {
  publicar(rejilla: string, claves: Clave[]) {
    actual.set(rejilla, claves);
    for (const f of oyentes.get(rejilla) ?? []) f(claves);
  },
  /** La barra pide vaciar la selección de su rejilla. */
  quitar(rejilla: string) {
    for (const f of quitadores.get(rejilla) ?? []) f();
  },
  alQuitar(rejilla: string, f: () => void) {
    const s = quitadores.get(rejilla) ?? quitadores.set(rejilla, new Set()).get(rejilla)!;
    s.add(f);
    return () => void s.delete(f);
  },
};

/** Claves elegidas ahora en esa rejilla (se actualiza al cambiar). */
export function useSeleccion(rejilla: string | null): Clave[] {
  const [c, setC] = useState<Clave[]>(() => (rejilla ? (actual.get(rejilla) ?? []) : []));
  useEffect(() => {
    if (!rejilla) return;
    const s = oyentes.get(rejilla) ?? oyentes.set(rejilla, new Set()).get(rejilla)!;
    s.add(setC);
    setC(actual.get(rejilla) ?? []);
    return () => void s.delete(setC);
  }, [rejilla]);
  return c;
}
