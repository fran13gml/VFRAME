"use client";
/**
 * Botón: dispara la señal «Al pulsar»; lo que hace es el manejador conectado. Dentro de una ficha, #CAMPO es lo
 * escrito. En una barra enlazada a una rejilla puede necesitar filas elegidas. Su atajo de teclado funciona
 * mientras se ve (no dentro de un campo, salvo con Ctrl, Alt o una tecla de función).
 */
import { atajoAria, coincideAtajo, leerAtajo, normalizarAtajo } from "@velneo-builder/modelo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBarra } from "./BarraAcciones";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

export function BotonPagina(p: { nodo: string; texto: string; variante: string; confirmar?: string; activo: boolean; clases: string; icono?: ReactNode; soloIcono?: boolean; seleccion?: "no" | "una" | "alMenosUna"; atajo?: string }) {
  const ev = useEventos();
  // «Cambiar texto» de un manejador (AUDITORIA-COMANDOS.md §4): manda sobre el de la definición.
  const cambiado = ev?.controles.textos.get(p.nodo);
  if (cambiado !== undefined) p = { ...p, texto: cambiado };
  const ficha = useFicha();
  const barra = useBarra();
  const boton = useRef<HTMLButtonElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const n = barra.seleccion;
  const faltaSeleccion = n !== null && ((p.seleccion === "una" && n !== 1) || (p.seleccion === "alMenosUna" && n < 1));
  const motivo = faltaSeleccion ? (p.seleccion === "una" ? "Elige una fila" : "Elige al menos una fila") : undefined;
  const pulsar = async () => {
    if (!ev || ocupado || faltaSeleccion) return;
    if (p.confirmar && !(await ev.preguntar(p.confirmar))) return;
    setOcupado(true);
    try {
      await ev.disparar({ control: p.nodo, senal: "alPulsar" }, ficha?.leer() ?? null);
    } finally {
      setOcupado(false);
    }
  };
  const pulsarRef = useRef(pulsar);
  pulsarRef.current = pulsar;

  const atajo = p.atajo ? leerAtajo(p.atajo) : null;
  useEffect(() => {
    if (!atajo) return;
    const h = (e: KeyboardEvent) => {
      if (!coincideAtajo(atajo, e) || e.defaultPrevented) return;
      const b = boton.current;
      if (!b || b.disabled || !b.offsetParent) return;
      const t = e.target as HTMLElement | null;
      const escribiendo = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if (escribiendo && !atajo.ctrl && !atajo.alt && !/^F\d/.test(atajo.tecla)) return;
      e.preventDefault();
      void pulsarRef.current();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [atajo?.tecla, atajo?.ctrl, atajo?.alt, atajo?.shift]); // eslint-disable-line react-hooks/exhaustive-deps

  const textoAtajo = p.atajo ? normalizarAtajo(p.atajo) : "";
  const ayuda = [p.soloIcono ? p.texto : "", motivo ?? "", textoAtajo ? `(${textoAtajo})` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`boton-pagina ${p.clases}`} data-nodo={p.nodo}>
      <button
        ref={boton}
        type="button"
        className={`boton boton-${p.variante} ${p.icono ? "con-icono" : ""} ${p.soloIcono ? "solo-icono" : ""}`}
        disabled={ocupado || !p.activo || faltaSeleccion}
        aria-busy={ocupado || undefined}
        aria-label={p.soloIcono ? p.texto : undefined}
        aria-keyshortcuts={p.atajo ? atajoAria(p.atajo) || undefined : undefined}
        title={ayuda}
        onClick={pulsar}
      >
        {p.icono}
        {!p.soloIcono && <span data-vf-texto="react">{ocupado ? "…" : p.texto}</span>}
      </button>
    </div>
  );
}
