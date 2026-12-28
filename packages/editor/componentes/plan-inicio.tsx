"use client";
/**
 * Empezar el plan con un chat de opciones (IA-APP-COMPLETA.md §4.3): para qué es la app, quién la usa, dónde
 * trabaja, qué hace y con qué datos. Sin IA es un guion fijo (modelo › plan-inicio) y acaba en la propuesta
 * automática; con IA, lo contestado se le pasa para que proponga el plan (proponer_plan).
 */
import { planDeRespuestas, responderInicio, respuestasComoTexto, rolesNuevosComoApp, siguientePreguntaInicio, NOMBRES_TIPO_PAGINA, type App, type PlanApp, type PreguntaInicio, type RespuestasInicio } from "@velneo-builder/modelo";
import { Check, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useEditor } from "./estado";
import { pedirIA } from "./ia";
import { PreguntasChat } from "./opciones-chat";

interface Turno {
  pregunta: PreguntaInicio;
  respuesta: string;
}

export function ChatInicioPlan({ alUsar, alCancelar }: { alUsar: (p: PlanApp, roles: App["roles"] | null) => void; alCancelar: () => void }) {
  const { app, esquema, hacer } = useEditor();
  const [r, setR] = useState<RespuestasInicio>({});
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [hayIA, setHayIA] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const pregunta = useMemo(() => siguientePreguntaInicio(app.app, esquema, r), [app.app, esquema, r]);
  const propuesta = useMemo(() => (pregunta ? null : planDeRespuestas(app.app, esquema, r)), [pregunta, app.app, esquema, r]);

  useEffect(() => {
    fetch("/api/ia")
      .then((x) => x.json())
      .then((d: { disponible?: boolean }) => setHayIA(!!d.disponible))
      .catch(() => setHayIA(false));
  }, []);
  useEffect(() => {
    fin.current?.scrollIntoView?.({ block: "end" });
  }, [turnos.length, pregunta]);

  const responder = (p: PreguntaInicio, elegidas: string[], texto: string) => {
    const textos = elegidas.map((v) => p.opciones.find((o) => o.valor === v)?.texto ?? v);
    const dicho = [...textos, texto.trim()].filter(Boolean).join(", ");
    setTurnos((t) => [...t, { pregunta: p, respuesta: dicho || "(saltado)" }]);
    setR((x) => responderInicio(x, p, elegidas, texto, { app: app.app, esquema }));
  };

  return (
    <section className="plan plan-chat" aria-label="Empezar el plan">
      <header className="plan-barra">
        <h2>Empezar el plan</h2>
        <button type="button" className="boton-secundario" onClick={alCancelar}>
          Volver
        </button>
        {turnos.length > 0 && (
          <button
            type="button"
            className="boton-secundario"
            onClick={() => {
              setR({});
              setTurnos([]);
            }}
          >
            <RotateCcw size={13} /> Empezar de nuevo
          </button>
        )}
      </header>
      <div className="chat-plan">
        <div className="ia-msg ia-asistente">Te hago unas preguntas para montar el guion de la app. Elige o escribe; lo que no sepas, sáltalo.</div>
        {turnos.map((t, i) => (
          <div key={i} className="chat-turno">
            <div className="ia-msg ia-asistente">{t.pregunta.pregunta}</div>
            <div className="ia-msg ia-usuario">{t.respuesta}</div>
          </div>
        ))}
        {pregunta && (
          <div className="ia-msg ia-asistente" key={`${pregunta.clave}-${pregunta.rol ?? ""}-${turnos.length}`}>
            {pregunta.ayuda && <p className="prop-ayuda">{pregunta.ayuda}</p>}
            <PreguntasChat
              preguntas={[
                {
                  pregunta: pregunta.pregunta,
                  opciones: pregunta.opciones,
                  varias: pregunta.varias,
                  ...(pregunta.libre ? { libre: pregunta.clave === "tareas" ? "Una tarea por línea" : "Escríbelo con tus palabras", multilinea: pregunta.clave === "tareas" } : {}),
                },
              ]}
              saltable={pregunta.saltable}
              etiqueta="Siguiente"
              alResponder={([x]) => responder(pregunta, x!.elegidas, x!.texto)}
            />
          </div>
        )}
        {propuesta && (
          <div className="ia-msg ia-asistente ia-plan" aria-label="Propuesta del plan">
            <p>{propuesta.modulos.length ? `Con lo que me has contado, propongo ${propuesta.modulos.length} módulo${propuesta.modulos.length === 1 ? "" : "s"} agrupando las tablas por sus relaciones:` : "No hay esquema importado: guardo el objetivo y las personas, y los módulos los añades tú."}</p>
            {propuesta.modulos.map((m) => (
              <div key={m.id} className="ia-plan-modulo">
                <strong>{m.titulo}</strong>
                <ul>
                  {m.paginas.map((p) => (
                    <li key={p.id}>
                      {p.titulo} <span className="prop-ayuda">· {NOMBRES_TIPO_PAGINA[p.tipo]}{p.tabla ? ` de ${p.tabla}` : ""}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="ia-acciones">
              <button type="button" className="boton" onClick={() => alUsar(propuesta, rolesNuevosComoApp(app.app, r))}>
                <Check size={14} /> Usar este plan
              </button>
              {hayIA && (
                <button type="button" className="boton boton-secundario" onClick={() => {
                    // Los roles nuevos se crean ya, para que el plan de la IA pueda usarlos.
                    const roles = rolesNuevosComoApp(app.app, r);
                    if (roles) hacer([{ op: "cambiarApp", ruta: ["roles"], valor: roles }], "Roles nuevos del plan");
                    pedirIA(`Propón el plan de la app con proponer_plan. Esto es lo que me han contado:\n${respuestasComoTexto(app.app, r)}`);
                  }} title="La IA propone módulos, paneles e inicios con lo que has contado">
                  <Sparkles size={14} /> Que lo proponga la IA
                </button>
              )}
            </div>
            {(() => {
              const roles = rolesNuevosComoApp(app.app, r);
              const nuevos = roles?.slice(app.app.roles.length) ?? [];
              return nuevos.length ? (
                <p className="prop-ayuda">
                  Se crean los roles {nuevos.map((x) => `«${x.nombre}»`).join(", ")}. Pon su clave de Velneo en el .env de la app ({nuevos.map((x) => `${x.apiKeyEnv}=…`).join(", ")}); para probar, puede ser la misma que la de admin.
                </p>
              ) : null;
            })()}
            <p className="prop-ayuda">Después lo cambias a mano en la pestaña Plan: módulos, páginas, roles e inicios.</p>
          </div>
        )}
        <div ref={fin} />
      </div>
    </section>
  );
}
