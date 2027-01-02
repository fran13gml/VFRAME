"use client";
/**
 * Estado del editor: la app en memoria, el historial (deshacer/rehacer con operaciones), la selección, la
 * validación al instante (con el mismo validador que el runtime, en segundo plano: lib/validar.ts) y el guardado.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import {
  ErrorOperacion,
  Historial,
  type AppCargada,
  type Operacion,
  type Pagina,
  type Problema,
} from "@velneo-builder/modelo";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { validar, type PeticionValidar, type RespuestaValidar } from "@/lib/validar";
import { ubicarProblemas, type ProblemaUbicado, type Seleccion, registrarPaginas, registrarContextoFicheros } from "@/lib/contexto";

interface Estado {
  app: AppCargada;
  historial: Historial;
  seleccion: Seleccion;
  /** Cambios desde el último guardado. */
  cambios: number;
  /** Se incrementa al guardar: recarga la vista previa. */
  guardados: number;
  /** Lo hecho desde el último guardado (etiquetas del deshacer), para el diario. */
  etiquetas: string[];
  mensaje: { tipo: "ok" | "error" | "info"; texto: string } | null;
  /** La app como está guardada (al abrir o al último guardado): la base si otra persona guarda a la vez. */
  base: AppCargada;
  /** Revisión de cada documento guardado (concurrencia optimista, NUBE-MINIMA.md §7.4). Sin ella, modo ficheros. */
  revisiones?: Record<string, number>;
}

type Accion =
  | { tipo: "hacer"; ops: Operacion[]; etiqueta: string; seleccionar?: Seleccion }
  | { tipo: "deshacer" }
  | { tipo: "rehacer" }
  | { tipo: "seleccionar"; seleccion: Seleccion }
  | { tipo: "guardado"; revisiones?: Record<string, number> }
  | { tipo: "mensaje"; mensaje: Estado["mensaje"] };

