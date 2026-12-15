"use client";
/** Lo escrito en la ficha, como registro (#CAMPO) para las señales de sus controles. */
import { createContext, useContext } from "react";

/** `ocupado`: guardando o eliminando (p. ej. «Finalizar» de unos pasos no se pulsa dos veces). */
export const FichaCtx = createContext<{ leer(): Record<string, unknown>; ocupado?: boolean } | null>(null);
export const useFicha = () => useContext(FichaCtx);

/** FormData de la ficha → registro: lo escrito encima del registro cargado, con números y sí/no convertidos. */
export function leerFicha(form: HTMLFormElement, base: Record<string, unknown> | null, tipos: Record<string, string>): Record<string, unknown> {
  const datos = new FormData(form);
  const r: Record<string, unknown> = { ...(base ?? {}) };
  for (const [campo, tipo] of Object.entries(tipos)) {
    if (tipo === "booleano") {
      if (datos.has(`p:${campo}`)) r[campo] = datos.get(`c:${campo}`) === "1";
      continue;
    }
    const v = datos.get(`c:${campo}`);
    if (typeof v !== "string") continue;
    if (tipo === "numero") {
      const n = Number(v.replace(/\./g, "").replace(",", "."));
      r[campo] = v.trim() === "" ? null : Number.isNaN(n) ? v : n;
    } else r[campo] = v;
  }
  return r;
}
