"use client";
/**
 * Envoltorio de cada control: aplica lo que hacen los manejadores con «Mostrar / Ocultar», «Habilitar /
 * Deshabilitar», «Solo lectura» y «Establecer foco». No cambia el diseño (display: contents).
 */
import { useEffect, useRef, type ReactNode } from "react";
import { useEventos } from "./Anfitrion";

const ENFOCABLE = "input:not([type=hidden]), select, textarea, button, a[href], [tabindex]";

export function Controlado({ id, children }: { id: string; children: ReactNode }) {
  const ev = useEventos();
  const ref = useRef<HTMLDivElement>(null);
  const c = ev?.controles;
  const foco = c?.foco?.id === id ? c.foco.n : 0;
  const soloLectura = c?.soloLectura.get(id);

  useEffect(() => {
    if (foco) ref.current?.querySelector<HTMLElement>(ENFOCABLE)?.focus();
  }, [foco]);
  useEffect(() => {
    if (soloLectura === undefined) return;
    ref.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=hidden]), textarea").forEach((x) => {
      if (x.type === "checkbox") x.toggleAttribute("data-solo-lectura", soloLectura);
      else x.readOnly = soloLectura;
    });
  }, [soloLectura]);

  if (c?.ocultos.has(id)) return null;
  const contenido = (
    <div ref={ref} className="controlado">
      {children}
    </div>
  );
  return c?.deshabilitados.has(id) ? (
    <fieldset disabled className="controlado">
      {contenido}
    </fieldset>
  ) : (
    contenido
  );
}
