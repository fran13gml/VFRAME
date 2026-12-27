"use client";
/**
 * Respuestas con opciones dentro de un chat (IA-APP-COMPLETA.md §4.6): botones (una) o casillas (varias), y texto
 * libre siempre. Lo usan las preguntas de la IA y el guion para empezar el plan sin IA.
 */
import { Check, Send } from "lucide-react";
import { useState } from "react";

export interface PreguntaChat {
  pregunta: string;
  opciones: { valor: string; texto: string }[];
  varias: boolean;
  /** Placeholder del texto libre; sin él, el texto libre sigue disponible con uno genérico. */
  libre?: string;
  /** El texto es lo principal (varias líneas). */
  multilinea?: boolean;
}

export interface RespuestaChat {
  elegidas: string[];
  texto: string;
}

/** Varias preguntas a la vez con un solo «Responder». Con una sola de una opción y sin texto, el clic ya responde. */
export function PreguntasChat({ preguntas, alResponder, ocupado, saltable, etiqueta = "Responder" }: { preguntas: PreguntaChat[]; alResponder: (r: RespuestaChat[]) => void; ocupado?: boolean; saltable?: boolean; etiqueta?: string }) {
  const [r, setR] = useState<RespuestaChat[]>(() => preguntas.map(() => ({ elegidas: [], texto: "" })));
  const directa = preguntas.length === 1 && !preguntas[0]!.varias && !preguntas[0]!.multilinea;
  const cambiar = (i: number, f: (x: RespuestaChat) => RespuestaChat) => setR((a) => a.map((x, j) => (j === i ? f(x) : x)));
  const alguna = r.some((x) => x.elegidas.length || x.texto.trim());
  return (
    <form
      className="chat-opciones"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (alguna && !ocupado) alResponder(r);
      }}
    >
      {preguntas.map((p, i) => (
        <fieldset key={i} className="chat-pregunta">
          <legend>{p.pregunta}</legend>
          {p.opciones.length > 0 && (
            <div className="chat-chips" role={p.varias ? "group" : "radiogroup"} aria-label={p.pregunta}>
              {p.opciones.map((o) => {
                const sel = r[i]!.elegidas.includes(o.valor);
                return (
                  <button
                    key={o.valor}
                    type="button"
                    className={`chip${sel ? " chip-activo" : ""}`}
                    role={p.varias ? "checkbox" : "radio"}
                    aria-checked={sel}
                    disabled={ocupado}
                    onClick={() => {
                      if (directa && !p.libre) {
                        alResponder([{ elegidas: [o.valor], texto: "" }]);
                        return;
                      }
                      cambiar(i, (x) => ({ ...x, elegidas: p.varias ? (sel ? x.elegidas.filter((v) => v !== o.valor) : [...x.elegidas, o.valor]) : sel ? [] : [o.valor] }));
                    }}
                  >
                    {p.varias && <span className="chip-casilla">{sel && <Check size={11} />}</span>}
                    {o.texto}
                  </button>
                );
              })}
            </div>
          )}
          {p.multilinea ? (
            <textarea className="entrada" rows={3} value={r[i]!.texto} placeholder={p.libre ?? "O escríbelo con tus palabras"} aria-label={`${p.pregunta} (texto)`} disabled={ocupado} onChange={(e) => cambiar(i, (x) => ({ ...x, texto: e.target.value }))} />
          ) : (
            <input className="entrada" value={r[i]!.texto} placeholder={p.libre ?? "O escríbelo con tus palabras"} aria-label={`${p.pregunta} (texto)`} disabled={ocupado} onChange={(e) => cambiar(i, (x) => ({ ...x, texto: e.target.value }))} />
          )}
        </fieldset>
      ))}
      <div className="chat-acciones">
        {saltable && (
          <button type="button" className="boton-secundario" disabled={ocupado} onClick={() => alResponder(preguntas.map(() => ({ elegidas: [], texto: "" })))}>
            Saltar
          </button>
        )}
        <button type="submit" className="boton" disabled={!alguna || ocupado}>
          <Send size={13} /> {etiqueta}
        </button>
      </div>
    </form>
  );
}

/** Texto de unas respuestas para el chat de la IA: «¿Pregunta? → a, b; lo escrito». */
export function respuestasComoMensaje(preguntas: PreguntaChat[], r: RespuestaChat[]): string {
  return preguntas
    .map((p, i) => {
      const x = r[i]!;
      const textos = x.elegidas.map((v) => p.opciones.find((o) => o.valor === v)?.texto ?? v);
      const partes = [...textos, x.texto.trim()].filter(Boolean);
      return partes.length ? `${p.pregunta} → ${partes.join(", ")}` : "";
    })
    .filter(Boolean)
    .join("\n");
}
