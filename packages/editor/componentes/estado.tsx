"use client";
/**
 * Estado del editor: la app en memoria, el historial (deshacer/rehacer con operaciones), la selección, la
 * validación al instante (en el navegador, con el mismo validador que el runtime) y el guardado.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import {
  ErrorOperacion,
  Historial,
  validarApp,
  validarEstructura,
  ficheroDe,
  type AppCargada,
  type Operacion,
  type Pagina,
  type Problema,
} from "@velneo-builder/modelo";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import { ubicarProblemas, type ProblemaUbicado, type Seleccion, registrarPaginas } from "@/lib/contexto";

interface Estado {
  app: AppCargada;
  historial: Historial;
  seleccion: Seleccion;
  /** Cambios desde el último guardado. */
  cambios: number;
  /** Se incrementa al guardar: recarga la vista previa. */
  guardados: number;
  mensaje: { tipo: "ok" | "error" | "info"; texto: string } | null;
}

type Accion =
  | { tipo: "hacer"; ops: Operacion[]; etiqueta: string; seleccionar?: Seleccion }
  | { tipo: "deshacer" }
  | { tipo: "rehacer" }
  | { tipo: "seleccionar"; seleccion: Seleccion }
  | { tipo: "guardado" }
  | { tipo: "mensaje"; mensaje: Estado["mensaje"] };

function reductor(s: Estado, a: Accion): Estado {
  try {
    switch (a.tipo) {
      case "hacer": {
        const r = s.historial.hacer(s.app, a.ops, a.etiqueta);
        return { ...s, app: r.app, historial: r.historial, cambios: s.cambios + 1, seleccion: a.seleccionar ?? s.seleccion, mensaje: null };
      }
      case "deshacer": {
        const r = s.historial.deshacer(s.app);
        if (!r) return s;
        return { ...s, app: r.app, historial: r.historial, cambios: s.cambios + 1, seleccion: seleccionValida(r.app, s.seleccion), mensaje: { tipo: "info", texto: `Deshecho: ${r.etiqueta}` } };
      }
      case "rehacer": {
        const r = s.historial.rehacer(s.app);
        if (!r) return s;
        return { ...s, app: r.app, historial: r.historial, cambios: s.cambios + 1, seleccion: seleccionValida(r.app, s.seleccion), mensaje: { tipo: "info", texto: `Rehecho: ${r.etiqueta}` } };
      }
      case "seleccionar":
        return { ...s, seleccion: a.seleccion };
      case "guardado":
        return { ...s, cambios: 0, guardados: s.guardados + 1, mensaje: { tipo: "ok", texto: "Guardado" } };
      case "mensaje":
        return { ...s, mensaje: a.mensaje };
    }
  } catch (e) {
    if (e instanceof ErrorOperacion) return { ...s, mensaje: { tipo: "error", texto: e.message } };
    throw e;
  }
}

/** Si lo seleccionado ya no existe (tras deshacer), se sube a la página o a la app. */
function seleccionValida(app: AppCargada, s: Seleccion): Seleccion {
  if (s.tipo === "app") return s;
  const p = app.paginas.find((x) => x.id === s.pagina);
  if (!p) return { tipo: "app" };
  if (s.tipo === "nodo" && !JSON.stringify(p.raiz).includes(`"id":"${s.nodo}"`)) return { tipo: "pagina", pagina: p.id };
  return s;
}

export interface ContextoEditor {
  /** Identificador de la app en la carpeta de trabajo (para guardar). */
  appId: string;
  app: AppCargada;
  esquema: EsquemaLock | null;
  seleccion: Seleccion;
  pagina: Pagina | null;
  problemas: ProblemaUbicado[];
  historial: Historial;
  cambios: number;
  guardados: number;
  mensaje: Estado["mensaje"];
  runtimeUrl: string;
  hacer(ops: Operacion | Operacion[], etiqueta: string, seleccionar?: Seleccion): void;
  deshacer(): void;
  rehacer(): void;
  seleccionar(s: Seleccion): void;
  marcarGuardado(): void;
  avisar(m: Estado["mensaje"]): void;
  /** Pestaña central y si se ve dividida (eventos + vista previa). */
  centro: Centro;
  dividir: boolean;
  setCentro(c: Centro): void;
  setDividir(d: boolean): void;
  /** Modo foco del lienzo: sin árbol ni panel. */
  foco: boolean;
  setFoco(f: boolean): void;
  /** Manejador abierto en la pestaña Eventos (de la página seleccionada). */
  manejador: string | null;
  abrirManejador(id: string | null): void;
  /** Consola: lo que cuentan los manejadores al ejecutarse en la vista previa. */
  trazas: LineaConsola[];
  limpiarConsola(): void;
}

