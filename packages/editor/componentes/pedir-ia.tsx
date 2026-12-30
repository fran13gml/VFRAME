"use client";
/**
 * La IA donde trabajas (IA-EN-CONTEXTO.md): una caja de una línea con el ámbito como chip («Página · Entregas»,
 * «Evento · GUARDAR») y la tarjeta de la propuesta, igual en todas partes. Lo propuesto se enseña en su sitio (el
 * lienzo o las líneas del evento) hasta que se acepta o se descarta; «Aceptar» es un solo paso de deshacer.
 * Ctrl+I lleva a la caja del sitio en que estés.
 */
import { AlertTriangle, Check, Loader2, Sparkles, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { aplicarOperaciones, claveAmbito, declaradoDeApp, dentroDeAmbito, describirOperacion, diferenciaLineas, euros, lineasVelneo, mezclarDeclarado, type AmbitoIA } from "@velneo-builder/modelo";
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

export function PedirIA(p: { ambito: AmbitoIA; etiqueta: string; placeholder: string; sugerencias?: string[] }) {
  const ed = useEditor();
  const clave = claveAmbito(p.ambito);
  const [disponible, setDisponible] = useState<Disponible | null>(null);
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState<{ tipo: "texto" | "error"; texto: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const cancelar = useRef<AbortController | null>(null);

  useEffect(() => {
    let vivo = true;
    void iaDisponible().then((d) => vivo && setDisponible(d));
    return () => {
      vivo = false;
    };
  }, []);
  // Ctrl+I: si esta caja se ve, se lleva el foco.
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
  }, []);
  // Al cambiar de ámbito (otra página, otro manejador) se cancela lo que hubiera en marcha.
  useEffect(() => {
    setRespuesta(null);
    return () => cancelar.current?.abort();
  }, [clave]);

  const enviar = async (peticion: string) => {
    const t = peticion.trim();
    if (!t || estado) return;
    const historial = historialDe(clave);
    anotarTurno(clave, { rol: "usuario", texto: t });
    setRespuesta(null);
    setEstado("Enviando…");
    quitarPropuesta(clave);
    const ctl = new AbortController();
    cancelar.current = ctl;
    try {
      const r = await fetch("/api/ia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ appId: ed.appId, app: ed.app.app, paginas: ed.app.paginas, ambito: p.ambito, historial, peticion: t }),
        signal: ctl.signal,
      });
      if (!r.ok || !r.body) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setRespuesta({ tipo: "error", texto: d.error ?? `Error ${r.status}` });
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
          const ev = JSON.parse(l) as { tipo: string; texto?: string; mensaje?: string; resumen?: string; preguntas?: { pregunta: string }[]; propuesta?: PropuestaIAContexto; uso?: { costeUSD?: number } };
          if (ev.tipo === "estado") setEstado(ev.texto ?? "");
          else if (ev.tipo === "propuesta" && ev.propuesta) {
            const prop = ev.propuesta;
            anotarTurno(clave, { rol: "asistente", texto: `${prop.resumen}\n(Propuesta sin aceptar todavía; si piden cambios, entrega el esbozo completo corregido)\nEsbozo: ${JSON.stringify(prop.esbozo)}` });
            try {
              ponerPropuesta({ ambito: p.ambito, clave, propuesta: prop, app: aplicarOperaciones(ed.app, prop.ops).app });
            } catch (e) {
              setRespuesta({ tipo: "error", texto: `La propuesta no encaja en la app actual: ${e instanceof Error ? e.message : String(e)}` });
            }
          } else if (ev.tipo === "preguntas") {
            const q = `${ev.resumen ? `${ev.resumen} ` : ""}${(ev.preguntas ?? []).map((x) => x.pregunta).join(" ")}`;
            anotarTurno(clave, { rol: "asistente", texto: q });
            setRespuesta({ tipo: "texto", texto: q });
          } else if (ev.tipo === "plan") setRespuesta({ tipo: "texto", texto: "Esto es un plan para toda la app: pídelo desde el botón IA de arriba." });
          else if (ev.tipo === "texto") {
            anotarTurno(clave, { rol: "asistente", texto: ev.texto ?? "" });
            setRespuesta({ tipo: "texto", texto: ev.texto ?? "" });
          } else if (ev.tipo === "error") setRespuesta({ tipo: "error", texto: ev.mensaje ?? "Error" });
          else if (ev.tipo === "uso" && ev.uso?.costeUSD !== undefined) ponerCoste(clave, ev.uso.costeUSD);
        }
      }
      setTexto("");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setRespuesta({ tipo: "error", texto: "Se ha cortado la conexión con el editor" });
    } finally {
      setEstado(null);
      cancelar.current = null;
    }
  };

  const sinIA = disponible && !disponible.disponible;
  return (
    <div className="pedir-ia" data-pedir-ia={clave}>
      <form
        className={`pedir-ia-caja ${estado ? "ocupada" : ""}`}
        onSubmit={(ev) => {
          ev.preventDefault();
          void enviar(texto);
        }}
      >
        <Sparkles size={15} className="pedir-ia-chispa" aria-hidden />
        <span className="pedir-ia-ambito" title="Sobre qué trabaja la IA">
          {p.etiqueta}
        </span>
        <input
          ref={entrada}
          className="pedir-ia-entrada"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={sinIA ? (disponible.motivo ?? "Sin IA configurada") : p.placeholder}
          aria-label={`Pedir a la IA (${p.etiqueta})`}
          maxLength={4000}
          disabled={!!sinIA || !!estado}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.blur();
              e.stopPropagation();
            }
          }}
        />
        {estado ? (
          <>
            <span className="pedir-ia-estado" role="status">
              <Loader2 size={13} className="gira" /> {estado}
            </span>
            <button type="button" className="boton-icono" title="Parar" aria-label="Parar" onClick={() => cancelar.current?.abort()}>
              <Square size={13} />
            </button>
          </>
        ) : (
          <kbd className="pedir-ia-atajo" title="Ctrl+I lleva aquí">
            Ctrl I
          </kbd>
        )}
      </form>
      {!texto && !estado && !respuesta && p.sugerencias?.length ? (
        <div className="pedir-ia-sugerencias">
          {p.sugerencias.map((s) => (
            <button key={s} type="button" className="chip" disabled={!!sinIA} onClick={() => setTexto(s)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {respuesta && (
        <div className={`pedir-ia-respuesta ${respuesta.tipo}`} role={respuesta.tipo === "error" ? "alert" : "status"}>
          {respuesta.tipo === "error" && <AlertTriangle size={14} />}
          <span>{respuesta.texto}</span>
          <button type="button" className="boton-icono" aria-label="Cerrar" onClick={() => setRespuesta(null)}>
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

/** La tarjeta de la propuesta en curso de este ámbito: qué cambia, coste, lo de fuera, Aceptar o Descartar. */
export function TarjetaPropuestaIA(p: { ambito: AmbitoIA }) {
  const ed = useEditor();
  const clave = claveAmbito(p.ambito);
  const enCurso = usePropuestaEnCurso(clave);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [enCurso]);
  if (!enCurso) return null;
  const prop = enCurso.propuesta;
  const a = p.ambito;
  const dentro = [...new Set(prop.ops.filter((o) => dentroDeAmbito(a, o)).map(describirOperacion))];
  const errores = prop.problemas.filter((x) => x.nivel === "error");
  let titulo = `${prop.ops.length} cambio${prop.ops.length === 1 ? "" : "s"} en esta página`;
  if (a.tipo === "manejador") {
    const antes = ed.app.paginas.find((x) => x.id === a.pagina)?.manejadores[a.manejador]?.instrucciones ?? [];
    const despues = enCurso.app.paginas.find((x) => x.id === a.pagina)?.manejadores[a.manejador]?.instrucciones ?? [];
    const d = diferenciaLineas(antes, despues);
    // Se cuentan las líneas que se ven (con las de dentro de un «Si»), no solo las de primer nivel.
    const visibles = (l: typeof antes, idx: number[]) => {
      const en = new Set(idx);
      return lineasVelneo(l).filter((x) => x.numero !== null && en.has(Number(x.ruta[0]))).length;
    };
    const nuevas = visibles(despues, d.nuevas);
    const quitadas = visibles(antes, d.quitadasEn);
    titulo = `${nuevas} línea${nuevas === 1 ? "" : "s"} nueva${nuevas === 1 ? "" : "s"} para ${a.manejador}${quitadas ? ` · quita ${quitadas}` : ""}`;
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
      {a.tipo === "pagina" && dentro.length > 0 && (
        <ul className="tarjeta-ia-lista">
          {dentro.slice(0, 6).map((d) => (
            <li key={d}>{d}</li>
          ))}
          {dentro.length > 6 && <li>… y {dentro.length - 6} más</li>}
        </ul>
      )}
      {prop.fuera.length > 0 && (
        <div className="tarjeta-ia-fuera" data-fuera-ambito>
          <AlertTriangle size={13} aria-hidden />
          <div>
            <strong>También cambia, fuera de {a.tipo === "manejador" ? "este evento" : "esta página"}:</strong>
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
      {prop.tareasVelneo.length > 0 && (
        <p className="tarjeta-ia-velneo">
          En Velneo hace falta: {prop.tareasVelneo.map((t) => t.titulo).join(" · ")}. Al aceptar, queda apuntado en la app hasta que el esquema lo tenga.
        </p>
      )}
      {prop.notaIA && <p className="tarjeta-ia-nota">{prop.notaIA}</p>}
      {error && (
        <p className="tarjeta-ia-mal" role="alert">
          {error}
        </p>
      )}
      <div className="tarjeta-ia-botones">
        <button type="button" className="boton" onClick={aceptar} disabled={!prop.ops.length}>
          <Check size={14} /> Aceptar
        </button>
        <button type="button" className="boton boton-secundario" onClick={descartar}>
          <X size={14} /> Descartar
        </button>
        <span className="prop-ayuda">Un solo paso de deshacer (Ctrl+Z)</span>
      </div>
    </div>
  );
}
