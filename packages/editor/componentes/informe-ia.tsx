"use client";
/**
 * IA de informes en el editor (I3b): pedir un informe nuevo o un cambio en el abierto («añade un subtotal por
 * familia», «¿por qué sale vacía la página 3?»). La IA solo ve estructura: el informe y las tablas de Velneo.
 * Lo que propone se ve con datos de muestra antes de aceptarlo; aceptar es un cambio normal (Ctrl+Z lo deshace).
 */
import { Check, Sparkles, X } from "lucide-react";
import { useState } from "react";
import type { Informe } from "@velneo-builder/modelo";
import { useEditor } from "./estado";
import { useIADisponible } from "./pedir-ia";
import { VistaPreviaInforme } from "./informe-vista-previa";

interface Respuesta {
  informe: Informe | null;
  explicacion: string;
  avisos: string[];
}

export function PedirIAInforme(p: { actual?: unknown; alAceptar: (inf: Informe, peticion: string) => void; etiqueta?: string; placeholder?: string }) {
  const { appId } = useEditor();
  const ia = useIADisponible();
  const [peticion, setPeticion] = useState("");
  const [pedida, setPedida] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  if (ia && !ia.disponible) return <p className="prop-ayuda">IA no disponible: {ia.motivo ?? "sin configurar"}.</p>;
  const pedir = async () => {
    const t = peticion.trim();
    if (!t) return;
    setCargando(true);
    setError(null);
    setRespuesta(null);
    try {
      const r = await fetch("/api/ia/informe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appId, peticion: t, ...(p.actual ? { informe: p.actual } : {}) }) });
      const j = (await r.json()) as Partial<Respuesta> & { error?: string };
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      setRespuesta({ informe: j.informe ?? null, explicacion: j.explicacion ?? "", avisos: j.avisos ?? [] });
      setPedida(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  };
  return (
    <div className="informe-ia" role="region" aria-label={p.etiqueta ?? "IA de informes"}>
      <div className="fila-controles">
        <textarea
          className="entrada"
          rows={2}
          aria-label={p.etiqueta ?? "Pide a la IA"}
          placeholder={p.placeholder ?? "Pide un cambio: «añade un subtotal por familia», «pon el logo y el nº de página», «¿por qué sale vacía?»…"}
          value={peticion}
          onChange={(e) => setPeticion(e.target.value)}
          onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && void pedir()}
        />
        <button type="button" className="boton boton-primario" disabled={!peticion.trim() || cargando} onClick={() => void pedir()}>
          <Sparkles size={13} /> {cargando ? "Pensando…" : "Pedir a la IA"}
        </button>
      </div>
      <p className="prop-ayuda">La IA ve la estructura del informe y de las tablas de Velneo, nunca datos. Lo que proponga lo ves antes de aceptarlo.</p>
      {error && (
        <div className="aviso aviso-error" role="alert">
          {error}
        </div>
      )}
      {respuesta && (
        <div className="informe-ia-respuesta" data-propuesta={respuesta.informe ? "si" : "no"}>
          {respuesta.explicacion && <p className="informe-ia-explicacion">{respuesta.explicacion}</p>}
          {respuesta.avisos.length > 0 && (
            <ul className="lista-problemas">
              {respuesta.avisos.map((a) => (
                <li key={a} className="aviso">
                  {a}
                </li>
              ))}
            </ul>
          )}
          {respuesta.informe && (
            <>
              <div className="fila-controles">
                <button
                  type="button"
                  className="boton boton-primario"
                  onClick={() => {
                    p.alAceptar(respuesta.informe!, pedida);
                    setRespuesta(null);
                    setPeticion("");
                  }}
                >
                  <Check size={13} /> Aceptar la propuesta
                </button>
                <button type="button" className="boton" onClick={() => setRespuesta(null)}>
                  <X size={13} /> Descartar
                </button>
              </div>
              <VistaPreviaInforme inf={respuesta.informe} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
