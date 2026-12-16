"use client";
/** Ventana modal del editor (asistentes y diálogos): cabecera con título, contenido y pie con botones. */
import { X } from "lucide-react";
import { createPortal } from "react-dom";

export function Ventana(p: { titulo: string; sub?: string; children: React.ReactNode; pie: React.ReactNode; alCerrar: () => void; ancho?: number }) {
  return createPortal(
    <div className="ventana-fondo" onMouseDown={(e) => e.target === e.currentTarget && p.alCerrar()}>
      <div className="ventana" style={{ width: `min(${p.ancho ?? 640}px, 100%)` }} role="dialog" aria-modal="true" aria-label={p.titulo} onKeyDown={(e) => e.key === "Escape" && p.alCerrar()}>
        <header className="ventana-cabecera">
          <div>
            <div className="ventana-titulo">{p.titulo}</div>
            {p.sub && <div className="ventana-sub">{p.sub}</div>}
          </div>
          <button type="button" className="boton-icono" title="Cerrar (Esc)" onClick={p.alCerrar}>
            <X size={16} />
          </button>
        </header>
        <div className="ventana-principal">{p.children}</div>
        <footer className="ventana-pie">{p.pie}</footer>
      </div>
    </div>,
    document.body,
  );
}
