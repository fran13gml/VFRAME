"use client";
/** Acción de fila de una rejilla: dispara «Al pulsar» de la rejilla con esa acción; #CAMPO es la fila. */
import { useState } from "react";
import type { Registro } from "@velneo-builder/conector";
import { useEventos } from "./eventos/Anfitrion";

export function BotonAccion(p: { nodo: string; accion: string; fila: Registro; texto: string; activo?: boolean }) {
  const ev = useEventos();
  const [ocupado, setOcupado] = useState(false);
  return (
    <span className="accion-fila">
      <button
        type="button"
        className="boton"
        disabled={ocupado || p.activo === false}
        onClick={async () => {
          if (!ev) return;
          setOcupado(true);
          try {
            await ev.disparar({ control: p.nodo, subcontrol: p.accion, senal: "alPulsar" }, p.fila);
          } finally {
            setOcupado(false);
          }
        }}
      >
        {ocupado ? "Ejecutando…" : p.texto}
      </button>
    </span>
  );
}