function reductor(s: Estado, a: Accion): Estado {
  try {
    switch (a.tipo) {
      case "hacer": {
        const r = s.historial.hacer(s.app, a.ops, a.etiqueta);
        return { ...s, app: r.app, historial: r.historial, cambios: s.cambios + 1, etiquetas: [...s.etiquetas, a.etiqueta], seleccion: a.seleccionar ?? s.seleccion, mensaje: null };
      }
      case "deshacer": {
        const r = s.historial.deshacer(s.app);
        if (!r) return s;
        return { ...s, app: r.app, historial: r.historial, cambios: s.cambios + 1, etiquetas: s.etiquetas.length ? s.etiquetas.slice(0, -1) : [`Deshacer: ${r.etiqueta}`], seleccion: seleccionValida(r.app, s.seleccion), mensaje: { tipo: "info", texto: `Deshecho: ${r.etiqueta}` } };
      }
      case "rehacer": {
        const r = s.historial.rehacer(s.app);
        if (!r) return s;
        return { ...s, app: r.app, historial: r.historial, cambios: s.cambios + 1, etiquetas: [...s.etiquetas, r.etiqueta], seleccion: seleccionValida(r.app, s.seleccion), mensaje: { tipo: "info", texto: `Rehecho: ${r.etiqueta}` } };
      }
      case "seleccionar":
        return { ...s, seleccion: a.seleccion };
      case "guardado":
        return { ...s, cambios: 0, guardados: s.guardados + 1, etiquetas: [], mensaje: { tipo: "ok", texto: "Guardado" }, base: s.app, ...(a.revisiones ? { revisiones: a.revisiones } : {}) };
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
  /** Hay cambios que el validador en segundo plano aún no ha comprobado. */
  validando: boolean;
  historial: Historial;
  cambios: number;
  guardados: number;
  /** Lo hecho desde el último guardado (para el diario). */
  etiquetas: string[];
  mensaje: Estado["mensaje"];
  runtimeUrl: string;
  /** Si se está trabajando en una propuesta de cambio (EQUIPO-Y-NEGOCIO.md §10): guardar escribe en ella. */
  propuesta: InfoPropuesta | null;
  /** App protegida: la app principal solo cambia al fusionar una propuesta. */
  proteger: boolean;
  hacer(ops: Operacion | Operacion[], etiqueta: string, seleccionar?: Seleccion): void;
  deshacer(): void;
  rehacer(): void;
  seleccionar(s: Seleccion): void;
  /** Tras guardar (con las revisiones nuevas, si las hay). */
  marcarGuardado(revisiones?: Record<string, number>): void;
  /** La app como está guardada y las revisiones de sus documentos. */
  base: AppCargada;
  revisiones?: Record<string, number>;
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
  /** Rol con el que se ve la app en el lienzo y en el menú («Ver como»); "" = el primero. */
  rolVista: string;
  setRolVista(r: string): void;
  /** Lista reutilizable abierta en la pestaña «Listas». */
  listaAbierta: string | null;
  abrirLista(id: string | null): void;
  /** Informe abierto en la pestaña «Informes». */
  informeAbierto: string | null;
  abrirInforme(id: string | null): void;
}

export interface InfoPropuesta {
  id: string;
  titulo: string;
  autor: string;
}

export type Centro = "vista" | "diseno" | "mapa" | "eventos" | "datos" | "plan" | "propios" | "roles" | "menu" | "listas" | "informes" | "contextos" | "logica" | "diario" | "propuestas" | "velneo" | "documentacion" | "correos";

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



/**
 * Validación sin bloquear la pantalla (AUDITORIA-PROPUESTAS §10). La primera vez, al momento (para pintar los
 * problemas desde el principio). Después, en un Web Worker: solo viaja lo que ha cambiado (las páginas son objetos
 * nuevos solo si se tocan) y nunca hay más de una validación en marcha; los cambios que llegan mientras tanto se
 * juntan en la siguiente. Sin Worker (o si falla), en el hilo de la pantalla como antes.
 */
function useValidacion(app: AppCargada, esquema: EsquemaLock | null): { problemas: Problema[]; validando: boolean } {
  const [resultado, setResultado] = useState(() => ({ problemas: validar(app, esquema), de: app }));
  const [validando, setValidando] = useState(false);
  const w = useRef<{
    worker: Worker | null;
    enVuelo: number | null;
    pendiente: { app: AppCargada; esquema: EsquemaLock | null } | null;
    version: number;
    enviadas: WeakSet<Pagina>;
    app: AppCargada["app"] | null;
    esquema: EsquemaLock | null | undefined;
    apps: Map<number, AppCargada>;
  }>({ worker: null, enVuelo: null, pendiente: null, version: 0, enviadas: new WeakSet(), app: null, esquema: undefined, apps: new Map() });

  const bombear = useCallback(() => {
    const e = w.current;
    if (!e.worker || e.enVuelo !== null || !e.pendiente) return;
    const { app: a, esquema: q } = e.pendiente;
    e.pendiente = null;
    const m: PeticionValidar = { version: ++e.version, orden: a.paginas.map((p) => p.id) };
    if (e.esquema !== q) m.esquema = e.esquema = q;
    if (e.app !== a.app) m.app = e.app = a.app;
    const nuevas = a.paginas.filter((p) => !e.enviadas.has(p));
    if (nuevas.length) m.paginas = nuevas;
    for (const p of nuevas) e.enviadas.add(p);
    e.enVuelo = m.version;
    e.apps.set(m.version, a);
    e.worker.postMessage(m);
  }, []);

  useEffect(() => {
    const e = w.current;
    let worker: Worker;
    try {
      worker = new Worker(new URL("./validador.worker.ts", import.meta.url), { type: "module", name: "vframe-validador" });
    } catch {
      return; // sin Worker: se valida en el hilo de la pantalla
    }
    const caer = () => {
      // Si el validador en segundo plano falla, se sigue validando aquí: nunca se pierde la validación.
      worker.terminate();
      e.worker = null;
      e.enVuelo = null;
      setValidando(false);
      if (e.pendiente) {
        const { app: a, esquema: q } = e.pendiente;
        e.pendiente = null;
        setResultado({ problemas: validar(a, q), de: a });
      }
    };
    worker.onmessage = (ev: MessageEvent<RespuestaValidar & { error?: string }>) => {
      const a = e.apps.get(ev.data.version);
      e.apps.delete(ev.data.version);
      e.enVuelo = null;
      if (ev.data.error || !a) {
        console.error(`[vframe] validador en segundo plano: ${ev.data.error ?? "respuesta desconocida"}`);
        if (a) e.pendiente ??= { app: a, esquema: e.esquema ?? null };
        caer();
        return;
      }
      setResultado({ problemas: ev.data.problemas, de: a });
      if (e.pendiente) bombear();
      else setValidando(false);
    };
    worker.onerror = (ev) => {
      ev.preventDefault();
      console.error(`[vframe] validador en segundo plano: ${ev.message}`);
      caer();
    };
    e.worker = worker;
    if (e.pendiente) bombear();
    return () => {
      worker.terminate();
      e.worker = null;
      e.enVuelo = null;
      e.enviadas = new WeakSet();
      e.app = null;
      e.esquema = undefined;
    };
  }, [bombear]);

  // Lo último que se ha pedido validar (al empezar, lo validado al momento).
  const pedido = useRef({ app, esquema });
  useEffect(() => {
    if (pedido.current.app === app && pedido.current.esquema === esquema) return;
    pedido.current = { app, esquema };
    const e = w.current;
    if (!e.worker) {
      setResultado({ problemas: validar(app, esquema), de: app });
      return;
    }
    e.pendiente = { app, esquema };
    setValidando(true);
    bombear();
  }, [app, esquema, bombear]);

  return { problemas: resultado.problemas, validando };
}

export function ProveedorEditor(props: { appId: string; app: AppCargada; esquema: EsquemaLock | null; runtimeUrl: string; propuesta?: InfoPropuesta | null; proteger?: boolean; revisiones?: Record<string, number>; children: ReactNode }) {
  const [s, despachar] = useReducer(reductor, undefined, () => ({
    app: props.app,
    historial: new Historial(),
    seleccion: props.app.paginas[0] ? ({ tipo: "pagina", pagina: props.app.paginas[0].id } as Seleccion) : ({ tipo: "app" } as Seleccion),
    cambios: 0,
    etiquetas: [],
    guardados: 0,
    mensaje: null,
    base: props.app,
    ...(props.revisiones ? { revisiones: props.revisiones } : {}),
  }));

  // Ids de los formularios relacionados (al añadir componentes no se repiten): siempre con la app al día.
  registrarPaginas(s.app.paginas);
  registrarContextoFicheros({ esquema: props.esquema, documentos: s.app.app.documentos, variablesSesion: Object.keys(s.app.app.sesion?.variables ?? {}) });
  const validacion = useValidacion(s.app, props.esquema);
  const problemas = useMemo(() => ubicarProblemas(s.app, validacion.problemas), [s.app, validacion.problemas]);
  const pagina = s.seleccion.tipo === "app" ? null : (s.app.paginas.find((p) => p.id === (s.seleccion as { pagina: string }).pagina) ?? null);

  const [centro, setCentro] = useState<Centro>("vista");
  const [dividir, setDividir] = useState(false);
  const [foco, setFoco] = useState(false);
  const [manejador, abrirManejador] = useState<string | null>(null);
  const [trazas, setTrazas] = useState<LineaConsola[]>([]);
  const [rolVista, setRolVista] = useState("");
  const [listaAbierta, setListaAbierta] = useState<string | null>(null);
  const [informeAbierto, setInformeAbierto] = useState<string | null>(null);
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
    validando: validacion.validando,
    historial: s.historial,
    cambios: s.cambios,
    guardados: s.guardados,
    etiquetas: s.etiquetas,
    mensaje: s.mensaje,
    runtimeUrl: props.runtimeUrl,
    propuesta: props.propuesta ?? null,
    proteger: !!props.proteger,
    hacer,
    deshacer: () => despachar({ tipo: "deshacer" }),
    rehacer: () => despachar({ tipo: "rehacer" }),
    seleccionar: (seleccion) => despachar({ tipo: "seleccionar", seleccion }),
    marcarGuardado: (revisiones) => despachar({ tipo: "guardado", ...(revisiones ? { revisiones } : {}) }),
    base: s.base,
    ...(s.revisiones ? { revisiones: s.revisiones } : {}),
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
    rolVista,
    listaAbierta,
    abrirLista: (id: string | null) => {
      setListaAbierta(id);
      if (id) setCentro("listas");
    },
    informeAbierto,
    abrirInforme: (id: string | null) => {
      setInformeAbierto(id);
      if (id) setCentro("informes");
    },
    setRolVista,
  };
  return <Ctx.Provider value={valor}>{props.children}</Ctx.Provider>;
}