export type Centro = "vista" | "diseno" | "mapa" | "eventos";

export interface LineaConsola {
  n: number;
  t: number;
  pagina: string;
  tipo: "inicio" | "linea" | "debug" | "error" | "fin";
  manejador: string;
  ruta?: (string | number)[] | null;
  texto?: string;
  nivel?: "info" | "aviso";
  ms?: number;
  cancelado?: boolean;
  cmd?: string;
}

const Ctx = createContext<ContextoEditor | null>(null);

export function useEditor(): ContextoEditor {
  const c = useContext(Ctx);
  if (!c) throw new Error("useEditor fuera del editor");
  return c;
}

/** Problemas del validador: estructura (Zod) y, si la estructura es válida, contra el esquema de Velneo. */
export function validar(app: AppCargada, esquema: EsquemaLock | null): Problema[] {
  const r = validarEstructura(app.app, app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p })));
  if (!r.cargada) return r.problemas;
  return [...r.problemas, ...validarApp(r.cargada, esquema)];
}

export function ProveedorEditor(props: { appId: string; app: AppCargada; esquema: EsquemaLock | null; runtimeUrl: string; children: ReactNode }) {
  const [s, despachar] = useReducer(reductor, undefined, () => ({
    app: props.app,
    historial: new Historial(),
    seleccion: props.app.paginas[0] ? ({ tipo: "pagina", pagina: props.app.paginas[0].id } as Seleccion) : ({ tipo: "app" } as Seleccion),
    cambios: 0,
    guardados: 0,
    mensaje: null,
  }));

  // Ids de los formularios relacionados (al añadir componentes no se repiten): siempre con la app al día.
  registrarPaginas(s.app.paginas);
  const problemas = useMemo(() => ubicarProblemas(s.app, validar(s.app, props.esquema)), [s.app, props.esquema]);
  const pagina = s.seleccion.tipo === "app" ? null : (s.app.paginas.find((p) => p.id === (s.seleccion as { pagina: string }).pagina) ?? null);

  const [centro, setCentro] = useState<Centro>("vista");
  const [dividir, setDividir] = useState(false);
  const [foco, setFoco] = useState(false);
  const [manejador, abrirManejador] = useState<string | null>(null);
  const [trazas, setTrazas] = useState<LineaConsola[]>([]);
  // Traza de los manejadores: solo se aceptan mensajes del runtime de la vista previa.
  useEffect(() => {
    let origen = "";
    try {
      origen = new URL(props.runtimeUrl).origin;
    } catch {
      return;
    }
    let n = 0;
    const h = (ev: MessageEvent) => {
      if (ev.origin !== origen || !ev.data || ev.data.vframe !== "traza") return;
      const d = ev.data as Omit<LineaConsola, "n">;
      setTrazas((l) => [...l.slice(-499), { ...d, n: ++n }]);
    };
    window.addEventListener("message", h);
    return () => window.removeEventListener("message", h);
  }, [props.runtimeUrl]);

  const hacer = useCallback((ops: Operacion | Operacion[], etiqueta: string, seleccionar?: Seleccion) => {
    despachar({ tipo: "hacer", ops: Array.isArray(ops) ? ops : [ops], etiqueta, ...(seleccionar ? { seleccionar } : {}) });
  }, []);
  const valor: ContextoEditor = {
    appId: props.appId,
    app: s.app,
    esquema: props.esquema,
    seleccion: s.seleccion,
    pagina,
    problemas,
    historial: s.historial,
    cambios: s.cambios,
    guardados: s.guardados,
    mensaje: s.mensaje,
    runtimeUrl: props.runtimeUrl,
    hacer,
    deshacer: () => despachar({ tipo: "deshacer" }),
    rehacer: () => despachar({ tipo: "rehacer" }),
    seleccionar: (seleccion) => despachar({ tipo: "seleccionar", seleccion }),
    marcarGuardado: () => despachar({ tipo: "guardado" }),
    avisar: (mensaje) => despachar({ tipo: "mensaje", mensaje }),
    centro,
    dividir,
    setCentro,
    setDividir,
    foco,
    setFoco,
    manejador: manejador && pagina?.manejadores?.[manejador] ? manejador : null,
    abrirManejador,
    trazas,
    limpiarConsola: () => setTrazas([]),
  };
  return <Ctx.Provider value={valor}>{props.children}</Ctx.Provider>;
}
