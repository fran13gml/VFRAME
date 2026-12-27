"use client";
/**
 * Generador por intención (GENERADOR-IA.md): chat con la IA. Lo que propone llega como OPERACIONES ya validadas;
 * se ve en la vista previa (un borrador aparte en el runtime) y «Aceptar» lo aplica en un solo paso de deshacer.
 * Nada se aplica sin que el desarrollador lo acepte.
 */
import { AlertTriangle, BookOpen, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, Copy, Database, Download, Hand, Loader2, Network, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { aplicarOperaciones, estadoTareas, tareasComoTexto, validarApp, type DeclaradoVelneo, type EstadoTarea, type Impacto, type Operacion, type Problema, type TareaVelneo } from "@velneo-builder/modelo";
import { accionActualizarEsquema, enviarBorrador } from "@/app/acciones";
import { useEditor } from "./estado";
import { descargarTexto } from "@/lib/descargar";
import { Ventana } from "./ventana";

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
  | { rol: "asistente"; tipo: "preguntas"; resumen: string; preguntas: string[] }
  | { rol: "asistente"; tipo: "texto"; texto: string }
  | { rol: "asistente"; tipo: "error"; texto: string };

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
    if (e.tipo === "preguntas") return [{ rol: "asistente" as const, texto: `${e.resumen}\n${e.preguntas.join("\n")}` }];
    if (e.tipo === "texto") return [{ rol: "asistente" as const, texto: e.texto }];
    return [];
  });
}

export function BotonIA() {
  const [abierto, setAbierto] = useState(false);
  // La conversación vive mientras el editor esté abierto (cerrar la ventana no la pierde).
  const [chat, setChat] = useState<Entrada[]>([]);
  return (
    <>
      <button type="button" className="boton boton-ia" onClick={() => setAbierto(true)} title="Crear o cambiar pantallas pidiéndolo con tus palabras">
        <Sparkles size={15} /> IA
      </button>
      {abierto && <VentanaIA chat={chat} setChat={setChat} alCerrar={() => setAbierto(false)} />}
    </>
  );
}

function VentanaIA({ chat, setChat, alCerrar }: { chat: Entrada[]; setChat: React.Dispatch<React.SetStateAction<Entrada[]>>; alCerrar: () => void }) {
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
          const ev = JSON.parse(l) as { tipo: string; texto?: string; mensaje?: string; propuesta?: Propuesta; resumen?: string; preguntas?: string[] };
          if (ev.tipo === "estado") setEstado(ev.texto ?? "");
          else if (ev.tipo === "propuesta") setChat((c) => [...c.map((e) => (e.rol === "asistente" && e.tipo === "propuesta" && e.estado === "pendiente" ? { ...e, estado: "descartada" as const } : e)), { rol: "asistente", tipo: "propuesta", propuesta: ev.propuesta!, estado: "pendiente" }]);
          else if (ev.tipo === "preguntas") setChat((c) => [...c, { rol: "asistente", tipo: "preguntas", resumen: ev.resumen ?? "", preguntas: ev.preguntas ?? [] }]);
          else if (ev.tipo === "texto") setChat((c) => [...c, { rol: "asistente", tipo: "texto", texto: ev.texto ?? "" }]);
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

  const aceptar = (p: Propuesta) => {
    // Comprobar antes que encaja en la app actual (pudo cambiar mientras la IA pensaba).
    try {
      aplicarOperaciones(ed.app, p.ops);
    } catch (e) {
      setChat((c) => [...c, { rol: "asistente", tipo: "error", texto: `La app ha cambiado mientras tanto y la propuesta ya no encaja (${e instanceof Error ? e.message : String(e)}). Vuelve a pedirla.` }]);
      return;
    }
    const pagina = p.creadas[0] ?? p.tocadas[0];
    ed.hacer(p.ops, `IA: ${p.resumen.slice(0, 60) || "propuesta"}`, pagina ? { tipo: "pagina", pagina } : undefined);
    marcar(p, "aceptada");
  };

  return (
    <Ventana titulo="Crear con IA" sub={disponible?.disponible ? `${disponible.nombre} · solo ve la estructura (tablas, campos, páginas), nunca tus datos` : "Pide pantallas o cambios con tus palabras"} alCerrar={alCerrar} ancho={1180} pie={<PieIA ocupado={!!estado} alCancelar={() => cancelar.current?.abort()} />}>
      <div className="ia-cuerpo">
        <div className="ia-chat">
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
              <MensajeChat key={i} e={e} alAceptar={aceptar} alDescartar={(p) => marcar(p, "descartada")} alResponder={(t) => setTexto(t)} alPedir={(t) => void enviar(t)} ocupado={!!estado} />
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

function MensajeChat({ e, alAceptar, alDescartar, alResponder, alPedir, ocupado }: { e: Entrada; alAceptar: (p: Propuesta) => void; alDescartar: (p: Propuesta) => void; alResponder: (t: string) => void; alPedir: (t: string) => void; ocupado: boolean }) {
  if (e.rol === "usuario") return <div className="ia-msg ia-usuario">{e.texto}</div>;
  if (e.tipo === "error")
    return (
      <div className="ia-msg ia-error" role="alert">
        <AlertTriangle size={14} /> {e.texto}
      </div>
    );
  if (e.tipo === "texto") return <div className="ia-msg ia-asistente">{e.texto}</div>;
  if (e.tipo === "preguntas")
    return (
      <div className="ia-msg ia-asistente">
        {e.resumen && <p>{e.resumen}</p>}
        <ul className="ia-preguntas">
          {e.preguntas.map((q) => (
            <li key={q}>
              <button type="button" className="enlace" onClick={() => alResponder(`${q} → `)}>
                {q}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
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
