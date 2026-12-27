"use client";
/** Visor de un fichero (PDF o imagen) dentro de la app, con descargar e imprimir. */
import { useEffect, useRef, useState } from "react";
import { descargarBlob } from "./ficheros-cliente";

export function Visor({ blob, nombre, cerrar, sinFondo }: { blob: Blob; nombre: string; cerrar: () => void; sinFondo?: boolean }) {
  const [url] = useState(() => URL.createObjectURL(blob));
  const marco = useRef<HTMLIFrameElement>(null);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [cerrar]);
  const pdf = blob.type === "application/pdf";
  const dialogo = (
      <div className="dialogo dialogo-pdf vf-visor" role="dialog" aria-modal="true" aria-label={`Vista de ${nombre}`}>
        <div className="pdf-cabecera">
          <strong>{nombre}</strong>
          <div className="dialogo-botones">
            {pdf && (
              <button type="button" className="boton boton-secundario" onClick={() => marco.current?.contentWindow?.print()}>
                Imprimir
              </button>
            )}
            <button type="button" className="boton boton-secundario" onClick={() => descargarBlob(blob, nombre)}>
              Descargar
            </button>
            <button type="button" className="boton" onClick={cerrar} autoFocus>
              Cerrar
            </button>
          </div>
        </div>
        {pdf ? <iframe ref={marco} src={url} title={nombre} className="pdf-marco" /> : <img src={url} alt={nombre} className="vf-visor-imagen" />}
      </div>
  );
  if (sinFondo) return dialogo;
  return (
    <div className="dialogo-fondo" onClick={(e) => e.target === e.currentTarget && cerrar()}>
      {dialogo}
    </div>
  );
}
