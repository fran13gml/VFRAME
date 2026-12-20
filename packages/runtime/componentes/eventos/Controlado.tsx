"use client";
/**
 * Envoltorio de cada control: aplica lo que hacen los manejadores con «Mostrar / Ocultar», «Habilitar /
 * Deshabilitar», «Solo lectura», «Establecer foco», «Cambiar texto» y «Destacar». No cambia el diseño
 * (display: contents).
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
  const texto = c?.textos.get(id);
  const estilo = c?.estilos.get(id);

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

  // «Cambiar texto»: el elemento marcado con data-vf-texto o, si no, el primer botón, título, etiqueta o párrafo.
  // Se guarda el original para volver a él, y se vuelve a poner si el componente se repinta (p. ej. un botón que
  // pasa por «…» mientras trabaja).
  useEffect(() => {
    // Sin «Cambiar texto» nunca se toca el DOM (podría estar aún hidratándose).
    if (texto === undefined && !ref.current?.querySelector("[data-vf-original]")) return;
    const el = ref.current?.querySelector<HTMLElement>("[data-vf-original]") ?? ref.current?.querySelector<HTMLElement>("[data-vf-texto]") ?? ref.current?.querySelector<HTMLElement>("h1, h2, h3, label, p, button");
    // El componente lo pinta él (p. ej. los botones): no se toca.
    if (!el || el.dataset.vfTexto === "react") return;
    if (el.dataset.vfOriginal === undefined) el.dataset.vfOriginal = el.textContent ?? "";
    const deseado = texto ?? el.dataset.vfOriginal;
    el.textContent = deseado;
    if (texto === undefined) return;
    const obs = new MutationObserver(() => {
      const actual = el.textContent ?? "";
      // Lo que pone React al repintar es el original o un estado pasajero («…»): se respeta el pasajero.
      if (actual === el.dataset.vfOriginal) el.textContent = deseado;
    });
    obs.observe(el, { characterData: true, childList: true, subtree: true });
    return () => obs.disconnect();
  }, [texto]);

  if (c?.ocultos.has(id)) return null;
  const contenido = (
    <div ref={ref} className="controlado" data-control={id} data-vf-estilo={estilo}>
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
