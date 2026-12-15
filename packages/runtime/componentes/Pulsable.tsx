"use client";
/** Una caja que se pulsa (y se activa con Intro o Espacio) y dispara una señal. Para indicadores y tarjetas. */
import type { ReactNode } from "react";
import { useEventos } from "./eventos/Anfitrion";

export function Pulsable(p: { nodo: string; senal: string; registro?: Record<string, unknown> | null; className: string; etiqueta: string; children: ReactNode }) {
  const ev = useEventos();
  const disparar = () => void ev?.disparar({ control: p.nodo, senal: p.senal }, p.registro ?? null);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={p.etiqueta}
      className={p.className}
      onClick={disparar}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          disparar();
        }
      }}
    >
      {p.children}
    </div>
  );
}
