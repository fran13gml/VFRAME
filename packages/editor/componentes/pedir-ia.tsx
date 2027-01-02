"use client";
/**
 * La IA donde trabajas (IA-EN-CONTEXTO.md): una caja de una línea con el ámbito como chip («Página · Entregas»,
 * «Evento · GUARDAR», «Componente · rejilla») y la tarjeta de la propuesta, igual en todas partes. Lo propuesto se
 * enseña en su sitio (el lienzo, las líneas del evento, el panel) hasta que se acepta o se descarta; «Aceptar» es un
 * solo paso de deshacer. «Explícamelo» pide solo texto (modelo pequeño). En el editor de fórmulas, «Descríbela»
 * devuelve una fórmula ya compilada. Ctrl+I lleva a la caja del sitio en que estés.
 */
import { AlertTriangle, BookOpen, Check, ChevronDown, ChevronRight, Loader2, Sparkles, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { aplicarOperaciones, buscarNodo, claveAmbito, clasificarOperaciones, declaradoDeApp, describirOperacion, diferenciaLineas, diferenciaNodo, euros, lineasVelneo, mezclarDeclarado, type AmbitoIA, type Operacion } from "@velneo-builder/modelo";
import { anotarTurno, historialDe, ponerCoste, ponerPropuesta, quitarPropuesta, usePropuestaEnCurso, type PropuestaIAContexto } from "@/lib/ia/en-curso";
import { useEditor } from "./estado";

/** Lleva a la caja de la IA del sitio en que estés; si no hay ninguna, abre el chat grande. */
export const EVENTO_FOCO_IA = "vframe:foco-ia";

type Disponible = { disponible: boolean; nombre?: string; motivo?: string };
let consultaIA: Promise<Disponible> | null = null;
const iaDisponible = () =>
  (consultaIA ??= fetch("/api/ia")
    .then((r) => r.json() as Promise<Disponible>)
    .catch(() => ({ disponible: false, motivo: "No se puede consultar la IA" })));
export function useIADisponible() {
  const [d, setD] = useState<Disponible | null>(null);
  useEffect(() => {
    let vivo = true;
    void iaDisponible().then((x) => vivo && setD(x));
    return () => {
      vivo = false;
    };
  }, []);
  return d;
}

type Editor = ReturnType<typeof useEditor>;

/**
 * Aplica una propuesta de la IA en un solo paso de deshacer. Comprueba antes que encaja en la app actual (pudo
 * cambiar mientras la IA pensaba). Lo que pide en Velneo queda en la app (pendientesVelneo). Devuelve el error, si
 * no encaja.
 */
export function aceptarPropuestaIA(ed: Editor, p: Pick<PropuestaIAContexto, "ops" | "resumen" | "declarado">, seleccionar?: Parameters<Editor["hacer"]>[2]): string | null {
  try {
    aplicarOperaciones(ed.app, p.ops);
  } catch (e) {
    return `La app ha cambiado mientras tanto y la propuesta ya no encaja (${e instanceof Error ? e.message : String(e)}). Vuelve a pedirla.`;
  }
  const extra = p.declarado.procesos.length || p.declarado.cambios.length ? [{ op: "cambiarApp" as const, ruta: ["pendientesVelneo"], valor: mezclarDeclarado(declaradoDeApp(ed.app.app), p.declarado) }] : [];
  ed.hacer([...p.ops, ...extra], `IA: ${p.resumen.slice(0, 60) || "propuesta"}`, seleccionar);
  return null;
}

// ---------------------------------------------------------------- la petición (común a las cajas)

interface Respuestas {
  propuesta?: (p: PropuestaIAContexto) => void;
  formula?: (f: { formula: string; explicacion: string }) => void;
  texto: (t: string) => void;
  error: (t: string) => void;
}

/** Manda una petición con ámbito a /api/ia y reparte lo que llega. Lleva lo hablado en ese ámbito. */
function usePeticionIA(clave: string) {
  const ed = useEditor();
  const [estado, setEstado] = useState<string | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  // Al cambiar de ámbito (otra página, otro manejador) se cancela lo que hubiera en marcha.
  useEffect(() => () => cancelar.current?.abort(), [clave]);

  const enviar = async (o: { ambito: AmbitoIA; peticion: string; explicar?: boolean }, r: Respuestas) => {
    const t = o.peticion.trim();
    if (!t || estado) return false;
    const historial = historialDe(clave);
    anotarTurno(clave, { rol: "usuario", texto: t });
    setEstado(o.explicar ? "Mirando…" : "Enviando…");
    const ctl = new AbortController();
    cancelar.current = ctl;
    try {
      const res = await fetch("/api/ia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ appId: ed.appId, app: ed.app.app, paginas: ed.app.paginas, ambito: o.ambito, ...(o.explicar ? { modo: "explicar" } : {}), historial, peticion: t }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        r.error(d.error ?? `Error ${res.status}`);
        return false;
      }
      const lector = res.body.getReader();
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
          const ev = JSON.parse(l) as { tipo: string; texto?: string; mensaje?: string; resumen?: string; preguntas?: { pregunta: string }[]; propuesta?: PropuestaIAContexto; formula?: string; explicacion?: string; uso?: { costeUSD?: number } };
          if (ev.tipo === "estado") setEstado(ev.texto ?? "");
          else if (ev.tipo === "propuesta" && ev.propuesta) {
            anotarTurno(clave, { rol: "asistente", texto: `${ev.propuesta.resumen}\n(Propuesta sin aceptar todavía; si piden cambios, entrega el esbozo completo corregido)\nEsbozo: ${JSON.stringify(ev.propuesta.esbozo)}` });
            if (r.propuesta) r.propuesta(ev.propuesta);
            else r.texto(ev.propuesta.resumen);
          } else if (ev.tipo === "formula") {
            anotarTurno(clave, { rol: "asistente", texto: `Fórmula propuesta: ${ev.formula ?? ""}` });
            r.formula?.({ formula: ev.formula ?? "", explicacion: ev.explicacion ?? "" });
          } else if (ev.tipo === "preguntas") {
            const q = `${ev.resumen ? `${ev.resumen} ` : ""}${(ev.preguntas ?? []).map((x) => x.pregunta).join(" ")}`;
            anotarTurno(clave, { rol: "asistente", texto: q });
            r.texto(q);
          } else if (ev.tipo === "plan") r.texto("Esto es un plan para toda la app: pídelo desde el botón IA de arriba.");
          else if (ev.tipo === "texto") {
            anotarTurno(clave, { rol: "asistente", texto: ev.texto ?? "" });
            r.texto(ev.texto ?? "");
          } else if (ev.tipo === "error") r.error(ev.mensaje ?? "Error");
          else if (ev.tipo === "uso" && ev.uso?.costeUSD !== undefined) ponerCoste(clave, ev.uso.costeUSD);
        }
      }
      return true;
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") r.error("Se ha cortado la conexión con el editor");
      return false;
    } finally {
      setEstado(null);
      cancelar.current = null;
    }
  };
  return { estado, enviar, cancelar: () => cancelar.current?.abort() };
}

