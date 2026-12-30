"use client";
/**
 * Generador por intención (GENERADOR-IA.md): chat con la IA. Lo que propone llega como OPERACIONES ya validadas;
 * se ve en la vista previa (un borrador aparte en el runtime) y «Aceptar» lo aplica en un solo paso de deshacer.
 * Nada se aplica sin que el desarrollador lo acepte.
 */
import { AlertTriangle, BookOpen, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, Copy, Database, Download, Hand, Loader2, Network, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { aplicarOperaciones, euros, rolesQueFaltan, declaradoDeApp, estadoTareas, generarTodo, mezclarDeclarado, NOMBRES_TIPO_PAGINA, type PlanApp, type PreguntaConOpciones, tareasComoTexto, validarApp, type DeclaradoVelneo, type EstadoTarea, type Impacto, type Operacion, type Problema, type TareaVelneo } from "@velneo-builder/modelo";
import { accionActualizarEsquema, accionGastoIA, enviarBorrador } from "@/app/acciones";
import { useEditor } from "./estado";
import { descargarTexto } from "@/lib/descargar";
import { Ventana } from "./ventana";
import { PreguntasChat, respuestasComoMensaje, type PreguntaChat } from "./opciones-chat";

/** Otras partes del editor (la vista Plan) abren el chat con una petición: `pedirIA("…")`. */
export const EVENTO_PEDIR_IA = "vframe:pedir-ia";
export function pedirIA(texto: string) {
  window.dispatchEvent(new CustomEvent(EVENTO_PEDIR_IA, { detail: texto }));
}
const comoPreguntasChat = (ps: PreguntaConOpciones[]): PreguntaChat[] => ps.map((p) => ({ pregunta: p.pregunta, opciones: p.opciones.map((o) => ({ valor: o, texto: o })), varias: p.varias }));

interface Propuesta {
  resumen: string;
  ops: Operacion[];
  creadas: string[];
  tocadas: string[];
  problemas: Problema[];
  tareasVelneo: TareaVelneo[];
  declarado: DeclaradoVelneo;
  impactos: Impacto[];
  notaIA?: string;
  esbozo: unknown;
}

type Entrada =
  | { rol: "usuario"; texto: string }
  | { rol: "asistente"; tipo: "propuesta"; propuesta: Propuesta; estado: "pendiente" | "aceptada" | "descartada" }
  | { rol: "asistente"; tipo: "preguntas"; resumen: string; preguntas: PreguntaConOpciones[]; respondida?: boolean }
  | { rol: "asistente"; tipo: "plan"; resumen: string; plan: PlanApp; avisos: string[]; estado: "pendiente" | "aceptada" | "descartada" }
  | { rol: "asistente"; tipo: "texto"; texto: string }
  | { rol: "asistente"; tipo: "error"; texto: string }
  /** Lo que gastó la petición anterior (no se le cuenta a la IA). */
  | { rol: "asistente"; tipo: "uso"; uso: UsoIA; ms: number };

export interface UsoIA {
  entrada: number;
  salida: number;
  cache: number;
  cacheEscrita?: number;
  llamadas?: number;
  costeUSD?: number;
  sinPrecio?: boolean;
}
const num = (n: number) => n.toLocaleString("es-ES");
/** Total de lo gastado en este chat (para medir cuánto cuesta una app). */
function totalUso(chat: Entrada[]) {
  const t = { peticiones: 0, entrada: 0, salida: 0, cache: 0, cacheEscrita: 0, llamadas: 0, ms: 0, costeUSD: 0 };
  for (const e of chat)
    if (e.rol === "asistente" && e.tipo === "uso") {
      t.peticiones++;
      t.entrada += e.uso.entrada;
      t.salida += e.uso.salida;
      t.cache += e.uso.cache;
      t.cacheEscrita += e.uso.cacheEscrita ?? 0;
      t.llamadas += e.uso.llamadas ?? 0;
      t.ms += e.ms;
      t.costeUSD += e.uso.costeUSD ?? 0;
    }
  return t;
}

const EJEMPLOS = [
  "Una pantalla de artículos con filtros por familia y un botón para recalcular precios",
  "Añade a esta página un botón que pida confirmación y lance un proceso",
  "Lista y ficha de artículos en el menú de Almacén, con alta rápida",
];

/** Lo que se le cuenta a la IA de lo hablado: peticiones, y de cada propuesta su resumen, esbozo y qué pasó. */
function historialParaIA(chat: Entrada[]): { rol: "usuario" | "asistente"; texto: string }[] {
  return chat.flatMap((e): { rol: "usuario" | "asistente"; texto: string }[] => {
    if (e.rol === "usuario") return [{ rol: "usuario" as const, texto: e.texto }];
    if (e.tipo === "propuesta")
      return [{ rol: "asistente" as const, texto: `${e.propuesta.resumen}\n(Propuesta ${e.estado === "aceptada" ? "ACEPTADA: ya está en la app" : e.estado === "descartada" ? "DESCARTADA" : "sin aceptar todavía; si piden cambios, entrega el esbozo completo corregido"})\nEsbozo: ${JSON.stringify(e.propuesta.esbozo)}` }];
    if (e.tipo === "preguntas") return [{ rol: "asistente" as const, texto: `${e.resumen}\n${e.preguntas.map((p) => `${p.pregunta}${p.opciones.length ? ` (opciones: ${p.opciones.join(" | ")})` : ""}`).join("\n")}` }];
    if (e.tipo === "plan") return [{ rol: "asistente" as const, texto: `${e.resumen}\n(Plan ${e.estado === "aceptada" ? "ACEPTADO: ya está en la app" : e.estado === "descartada" ? "DESCARTADO" : "sin aceptar todavía; si piden cambios, entrega el plan completo corregido con proponer_plan"})\nPlan: ${JSON.stringify(e.plan)}` }];
    if (e.tipo === "texto") return [{ rol: "asistente" as const, texto: e.texto }];
    return [];
  });
}

export function BotonIA() {
  const [abierto, setAbierto] = useState(false);
  // La conversación vive mientras el editor esté abierto (cerrar la ventana no la pierde).
  const [chat, setChat] = useState<Entrada[]>([]);
  const [inicial, setInicial] = useState<{ texto: string; n: number } | null>(null);
  useEffect(() => {
    const f = (ev: Event) => {
      setInicial((x) => ({ texto: String((ev as CustomEvent).detail ?? ""), n: (x?.n ?? 0) + 1 }));
      setAbierto(true);
    };
    window.addEventListener(EVENTO_PEDIR_IA, f);
    return () => window.removeEventListener(EVENTO_PEDIR_IA, f);
  }, []);
  return (
    <>
      <button type="button" className="boton boton-ia" onClick={() => setAbierto(true)} title="Crear o cambiar pantallas pidiéndolo con tus palabras">
        <Sparkles size={15} /> IA
      </button>
      {abierto && <VentanaIA chat={chat} setChat={setChat} inicial={inicial} alCerrar={() => setAbierto(false)} />}
    </>
  );
}

function VentanaIA({ chat, setChat, inicial, alCerrar }: { chat: Entrada[]; setChat: React.Dispatch<React.SetStateAction<Entrada[]>>; inicial: { texto: string; n: number } | null; alCerrar: () => void }) {
  const ed = useEditor();
  const [disponible, setDisponible] = useState<{ disponible: boolean; nombre?: string; motivo?: string } | null>(null);
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<string | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/ia")
      .then((r) => r.json())
      .then(setDisponible)
      .catch(() => setDisponible({ disponible: false, motivo: "No se puede consultar la IA" }));
  }, []);
  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [chat, estado]);
  useEffect(
    () => () => {
      cancelar.current?.abort();
    },
    [],
  );

  // Petición que llega de fuera (p. ej. «Pedir a la IA» en el plan): se envía en cuanto se sepa que hay IA.
  const enviadaInicial = useRef(0);
  useEffect(() => {
    if (!inicial || !disponible?.disponible || enviadaInicial.current === inicial.n || estado) return;
    enviadaInicial.current = inicial.n;
    void enviar(inicial.texto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial, disponible]);

  const pendiente = [...chat].reverse().find((e): e is Extract<Entrada, { tipo: "propuesta" }> => e.rol === "asistente" && e.tipo === "propuesta" && e.estado === "pendiente");

  const enviar = async (peticion: string) => {
    const t = peticion.trim();
    if (!t || estado) return;
    const historial = historialParaIA(chat);
    setChat((c) => [...c, { rol: "usuario", texto: t }]);
    setTexto("");
    setEstado("Enviando…");
    const ctl = new AbortController();
    cancelar.current = ctl;
    try {
      const r = await fetch("/api/ia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ appId: ed.appId, app: ed.app.app, paginas: ed.app.paginas, paginaAbierta: ed.pagina?.id, historial, peticion: t }),
        signal: ctl.signal,
      });
      if (!r.ok || !r.body) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setChat((c) => [...c, { rol: "asistente", tipo: "error", texto: d.error ?? `Error ${r.status}` }]);
        return;
      }
      const lector = r.body.getReader();
      const dec = new TextDecoder();
      let resto = "";
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        resto += dec.decode(value, { stream: true });
        const lineas = resto.split("\n");
        resto = lineas.pop() ?? "";
        for (const l of lineas) {
          if (!l.trim()) continue;
          const ev = JSON.parse(l) as { tipo: string; texto?: string; mensaje?: string; propuesta?: Propuesta; resumen?: string; preguntas?: PreguntaConOpciones[]; plan?: PlanApp; avisos?: string[]; uso?: UsoIA; ms?: number };
          if (ev.tipo === "estado") setEstado(ev.texto ?? "");
          else if (ev.tipo === "propuesta") setChat((c) => [...c.map((e) => (e.rol === "asistente" && e.tipo === "propuesta" && e.estado === "pendiente" ? { ...e, estado: "descartada" as const } : e)), { rol: "asistente", tipo: "propuesta", propuesta: ev.propuesta!, estado: "pendiente" }]);
          else if (ev.tipo === "preguntas") setChat((c) => [...c, { rol: "asistente", tipo: "preguntas", resumen: ev.resumen ?? "", preguntas: ev.preguntas ?? [] }]);
          else if (ev.tipo === "plan") setChat((c) => [...c.map((e) => (e.rol === "asistente" && e.tipo === "plan" && e.estado === "pendiente" ? { ...e, estado: "descartada" as const } : e)), { rol: "asistente", tipo: "plan", resumen: ev.resumen ?? "", plan: ev.plan!, avisos: ev.avisos ?? [], estado: "pendiente" }]);
          else if (ev.tipo === "texto") setChat((c) => [...c, { rol: "asistente", tipo: "texto", texto: ev.texto ?? "" }]);
          else if (ev.tipo === "uso" && ev.uso) setChat((c) => [...c, { rol: "asistente", tipo: "uso", uso: ev.uso!, ms: ev.ms ?? 0 }]);
          else if (ev.tipo === "error") setChat((c) => [...c, { rol: "asistente", tipo: "error", texto: ev.mensaje ?? "Error" }]);
        }
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setChat((c) => [...c, { rol: "asistente", tipo: "error", texto: "Se ha cortado la conexión con el editor" }]);
    } finally {
      setEstado(null);
      cancelar.current = null;
    }
  };

  const marcar = (p: Propuesta, estado: "aceptada" | "descartada") => setChat((c) => c.map((e) => (e.rol === "asistente" && e.tipo === "propuesta" && e.propuesta === p ? { ...e, estado } : e)));

  const marcarPlan = (plan: PlanApp, estado: "aceptada" | "descartada") => setChat((c) => c.map((e) => (e.rol === "asistente" && e.tipo === "plan" && e.plan === plan ? { ...e, estado } : e)));
  const aceptarPlan = (plan: PlanApp) => {
    const nuevos = rolesQueFaltan(ed.app.app, plan);
    ed.hacer([...(nuevos.length ? [{ op: "cambiarApp" as const, ruta: ["roles"], valor: [...ed.app.app.roles, ...nuevos] }] : []), { op: "cambiarApp", ruta: ["plan"], valor: plan }], "IA: plan de la app");
    marcarPlan(plan, "aceptada");
  };
  const generarPlan = () => {
    const g = generarTodo(ed.app, ed.esquema);
    if (g.operaciones.length) ed.hacer(g.operaciones, "Generar todos los módulos", g.creadas[0] ? { tipo: "pagina", pagina: g.creadas[0] } : undefined);
    setChat((c) => [...c, { rol: "asistente", tipo: "texto", texto: g.operaciones.length ? `Hechas ${g.creadas.length} páginas (listas y fichas)${g.paraIA.length ? `; ${g.paraIA.length} son para la IA: pídelas desde la pestaña Plan` : ""}.${g.avisos.length ? ` Avisos: ${g.avisos.join("; ")}` : ""}` : `No había listas ni fichas pendientes.${g.avisos.length ? ` ${g.avisos.join("; ")}` : ""}` }]);
  };
  const verPlan = () => {
    ed.setCentro("plan");
    alCerrar();
  };
  const responder = (i: number, texto: string) => {
    setChat((c) => c.map((e, j) => (j === i && e.rol === "asistente" && e.tipo === "preguntas" ? { ...e, respondida: true } : e)));
    void enviar(texto);
  };

  const aceptar = (p: Propuesta) => {
    // Comprobar antes que encaja en la app actual (pudo cambiar mientras la IA pensaba).
    try {
      aplicarOperaciones(ed.app, p.ops);
    } catch (e) {
      setChat((c) => [...c, { rol: "asistente", tipo: "error", texto: `La app ha cambiado mientras tanto y la propuesta ya no encaja (${e instanceof Error ? e.message : String(e)}). Vuelve a pedirla.` }]);
      return;
    }
    const pagina = p.creadas[0] ?? p.tocadas[0];
    // Lo que pide en Velneo (procesos con su JS, campos, índices…) queda en la app hasta que el esquema lo tenga:
    // así la revisión del conjunto lo junta todo y no se pierde al cerrar el chat.
    const extra = p.declarado.procesos.length || p.declarado.cambios.length ? [{ op: "cambiarApp" as const, ruta: ["pendientesVelneo"], valor: mezclarDeclarado(declaradoDeApp(ed.app.app), p.declarado) }] : [];
    ed.hacer([...p.ops, ...extra], `IA: ${p.resumen.slice(0, 60) || "propuesta"}`, pagina ? { tipo: "pagina", pagina } : undefined);
    marcar(p, "aceptada");
  };

  return (
    <Ventana titulo="Crear con IA" sub={disponible?.disponible ? `${disponible.nombre} · solo ve la estructura (tablas, campos, páginas), nunca tus datos${(() => { const t = totalUso(chat); return t.peticiones ? ` · en este chat: ${t.peticiones} peticiones, ${euros(t.costeUSD)}, ${num(t.entrada + t.cache + t.cacheEscrita)} tokens de entrada (${num(t.cache)} de caché), ${num(t.salida)} de salida` : ""; })()}` : "Pide pantallas o cambios con tus palabras"} alCerrar={alCerrar} ancho={1180} pie={<PieIA ocupado={!!estado} alCancelar={() => cancelar.current?.abort()} />}>
      <div className="ia-cuerpo">
        <div className="ia-chat">
          <GastoIA />
          <div className="ia-mensajes" aria-live="polite">
            {disponible && !disponible.disponible && (
              <div className="ia-aviso">
                <AlertTriangle size={15} /> {disponible.motivo}
              </div>
            )}
            {chat.length === 0 && (
              <div className="ia-vacio">
                <Sparkles size={22} />
                <p>Describe la pantalla que quieres: qué datos, qué hace cada botón, quién la usa. La IA la monta con los componentes y comandos de VFRAME y el validador la comprueba antes de enseñártela.</p>
                <div className="ia-ejemplos">
                  {EJEMPLOS.map((e) => (
                    <button key={e} type="button" className="chip" onClick={() => setTexto(e)}>
                      {e}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {chat.map((e, i) => (
              <MensajeChat key={i} e={e} alAceptar={aceptar} alDescartar={(p) => marcar(p, "descartada")} alResponder={(t) => responder(i, t)} alPedir={(t) => void enviar(t)} alAceptarPlan={aceptarPlan} alDescartarPlan={(p) => marcarPlan(p, "descartada")} alGenerarPlan={generarPlan} alVerPlan={verPlan} ocupado={!!estado} />
            ))}
            {estado && (
              <div className="ia-estado">
                <Loader2 size={14} className="gira" /> {estado}
              </div>
            )}
            <div ref={fin} />
          </div>
          <form
            className="ia-entrada"
            onSubmit={(ev) => {
              ev.preventDefault();
              void enviar(texto);
            }}
          >
            <textarea
              className="entrada"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={pendiente ? "Pide un cambio a la propuesta, o describe otra cosa…" : ed.pagina ? `Qué quieres crear, o qué cambiar en ${ed.pagina.titulo ?? ed.pagina.id}…` : "Qué quieres crear…"}
              aria-label="Petición a la IA"
              rows={3}
              maxLength={4000}
              disabled={!disponible?.disponible}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void enviar(texto);
                }
              }}
            />
            <button type="submit" className="boton" disabled={!texto.trim() || !!estado || !disponible?.disponible} title="Enviar (Ctrl+Intro)">
              <Send size={15} /> Enviar
            </button>
          </form>
        </div>
        <VistaPropuesta propuesta={pendiente?.propuesta ?? null} />
      </div>
    </Ventana>
  );
}

function PieIA({ ocupado, alCancelar }: { ocupado: boolean; alCancelar: () => void }) {
  return (
    <>
      <span className="prop-ayuda">La IA propone y tú decides: nada cambia hasta que aceptas, y se deshace con Ctrl+Z.</span>
      {ocupado && (
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>
          <X size={14} /> Parar
        </button>
      )}
    </>
  );
}

function MensajeChat({ e, alAceptar, alDescartar, alResponder, alPedir, alAceptarPlan, alDescartarPlan, alGenerarPlan, alVerPlan, ocupado }: { e: Entrada; alAceptar: (p: Propuesta) => void; alDescartar: (p: Propuesta) => void; alResponder: (t: string) => void; alPedir: (t: string) => void; alAceptarPlan: (p: PlanApp) => void; alDescartarPlan: (p: PlanApp) => void; alGenerarPlan: () => void; alVerPlan: () => void; ocupado: boolean }) {
  if (e.rol === "usuario") return <div className="ia-msg ia-usuario">{e.texto}</div>;
  if (e.tipo === "uso")
    return (
      <div className="ia-uso" title="Coste aproximado (precios públicos de la API, en euros al cambio configurado) y tokens de esta petición. La caché leída cuesta un 5 % de la entrada; la escrita, un 25 % más.">
        <strong>{euros(e.uso.costeUSD)}</strong>
        {e.uso.sinPrecio ? " (+ modelos sin precio)" : ""} · {e.uso.llamadas ?? 0} llamada{e.uso.llamadas === 1 ? "" : "s"} · entrada {num(e.uso.entrada)} + caché {num(e.uso.cache)} leída{e.uso.cacheEscrita ? ` / ${num(e.uso.cacheEscrita)} escrita` : ""} · salida {num(e.uso.salida)} · {(e.ms / 1000).toFixed(1)} s
      </div>
    );
  if (e.tipo === "error")
    return (
      <div className="ia-msg ia-error" role="alert">
        <AlertTriangle size={14} /> {e.texto}
      </div>
    );
  if (e.tipo === "texto") return <div className="ia-msg ia-asistente">{e.texto}</div>;
  if (e.tipo === "preguntas") {
    const ps = comoPreguntasChat(e.preguntas);
    return (
      <div className="ia-msg ia-asistente">
        {e.resumen && <p>{e.resumen}</p>}
        {e.respondida ? (
          <ul className="ia-preguntas">
            {e.preguntas.map((q) => (
              <li key={q.pregunta}>{q.pregunta}</li>
            ))}
          </ul>
        ) : (
          <PreguntasChat preguntas={ps} ocupado={ocupado} alResponder={(r) => alResponder(respuestasComoMensaje(ps, r))} />
        )}
      </div>
    );
  }
  if (e.tipo === "plan") return <PlanPropuesto e={e} alAceptar={alAceptarPlan} alDescartar={alDescartarPlan} alGenerar={alGenerarPlan} alVerPlan={alVerPlan} />;
  const p = e.propuesta;
  const errores = p.problemas.filter((x) => x.nivel === "error");
  const avisos = p.problemas.filter((x) => x.nivel === "aviso");
  return (
    <div className={`ia-msg ia-asistente ia-propuesta estado-${e.estado}`} data-propuesta>
      <p className="ia-resumen">{p.resumen}</p>
      <div className="ia-cambios">
        {p.creadas.map((x) => (
          <span key={x} className="chip-mini chip-nueva">
            + {x}
          </span>
        ))}
        {p.tocadas.map((x) => (
          <span key={x} className="chip-mini">
            ✎ {x}
          </span>
        ))}
        <span className="chip-mini">{p.ops.length} cambios</span>
      </div>
      {errores.length > 0 && (
        <Plegable titulo={`${errores.length} problema${errores.length === 1 ? "" : "s"} sin resolver`} clase="ia-problemas" abierto>
          {errores.map((x, i) => (
            <li key={i}>
              {x.donde}: {x.mensaje}
            </li>
          ))}
        </Plegable>
      )}
      {avisos.length > 0 && (
        <Plegable titulo={`${avisos.length} aviso${avisos.length === 1 ? "" : "s"}`} clase="ia-avisos">
          {avisos.map((x, i) => (
            <li key={i}>{x.mensaje}</li>
          ))}
        </Plegable>
      )}
      {p.notaIA && <p className="ia-nota">{p.notaIA}</p>}
      <NuevosPropios esbozo={p.esbozo} />
      {p.impactos.length > 0 && (
        <div className="ia-impactos" data-impactos>
          <div className="ia-procesos-titulo">
            <Network size={14} /> Afecta también a otras partes de la app
          </div>
          <ul>
            {p.impactos.map((i) => (
              <li key={i.clave}>
                <span className={`chip-mini ${i.gravedad === "rompe" ? "chip-rompe" : "chip-aviso"}`}>{i.gravedad === "rompe" ? "rompe" : "conviene"}</span> {i.mensaje}
                <button type="button" className="enlace" disabled={ocupado} onClick={() => alPedir(`Haz también esto, en la misma propuesta: ${i.sugerencia}`)} title={i.sugerencia}>
                  Hazlo también
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {p.tareasVelneo.length > 0 && <TareasVelneo propuesta={p} aceptada={e.estado === "aceptada"} />}
      {e.estado === "pendiente" ? (
        <div className="ia-botones">
          <button type="button" className="boton" onClick={() => alAceptar(p)} disabled={!p.ops.length}>
            <Check size={15} /> Aceptar
          </button>
          <button type="button" className="boton boton-secundario" onClick={() => alDescartar(p)}>
            Descartar
          </button>
        </div>
      ) : (
        <div className="ia-hecho">{e.estado === "aceptada" ? "Aceptada · Ctrl+Z para deshacer" : "Descartada"}</div>
      )}
    </div>
  );
}

function Plegable({ titulo, clase, abierto, children }: { titulo: string; clase: string; abierto?: boolean; children: React.ReactNode }) {
  const [a, setA] = useState(!!abierto);
  return (
    <div className={clase}>
      <button type="button" className="enlace" onClick={() => setA(!a)} aria-expanded={a}>
        {a ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {titulo}
      </button>
      {a && <ul>{children}</ul>}
    </div>
  );
}

const ICONO_ESTADO: Record<EstadoTarea, React.ReactNode> = {
  hecha: <CheckCircle2 size={15} className="tarea-hecha" aria-label="Hecho" />,
  pendiente: <Circle size={15} className="tarea-pendiente" aria-label="Pendiente" />,
  aMano: <Hand size={15} className="tarea-amano" aria-label="Compruébalo tú" />,
};

/**
 * «Qué hacer en Velneo para que funcione»: lo que la IA ha dicho que hay que crear (con su especificación) y los
 * permisos que les faltan a los roles. Tras hacerlo, «Actualizar esquema» vuelve a leer Velneo y marca lo hecho.
 */
function TareasVelneo({ propuesta, aceptada }: { propuesta: Propuesta; aceptada: boolean }) {
  const ed = useEditor();
  const router = useRouter();
  const [actualizando, iniciar] = useTransition();
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string[] } | null>(null);
  const [copiado, setCopiado] = useState(false);
  // El estado se calcula contra la app con la propuesta (aceptada: la del editor; si no, la del editor + la propuesta).
  const estados = useMemo(() => {
    if (!resultado?.ok) return null;
    try {
      const app = aceptada ? ed.app : aplicarOperaciones(ed.app, propuesta.ops).app;
      return estadoTareas(propuesta.tareasVelneo, app.app, ed.esquema, validarApp(app, ed.esquema), propuesta.declarado);
    } catch {
      return null;
    }
  }, [resultado, aceptada, ed.app, ed.esquema, propuesta]);
  const pendientes = estados ? [...estados.values()].filter((v) => v === "pendiente").length : null;
  const actualizar = () =>
    iniciar(async () => {
      const r = await accionActualizarEsquema(ed.appId);
      setResultado(r.ok ? { ok: true, texto: r.cambios } : { ok: false, texto: [r.mensaje] });
      // El editor vuelve a leer la app y el esquema del servidor sin perder lo que no está guardado.
      if (r.ok) router.refresh();
    });
  const copiar = () => {
    void navigator.clipboard?.writeText(`Para que funcione «${propuesta.resumen}»:\n\n${tareasComoTexto(propuesta.tareasVelneo)}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };
  return (
    <div className="ia-procesos" data-tareas-velneo>
      <div className="ia-procesos-titulo">
        <Database size={14} /> Qué hacer en Velneo para que funcione
        {pendientes !== null && <span className={`chip-mini ${pendientes ? "chip-aviso" : "chip-nueva"}`}>{pendientes ? `faltan ${pendientes}` : "todo hecho"}</span>}
      </div>
      <ol className="ia-tareas">
        {propuesta.tareasVelneo.map((t) => (
          <li key={t.clave}>
            <details>
              <summary>
                {estados?.get(t.clave) && ICONO_ESTADO[estados.get(t.clave)!]} {t.titulo}
              </summary>
              <ul>
                {t.pasos.map((x, i) => (
                  <li key={i} className={x.startsWith("  ") ? "paso-codigo" : ""}>
                    {x.startsWith("  ") ? x.slice(2) : x}
                  </li>
                ))}
              </ul>
              {t.fichero && (
                <button type="button" className="boton-secundario ia-fichero" onClick={() => descargarTexto(t.fichero!.nombre, t.fichero!.contenido)}>
                  <Download size={12} /> Descargar {t.fichero.nombre}
                </button>
              )}
              {t.porque && <div className="prop-ayuda">Porque: {t.porque}</div>}
              {t.doc?.map((u) => (
                <a key={u} className="ia-doc" href={u.replace(/\.md$/, "")} target="_blank" rel="noopener noreferrer">
                  <BookOpen size={12} /> Documentación de Velneo: {decodeURIComponent(u.replace(/^https:\/\/doc\.velneo\.com\//, "").replace(/\.md$/, "")).split("/").slice(-2).join(" › ")}
                </a>
              ))}
            </details>
          </li>
        ))}
      </ol>
      <div className="ia-tareas-botones">
        <button type="button" className="enlace" onClick={copiar}>
          <Copy size={12} /> {copiado ? "Copiado" : "Copiar las instrucciones"}
        </button>
        <button type="button" className="boton boton-secundario" onClick={actualizar} disabled={actualizando} title="Cuando lo hayas hecho en Velneo: vuelve a leer tablas, procesos y permisos y comprueba qué falta">
          {actualizando ? <Loader2 size={13} className="gira" /> : <RefreshCw size={13} />} Ya está en Velneo: actualizar esquema
        </button>
      </div>
      {resultado && (
        <div className={resultado.ok ? "prop-ayuda" : "ia-aviso"} role="status">
          {resultado.ok ? `Esquema actualizado. ${resultado.texto.join(" · ")}` : resultado.texto[0]}
        </div>
      )}
    </div>
  );
}

/** Vista previa de la propuesta: la app con las operaciones aplicadas, en un borrador aparte del runtime. */
function VistaPropuesta({ propuesta }: { propuesta: Propuesta | null }) {
  const ed = useEditor();
  const paginas = useMemo(() => (propuesta ? [...propuesta.creadas, ...propuesta.tocadas] : []), [propuesta]);
  const [pagina, setPagina] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const [alto, setAlto] = useState(900);
  // El runtime (modo diseño) no tiene barra de desplazamiento: dice su alto y el marco crece; se desplaza aquí.
  useEffect(() => {
    const h = (ev: MessageEvent) => {
      const d = ev.data as { vf?: string; alto?: number } | null;
      if (ev.source === marco.current?.contentWindow && d?.vf === "medidas" && typeof d.alto === "number") setAlto(Math.max(400, Math.min(d.alto, 20000)));
    };
    window.addEventListener("message", h);
    return () => window.removeEventListener("message", h);
  }, []);
  useEffect(() => {
    setPagina(paginas[0] ?? null);
  }, [paginas]);
  useEffect(() => {
    if (!propuesta) return;
    let vivo = true;
    let app;
    try {
      app = aplicarOperaciones(ed.app, propuesta.ops).app;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setError(null);
    void enviarBorrador(ed.appId, tokenRef.current, app.app as unknown as Record<string, unknown>, app.paginas as unknown as Record<string, unknown>[]).then((r) => {
      if (!vivo) return;
      if (r.ok) {
        tokenRef.current = r.token;
        setToken(`${r.token}|${Date.now()}`);
      } else setError(r.mensaje);
    });
    return () => {
      vivo = false;
    };
  }, [propuesta, ed.app, ed.appId]);
  if (!propuesta)
    return (
      <div className="ia-vista ia-vista-vacia">
        <p>Aquí verás la propuesta funcionando antes de aceptarla.</p>
      </div>
    );
  const t = token?.split("|")[0];
  return (
    <div className="ia-vista">
      {paginas.length > 1 && (
        <div className="ia-vista-paginas" role="tablist">
          {paginas.map((p) => (
            <button key={p} type="button" role="tab" aria-selected={p === pagina} className={`chip ${p === pagina ? "activo" : ""}`} onClick={() => setPagina(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
      {error ? <div className="ia-aviso">{error}</div> : t && pagina ? <div className="ia-vista-scroll">
          <iframe ref={marco} key={`${token}|${pagina}`} className="ia-marco" style={{ height: alto }} title="Vista previa de la propuesta" src={`${ed.runtimeUrl}/vf-diseno/${t}/${encodeURIComponent(pagina)}?datos=muestra`} />
        </div> : <div className="ia-vista-vacia"><Loader2 size={16} className="gira" /></div>}
    </div>
  );
}

function PlanPropuesto({ e, alAceptar, alDescartar, alGenerar, alVerPlan }: { e: Extract<Entrada, { tipo: "plan" }>; alAceptar: (p: PlanApp) => void; alDescartar: (p: PlanApp) => void; alGenerar: () => void; alVerPlan: () => void }) {
  const p = e.plan;
  return (
    <div className="ia-msg ia-asistente ia-plan" aria-label="Plan propuesto">
      {e.resumen && <p>{e.resumen}</p>}
      {p.objetivo && (
        <p>
          <strong>Objetivo:</strong> {p.objetivo}
        </p>
      )}
      {p.personas.length > 0 && (
        <ul className="ia-plan-personas">
          {p.personas.map((x) => (
            <li key={x.rol}>
              <strong>{x.rol}</strong>
              {x.dispositivo ? ` (${x.dispositivo})` : ""}: {x.tareas.join("; ") || "—"}
            </li>
          ))}
        </ul>
      )}
      {p.modulos.map((m) => (
        <div key={m.id} className="ia-plan-modulo">
          <strong>{m.titulo}</strong>
          {m.roles.length > 0 && <span className="prop-ayuda"> · {m.roles.join(", ")}</span>}
          <ul>
            {m.paginas.map((x) => (
              <li key={x.id}>
                {x.titulo} <span className="prop-ayuda">· {NOMBRES_TIPO_PAGINA[x.tipo]}{x.tabla ? ` de ${x.tabla}` : ""}{x.para ? ` · ${x.para}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {e.avisos.length > 0 && (
        <Plegable titulo={`${e.avisos.length} aviso${e.avisos.length === 1 ? "" : "s"}`} clase="ia-problemas">
          <ul>
            {e.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Plegable>
      )}
      {e.estado === "pendiente" ? (
        <div className="ia-acciones">
          <button type="button" className="boton" onClick={() => alAceptar(p)}>
            <Check size={14} /> Usar este plan
          </button>
          <button type="button" className="boton boton-secundario" onClick={() => alDescartar(p)}>
            Descartar
          </button>
        </div>
      ) : (
        e.estado === "aceptada" ? (
          <div className="ia-acciones">
            <span className="prop-ayuda">Plan guardado.</span>
            <button type="button" className="boton" onClick={alGenerar} title="Listas y fichas de todos los módulos, sin IA; los paneles e inicios se piden luego desde el plan">
              <Check size={14} /> Generar ahora las listas y fichas
            </button>
            <button type="button" className="boton boton-secundario" onClick={alVerPlan}>
              Ver el plan
            </button>
          </div>
        ) : (
          <p className="prop-ayuda">Descartado.</p>
        )
      )}
    </div>
  );
}

/** Lo que la IA crea para esta app porque falta en el catálogo (se acepta con la propuesta; se ve en «Propios»). */
function NuevosPropios({ esbozo }: { esbozo: unknown }) {
  const e = (esbozo ?? {}) as { componentesNuevos?: Record<string, { porQue?: string; definicion?: { nombre?: string; tipo?: string } }>; comandosNuevos?: Record<string, { porQue?: string; definicion?: { nombre?: string } }> };
  const lista = [
    ...Object.entries(e.componentesNuevos ?? {}).map(([id, x]) => ({ id, clase: x.definicion?.tipo === "html" ? "Componente HTML aislado" : "Componente compuesto", nombre: x.definicion?.nombre ?? id, porQue: x.porQue ?? "" })),
    ...Object.entries(e.comandosNuevos ?? {}).map(([id, x]) => ({ id, clase: "Comando propio", nombre: x.definicion?.nombre ?? id, porQue: x.porQue ?? "" })),
  ];
  if (!lista.length) return null;
  return (
    <div className="ia-nuevos" aria-label="Lo nuevo para esta app">
      <strong>Crea para esta app {lista.length === 1 ? "algo que no está" : `${lista.length} cosas que no están`} en el catálogo:</strong>
      <ul>
        {lista.map((x) => (
          <li key={x.id}>
            <span className="chip-mini chip-nuevo">{x.clase}</span> <strong>{x.nombre}</strong> <code>{x.id}</code>
            {x.porQue && <div className="prop-ayuda">{x.porQue}</div>}
          </li>
        ))}
      </ul>
      <div className="prop-ayuda">Si aceptas, quedan en la pestaña «Propios», disponibles en toda la app.</div>
    </div>
  );
}

/** Gasto de la IA en esta app (registro del servidor): hoy frente al tope diario, por día y las últimas peticiones. */
function GastoIA() {
  const { appId } = useEditor();
  const [d, setD] = useState<Awaited<ReturnType<typeof accionGastoIA>> | null>(null);
  return (
    <details className="ia-gasto" onToggle={async (e) => (e.currentTarget as HTMLDetailsElement).open && setD(await accionGastoIA(appId))}>
      <summary>Gasto de la IA en esta app</summary>
      {d ? (
        <div className="ia-gasto-cuerpo">
          <p>
            Hoy: <strong>{euros(d.hoyUSD, d.limites.cambio)}</strong> de {d.limites.diarioEUR.toFixed(2).replace(".", ",")} € · aviso por petición a {d.limites.avisoEUR.toFixed(2).replace(".", ",")} €, tope {d.limites.topeEUR.toFixed(2).replace(".", ",")} €
          </p>
          {d.porDia.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Día</th>
                  <th>Peticiones</th>
                  <th>Coste</th>
                </tr>
              </thead>
              <tbody>
                {d.porDia.slice(0, 10).map((x) => (
                  <tr key={x.dia}>
                    <td>{x.dia}</td>
                    <td>{x.peticiones}</td>
                    <td>{euros(x.costeUSD, d.limites.cambio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {d.ultimas.length > 0 && (
            <table aria-label="Últimas peticiones a la IA">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th>Modelo</th>
                  <th>Resultado</th>
                  <th>Llamadas</th>
                  <th>Coste</th>
                  <th>Tiempo</th>
                </tr>
              </thead>
              <tbody>
                {d.ultimas.map((x, i) => (
                  <tr key={i}>
                    <td>{new Date(x.cuando).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}</td>
                    <td>{x.modelo.replace(/^claude-/, "")}</td>
                    <td>
                      {x.resultado}
                      {x.errores ? ` (${x.errores} errores)` : ""}
                    </td>
                    <td>{x.llamadas}</td>
                    <td>{euros(x.costeUSD, d.limites.cambio)}</td>
                    <td>{(x.ms / 1000).toFixed(1)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!d.ultimas.length && <p className="prop-ayuda">Aún no hay peticiones registradas.</p>}
          <p className="prop-ayuda">El registro guarda solo cifras (modelo, tokens, coste, tiempo y resultado), nunca lo que pides ni tus datos.</p>
        </div>
      ) : (
        <p className="prop-ayuda">Cargando…</p>
      )}
    </details>
  );
}
