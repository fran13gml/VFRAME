"use client";
/**
 * Ventanas, paneles y vistas de los objetos (OBJETOS-Y-VENTANAS.md). Todas las aloja la ventana SUPERIOR del
 * navegador (así una ventana abierta desde otra se apila encima y no queda encerrada en su marco). Cada ventana es
 * la página de la app en un iframe del mismo origen, en modo ventana (sin el marco).
 *
 * Mensajes (mismo origen; se comprueba quién manda cada uno):
 *   quien abre  → superior : v-abrir {id, url, modo, titulo, tamano} · v-set {id, variable, valor} · v-cerrar {id}
 *   página hija → superior : v-hijo {id, accion: lista | aceptar | cancelar | emitir | sigue, salidas}
 *     («lista»: la página ya escucha; hasta entonces, cerrar no pregunta a «Antes de cerrar», que aún no existe)
 *   superior    → quien abre: v-evento {id, accion, salidas}
 *   superior    → página hija: v-intentar-cerrar · v-set {variable, valor}
 */
import { useEffect, useRef, useState } from "react";
import { ErrorManejador, type ControlVentana, type EspecVentana } from "@velneo-builder/modelo";
import { prepararObjeto } from "@/app/objetos";

interface Abierta {
  id: string;
  url: string;
  modo: "ventana" | "panel" | "vista";
  titulo: string;
  tamano: string;
  /** Quien la abrió (para devolverle los eventos). */
  origen: MessageEventSource;
}

const mismoOrigen = (e: MessageEvent) => e.origin === location.origin && !!e.data && typeof e.data === "object" && typeof e.data.vf === "string";
const superior = (): Window => {
  try {
    // Mismo origen: la ventana superior aloja todas las ventanas.
    return window.top && window.top.location.origin === location.origin ? window.top : window;
  } catch {
    return window;
  }
};

/** Anfitrión de ventanas: solo hace algo en la ventana superior. */
export function HostVentanas() {
  const [abiertas, setAbiertas] = useState<Abierta[]>([]);
  const lista = useRef<Abierta[]>([]);
  lista.current = abiertas;
  const marcos = useRef(new Map<string, HTMLIFrameElement>());
  const dialogos = useRef(new Map<string, HTMLDialogElement>());
  const cerrando = useRef(new Set<string>());
  /** Ventanas cuya página ya escucha los mensajes (mandó «lista»). */
  const listas = useRef(new Set<string>());
  const quitarRef = useRef<(id: string) => void>(() => {});

  /**
   * Pedir que se cierre (×, Esc, «atrás»). Si la página de dentro aún no ha cargado su parte del navegador, nadie
   * escucharía el aviso y la ventana se quedaría abierta (y el «atrás» perdido): se cierra como cancelada.
   */
  const pedirCierre = (id: string) => {
    const v = lista.current.find((x) => x.id === id);
    if (!v) return;
    if (!listas.current.has(id)) {
      (v.origen as Window).postMessage({ vf: "v-evento", id, accion: "cancelar", salidas: {} }, location.origin);
      quitarRef.current(id);
      return;
    }
    marcos.current.get(id)?.contentWindow?.postMessage({ vf: "v-intentar-cerrar" }, location.origin);
  };

  useEffect(() => {
    if (superior() !== window) return;
    const quitar = (id: string) => {
      listas.current.delete(id);
      setAbiertas((l) => l.filter((x) => x.id !== id));
      // Si su entrada del historial sigue arriba, se quita (el «atrás» ya no la necesita).
      if (history.state?.vfVentana === id) {
        cerrando.current.add(id);
        history.back();
      }
    };
    const alMensaje = (e: MessageEvent) => {
      if (!mismoOrigen(e)) return;
      const d = e.data as { vf: string; id?: string; accion?: string; salidas?: Record<string, unknown>; variable?: string; valor?: unknown; url?: string; modo?: Abierta["modo"]; titulo?: string; tamano?: string };
      if (d.vf === "v-abrir" && d.id && d.url && e.source) {
        if (!/^\/[^/]/.test(d.url) || lista.current.some((x) => x.id === d.id)) return; // solo páginas de la app
        setAbiertas((l) => [...l, { id: d.id!, url: d.url!, modo: d.modo ?? "ventana", titulo: d.titulo ?? "", tamano: d.tamano ?? "mediana", origen: e.source! }]);
        history.pushState({ ...(history.state ?? {}), vfVentana: d.id }, "");
        return;
      }
      const v = lista.current.find((x) => x.id === d.id);
      if (!v) return;
      if (d.vf === "v-hijo" && e.source === marcos.current.get(v.id)?.contentWindow) {
        if (d.accion === "lista") return void listas.current.add(v.id);
        if (d.accion === "sigue") {
          // «Antes de cerrar» la dejó abierta: si el «atrás» ya quitó su entrada, se vuelve a poner.
          if (history.state?.vfVentana !== v.id) history.pushState({ ...(history.state ?? {}), vfVentana: v.id }, "");
          return;
        }
        (v.origen as Window).postMessage({ vf: "v-evento", id: v.id, accion: d.accion, salidas: d.salidas ?? {} }, location.origin);
        if (d.accion === "aceptar" || d.accion === "cancelar") quitar(v.id);
        return;
      }
      if (e.source !== v.origen) return;
      if (d.vf === "v-set") marcos.current.get(v.id)?.contentWindow?.postMessage({ vf: "v-set", variable: d.variable, valor: d.valor }, location.origin);
      else if (d.vf === "v-cerrar") {
        (v.origen as Window).postMessage({ vf: "v-evento", id: v.id, accion: "cancelar", salidas: {} }, location.origin);
        quitar(v.id);
      }
    };
    // «Atrás»: cierra (intenta cerrar) la ventana de arriba en lugar de salir de la página.
    const alAtras = (e: PopStateEvent) => {
      const arriba = lista.current.at(-1);
      if (!arriba) return;
      if (cerrando.current.has(arriba.id)) return void cerrando.current.delete(arriba.id);
      if (e.state?.vfVentana === arriba.id) return;
      pedirCierre(arriba.id);
    };
    quitarRef.current = quitar;
    addEventListener("message", alMensaje);
    addEventListener("popstate", alAtras);
    return () => {
      removeEventListener("message", alMensaje);
      removeEventListener("popstate", alAtras);
    };
  }, []);

  // Abrir cada diálogo: las ventanas, modales (fondo, foco atrapado); paneles y vistas, sin tapar la página.
  useEffect(() => {
    for (const v of abiertas) {
      const d = dialogos.current.get(v.id);
      if (d && !d.open) {
        if (v.modo === "ventana") d.showModal();
        else d.show();
      }
    }
  }, [abiertas]);

  const intentarCerrar = pedirCierre;
  return (
    <>
      {abiertas.map((v) => (
        <dialog
          key={v.id}
          ref={(el) => {
            if (el) dialogos.current.set(v.id, el);
            else dialogos.current.delete(v.id);
          }}
          className={`vf-ventana vf-ventana-${v.modo} vf-tam-${v.tamano}`}
          aria-label={v.titulo}
          onCancel={(e) => {
            // Esc: lo decide la página («Antes de cerrar»), no el navegador.
            e.preventDefault();
            intentarCerrar(v.id);
          }}
        >
          <header className="vf-ventana-cabecera">
            <h2>{v.titulo}</h2>
            <button type="button" className="vf-ventana-cerrar" aria-label="Cerrar" onClick={() => intentarCerrar(v.id)}>
              ×
            </button>
          </header>
          <iframe
            ref={(el) => {
              if (el) marcos.current.set(v.id, el);
              else marcos.current.delete(v.id);
            }}
            className="vf-ventana-marco"
            src={v.url}
            title={v.titulo}
          />
        </dialog>
      ))}
    </>
  );
}