// ---------------------------------------------------------------- la caja

type RespuestaTexto = { tipo: "texto" | "error"; texto: string };

/** Una respuesta de texto (explicación, pregunta, error) bajo la caja. */
function Respuesta(p: { r: RespuestaTexto; alCerrar: () => void }) {
  return (
    <div className={`pedir-ia-respuesta ${p.r.tipo}`} role={p.r.tipo === "error" ? "alert" : "status"}>
      {p.r.tipo === "error" ? <AlertTriangle size={14} /> : <BookOpen size={14} />}
      <span>{p.r.texto}</span>
      <button type="button" className="boton-icono" aria-label="Cerrar" onClick={p.alCerrar}>
        <X size={13} />
      </button>
    </div>
  );
}

/** La caja de una línea: ✦, el ámbito, la petición, «Explícamelo» y el estado. */
function Caja(p: {
  etiqueta: string;
  placeholder: string;
  texto: string;
  setTexto: (t: string) => void;
  estado: string | null;
  disponible: Disponible | null;
  alEnviar: () => void;
  alExplicar?: () => void;
  textoExplicar?: string;
  alParar: () => void;
  entrada: React.RefObject<HTMLInputElement | null>;
}) {
  const sinIA = !!p.disponible && !p.disponible.disponible;
  return (
    <form
      className={`pedir-ia-caja ${p.estado ? "ocupada" : ""}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        p.alEnviar();
      }}
    >
      <Sparkles size={15} className="pedir-ia-chispa" aria-hidden />
      <span className="pedir-ia-ambito" title="Sobre qué trabaja la IA">
        {p.etiqueta}
      </span>
      <input
        ref={p.entrada}
        className="pedir-ia-entrada"
        value={p.texto}
        onChange={(e) => p.setTexto(e.target.value)}
        placeholder={sinIA ? (p.disponible?.motivo ?? "Sin IA configurada") : p.placeholder}
        aria-label={`Pedir a la IA (${p.etiqueta})`}
        maxLength={4000}
        disabled={sinIA || !!p.estado}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.blur();
            e.stopPropagation();
          }
        }}
      />
      {p.estado ? (
        <>
          <span className="pedir-ia-estado" role="status">
            <Loader2 size={13} className="gira" /> {p.estado}
          </span>
          <button type="button" className="boton-icono" title="Parar" aria-label="Parar" onClick={p.alParar}>
            <Square size={13} />
          </button>
        </>
      ) : (
        <>
          {p.alExplicar && (
            <button type="button" className="pedir-ia-explicar" disabled={sinIA} onClick={p.alExplicar} title="Que la IA explique lo que hay, sin cambiar nada">
              <BookOpen size={13} /> {p.textoExplicar ?? "Explícamelo"}
            </button>
          )}
          <kbd className="pedir-ia-atajo" title="Ctrl+I lleva aquí">
            Ctrl I
          </kbd>
        </>
      )}
    </form>
  );
}

/** Ctrl+I: si esta caja se ve, se lleva el foco. */
function useFocoIA(entrada: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const f = (ev: Event) => {
      const el = entrada.current;
      if (!el || !el.offsetParent) return;
      (ev as CustomEvent<{ atendido: boolean }>).detail.atendido = true;
      el.focus();
      el.select();
    };
    window.addEventListener(EVENTO_FOCO_IA, f);
    return () => window.removeEventListener(EVENTO_FOCO_IA, f);
  }, [entrada]);
}

export function PedirIA(p: { ambito: AmbitoIA; etiqueta: string; placeholder: string; sugerencias?: string[]; explicar?: boolean }) {
  const ed = useEditor();
  const clave = claveAmbito(p.ambito);
  const disponible = useIADisponible();
  const pet = usePeticionIA(clave);
  const [texto, setTexto] = useState("");
  const [respuesta, setRespuesta] = useState<RespuestaTexto | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  useFocoIA(entrada);
  useEffect(() => setRespuesta(null), [clave]);

  const pedir = async (peticion: string, explicar = false) => {
    setRespuesta(null);
    if (!explicar) quitarPropuesta(clave);
    const ok = await pet.enviar(
      { ambito: p.ambito, peticion, explicar },
      {
        propuesta: (prop) => {
          try {
            ponerPropuesta({ ambito: p.ambito, clave, propuesta: prop, app: aplicarOperaciones(ed.app, prop.ops).app });
          } catch (e) {
            setRespuesta({ tipo: "error", texto: `La propuesta no encaja en la app actual: ${e instanceof Error ? e.message : String(e)}` });
          }
        },
        texto: (t) => setRespuesta({ tipo: "texto", texto: t }),
        error: (t) => setRespuesta({ tipo: "error", texto: t }),
      },
    );
    if (ok && !explicar) setTexto("");
  };

  return (
    <div className="pedir-ia" data-pedir-ia={clave}>
      <Caja
        etiqueta={p.etiqueta}
        placeholder={p.placeholder}
        texto={texto}
        setTexto={setTexto}
        estado={pet.estado}
        disponible={disponible}
        alEnviar={() => void pedir(texto)}
        {...(p.explicar !== false ? { alExplicar: () => void pedir(texto.trim() ? `Explícame: ${texto.trim()}` : "Explícamelo", true) } : {})}
        alParar={pet.cancelar}
        entrada={entrada}
      />
      {!texto && !pet.estado && !respuesta && p.sugerencias?.length ? (
        <div className="pedir-ia-sugerencias">
          {p.sugerencias.map((s) => (
            <button key={s} type="button" className="chip" disabled={!!disponible && !disponible.disponible} onClick={() => setTexto(s)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {respuesta && <Respuesta r={respuesta} alCerrar={() => setRespuesta(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- la tarjeta

const corto = (v: unknown) => {
  if (v === undefined) return "—";
  const t = typeof v === "string" ? v : JSON.stringify(v);
  return t.length > 90 ? `${t.slice(0, 90)}…` : t;
};
/** Una operación con su valor, para «Ver cambios». */
function detalleOperacion(o: Operacion): string {
  const d = describirOperacion(o);
  return o.op === "cambiarNodo" || o.op === "cambiarPagina" || o.op === "cambiarApp" ? `${d}: ${corto(o.valor)}` : d;
}

/** La tarjeta de la propuesta en curso de este ámbito: qué cambia, coste, lo de fuera, Aceptar o Descartar. */
export function TarjetaPropuestaIA(p: { ambito: AmbitoIA }) {
  const ed = useEditor();
  const clave = claveAmbito(p.ambito);
  const enCurso = usePropuestaEnCurso(clave);
  const [error, setError] = useState<string | null>(null);
  const [verCambios, setVerCambios] = useState(false);
  useEffect(() => {
    setError(null);
    setVerCambios(false);
  }, [enCurso?.propuesta]);
  if (!enCurso) return null;
  const prop = enCurso.propuesta;
  const a = p.ambito;
  const { dentro } = clasificarOperaciones(a, prop.ops, ed.app);
  const lista = [...new Set(dentro.map(describirOperacion))];
  const errores = prop.problemas.filter((x) => x.nivel === "error");
  let titulo = `${prop.ops.length} cambio${prop.ops.length === 1 ? "" : "s"} en esta página`;
  let props: ReturnType<typeof diferenciaNodo> = [];
  if (a.tipo === "manejador") {
    const antes = ed.app.paginas.find((x) => x.id === a.pagina)?.manejadores[a.manejador]?.instrucciones ?? [];
    const despues = enCurso.app.paginas.find((x) => x.id === a.pagina)?.manejadores[a.manejador]?.instrucciones ?? [];
    const d = diferenciaLineas(antes, despues);
    // Se cuentan las líneas que se ven (con las de dentro de un «If»), no solo las de primer nivel.
    const visibles = (l: typeof antes, idx: number[]) => {
      const en = new Set(idx);
      return lineasVelneo(l).filter((x) => x.numero !== null && en.has(Number(x.ruta[0]))).length;
    };
    const nuevas = visibles(despues, d.nuevas);
    const quitadas = visibles(antes, d.quitadasEn);
    titulo = `${nuevas} línea${nuevas === 1 ? "" : "s"} nueva${nuevas === 1 ? "" : "s"} para ${a.manejador}${quitadas ? ` · quita ${quitadas}` : ""}`;
  } else if (a.tipo === "nodo") {
    const pa = ed.app.paginas.find((x) => x.id === a.pagina);
    const pd = enCurso.app.paginas.find((x) => x.id === a.pagina);
    props = diferenciaNodo(pa ? buscarNodo(pa.raiz, a.nodo)?.nodo : undefined, pd ? buscarNodo(pd.raiz, a.nodo)?.nodo : undefined);
    titulo = `${dentro.length} cambio${dentro.length === 1 ? "" : "s"} en ${a.nodo}`;
  }
  const aceptar = () => {
    const e = aceptarPropuestaIA(ed, prop);
    if (e) return setError(e);
    anotarTurno(clave, { rol: "usuario", texto: "(Propuesta ACEPTADA: ya está en la app.)" });
    ponerPropuesta(null);
  };
  const descartar = () => {
    anotarTurno(clave, { rol: "usuario", texto: "(Propuesta DESCARTADA.)" });
    ponerPropuesta(null);
  };
  return (
    <div className="tarjeta-ia" data-propuesta-ia={clave} role="region" aria-label="Propuesta de la IA">
      <div className="tarjeta-ia-cabecera">
        <Sparkles size={14} aria-hidden />
        <strong>{titulo}</strong>
        <span className="tarjeta-ia-cifras">
          {enCurso.costeUSD !== undefined && `${euros(enCurso.costeUSD)} · `}
          {errores.length ? <span className="tarjeta-ia-mal">{`${errores.length} problema${errores.length === 1 ? "" : "s"} nuevo${errores.length === 1 ? "" : "s"}`}</span> : "sin problemas nuevos"}
        </span>
      </div>
      {prop.resumen && <p className="tarjeta-ia-resumen">{prop.resumen}</p>}
      {props.length > 0 && (
        <table className="tarjeta-ia-props" aria-label="Propiedades que cambian">
          <tbody>
            {props.map((x) => (
              <tr key={x.clave} data-prop-ia={x.clave}>
                <th scope="row">{x.clave}</th>
                <td className="antes">{corto(x.antes)}</td>
                <td aria-hidden>→</td>
                <td className="despues">{corto(x.despues)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {a.tipo === "pagina" && lista.length > 0 && (
        <ul className="tarjeta-ia-lista">
          {lista.slice(0, 6).map((d) => (
            <li key={d}>{d}</li>
          ))}
          {lista.length > 6 && <li>… y {lista.length - 6} más</li>}
        </ul>
      )}
      {prop.fuera.length > 0 && (
        <div className="tarjeta-ia-fuera" data-fuera-ambito>
          <AlertTriangle size={13} aria-hidden />
          <div>
            <strong>También cambia, fuera de {a.tipo === "manejador" ? "este evento" : a.tipo === "nodo" ? "este componente" : "esta página"}:</strong>
            <ul>
              {prop.fuera.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {errores.length > 0 && (
        <ul className="tarjeta-ia-problemas">
          {errores.slice(0, 3).map((x, i) => (
            <li key={i}>{x.mensaje}</li>
          ))}
        </ul>
      )}
      {prop.tareasVelneo.length > 0 && <p className="tarjeta-ia-velneo">En Velneo hace falta: {prop.tareasVelneo.map((t) => t.titulo).join(" · ")}. Al aceptar, queda apuntado en la app hasta que el esquema lo tenga.</p>}
      {prop.notaIA && <p className="tarjeta-ia-nota">{prop.notaIA}</p>}
      {verCambios && (
        <ol className="tarjeta-ia-cambios" aria-label="Todos los cambios">
          {prop.ops.map((o, i) => (
            <li key={i}>{detalleOperacion(o)}</li>
          ))}
        </ol>
      )}
      {error && (
        <p className="tarjeta-ia-mal" role="alert">
          {error}
        </p>
      )}
      <div className="tarjeta-ia-botones">
        <button type="button" className="boton" onClick={aceptar} disabled={!prop.ops.length}>
          <Check size={14} /> Aceptar
        </button>
        <button type="button" className="boton boton-secundario" aria-expanded={verCambios} onClick={() => setVerCambios((v) => !v)}>
          {verCambios ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Ver cambios
        </button>
        <button type="button" className="boton boton-secundario" onClick={descartar}>
          <X size={14} /> Descartar
        </button>
        <span className="prop-ayuda">Un solo paso de deshacer (Ctrl+Z)</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- fórmulas

/**
 * En el editor de fórmulas: «Descríbela» («días que faltan para caducar») devuelve una fórmula que Velella ya ha
 * compilado; se enseña con su explicación y «Usarla» la pone en el editor (que se acepta como siempre).
 * «Explícamela» explica la fórmula que hay escrita.
 */
export function PedirFormulaIA(p: { para: string; actual: string; tabla: string | null; campos: string[]; variables: string[]; alUsar: (f: string) => void }) {
  const ed = useEditor();
  const ambito: AmbitoIA = { tipo: "formula", ...(ed.pagina ? { pagina: ed.pagina.id } : {}), para: p.para.slice(0, 200), actual: p.actual.slice(0, 4000), tabla: p.tabla, campos: p.campos.slice(0, 400), variables: p.variables.slice(0, 200) };
  const clave = claveAmbito(ambito);
  const disponible = useIADisponible();
  const pet = usePeticionIA(clave);
  const [texto, setTexto] = useState("");
  const [respuesta, setRespuesta] = useState<RespuestaTexto | null>(null);
  const [propuesta, setPropuesta] = useState<{ formula: string; explicacion: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const pedir = async (peticion: string, explicar = false) => {
    setRespuesta(null);
    if (!explicar) setPropuesta(null);
    await pet.enviar(
      { ambito, peticion, explicar },
      {
        formula: (f) => setPropuesta(f),
        texto: (t) => setRespuesta({ tipo: "texto", texto: t }),
        error: (t) => setRespuesta({ tipo: "error", texto: t }),
      },
    );
  };

  return (
    <div className="pedir-ia pedir-ia-formula" data-pedir-ia={clave}>
      <Caja
        etiqueta="Fórmula"
        placeholder="Descríbela: «días que faltan para caducar», «el precio con IVA»…"
        texto={texto}
        setTexto={setTexto}
        estado={pet.estado}
        disponible={disponible}
        alEnviar={() => void pedir(texto)}
        {...(p.actual.trim() ? { alExplicar: () => void pedir(`Explícame la fórmula: ${p.actual}`, true), textoExplicar: "Explícamela" } : {})}
        alParar={pet.cancelar}
        entrada={entrada}
      />
      {respuesta && <Respuesta r={respuesta} alCerrar={() => setRespuesta(null)} />}
      {propuesta && (
        <div className="formula-ia" data-formula-ia role="region" aria-label="Fórmula propuesta por la IA">
          <code>{propuesta.formula}</code>
          {propuesta.explicacion && <p>{propuesta.explicacion}</p>}
          <div className="tarjeta-ia-botones">
            <button
              type="button"
              className="boton"
              onClick={() => {
                p.alUsar(propuesta.formula);
                setPropuesta(null);
                setTexto("");
              }}
            >
              <Check size={14} /> Usarla
            </button>
            <button type="button" className="boton boton-secundario" onClick={() => setPropuesta(null)}>
              <X size={14} /> Descartar
            </button>
            <span className="prop-ayuda">Velella ya la ha compilado. Se aplica al aceptar la ventana.</span>
          </div>
        </div>
      )}
    </div>
  );
}
