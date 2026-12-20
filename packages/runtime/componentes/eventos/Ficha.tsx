"use client";
/** Lo escrito en la ficha, como registro (#CAMPO) para las señales de sus controles. */
import { ErrorManejador } from "@velneo-builder/modelo";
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

/**
 * «Modificar campo» en la ficha abierta: pone valores en los campos del formulario (los de nombre `c:CAMPO`) como si
 * los escribiera el usuario (los controles se enteran) y se graban con Guardar. La ficha es la del control que
 * lanzó la señal o, si no está dentro de una, la única de la página.
 */
export function ponerEnFicha(control: string, valores: Record<string, unknown>): void {
  const desde = control ? document.querySelector(`[data-control="${CSS.escape(control)}"]`) : null;
  const fichas = document.querySelectorAll<HTMLFormElement>("form.ficha-form");
  const form = (desde?.closest("form.ficha-form") as HTMLFormElement | null) ?? (fichas.length === 1 ? fichas[0]! : null);
  if (!form) throw new ErrorManejador(fichas.length ? "Hay varias fichas en la página: lanza «Modificar campo» desde un control de la que quieres cambiar" : "No hay ninguna ficha abierta en la página");
  const poner = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string) => {
    // El «setter» nativo: así React (y los controles con estado) ven el cambio.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  for (const [campo, v] of Object.entries(valores)) {
    const els = [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[name="c:${CSS.escape(campo)}"]`)];
    if (!els.length) throw new ErrorManejador(`La ficha no tiene el campo ${campo}`);
    for (const el of els) {
      if (el instanceof HTMLInputElement && el.type === "checkbox") {
        const marcar = v === true || v === 1 || v === "1" || v === "true";
        if (el.checked !== marcar) el.click();
        continue;
      }
      if (el instanceof HTMLInputElement && el.type === "hidden" && els.length > 1) continue; // el visible manda
      const texto = v === null || v === undefined ? "" : typeof v === "number" && !(el instanceof HTMLInputElement && el.type === "number") ? String(v).replace(".", ",") : String(v);
      poner(el, texto);
    }
  }
}
