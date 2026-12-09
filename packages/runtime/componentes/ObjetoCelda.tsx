"use client";
/**
 * Celda de un campo objeto. Sin inspector, la API no dice si un objeto es una imagen o un texto largo (DSC):
 * se intenta como miniatura y, si el navegador no puede pintarla, se ofrece abrirlo.
 */
import { useState } from "react";

export function ObjetoCelda(p: { src: string; titulo: string; imagen: boolean }) {
  const [roto, setRoto] = useState(false);
  if (p.imagen && !roto) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="miniatura" loading="lazy" alt={p.titulo} src={p.src} onError={() => setRoto(true)} />;
  }
  return (
    <a className="objeto-enlace" href={p.src} target="_blank" rel="noopener" title={`Abrir ${p.titulo}`}>
      📄 Ver
    </a>
  );
}
