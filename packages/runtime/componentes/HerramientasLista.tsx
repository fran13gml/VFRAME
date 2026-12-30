"use client";
/**
 * Jerarquía de la barra de una lista (UX-EDITOR-Y-APP.md §2.2, paso U4): a la vista, buscar, filtros y el botón
 * principal «Nuevo»; lo de menos uso (vistas guardadas, columnas y aspecto, exportar) en «⋯».
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useEventos } from "./eventos/Anfitrion";

/** «⋯»: las opciones de la lista que no se usan a cada rato. Siguen montadas (cerradas) para no perder su estado. */
export function MasOpcionesLista(p: { children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      // Los paneles que abren dentro (columnas, vistas) cuentan como dentro.
      if (caja.current && !caja.current.contains(t) && !(t as HTMLElement).closest?.("[role=dialog]")) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", esc);
    };
  }, [abierto]);
  return (
    <div className="lista-mas" ref={caja}>
      <button type="button" className="boton boton-secundario lista-mas-boton" aria-label="Más opciones de la lista: vistas, columnas y exportar" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
        ⋯
      </button>
      <div className="lista-mas-panel" hidden={!abierto}>
        {p.children}
      </div>
    </div>
  );
}

/** «+ Nuevo»: dispara «Al pulsar «Nuevo»» de la lista (lo típico, abrir la ficha vacía). */
export function BotonNuevoLista(p: { nodo: string; texto: string; activo: boolean; vacia?: boolean }) {
  const ev = useEventos();
  const [ocupado, setOcupado] = useState(false);
  const pulsar = async () => {
    if (!ev || ocupado) return;
    setOcupado(true);
    try {
      await ev.disparar({ control: p.nodo, senal: "alNuevo" }, null);
    } finally {
      setOcupado(false);
    }
  };
  if (!ev?.tiene({ control: p.nodo, senal: "alNuevo" })) return null;
  return (
    <button type="button" className={`boton lista-nuevo ${p.vacia ? "lista-nuevo-vacia" : ""}`} disabled={!p.activo || ocupado} onClick={() => void pulsar()}>
      {p.texto}
    </button>
  );
}