let contador = 0;
const nuevoId = () => `v${Date.now().toString(36)}${(contador++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Lado de quien abre: pide al servidor la dirección (con sus entradas) y a la ventana superior que la abra.
 * `alRecibir` se llama, en orden, con cada «Emitir» de la página.
 */
export function abrirPaginaComoObjeto(spec: EspecVentana, alRecibir: (salidas: Record<string, unknown>) => Promise<void>): ControlVentana {
  const id = nuevoId();
  const top = superior();
  let cola = Promise.resolve();
  let preparada: Promise<boolean>;
  const fin = new Promise<{ aceptado: boolean; salidas: Record<string, unknown> }>((resolver, rechazar) => {
    const alMensaje = (e: MessageEvent) => {
      if (!mismoOrigen(e) || e.source !== top || e.data.vf !== "v-evento" || e.data.id !== id) return;
      const salidas = (e.data.salidas ?? {}) as Record<string, unknown>;
      if (e.data.accion === "emitir") {
        cola = cola.then(() => alRecibir(salidas)).catch(() => {});
        return;
      }
      removeEventListener("message", alMensaje);
      // Las emisiones pendientes terminan antes que el cierre.
      void cola.then(() => resolver({ aceptado: e.data.accion === "aceptar", salidas }));
    };
    addEventListener("message", alMensaje);
    preparada = prepararObjeto({ pagina: spec.pagina, entradas: spec.entradas }).then((r) => {
      if (!r.ok) {
        removeEventListener("message", alMensaje);
        if (r.codigo === "sesion") window.location.href = `/entrar?volver=${encodeURIComponent(location.pathname)}`;
        rechazar(new ErrorManejador(r.mensaje));
        return false;
      }
      top.postMessage({ vf: "v-abrir", id, url: `${r.url}&_v=${id}`, modo: spec.modo, titulo: spec.titulo || r.titulo, tamano: spec.tamano }, location.origin);
      return true;
    });
  });
  return {
    fin,
    set: (variable, valor) => void preparada.then((ok) => ok && top.postMessage({ vf: "v-set", id, variable, valor }, location.origin)),
    cerrar: () => void preparada.then((ok) => ok && top.postMessage({ vf: "v-cerrar", id }, location.origin)),
  };
}

/** Lado de la página abierta como objeto: avisar a la ventana superior. */
export function avisarComoVentana(id: string, accion: "lista" | "aceptar" | "cancelar" | "emitir" | "sigue", salidas: Record<string, unknown> = {}) {
  superior().postMessage({ vf: "v-hijo", id, accion, salidas }, location.origin);
}
export const esMensajeDeSuperior = (e: MessageEvent) => mismoOrigen(e) && e.source === superior();
