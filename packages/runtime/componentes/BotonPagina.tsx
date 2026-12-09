"use client";
/** Botón: dispara la señal «Al pulsar»; lo que hace es el manejador conectado. Dentro de una ficha, #CAMPO es lo escrito. */
import { useState } from "react";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

export function BotonPagina(p: { nodo: string; texto: string; variante: string; confirmar?: string; activo: boolean; clases: string }) {
  const ev = useEventos();
  const ficha = useFicha();
  const [ocupado, setOcupado] = useState(false);
  const pulsar = async () => {
    if (!ev || ocupado) return;
    if (p.confirmar && !(await ev.preguntar(p.confirmar))) return;
    setOcupado(true);
    try {
      await ev.disparar({ control: p.nodo, senal: "alPulsar" }, ficha?.leer() ?? null);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className={`boton-pagina ${p.clases}`} data-nodo={p.nodo}>
      <button type="button" className={`boton boton-${p.variante}`} disabled={ocupado || !p.activo} aria-busy={ocupado || undefined} onClick={pulsar}>
        {ocupado ? "…" : p.texto}
      </button>
    </div>
  );
}
