"use client";
/**
 * Lienzo de diseño (LIENZO.md §7). El lienzo ES la app: el runtime pinta el BORRADOR (cambios sin guardar
 * incluidos) en un iframe, en modo diseño y con datos de muestra. Encima, una capa de edición del editor dibuja la
 * selección, las guías, las asas y el arrastre a partir de las medidas que manda el runtime. Así lo que se diseña
 * coincide con la app por construcción, en cualquier ancho de pantalla.
 *
 * Además de lo de vDevelop (selección múltiple con referencia, alinear, repartir, igualar, cuadrícula, orden de
 * tabulación, arrastrar campos con etiqueta + control): guías inteligentes al mover, medidas con Alt, edición en el
 * sitio (doble clic), insertar rápido («+» o /), selección por recuadro, ancho de pantalla libre, zoom con
 * Ctrl+rueda, desplazar con espacio, reglas, modo foco, ver como un rol, datos de muestra / reales / vacíos / error,
 * ver lo oculto, rayos X de la estructura y los problemas de cada componente sobre el propio lienzo.
 * Todo son operaciones normales del modelo (Ctrl+Z las deshace).
 */
import {
  nodoParaCampo,
  buscarNodo,
  caminoA,
  componentesRegistrados,
  declaracion,
  duplicarNodo,
  parametrosRuta,
  type Nodo,
  type Operacion,
  type TipoLayout,
} from "@velneo-builder/modelo";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDownWideNarrow,
  ArrowUpLeft,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eye,
  Grid3x3,
  ListOrdered,
  Maximize2,
  Minimize2,
  Monitor,
  MoveHorizontal,
  MoveVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Ruler,
  Scaling,
  ScanEye,
  Smartphone,
  Tablet,
  Trash2,
  Ungroup,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { enviarBorrador } from "@/app/acciones";
import { operacionAnadir, tablaDeFuente, tablaFicha } from "@/lib/contexto";
import {
  ajustar,
  dentroDeFormulario,
  indiceDeCaida,
  lineaDeCaida,
  operacionAnadirColumnas,
  operacionAnchoColumna,
  operacionesAlinear,
  operacionesEnvolver,
  operacionesIgualar,
  operacionesOrdenarPorPosicion,
  operacionesQuitarLayout,
  operacionesRepartir,
  operacionesSoltarCampos,
  operacionMover,
  operacionMoverColumna,
  operacionOrdenTab,
  operacionPegar,
  operacionQuitarColumna,
  puedeCaer,
  type Caja,
  type ModoAlinear,
} from "@/lib/lienzo";
import { useEditor } from "./estado";
import { PedirIA, TarjetaPropuestaIA } from "./pedir-ia";
import { usePropuestaDePagina } from "@/lib/ia/en-curso";
import { diferenciaPagina } from "@velneo-builder/modelo";
import { Icono } from "./iconos";

// ================================================================== constantes y tipos

const PANTALLAS = { escritorio: { ancho: 1280, icono: Monitor, nombre: "Escritorio" }, tablet: { ancho: 820, icono: Tablet, nombre: "Tablet" }, movil: { ancho: 390, icono: Smartphone, nombre: "Móvil" } } as const;
const CATEGORIAS: Record<string, string> = { estructura: "Estructura", presentacion: "Presentación", datos: "Datos", campos: "Campos", acciones: "Acciones", relaciones: "Relaciones", personalizados: "Personalizados" };
const PASO = 10;
const IMAN = 6; // px de pantalla para pegarse a una guía
const ENFOCABLES = new Set(["campo", "boton", "rejilla"]);
/** Qué propiedad se edita con doble clic, por tipo. */
const EDITABLE: Record<string, { prop: string; zona: "todo" | "arriba" }> = {
  texto: { prop: "texto", zona: "todo" },
  boton: { prop: "texto", zona: "todo" },
  seccion: { prop: "titulo", zona: "arriba" },
  campo: { prop: "etiqueta", zona: "arriba" },
  combo: { prop: "etiqueta", zona: "arriba" },
  opciones: { prop: "etiqueta", zona: "arriba" },
  interruptor: { prop: "etiqueta", zona: "arriba" },
  buscadorMaestro: { prop: "etiqueta", zona: "arriba" },
  subrejilla: { prop: "titulo", zona: "arriba" },
  grupo: { prop: "titulo", zona: "arriba" },
  aviso: { prop: "texto", zona: "todo" },
  etiquetaValor: { prop: "etiqueta", zona: "arriba" },
};
const DATOS = [
  { id: "muestra", nombre: "De muestra" },
  { id: "reales", nombre: "Reales (Velneo)" },
  { id: "vacio", nombre: "Sin registros" },
  { id: "error", nombre: "Con error" },
] as const;

type C4 = [number, number, number, number];
interface Medidas {
  nodos: Record<string, C4>;
  celdas: Record<string, C4>;
  columnas: Record<string, [string, number, number, number, number][]>;
  estilos: Record<string, { fs: number; fw: string; ff: string; ta: string; c: string }>;
  ocultos: string[];
  /** Botones de pestaña (id de la pestaña → caja): para elegir una pestaña cerrada. */
  pestanas?: Record<string, C4>;
  alto: number;
  ancho: number;
}
const aCaja = (c: C4): Caja => ({ x: c[0], y: c[1], ancho: c[2], alto: c[3] });
const dentro = (c: C4, x: number, y: number) => x >= c[0] && x <= c[0] + c[2] && y >= c[1] && y <= c[1] + c[3];

/** Lo que se arrastra desde fuera de la capa (paleta, árbol de Velneo): HTML5 no deja leerlo en dragover. */
type ArrastreExterno = { clase: "nuevo"; tipo: string } | { clase: "campos"; campos: string[]; tabla: string };
let externo: ArrastreExterno | null = null;

/** Para el árbol de Velneo: empezar a arrastrar uno o varios campos (con un letrero «N campos»). */
export function arrastrarCampos(e: DragEvent, tabla: string, campos: string[]) {
  externo = { clase: "campos", campos, tabla };
  e.dataTransfer.setData("text/plain", campos.map((c) => `#${c}`).join(" "));
  e.dataTransfer.effectAllowed = "copy";
  if (campos.length > 1) {
    const d = document.createElement("div");
    d.className = "letrero-arrastre";
    d.textContent = `${campos.length} campos: ${campos.slice(0, 4).join(", ")}${campos.length > 4 ? "…" : ""}`;
    document.body.appendChild(d);
    e.dataTransfer.setDragImage(d, 10, 10);
    setTimeout(() => d.remove(), 0);
  }
}
export function finArrastre() {
  externo = null;
}
let portapapeles: Nodo | null = null;

/** Dónde caería lo que se arrastra (coordenadas de la página). */
type Caida =
  | { tipo: "nodo"; contenedor: string; indice: number; linea: Caja | null; posicion?: { x: number; y: number }; motivo?: string }
  | { tipo: "columna"; rejilla: string; indice: number; linea: Caja | null; motivo?: string };

/** Arrastre con el puntero dentro de la capa. */
type Gesto =
  | { clase: "pendiente"; id: string; x0: number; y0: number; dx: number; dy: number; columna?: { i: number } }
  | { clase: "mover"; id: string; dx: number; dy: number; x: number; y: number }
  | { clase: "columna"; rejilla: string; i: number; x: number; y: number }
  | { clase: "recuadro"; x0: number; y0: number; x: number; y: number }
  | { clase: "asa"; id: string; eje: "ancho" | "alto" | "ambos"; x0: number; y0: number; caja: C4; x: number; y: number }
  | { clase: "asaColumna"; rejilla: string; i: number; x0: number; ancho0: number; x: number }
  | { clase: "pan"; x0: number; y0: number; sx: number; sy: number }
  | { clase: "anchoPantalla"; x0: number; ancho0: number };

interface Guia {
  eje: "x" | "y";
  pos: number;
  desde: number;
  hasta: number;
}

/** Nodos de la página con su padre y su profundidad (para saber qué hay bajo el puntero). */
function indexar(raiz: Nodo) {
  const info = new Map<string, { nodo: Nodo; padre: Nodo | null; prof: number }>();
  const ver = (n: Nodo, padre: Nodo | null, prof: number) => {
    info.set(n.id, { nodo: n, padre, prof });
    for (const h of n.hijos ?? []) ver(h, n, prof + 1);
  };
  ver(raiz, null, 0);
  return info;
}
const tipoLayoutDe = (n: Nodo | null | undefined): TipoLayout | null => (n?.tipo === "layout" ? (((n.props ?? {}) as { tipo?: TipoLayout }).tipo ?? "vertical") : null);
/** Cómo se reparten los hijos de un contenedor (para calcular dónde cae algo). */
const repartoDe = (n: Nodo): TipoLayout | "pila" => tipoLayoutDe(n) ?? (n.tipo === "formulario" ? "rejilla" : "vertical");

// ================================================================== componente

export function Lienzo() {
  const ed = useEditor();
  const { pagina, seleccion, seleccionar, hacer, avisar, esquema, runtimeUrl, appId, foco, setFoco, problemas } = ed;

  // ---- propuesta de la IA sobre esta página o uno de sus componentes (IA-EN-CONTEXTO): se pinta en el runtime en lugar del borrador, con lo
  // nuevo marcado, hasta que se acepta o se descarta.
  const propuestaIA = usePropuestaDePagina(pagina?.id ?? null);
  const appMostrada = propuestaIA?.app ?? ed.app;
  const difIA = useMemo(() => (propuestaIA && pagina ? diferenciaPagina(pagina, propuestaIA.app.paginas.find((x) => x.id === pagina.id)) : null), [propuestaIA, pagina]);

  // ---- borrador → runtime
  const [token, setToken] = useState<string | null>(null);
  const [errorBorrador, setErrorBorrador] = useState<string | null>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const version = useRef(0);
  const conIA = useRef(false);
  /** «Refrescar» mandados desde el último «listo» del runtime: si el marco aún cargaba, se perdieron. */
  const refrescosSinListo = useRef(0);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(
      async () => {
        // Al entrar o salir de una propuesta de la IA, borrador nuevo: el marco se recarga entero (el refresco suave
        // no siempre recoge un cambio de página tan grande).
        const cambioIA = conIA.current !== !!propuestaIA;
        conIA.current = !!propuestaIA;
        const r = await enviarBorrador(appId, cambioIA ? null : token, appMostrada.app as unknown as Record<string, unknown>, appMostrada.paginas as unknown as Record<string, unknown>[]);
        if (!vivo) return;
        if (!r.ok) return setErrorBorrador(r.mensaje);
        setErrorBorrador(null);
        if (r.token !== token) setToken(r.token);
        else {
          refrescosSinListo.current++;
          marco.current?.contentWindow?.postMessage({ vf: "refrescar", version: ++version.current }, "*");
        }
      },
      token ? 120 : 0,
    );
    return () => {
      vivo = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appMostrada, appId]);

  // ---- pestañas abiertas en el lienzo (id de las pestañas → pestaña): se abre la de lo elegido
  const [abiertas, setAbiertas] = useState<Record<string, string>>({});
  const abiertasRef = useRef(abiertas);
  abiertasRef.current = abiertas;
  useEffect(() => {
    marco.current?.contentWindow?.postMessage({ vf: "pestanas", activas: abiertas }, "*");
  }, [abiertas]);

  // ---- medidas del runtime
  const [medidas, setMedidas] = useState<Medidas | null>(null);
  useEffect(() => {
    const alMensaje = (e: MessageEvent) => {
      if (e.source !== marco.current?.contentWindow || !e.data || typeof e.data !== "object") return;
      if (e.data.vf === "medidas") setMedidas(e.data as Medidas);
      // Captura de la documentación (D3): se la devuelve a quien la pidió (la ayuda de la página).
      if (e.data.vf === "captura") dispatchEvent(new CustomEvent("vf-captura", { detail: { id: e.data.id, empezada: e.data.empezada === true, datos: e.data.datos, error: e.data.error } }));
      // Lienzo recién cargado: vuelve a abrir las pestañas que estaban abiertas.
      if (e.data.vf === "listo") {
        marco.current?.contentWindow?.postMessage({ vf: "pestanas", activas: abiertasRef.current }, "*");
        // Lo cambiado mientras el marco cargaba no lo vio: se le pide otra vez (el aviso pudo llegar antes de que escuchara).
        if (refrescosSinListo.current > 0) marco.current?.contentWindow?.postMessage({ vf: "refrescar", version: ++version.current }, "*");
        refrescosSinListo.current = 0;
      }
    };
    // Pedir una captura al lienzo (la ayuda de la página, D3): se pasa al marco tal cual.
    const alPedirCaptura = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; nodo?: string | null }>).detail;
      marco.current?.contentWindow?.postMessage({ vf: "capturar", id: d.id, nodo: d.nodo ?? null }, "*");
    };
    addEventListener("message", alMensaje);
    addEventListener("vf-capturar", alPedirCaptura);
    return () => {
      removeEventListener("message", alMensaje);
      removeEventListener("vf-capturar", alPedirCaptura);
    };
  }, []);

  // ---- vista: pantalla, zoom, estados
  const [ancho, setAncho] = useState<number>(PANTALLAS.escritorio.ancho);
  const [zoomManual, setZoomManual] = useState<number | null>(null);
  const [paleta, setPaleta] = useState(true);
  const [cuadricula, setCuadricula] = useState(true);
  const [dimensiones, setDimensiones] = useState(true);
  const [rayosX, setRayosX] = useState(false);
  const [reglas, setReglas] = useState(true);
  const [modoTab, setModoTab] = useState(false);
  const { rolVista: rol, setRolVista: setRol } = useEditor();
  const [datos, setDatos] = useState<string>("muestra");
  const [ocultos, setOcultos] = useState(false);
  const [paramsRuta, setParamsRuta] = useState<Record<string, string>>({});
  const area = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const raizLienzo = useRef<HTMLDivElement>(null);
  const [disponible, setDisponible] = useState(1000);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDisponible(el.clientWidth - 56));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // «Ajustar» no baja del 80 %: por debajo no se lee (mejor desplazarse o pasar a modo foco).
  const zoom = zoomManual ?? Math.min(1, Math.max(0.8, disponible / ancho));

  // ---- selección (la del editor es la REFERENCIA; aquí, todas)
  const sel = pagina && seleccion.tipo === "nodo" && seleccion.pagina === pagina.id ? seleccion.nodo : null;
  const [multi, setMulti] = useState<string[]>([]);
  useEffect(() => {
    setMulti((m) => (!sel ? [] : m.includes(sel) ? m.filter((id) => pagina && buscarNodo(pagina.raiz, id)) : [sel]));
  }, [sel, pagina]);

  // ---- interacción
  const [hover, setHover] = useState<string | null>(null);
  // El árbol de componentes resalta en el lienzo lo que tiene debajo el ratón.
  useEffect(() => {
    const h = (e: Event) => setHover((e as CustomEvent<string | null>).detail);
    window.addEventListener("vframe:resaltar", h);
    return () => window.removeEventListener("vframe:resaltar", h);
  }, []);
  // El gesto y la caída se leen en los eventos del puntero, que llegan más rápido que los repintados: van en refs
  // (síncronos) y en estado (para pintar).
  const [gesto, setGestoEstado] = useState<Gesto | null>(null);
  const [caida, setCaidaEstado] = useState<Caida | null>(null);
  const gestoRef = useRef<Gesto | null>(null);
  const caidaRef = useRef<Caida | null>(null);
  const setGesto = (g: Gesto | null) => {
    gestoRef.current = g;
    setGestoEstado(g);
  };
  const setCaida = (c: Caida | null) => {
    caidaRef.current = c;
    setCaidaEstado(c);
  };
  const [guias, setGuias] = useState<Guia[]>([]);
  const [editando, setEditando] = useState<{ id: string; prop: string; valor: string } | null>(null);
  /** Insertar rápido: caja (en coordenadas de pantalla) del elemento bajo el que se abre. */
  const [insertar, setInsertar] = useState<{ izq: number; arriba: number; abajo: number } | null>(null);
  const [alt, setAlt] = useState(false);
  const [espacio, setEspacio] = useState(false);
  const contadorTab = useRef<Record<string, number>>({});
  useEffect(() => {
    const abajo = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAlt(true);
      if (e.code === "Space" && !(e.target as HTMLElement).closest("input, textarea, select, [contenteditable]") && raizLienzo.current?.contains(document.activeElement)) {
        setEspacio(true);
        e.preventDefault();
      }
    };
    const arriba = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAlt(false);
      if (e.code === "Space") setEspacio(false);
    };
    const fuera = () => {
      setAlt(false);
      setEspacio(false);
    };
    addEventListener("keydown", abajo);
    addEventListener("keyup", arriba);
    addEventListener("blur", fuera);
    return () => {
      removeEventListener("keydown", abajo);
      removeEventListener("keyup", arriba);
      removeEventListener("blur", fuera);
    };
  }, []);

  const info = useMemo(() => (pagina ? indexar(pagina.raiz) : new Map<string, { nodo: Nodo; padre: Nodo | null; prof: number }>()), [pagina]);

  // Elegir algo dentro de una pestaña (o la pestaña misma) la abre en el lienzo.
  useEffect(() => {
    if (!pagina || !sel) return;
    const camino = caminoA(pagina.raiz, sel) ?? [];
    const n: Record<string, string> = {};
    camino.forEach((x, i) => {
      // Una pestaña o un elemento de pila: se enseña en el lienzo el de lo elegido.
      if ((x.tipo === "pestana" && camino[i - 1]?.tipo === "pestanas") || (x.tipo === "elementoPila" && camino[i - 1]?.tipo === "pila") || (x.tipo === "paso" && camino[i - 1]?.tipo === "pasos")) n[camino[i - 1]!.id] = x.id;
    });
    if (Object.entries(n).some(([k, v]) => abiertas[k] !== v)) setAbiertas({ ...abiertas, ...n });
  }, [sel, pagina, abiertas]);

  // ---- Ctrl+rueda: zoom alrededor del puntero
  const zoomRef = useRef(1);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const rueda = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const z = zoomRef.current;
      const nz = Math.min(3, Math.max(0.25, +(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)).toFixed(3)));
      const px = (e.clientX - r.left + el.scrollLeft) / z;
      const py = (e.clientY - r.top + el.scrollTop) / z;
      setZoomManual(nz);
      requestAnimationFrame(() => {
        el.scrollLeft = px * nz - (e.clientX - r.left);
        el.scrollTop = py * nz - (e.clientY - r.top);
      });
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
  }, []);
  zoomRef.current = zoom;

  if (!pagina) return <div className="lienzo-vacio">Abre una página para diseñarla.</div>;

  const nodoSel = sel ? buscarNodo(pagina.raiz, sel) : null;
  const ruta = sel ? (caminoA(pagina.raiz, sel) ?? []) : [];
  const paso = cuadricula ? PASO : 0;
  const M = medidas;
  // Una pestaña cerrada no tiene contenido medido: se usa su botón.
  const rect = (id: string): C4 | undefined => M?.nodos[id] ?? M?.pestanas?.[id];
  const rectHijo = (id: string): C4 | undefined => M?.celdas[id] ?? M?.nodos[id];
  const R = (c: C4) => ({ left: c[0] * zoom, top: c[1] * zoom, width: c[2] * zoom, height: c[3] * zoom });
  const rolActivo = ed.app.app.roles.find((r) => r.id === rol) ?? ed.app.app.roles[0];
  const nombresParam = parametrosRuta(pagina.ruta);
  const qs = new URLSearchParams({ datos, ...(rolActivo ? { rol: rolActivo.id } : {}), ...(ocultos ? { ocultos: "1" } : {}), ...Object.fromEntries(nombresParam.filter((n) => paramsRuta[n]).map((n) => [`p.${n}`, paramsRuta[n]!])) });
  const src = token ? `${runtimeUrl}/vf-diseno/${token}/${encodeURIComponent(pagina.id)}?${qs.toString()}` : null;
  const altoPagina = M?.alto ?? 900;
  const esAncestro = (posible: string, id: string) => (caminoA(pagina.raiz, id) ?? []).some((n) => n.id === posible && n.id !== id);

  /** Punto de la página bajo el puntero. */
  const punto = (cx: number, cy: number) => {
    const r = capa.current!.getBoundingClientRect();
    return { x: (cx - r.left) / zoom, y: (cy - r.top) / zoom };
  };
  /** El componente más profundo bajo un punto. */
  const bajo = (x: number, y: number): string | null => {
    // Un botón de pestaña es la pestaña (aunque esté cerrada): elegirla la abre.
    for (const [id, c] of Object.entries(M?.pestanas ?? {})) if (info.has(id) && dentro(c, x, y)) return id;
    let mejor: string | null = null;
    let prof = -1;
    let area0 = Infinity;
    for (const [id, i] of info) {
      const c = rect(id);
      if (!c || !dentro(c, x, y)) continue;
      const a = c[2] * c[3];
      if (i.prof > prof || (i.prof === prof && a < area0)) {
        mejor = id;
        prof = i.prof;
        area0 = a;
      }
    }
    return mejor;
  };

  const elegir = (id: string, aditivo = false) => {
    if (modoTab) return clicOrden(id);
    if (aditivo && id !== pagina.raiz.id) {
      const ya = multi.includes(id);
      if (ya && id !== sel) return seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
      const nuevo = ya ? multi.filter((x) => x !== id) : [...multi.filter((x) => x !== pagina.raiz.id), id];
      setMulti(nuevo);
      const ref = nuevo[nuevo.length - 1];
      return ref ? seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: ref }) : seleccionar({ tipo: "pagina", pagina: pagina.id });
    }
    setMulti([id]);
    seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
  };

  // ---- grupo seleccionado
  const padres = new Set(multi.map((id) => info.get(id)?.padre?.id ?? ""));
  const padreComun = padres.size === 1 ? info.get([...padres][0]!)?.nodo : null;
  const tipoComun = tipoLayoutDe(padreComun);
  const libreComun = tipoComun === "libre";
  const medir = (): Record<string, Caja> =>
    Object.fromEntries(
      multi.flatMap((id) => {
        const c = rectHijo(id);
        const n = info.get(id)?.nodo;
        return c && n ? [[id, { x: n.posicion?.x ?? 0, y: n.posicion?.y ?? 0, ancho: c[2], alto: c[3] }]] : [];
      }),
    );
  const alinear = (modo: ModoAlinear) => sel && hacer(operacionesAlinear(pagina, multi, modo, medir(), sel), "Alinear");
  const repartir = (eje: "h" | "v") => hacer(operacionesRepartir(pagina, multi, eje, medir()), "Repartir");
  const igualar = (que: "ancho" | "alto" | "tamano") => sel && hacer(operacionesIgualar(pagina, multi, que, sel, medir()), que === "tamano" ? "Igualar tamaño" : `Igualar ${que}`);

  // ---- orden de tabulación
  const numerosTab = new Map<string, number>();
  if (modoTab) {
    const recorrer = (n: Nodo) => {
      if (ENFOCABLES.has(n.tipo)) numerosTab.set(n.id, numerosTab.size + 1);
      (n.hijos ?? []).forEach(recorrer);
    };
    recorrer(pagina.raiz);
  }
  function clicOrden(id: string) {
    seleccionar({ tipo: "nodo", pagina: pagina!.id, nodo: id });
    const b = info.get(id);
    if (!b?.padre || !ENFOCABLES.has(b.nodo.tipo)) return;
    if (tipoLayoutDe(b.padre) !== "libre") return avisar({ tipo: "info", texto: "Aquí el orden es el visual: para cambiarlo, mueve el control. Se fija a mano solo en un layout libre." });
    const n = contadorTab.current[b.padre.id] ?? 0;
    contadorTab.current[b.padre.id] = n + 1;
    const op = operacionOrdenTab(pagina!, id, n);
    if (op) hacer(op, `Orden de tabulación: ${id} → ${n + 1}`, { tipo: "nodo", pagina: pagina!.id, nodo: id });
  }
  const salirTab = () => {
    setModoTab(false);
    contadorTab.current = {};
  };
  const libreDeSel = nodoSel ? (tipoLayoutDe(nodoSel.nodo) === "libre" ? nodoSel.nodo : tipoLayoutDe(nodoSel.padre) === "libre" ? nodoSel.padre : null) : null;

  // ================================================================ dónde cae

  /** La guía más cercana para un tramo [ini, ini + tam] (bordes y centro). */
  const pegarA = (ini: number, tam: number, lineas: number[]): { delta: number; linea: number } | null => {
    let mejor: { delta: number; linea: number } | null = null;
    for (const borde of [ini, ini + tam / 2, ini + tam]) {
      for (const l of lineas) {
        const d = l - borde;
        if (Math.abs(d) <= IMAN / zoom && (!mejor || Math.abs(d) < Math.abs(mejor.delta))) mejor = { delta: d, linea: l };
      }
    }
    return mejor;
  };

  /** Destino para un componente de tipo `tipo` en el punto (x, y). */
  const destino = (tipo: string, x: number, y: number, moviendo?: string, agarre?: { dx: number; dy: number; w: number; h: number }): { caida: Caida; guias: Guia[] } | null => {
    const candidatos = [...info.values()]
      .filter((i) => declaracion(i.nodo.tipo)?.hijos && rect(i.nodo.id) && dentro(rect(i.nodo.id)!, x, y))
      .filter((i) => !moviendo || (i.nodo.id !== moviendo && !esAncestro(moviendo, i.nodo.id)))
      .sort((a, b) => b.prof - a.prof);
    if (!candidatos.length) return null;
    let motivo: string | undefined;
    for (const c of candidatos) {
      const p = puedeCaer(pagina, tipo, c.nodo.id, moviendo);
      if (!p.ok) {
        motivo ??= p.motivo;
        continue;
      }
      const cont = c.nodo;
      const rc = rect(cont.id)!;
      const reparto = repartoDe(cont);
      if (reparto === "libre") {
        const a = agarre ?? { dx: 0, dy: 0, w: 120, h: 36 };
        let px = x - rc[0] - a.dx;
        let py = y - rc[1] - a.dy;
        // Guías inteligentes: bordes y centros de los hermanos y del contenedor.
        const otros: C4[] = (cont.hijos ?? []).filter((h) => h.id !== moviendo).flatMap((h) => (rectHijo(h.id) ? [rectHijo(h.id)!] : []));
        const lineasX = [rc[0], rc[0] + rc[2] / 2, rc[0] + rc[2], ...otros.flatMap((o) => [o[0], o[0] + o[2] / 2, o[0] + o[2]])];
        const lineasY = [rc[1], rc[1] + rc[3] / 2, rc[1] + rc[3], ...otros.flatMap((o) => [o[1], o[1] + o[3] / 2, o[1] + o[3]])];
        const gx = pegarA(rc[0] + px, a.w, lineasX);
        const gy = pegarA(rc[1] + py, a.h, lineasY);
        if (gx) px += gx.delta;
        else px = ajustar(px, paso);
        if (gy) py += gy.delta;
        else py = ajustar(py, paso);
        const pos = { x: Math.max(0, Math.round(px)), y: Math.max(0, Math.round(py)) };
        const gs: Guia[] = [];
        if (gx) gs.push({ eje: "x", pos: gx.linea, desde: rc[1], hasta: rc[1] + rc[3] });
        if (gy) gs.push({ eje: "y", pos: gy.linea, desde: rc[0], hasta: rc[0] + rc[2] });
        return { caida: { tipo: "nodo", contenedor: cont.id, indice: (cont.hijos ?? []).length, linea: { x: rc[0] + pos.x, y: rc[1] + pos.y, ancho: a.w, alto: a.h }, posicion: pos }, guias: gs };
      }
      const hijos = (cont.hijos ?? []).filter((h) => h.id !== moviendo && rectHijo(h.id));
      const cajas = hijos.map((h) => aCaja(rectHijo(h.id)!));
      const iv = indiceDeCaida(reparto, cajas, x, y);
      const todos = (cont.hijos ?? []).map((h) => h.id);
      const indice = iv >= hijos.length ? todos.length : todos.indexOf(hijos[iv]!.id);
      return { caida: { tipo: "nodo", contenedor: cont.id, indice, linea: lineaDeCaida(reparto, cajas, iv, aCaja(rc)) }, guias: [] };
    }
    return { caida: { tipo: "nodo", contenedor: candidatos[0]!.nodo.id, indice: 0, linea: null, motivo }, guias: [] };
  };
  /** Columna de una rejilla de datos bajo el punto (para soltar campos o mover columnas). */
  const destinoColumna = (rejilla: string, x: number): Caida | null => {
    const cols = M?.columnas[rejilla];
    const rr = rect(rejilla);
    if (!cols?.length || !rr) return null;
    const cajas = cols.map((c) => ({ x: c[1], y: c[2], ancho: c[3], alto: c[4] }));
    const i = indiceDeCaida("horizontal", cajas, x, 0);
    const l = lineaDeCaida("horizontal", cajas, i, aCaja(rr));
    return { tipo: "columna", rejilla, indice: i, linea: { ...l, y: rr[1], alto: rr[3] } };
  };
  /** La rejilla de datos bajo el punto (o la que contiene lo que hay bajo el punto). */
  const rejillaBajo = (x: number, y: number): string | null => {
    const id = bajo(x, y);
    if (!id) return null;
    return [...(caminoA(pagina.raiz, id) ?? [])].reverse().find((n) => n.tipo === "rejilla")?.id ?? null;
  };

  // ================================================================ soltar

  const soltarNodo = (c: Extract<Caida, { tipo: "nodo" }>, que: { clase: "mover"; id: string } | ArrastreExterno) => {
    if (c.motivo) return avisar({ tipo: "error", texto: c.motivo });
    const conPos = (id: string): Operacion[] => (c.posicion ? [{ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: c.posicion }] : []);
    if (que.clase === "mover") {
      const b = info.get(que.id);
      const mismoLibre = !!c.posicion && b?.padre?.id === c.contenedor;
      const mov = mismoLibre ? null : operacionMover(pagina, que.id, c.contenedor, c.indice);
      const ops = [...(mov ? [mov] : []), ...conPos(que.id)];
      // En un libre, los demás seleccionados del mismo contenedor se mueven con él.
      if (mismoLibre && c.posicion && multi.includes(que.id)) {
        const o = b!.nodo.posicion ?? { x: 0, y: 0 };
        for (const id of multi) {
          const m = info.get(id);
          if (id === que.id || m?.padre?.id !== c.contenedor) continue;
          const p = m.nodo.posicion ?? { x: 0, y: 0 };
          ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: { x: Math.max(0, p.x + c.posicion.x - o.x), y: Math.max(0, p.y + c.posicion.y - o.y) } });
        }
      }
      if (ops.length) hacer(ops, c.posicion ? "Mover (posición)" : "Mover", { tipo: "nodo", pagina: pagina.id, nodo: que.id });
      return;
    }
    if (que.clase === "nuevo") {
      const { op, id } = operacionAnadir(pagina, que.tipo, null);
      if (op.op !== "insertarNodo") return;
      return hacer([{ ...op, padre: c.contenedor, posicion: c.indice }, ...conPos(id)], `Añadir ${declaracion(que.tipo)?.nombre ?? que.tipo}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
    }
    // Campos de Velneo: asistente (etiqueta + control; varios → rejilla de 2 columnas).
    const t = tablaFicha(pagina, c.contenedor, esquema);
    if (!dentroDeFormulario(pagina, c.contenedor)) return avisar({ tipo: "error", texto: "Los campos se sueltan dentro de una ficha (formulario) o en una rejilla de datos" });
    if (t && t.id !== que.tabla) return avisar({ tipo: "error", texto: `Esta ficha es de ${t.id}: los campos de ${que.tabla} no son de su tabla` });
    // Como vDevelop: un puntero a maestro entra como buscador de maestro; un enlace a tabla estática, como combo.
    const tablaCampos = t ?? esquema?.tablas.find((x) => x.id === que.tabla) ?? null;
    const r = operacionesSoltarCampos(pagina, c.contenedor, c.indice, que.campos, (campo) => nodoParaCampo(esquema, tablaCampos, campo) as Partial<Nodo>);
    if (r.ops.length && c.posicion) r.ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: r.seleccion!, ruta: ["posicion"], valor: c.posicion });
    if (r.ops.length) hacer(r.ops, que.campos.length > 1 ? `Añadir ${que.campos.length - r.repetidos.length} campos` : `Añadir campo ${que.campos[0]}`, { tipo: "nodo", pagina: pagina.id, nodo: r.seleccion! });
    if (r.repetidos.length) avisar({ tipo: "info", texto: `Ya estaban en la ficha (no se repiten): ${r.repetidos.join(", ")}` });
  };

  const tablaRejilla = (id: string) => tablaDeFuente(pagina, ((info.get(id)?.nodo.props ?? {}) as { fuente?: unknown }).fuente, esquema);

  // ---- arrastre desde fuera (paleta, árbol)
  const sobreExterno = (e: DragEvent<HTMLDivElement>) => {
    if (!externo) return;
    e.preventDefault();
    const { x, y } = punto(e.clientX, e.clientY);
    if (externo.clase === "campos") {
      const rj = rejillaBajo(x, y);
      const c = rj ? destinoColumna(rj, x) : null;
      if (rj && c) {
        const t = tablaRejilla(rj);
        if (t && t.id !== externo.tabla) c.motivo = `Esta rejilla es de ${t.id}: los campos de ${externo.tabla} no son de su tabla`;
        e.dataTransfer.dropEffect = c.motivo ? "none" : "copy";
        setGuias([]);
        return setCaida(c);
      }
    }
    const d = destino(externo.clase === "campos" ? "campo" : externo.tipo, x, y);
    e.dataTransfer.dropEffect = !d || d.caida.motivo ? "none" : "copy";
    setCaida(d?.caida ?? null);
    setGuias(d?.guias ?? []);
  };
  const soltarExterno = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const que = externo;
    const c = caidaRef.current;
    externo = null;
    setCaida(null);
    setGuias([]);
    if (!que || !c) return;
    if (c.tipo === "columna") {
      if (que.clase !== "campos") return;
      if (c.motivo) return avisar({ tipo: "error", texto: c.motivo });
      const { op, repetidos } = operacionAnadirColumnas(pagina, c.rejilla, que.campos, c.indice);
      if (op) hacer(op, que.campos.length > 1 ? "Añadir columnas" : `Añadir columna ${que.campos[0]}`, { tipo: "nodo", pagina: pagina.id, nodo: c.rejilla });
      if (repetidos.length) avisar({ tipo: "info", texto: `Ya eran columnas (no se repiten): ${repetidos.join(", ")}` });
      return;
    }
    soltarNodo(c, que);
  };

  // ---- puntero dentro de la capa
  const abajo = (e: RPointerEvent<HTMLDivElement>) => {
    if (editando || (e.button !== 0 && e.button !== 1)) return;
    // Sin selección de texto ni arrastre nativo del navegador (cortarían el gesto con un pointercancel).
    e.preventDefault();
    getSelection()?.removeAllRanges();
    raizLienzo.current?.focus({ preventScroll: true });
    setInsertar(null);
    if (espacio || e.button === 1) {
      const a = area.current!;
      e.currentTarget.setPointerCapture(e.pointerId);
      return setGesto({ clase: "pan", x0: e.clientX, y0: e.clientY, sx: a.scrollLeft, sy: a.scrollTop });
    }
    const { x, y } = punto(e.clientX, e.clientY);
    const id = bajo(x, y);
    if (!id) return seleccionar({ tipo: "pagina", pagina: pagina.id });
    e.currentTarget.setPointerCapture(e.pointerId);
    // Cabecera de una rejilla seleccionada: se arrastra la columna.
    if (id === sel && info.get(id)?.nodo.tipo === "rejilla") {
      const i = (M?.columnas[id] ?? []).findIndex((c) => dentro([c[1], c[2], c[3], c[4]], x, y));
      if (i >= 0) return setGesto({ clase: "pendiente", id, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, columna: { i } });
    }
    if (id === pagina.raiz.id) return setGesto({ clase: "recuadro", x0: x, y0: y, x, y });
    const r = rectHijo(id) ?? rect(id)!;
    setGesto({ clase: "pendiente", id, x0: e.clientX, y0: e.clientY, dx: x - r[0], dy: y - r[1] });
  };

  const mover = (e: RPointerEvent<HTMLDivElement>) => {
    const { x, y } = punto(e.clientX, e.clientY);
    const g = gestoRef.current;
    if (!g) {
      if (!editando) setHover(bajo(x, y));
      return;
    }
    if (g.clase === "pan") {
      area.current!.scrollLeft = g.sx - (e.clientX - g.x0);
      area.current!.scrollTop = g.sy - (e.clientY - g.y0);
      return;
    }
    if (g.clase === "pendiente") {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5 || modoTab) return;
      if (g.columna) return setGesto({ clase: "columna", rejilla: g.id, i: g.columna.i, x, y });
      if (!multi.includes(g.id)) elegir(g.id);
      return setGesto({ clase: "mover", id: g.id, dx: g.dx, dy: g.dy, x, y });
    }
    if (g.clase === "mover") {
      const r = rectHijo(g.id) ?? rect(g.id)!;
      const d = destino(info.get(g.id)!.nodo.tipo, x, y, g.id, { dx: g.dx, dy: g.dy, w: r[2], h: r[3] });
      setCaida(d?.caida ?? null);
      setGuias(d?.guias ?? []);
      return setGesto({ ...g, x, y });
    }
    if (g.clase === "columna") {
      setCaida(destinoColumna(g.rejilla, x));
      return setGesto({ ...g, x, y });
    }
    if (g.clase === "recuadro" || g.clase === "asa") return setGesto({ ...g, x, y });
    if (g.clase === "asaColumna") return setGesto({ ...g, x });
  };

  const arriba = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gestoRef.current;
    setGesto(null);
    const c = caidaRef.current;
    setCaida(null);
    setGuias([]);
    if (!g) return;
    if (g.clase === "pendiente") return elegir(g.id, e.ctrlKey || e.metaKey || e.shiftKey);
    if (g.clase === "mover" && c?.tipo === "nodo") return soltarNodo(c, { clase: "mover", id: g.id });
    if (g.clase === "columna" && c?.tipo === "columna") {
      const op = operacionMoverColumna(pagina, g.rejilla, g.i, c.indice);
      if (op) hacer(op, "Mover columna", { tipo: "nodo", pagina: pagina.id, nodo: g.rejilla });
      return;
    }
    if (g.clase === "recuadro") {
      // Selección por recuadro: los componentes enteros dentro, sin los que ya van dentro de otro elegido.
      const [x1, x2] = [Math.min(g.x0, g.x), Math.max(g.x0, g.x)];
      const [y1, y2] = [Math.min(g.y0, g.y), Math.max(g.y0, g.y)];
      if (x2 - x1 < 4 && y2 - y1 < 4) return seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: pagina.raiz.id });
      const enteros = [...info.keys()].filter((id) => {
        const r = rect(id);
        return id !== pagina.raiz.id && r && r[0] >= x1 && r[1] >= y1 && r[0] + r[2] <= x2 && r[1] + r[3] <= y2;
      });
      const altos = enteros.filter((id) => !enteros.some((o) => o !== id && esAncestro(o, id)));
      if (!altos.length) return;
      setMulti(altos);
      return seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: altos[altos.length - 1]! });
    }
    if (g.clase === "asa") return soltarAsa(g);
    if (g.clase === "asaColumna") {
      const op = operacionAnchoColumna(pagina, g.rejilla, g.i, Math.max(40, ajustar(g.ancho0 + g.x - g.x0, paso)));
      if (op) hacer(op, "Ancho de columna");
    }
  };

  const soltarAsa = (g: Extract<Gesto, { clase: "asa" }>) => {
    const b = info.get(g.id);
    if (!b?.padre) return;
    const tp = tipoLayoutDe(b.padre);
    const t = { ...(b.nodo.tamano ?? {}) } as Record<string, unknown>;
    const w = Math.max(40, ajustar(g.caja[2] + g.x - g.x0, paso));
    const h = Math.max(20, ajustar(g.caja[3] + g.y - g.y0, paso));
    if (g.eje !== "alto") {
      if (tp === "rejilla") {
        const rc = rect(b.padre.id);
        const cols = Number(((b.padre.props ?? {}) as { columnas?: number }).columnas ?? 2) || 1;
        const span = rc ? Math.max(1, Math.min(cols, Math.round(w / (rc[2] / cols)))) : 1;
        if (span > 1) t.columnas = span;
        else delete t.columnas;
      } else if (tp !== "vertical") t.ancho = w;
    }
    if (g.eje !== "ancho") t.alto = h;
    hacer({ op: "cambiarNodo", pagina: pagina.id, nodo: g.id, ruta: ["tamano"], valor: Object.keys(t).length ? t : undefined }, "Cambiar el tamaño");
  };

  const empezarAsa = (eje: "ancho" | "alto" | "ambos") => (e: RPointerEvent) => {
    if (!sel) return;
    e.stopPropagation();
    const c = rectHijo(sel) ?? rect(sel);
    if (!c) return;
    capa.current!.setPointerCapture(e.pointerId);
    const { x, y } = punto(e.clientX, e.clientY);
    setGesto({ clase: "asa", id: sel, eje, x0: x, y0: y, caja: c, x, y });
  };

  // ---- doble clic: editar en el sitio
  const empezarEdicion = (id: string) => {
    const n = info.get(id)?.nodo;
    const e0 = n && EDITABLE[n.tipo];
    if (!n || !e0) return;
    elegir(id);
    setEditando({ id, prop: e0.prop, valor: String(((n.props ?? {}) as Record<string, unknown>)[e0.prop] ?? "") });
  };
  const dobleClic = (e: React.MouseEvent) => {
    const { x, y } = punto(e.clientX, e.clientY);
    const id = bajo(x, y);
    if (id) empezarEdicion(id);
  };
  const terminarEdicion = (guardar: boolean) => {
    const e0 = editando;
    setEditando(null);
    raizLienzo.current?.focus({ preventScroll: true });
    if (!guardar || !e0) return;
    const n = info.get(e0.id)?.nodo;
    const antes = String(((n?.props ?? {}) as Record<string, unknown>)[e0.prop] ?? "");
    if (e0.valor === antes) return;
    // Vacío en un texto opcional (etiqueta, título) = quitarlo (vuelve al de Velneo o a ninguno).
    const valor = e0.valor.trim() === "" && e0.prop !== "texto" ? undefined : e0.valor;
    hacer({ op: "cambiarNodo", pagina: pagina.id, nodo: e0.id, ruta: ["props", e0.prop], valor }, `Editar ${e0.prop} de ${e0.id}`);
  };

  // ---- acciones sobre lo seleccionado
  const envolver = (tipo: TipoLayout) => {
    if (!sel) return;
    const r = operacionesEnvolver(pagina, sel, tipo);
    if (r) hacer(r.ops, `Envolver en layout ${tipo}`, { tipo: "nodo", pagina: pagina.id, nodo: r.id });
  };
  const quitarLayout = () => {
    if (!sel) return;
    const ops = operacionesQuitarLayout(pagina, sel);
    if (ops) hacer(ops, "Quitar layout", { tipo: "pagina", pagina: pagina.id });
  };
  const copiar = () => {
    if (!nodoSel?.padre) return;
    portapapeles = JSON.parse(JSON.stringify(nodoSel.nodo)) as Nodo;
    navigator.clipboard?.writeText(JSON.stringify(nodoSel.nodo, null, 2)).catch(() => {});
    avisar({ tipo: "info", texto: `Copiado: ${nodoSel.nodo.id}` });
  };
  /** Dónde va algo nuevo: dentro de lo seleccionado si admite hijos; si no, detrás. */
  const sitioNuevo = (excepto?: string) =>
    nodoSel && declaracion(nodoSel.nodo.tipo)?.hijos && nodoSel.nodo.id !== excepto
      ? { padre: nodoSel.nodo.id, pos: (nodoSel.nodo.hijos ?? []).length }
      : nodoSel?.padre
        ? { padre: nodoSel.padre.id, pos: nodoSel.posicion + 1 }
        : { padre: pagina.raiz.id, pos: (pagina.raiz.hijos ?? []).length };
  const pegarAqui = () => {
    if (!portapapeles) return avisar({ tipo: "info", texto: "No hay nada copiado" });
    const d = sitioNuevo(portapapeles.id);
    const p = puedeCaer(pagina, portapapeles.tipo, d.padre);
    if (!p.ok) return avisar({ tipo: "error", texto: p.motivo });
    const { op, id } = operacionPegar(pagina, portapapeles, d.padre, d.pos);
    hacer(op, "Pegar", { tipo: "nodo", pagina: pagina.id, nodo: id });
  };
  const duplicar = () => {
    if (!nodoSel?.padre) return;
    const op = duplicarNodo(ed.app, pagina.id, nodoSel.nodo.id);
    hacer(op, "Duplicar", op.op === "insertarNodo" ? { tipo: "nodo", pagina: pagina.id, nodo: op.nodo.id } : undefined);
  };
  const borrar = () => {
    const ids = multi.filter((id) => id !== pagina.raiz.id && !multi.some((o) => o !== id && esAncestro(o, id)));
    if (!ids.length) return;
    hacer(
      ids.map((id): Operacion => ({ op: "borrarNodo", pagina: pagina.id, nodo: id })),
      ids.length > 1 ? `Borrar ${ids.length} componentes` : `Borrar ${ids[0]}`,
      { tipo: "pagina", pagina: pagina.id },
    );
  };
  const insertarTipo = (tipo: string) => {
    setInsertar(null);
    const d = sitioNuevo();
    const p = puedeCaer(pagina, tipo, d.padre);
    if (!p.ok) return avisar({ tipo: "error", texto: p.motivo });
    const { op, id } = operacionAnadir(pagina, tipo, null);
    if (op.op !== "insertarNodo") return;
    hacer({ ...op, padre: d.padre, posicion: d.pos }, `Añadir ${declaracion(tipo)?.nombre ?? tipo}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
  };
  const abrirInsertar = () => {
    const c = sel ? rect(sel) : null;
    const zona = area.current;
    // Si lo elegido no se ve, primero se desplaza el lienzo hasta él (el menú se abre a su lado, no en el aire).
    if (c && zona && capa.current) {
      const v = zona.getBoundingClientRect();
      const b = capa.current.getBoundingClientRect();
      const arriba = b.top + c[1] * zoom;
      const abajo = b.top + (c[1] + c[3]) * zoom;
      if (abajo < v.top + 40 || arriba > v.bottom - 40) zona.scrollTop += arriba - v.top - v.height / 3;
    }
    requestAnimationFrame(() => {
      const b = capa.current?.getBoundingClientRect();
      if (!b) return;
      setInsertar(c ? { izq: b.left + c[0] * zoom, arriba: b.top + c[1] * zoom, abajo: b.top + (c[1] + c[3]) * zoom } : { izq: b.left + 40, arriba: b.top + 40, abajo: b.top + 40 });
    });
  };

  const teclas = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, textarea, select")) return;
    const k = e.key;
    const flecha = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[k];
    if (flecha && !e.altKey && !e.ctrlKey && !e.metaKey && libreComun && multi.length) {
      const d = e.shiftKey ? paso || 10 : 1;
      hacer(
        multi.map((id): Operacion => {
          const p = info.get(id)!.nodo.posicion ?? { x: 0, y: 0 };
          return { op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: { x: Math.max(0, p.x + flecha[0] * d), y: Math.max(0, p.y + flecha[1] * d) } };
        }),
        "Mover con las flechas",
      );
      return e.preventDefault();
    }
    if ((k === "Delete" || k === "Backspace") && multi.length > 1) {
      borrar();
      e.preventDefault();
      return e.stopPropagation();
    }
    if (k === "Escape") {
      if (modoTab) return salirTab();
      if (insertar) return setInsertar(null);
      if (nodoSel?.padre) elegir(nodoSel.padre.id);
      return e.preventDefault();
    }
    if (k === "Enter" && sel && !e.ctrlKey) {
      empezarEdicion(sel);
      return e.preventDefault();
    }
    if (k === "/" || (k === "+" && !e.ctrlKey && !e.metaKey)) {
      abrirInsertar();
      return e.preventDefault();
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (k === "f" || k === "F")) {
      setFoco(!foco);
      return e.preventDefault();
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const l = k.toLowerCase();
    if (l === "c") copiar();
    else if (l === "v") pegarAqui();
    else if (l === "d") duplicar();
    else if (k === "0") setZoomManual(null);
    else if (k === "1") setZoomManual(1);
    else if (k === "+" || k === "=") setZoomManual(Math.min(3, +(zoom * 1.2).toFixed(2)));
    else if (k === "-") setZoomManual(Math.max(0.25, +(zoom / 1.2).toFixed(2)));
    else return;
    e.preventDefault();
  };

  // ================================================================ pintar

  const porCategoria = new Map<string, ReturnType<typeof componentesRegistrados>>();
  for (const d of componentesRegistrados()) porCategoria.set(d.categoria, [...(porCategoria.get(d.categoria) ?? []), d]);
  const B = ({ titulo, activo = true, onClick, children, pulsado }: { titulo: string; activo?: boolean; onClick: () => void; children: ReactNode; pulsado?: boolean }) => (
    <button type="button" className="lienzo-icono" title={titulo} aria-label={titulo} disabled={!activo} aria-pressed={pulsado} onClick={onClick}>
      {children}
    </button>
  );
  const motivoLibre = libreComun ? "" : " (solo en un layout libre, con todos en el mismo)";
  const nombreDe = (id: string) => declaracion(info.get(id)?.nodo.tipo ?? "")?.nombre ?? info.get(id)?.nodo.tipo ?? id;
  const problemasDe = new Map<string, { errores: number; avisos: number; texto: string[] }>();
  for (const p of problemas) {
    if (p.pagina !== pagina.id || !p.nodo) continue;
    const a = problemasDe.get(p.nodo) ?? { errores: 0, avisos: 0, texto: [] };
    if (p.nivel === "error") a.errores++;
    else a.avisos++;
    a.texto.push(p.mensaje);
    problemasDe.set(p.nodo, a);
  }
  const selRect = sel ? rect(sel) : undefined;
  const pantallaActiva = (Object.keys(PANTALLAS) as (keyof typeof PANTALLAS)[]).find((k) => PANTALLAS[k].ancho === ancho);
  const g = gesto;

  // Caja que se está cambiando de tamaño (vista previa del asa) y fantasma del arrastre.
  const cajaAsa: C4 | null =
    g?.clase === "asa" ? [g.caja[0], g.caja[1], g.eje === "alto" ? g.caja[2] : Math.max(40, ajustar(g.caja[2] + g.x - g.x0, paso)), g.eje === "ancho" ? g.caja[3] : Math.max(20, ajustar(g.caja[3] + g.y - g.y0, paso))] : null;
  const rf = g?.clase === "mover" ? rectHijo(g.id) : undefined;
  const fantasma: C4 | null = g?.clase === "mover" && rf ? [g.x - g.dx, g.y - g.dy, rf[2], rf[3]] : null;
  const medidaAlt = alt && sel && hover && hover !== sel && rect(sel) && rect(hover) ? distancias(rect(sel)!, rect(hover)!) : [];
  const asaCol = g?.clase === "asaColumna" ? M?.columnas[g.rejilla]?.[g.i] : undefined;
  const anchoAsaCol = g?.clase === "asaColumna" ? Math.max(40, ajustar(g.ancho0 + g.x - g.x0, paso)) : 0;

  return (
    <div className={`lienzo ${espacio ? "lz-espacio" : ""}`} tabIndex={-1} onKeyDown={teclas} ref={raizLienzo}>
      {/* ---- barra 1: pantalla, zoom, acciones, migas */}
      <div className="lienzo-barra">
        <B titulo={paleta ? "Ocultar componentes" : "Mostrar componentes"} onClick={() => setPaleta(!paleta)}>
          {paleta ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
        </B>
        <div className="lienzo-pantallas" role="radiogroup" aria-label="Pantalla">
          {(Object.keys(PANTALLAS) as (keyof typeof PANTALLAS)[]).map((k) => {
            const P = PANTALLAS[k];
            return (
              <button key={k} type="button" role="radio" aria-checked={pantallaActiva === k} className={pantallaActiva === k ? "activa" : ""} title={`${P.nombre} (${P.ancho} px)`} onClick={() => setAncho(P.ancho)}>
                <P.icono size={14} /> {P.nombre}
              </button>
            );
          })}
          <span className="lienzo-ancho" title="Ancho de la pantalla: arrastra el borde derecho de la página para cambiarlo">
            {ancho} px
          </span>
        </div>
        <div className="lienzo-zoom">
          <button type="button" aria-label="Alejar (Ctrl −)" onClick={() => setZoomManual(Math.max(0.25, +(zoom / 1.2).toFixed(2)))}>
            <ZoomOut size={14} />
          </button>
          <button type="button" className="lienzo-ajustar" title="Ajustar (Ctrl+0) · 100 % (Ctrl+1) · Ctrl+rueda para acercar" aria-pressed={zoomManual === null} onClick={() => setZoomManual(zoomManual === null ? 1 : null)}>
            {Math.round(zoom * 100)} %
          </button>
          <button type="button" aria-label="Acercar (Ctrl +)" onClick={() => setZoomManual(Math.min(3, +(zoom * 1.2).toFixed(2)))}>
            <ZoomIn size={14} />
          </button>
        </div>
        {nodoSel?.padre && multi.length <= 1 && (
          <div className="lienzo-acciones">
            <select
              className="entrada"
              aria-label="Envolver en un layout"
              value=""
              onChange={(e) => {
                if (e.target.value) envolver(e.target.value as TipoLayout);
              }}
            >
              <option value="">Envolver en…</option>
              <option value="horizontal">Layout horizontal →</option>
              <option value="vertical">Layout vertical ↓</option>
              <option value="rejilla">Layout rejilla ▦</option>
              <option value="flujo">Layout flujo ↩</option>
              <option value="libre">Layout libre ✥</option>
            </select>
            {nodoSel.nodo.tipo === "layout" && (
              <B titulo="Quitar el layout (deja su contenido en su sitio)" onClick={quitarLayout}>
                <Ungroup size={15} />
              </B>
            )}
            <B titulo="Copiar (Ctrl+C)" onClick={copiar}>
              <Copy size={15} />
            </B>
            <B titulo="Pegar (Ctrl+V)" onClick={pegarAqui}>
              <ClipboardPaste size={15} />
            </B>
          </div>
        )}
        <nav className="lienzo-migas" aria-label="Ruta de lo seleccionado">
          <button type="button" onClick={() => seleccionar({ tipo: "pagina", pagina: pagina.id })}>
            {pagina.titulo || pagina.id}
          </button>
          {ruta.map((n) => (
            <span key={n.id}>
              {" › "}
              <button type="button" className={n.id === sel ? "actual" : ""} onClick={() => elegir(n.id)}>
                {n.id}
              </button>
            </span>
          ))}
        </nav>
        <B titulo={foco ? "Salir del modo foco (F)" : "Modo foco: solo el lienzo (F)"} pulsado={foco} onClick={() => setFoco(!foco)}>
          {foco ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </B>
      </div>

      {/* ---- barra 2: maquetación y estados */}
      <div className="lienzo-maquetacion" role="toolbar" aria-label="Maquetación">
        <B titulo={`Alinear a la izquierda${motivoLibre}`} activo={libreComun && multi.length > 1} onClick={() => alinear("izquierda")}>
          <AlignStartVertical size={15} />
        </B>
        <B titulo={`Centrar en horizontal${motivoLibre}`} activo={libreComun && multi.length > 1} onClick={() => alinear("centroH")}>
          <AlignCenterVertical size={15} />
        </B>
        <B titulo={`Alinear a la derecha${motivoLibre}`} activo={libreComun && multi.length > 1} onClick={() => alinear("derecha")}>
          <AlignEndVertical size={15} />
        </B>
        <B titulo={`Alinear arriba${motivoLibre}`} activo={libreComun && multi.length > 1} onClick={() => alinear("arriba")}>
          <AlignStartHorizontal size={15} />
        </B>
        <B titulo={`Centrar en vertical${motivoLibre}`} activo={libreComun && multi.length > 1} onClick={() => alinear("centroV")}>
          <AlignCenterHorizontal size={15} />
        </B>
        <B titulo={`Alinear abajo${motivoLibre}`} activo={libreComun && multi.length > 1} onClick={() => alinear("abajo")}>
          <AlignEndHorizontal size={15} />
        </B>
        <span className="sep" />
        <B titulo={`Repartir en horizontal (3 o más)${motivoLibre}`} activo={libreComun && multi.length > 2} onClick={() => repartir("h")}>
          <AlignHorizontalDistributeCenter size={15} />
        </B>
        <B titulo={`Repartir en vertical (3 o más)${motivoLibre}`} activo={libreComun && multi.length > 2} onClick={() => repartir("v")}>
          <AlignVerticalDistributeCenter size={15} />
        </B>
        <span className="sep" />
        <B titulo="Igualar el ancho al de la referencia (en una rejilla: las columnas que ocupa)" activo={!!tipoComun && multi.length > 1 && tipoComun !== "vertical"} onClick={() => igualar("ancho")}>
          <MoveHorizontal size={15} />
        </B>
        <B titulo="Igualar el alto al de la referencia" activo={!!tipoComun && multi.length > 1} onClick={() => igualar("alto")}>
          <MoveVertical size={15} />
        </B>
        <B titulo="Igualar el tamaño al de la referencia" activo={!!tipoComun && multi.length > 1} onClick={() => igualar("tamano")}>
          <Scaling size={15} />
        </B>
        <span className="sep" />
        <B titulo={`Cuadrícula de ${PASO} px (al soltar y al cambiar el tamaño)`} pulsado={cuadricula} onClick={() => setCuadricula(!cuadricula)}>
          <Grid3x3 size={15} />
        </B>
        <B titulo="Dimensiones de lo seleccionado · con Alt, distancias al que señalas" pulsado={dimensiones} onClick={() => setDimensiones(!dimensiones)}>
          <Ruler size={15} />
        </B>
        <B titulo="Rayos X: ver la estructura (layouts y contenedores)" pulsado={rayosX} onClick={() => setRayosX(!rayosX)}>
          <ScanEye size={15} />
        </B>
        <B titulo="Reglas" pulsado={reglas} onClick={() => setReglas(!reglas)}>
          <span className="lz-icono-texto">⊢</span>
        </B>
        <span className="sep" />
        <B titulo="Orden de tabulación: pulsa los controles en el orden que quieras (Esc para terminar)" pulsado={modoTab} onClick={() => (modoTab ? salirTab() : setModoTab(true))}>
          <ListOrdered size={15} />
        </B>
        {modoTab && libreDeSel && (
          <B titulo="Ordenar por posición (de arriba abajo y de izquierda a derecha)" onClick={() => hacer(operacionesOrdenarPorPosicion(pagina, libreDeSel.id), "Ordenar por posición")}>
            <ArrowDownWideNarrow size={15} />
          </B>
        )}
        <span className="sep" />
        <label className="lz-estado" title="Ver la página como la ve este rol (lo que no puede ver no se pinta)">
          <span>Ver como</span>
          <select aria-label="Ver como el rol" value={rolActivo?.id ?? ""} onChange={(e) => setRol(e.target.value)}>
            {ed.app.app.roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="lz-estado" title="Datos del lienzo: de muestra (sin llamar a Velneo), reales, sin registros o con un error">
          <span>Datos</span>
          <select aria-label="Datos del lienzo" value={datos} onChange={(e) => setDatos(e.target.value)}>
            {DATOS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        </label>
        {nombresParam.map((n) => (
          <label key={n} className="lz-estado" title={`Parámetro «${n}» de la ruta (por defecto 1: el primer registro de muestra)`}>
            <span>{n}</span>
            <input aria-label={`Parámetro ${n}`} value={paramsRuta[n] ?? ""} placeholder="1" onChange={(e) => setParamsRuta({ ...paramsRuta, [n]: e.target.value })} />
          </label>
        ))}
        <B titulo="Ver también lo oculto por «visible si» (rayado)" pulsado={ocultos} onClick={() => setOcultos(!ocultos)}>
          <Eye size={15} />
        </B>
        <span className="lienzo-pista">
          {modoTab
            ? "Orden de tabulación: pulsa los controles de un layout libre en orden. En los demás layouts el orden es el visual."
            : multi.length > 1
              ? `${multi.length} seleccionados · referencia: ${sel}`
              : sel && !selRect
                ? `«${sel}» no se ve con este rol o estos datos`
                : "Doble clic: escribir · / insertar · Alt: medir · Espacio: desplazar · F: foco"}
        </span>
      </div>

      <div className="lienzo-cuerpo">
        {paleta && (
          <aside className="lienzo-paleta" aria-label="Componentes">
            {[...porCategoria.entries()].map(([cat, ds]) => (
              <div key={cat} className="paleta-grupo">
                <div className="paleta-titulo">{CATEGORIAS[cat] ?? cat}</div>
                {ds.map((d) => (
                  <div
                    key={d.tipo}
                    className="paleta-item"
                    draggable
                    title={`${d.descripcion}\nArrástralo al lienzo, o haz clic para añadirlo en lo seleccionado.`}
                    onDragStart={(e) => {
                      externo = { clase: "nuevo", tipo: d.tipo };
                      e.dataTransfer.setData("text/plain", d.tipo);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onDragEnd={() => {
                      externo = null;
                      setCaida(null);
                      setGuias([]);
                    }}
                    onClick={() => insertarTipo(d.tipo)}
                  >
                    <Icono nombre={d.icono ?? d.tipo} size={14} />
                    <span>{d.nombre}</span>
                  </div>
                ))}
              </div>
            ))}
            <p className="paleta-nota">Los campos se arrastran desde la pestaña «Velneo» a una ficha (varios con Ctrl o Mayús + clic) o a una rejilla de datos, como columnas.</p>
          </aside>
        )}
        <div className={`lienzo-area ${reglas ? "con-reglas" : ""}`} ref={area}>
          {errorBorrador && <div className="lz-error-borrador">{errorBorrador}</div>}
          <div className="lz-escenario" style={{ width: ancho * zoom, height: altoPagina * zoom }}>
            {reglas && <Reglas ancho={ancho} alto={altoPagina} zoom={zoom} sel={selRect ?? null} />}
            {src ? (
              <iframe ref={marco} className="lz-marco" src={src} title={`Diseño de ${pagina.id}`} tabIndex={-1} style={{ width: ancho, height: altoPagina, transform: `scale(${zoom})` }} />
            ) : (
              <div className="lz-cargando">Preparando el lienzo…</div>
            )}
            <div
              ref={capa}
              className={`lz-capa ${g?.clase === "pan" || espacio ? "pan" : ""}`}
              onPointerDown={abajo}
              onPointerMove={mover}
              onPointerUp={arriba}
              onPointerCancel={() => {
                setGesto(null);
                setCaida(null);
                setGuias([]);
              }}
              onPointerLeave={() => !gesto && setHover(null)}
              onDoubleClick={dobleClic}
              onDragOver={sobreExterno}
              onDrop={soltarExterno}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setCaida(null);
                  setGuias([]);
                }
              }}
            >
              {rayosX &&
                [...info.values()]
                  .filter((i) => declaracion(i.nodo.tipo)?.hijos && rect(i.nodo.id) && i.prof > 0)
                  .map((i) => (
                    <div key={`x-${i.nodo.id}`} className={`lz-rayos lz-rayos-${tipoLayoutDe(i.nodo) ?? i.nodo.tipo}`} style={R(rect(i.nodo.id)!)}>
                      <span>
                        {nombreDe(i.nodo.id)} {tipoLayoutDe(i.nodo) ?? ""} · {i.nodo.id}
                      </span>
                    </div>
                  ))}
              {cuadricula &&
                [...info.values()]
                  .filter((i) => tipoLayoutDe(i.nodo) === "libre" && rect(i.nodo.id))
                  .map((i) => <div key={`c-${i.nodo.id}`} className="lz-cuadricula" style={{ ...R(rect(i.nodo.id)!), backgroundSize: `${PASO * zoom}px ${PASO * zoom}px` }} />)}
              {caida && (caida.tipo === "nodo" ? rect(caida.contenedor) : rect(caida.rejilla)) && (
                <div className={`lz-destino ${caida.motivo ? "mal" : ""}`} style={R((caida.tipo === "nodo" ? rect(caida.contenedor) : rect(caida.rejilla))!)}>
                  <span>{caida.motivo ?? (caida.tipo === "nodo" ? `En ${nombreDe(caida.contenedor)} · ${caida.contenedor}` : "Nueva columna aquí")}</span>
                </div>
              )}
              {caida?.linea && !caida.motivo && <div className={`lz-guia-caida ${caida.tipo === "nodo" && caida.posicion ? "libre" : ""}`} style={R([caida.linea.x, caida.linea.y, caida.linea.ancho, caida.linea.alto])} />}
              {guias.map((gu, i) => (
                <div key={i} className={`lz-guia ${gu.eje}`} style={gu.eje === "x" ? { left: gu.pos * zoom, top: gu.desde * zoom, height: (gu.hasta - gu.desde) * zoom } : { top: gu.pos * zoom, left: gu.desde * zoom, width: (gu.hasta - gu.desde) * zoom }} />
              ))}
              {fantasma && <div className="lz-fantasma" style={R(fantasma)} />}
              {/* Una pestaña elegida: además de su contenido, se marca su botón. */}
              {sel && info.get(sel)?.nodo.tipo === "pestana" && M?.pestanas?.[sel] && M.nodos[sel] && <div className="lz-pestana-sel" style={R(M.pestanas[sel]!)} />}
              {hover && hover !== sel && !gesto && rect(hover) && (
                <div className="lz-hover" style={R(rect(hover)!)}>
                  <span className="lz-chip">
                    {nombreDe(hover)} · {hover}
                  </span>
                </div>
              )}
              {multi
                .filter((id) => id !== sel && rect(id))
                .map((id) => (
                  <div key={`m-${id}`} className="lz-marcado" style={R(rect(id)!)} />
                ))}
              {selRect && !editando && (
                <div className="lz-seleccion" style={R(cajaAsa ?? selRect)}>
                  {g?.clase !== "mover" && (
                    <div className="lz-flotante" onPointerDown={(e) => e.stopPropagation()}>
                      <span className="lz-chip fuerte">
                        <Icono nombre={declaracion(nodoSel!.nodo.tipo)?.icono ?? nodoSel!.nodo.tipo} size={12} /> {nombreDe(sel!)} · {sel}
                      </span>
                      {nodoSel?.padre && (
                        <button type="button" title="Seleccionar el contenedor (Esc)" aria-label="Seleccionar el contenedor" onClick={() => elegir(nodoSel.padre!.id)}>
                          <ArrowUpLeft size={13} />
                        </button>
                      )}
                      <button type="button" title="Insertar aquí (/)" aria-label="Insertar aquí" onClick={abrirInsertar}>
                        <Plus size={13} />
                      </button>
                      {nodoSel?.padre && (
                        <>
                          <button type="button" title="Duplicar (Ctrl+D)" aria-label="Duplicar" onClick={duplicar}>
                            <CopyPlus size={13} />
                          </button>
                          <button type="button" className="peligro" title="Borrar (Supr)" aria-label="Borrar" onClick={borrar}>
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {dimensiones && <span className="lz-dimensiones">{`${Math.round((cajaAsa ?? selRect)[2])} × ${Math.round((cajaAsa ?? selRect)[3])}`}</span>}
                  {nodoSel?.padre && tipoLayoutDe(nodoSel.padre) && !modoTab && (
                    <>
                      {tipoLayoutDe(nodoSel.padre) !== "vertical" && <span className="asa asa-e" role="separator" aria-label="Cambiar el ancho" onPointerDown={empezarAsa("ancho")} />}
                      <span className="asa asa-s" role="separator" aria-label="Cambiar el alto" onPointerDown={empezarAsa("alto")} />
                      {tipoLayoutDe(nodoSel.padre) !== "vertical" && <span className="asa asa-se" role="separator" aria-label="Cambiar el tamaño" onPointerDown={empezarAsa("ambos")} />}
                    </>
                  )}
                </div>
              )}
              {sel &&
                info.get(sel)?.nodo.tipo === "rejilla" &&
                !gesto &&
                (M?.columnas[sel] ?? []).map(([campo, x, y, w, h], i, cols) => (
                  <div key={`col-${campo}`} className="lz-col" data-col={campo} style={R([x, y, w, h])} title={`${campo} · arrastra para reordenar`}>
                    {cols.length > 1 && (
                      <button
                        type="button"
                        className="lz-col-quitar"
                        aria-label={`Quitar la columna ${campo}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          const op = operacionQuitarColumna(pagina, sel, i);
                          if (op) hacer(op, `Quitar columna ${campo}`);
                        }}
                      >
                        <X size={10} />
                      </button>
                    )}
                    <span
                      className="lz-col-asa"
                      role="separator"
                      aria-label={`Ancho de ${campo}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        capa.current!.setPointerCapture(e.pointerId);
                        const { x: px } = punto(e.clientX, e.clientY);
                        setGesto({ clase: "asaColumna", rejilla: sel, i, x0: px, ancho0: w, x: px });
                      }}
                    />
                  </div>
                ))}
              {asaCol && (
                <div className="lz-col-previa" style={R([asaCol[1], asaCol[2], anchoAsaCol, asaCol[4]])}>
                  <span className="lz-dimensiones">{anchoAsaCol} px</span>
                </div>
              )}
              {g?.clase === "recuadro" && <div className="lz-recuadro" style={R([Math.min(g.x0, g.x), Math.min(g.y0, g.y), Math.abs(g.x - g.x0), Math.abs(g.y - g.y0)])} />}
              {medidaAlt.map((m, i) => (
                <div key={`d-${i}`} className={`lz-distancia ${m.eje}`} style={m.eje === "x" ? { left: m.desde * zoom, top: m.en * zoom, width: (m.hasta - m.desde) * zoom } : { top: m.desde * zoom, left: m.en * zoom, height: (m.hasta - m.desde) * zoom }}>
                  <span>{Math.round(m.hasta - m.desde)}</span>
                </div>
              ))}
              {modoTab &&
                [...numerosTab]
                  .filter(([id]) => rect(id))
                  .map(([id, n]) => (
                    <span key={`t-${id}`} className={`lz-tab ${tipoLayoutDe(info.get(id)?.padre) === "libre" ? "libre" : ""}`} style={{ left: rect(id)![0] * zoom - 8, top: rect(id)![1] * zoom - 8 }}>
                      {n}
                    </span>
                  ))}
              {[...problemasDe]
                .filter(([id]) => rect(id))
                .map(([id, p]) => (
                  <button
                    key={`p-${id}`}
                    type="button"
                    className={`lz-problema ${p.errores ? "error" : "aviso"}`}
                    style={{ left: (rect(id)![0] + rect(id)![2]) * zoom - 9, top: rect(id)![1] * zoom - 9 }}
                    title={p.texto.join("\n")}
                    aria-label={`${p.errores + p.avisos} problemas en ${id}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => elegir(id)}
                  >
                    {p.errores + p.avisos}
                  </button>
                ))}
              {editando && rect(editando.id) && (
                <EdicionEnSitio
                  caja={R(rect(editando.id)!)}
                  zona={EDITABLE[info.get(editando.id)?.nodo.tipo ?? ""]?.zona ?? "todo"}
                  estilo={M?.estilos[editando.id]}
                  zoom={zoom}
                  valor={editando.valor}
                  cambiar={(v) => setEditando({ ...editando, valor: v })}
                  terminar={terminarEdicion}
                />
              )}
              {insertar && <InsertarRapido ancla={insertar} elegir={insertarTipo} cerrar={() => setInsertar(null)} />}
            </div>
            {/* Propuesta de la IA: lo nuevo y lo que cambia, marcado; el lienzo no se edita hasta aceptar o descartar. */}
            {difIA && (
              <div className="lz-ia-capa" title="Propuesta de la IA: acéptala o descártala abajo">
                {difIA.nuevos
                  .filter((id) => rect(id))
                  .map((id) => (
                    <div key={`ian-${id}`} className="lz-ia-nuevo" data-ia-nuevo={id} style={R(rect(id)!)}>
                      <span>nuevo</span>
                    </div>
                  ))}
                {difIA.cambiados
                  .filter((id) => rect(id) && !difIA.nuevos.includes(id))
                  .map((id) => (
                    <div key={`iac-${id}`} className="lz-ia-cambiado" data-ia-cambiado={id} style={R(rect(id)!)}>
                      <span>cambia</span>
                    </div>
                  ))}
              </div>
            )}
            <div
              className="lz-borde-pantalla"
              title="Arrastra para cambiar el ancho de la pantalla"
              aria-label="Ancho de la pantalla"
              role="separator"
              style={{ left: ancho * zoom }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setGesto({ clase: "anchoPantalla", x0: e.clientX, ancho0: ancho });
              }}
              onPointerMove={(e) => {
                const ga = gestoRef.current;
                if (ga?.clase === "anchoPantalla") setAncho(Math.round(Math.min(2560, Math.max(320, ga.ancho0 + (e.clientX - ga.x0) / zoom))));
              }}
              onPointerUp={() => setGesto(null)}
            />
          </div>
        </div>
      </div>
      <div className="lienzo-ia">
        <TarjetaPropuestaIA ambito={{ tipo: "pagina", pagina: pagina.id }} />
        <PedirIA ambito={{ tipo: "pagina", pagina: pagina.id }} etiqueta={`Página · ${pagina.titulo ?? pagina.id}`} placeholder="Pídeselo a la IA: «añade un filtro por familia», «pon el total abajo»…" />
      </div>
    </div>
  );
}

// ================================================================== piezas

/** Distancias entre dos cajas (para medir con Alt). */
function distancias(a: C4, b: C4): { eje: "x" | "y"; desde: number; hasta: number; en: number }[] {
  const r: { eje: "x" | "y"; desde: number; hasta: number; en: number }[] = [];
  const solapanY = Math.max(a[1], b[1]) < Math.min(a[1] + a[3], b[1] + b[3]);
  const solapanX = Math.max(a[0], b[0]) < Math.min(a[0] + a[2], b[0] + b[2]);
  const enY = solapanY ? (Math.max(a[1], b[1]) + Math.min(a[1] + a[3], b[1] + b[3])) / 2 : a[1] + a[3] / 2;
  const enX = solapanX ? (Math.max(a[0], b[0]) + Math.min(a[0] + a[2], b[0] + b[2])) / 2 : a[0] + a[2] / 2;
  if (b[0] >= a[0] + a[2]) r.push({ eje: "x", desde: a[0] + a[2], hasta: b[0], en: enY });
  else if (a[0] >= b[0] + b[2]) r.push({ eje: "x", desde: b[0] + b[2], hasta: a[0], en: enY });
  else if (b[0] > a[0] && b[0] + b[2] < a[0] + a[2]) {
    r.push({ eje: "x", desde: a[0], hasta: b[0], en: b[1] + b[3] / 2 });
    r.push({ eje: "x", desde: b[0] + b[2], hasta: a[0] + a[2], en: b[1] + b[3] / 2 });
  }
  if (b[1] >= a[1] + a[3]) r.push({ eje: "y", desde: a[1] + a[3], hasta: b[1], en: enX });
  else if (a[1] >= b[1] + b[3]) r.push({ eje: "y", desde: b[1] + b[3], hasta: a[1], en: enX });
  else if (b[1] > a[1] && b[1] + b[3] < a[1] + a[3]) {
    r.push({ eje: "y", desde: a[1], hasta: b[1], en: b[0] + b[2] / 2 });
    r.push({ eje: "y", desde: b[1] + b[3], hasta: a[1] + a[3], en: b[0] + b[2] / 2 });
  }
  return r.filter((m) => m.hasta - m.desde >= 1);
}

/** Reglas en px de la página (marcando lo seleccionado). */
function Reglas({ ancho, alto, zoom, sel }: { ancho: number; alto: number; zoom: number; sel: C4 | null }) {
  const paso = zoom < 0.5 ? 200 : zoom < 1 ? 100 : 50;
  const marcas = (n: number) => Array.from({ length: Math.floor(n / paso) + 1 }, (_, i) => i * paso);
  return (
    <>
      <div className="lz-regla h" style={{ width: ancho * zoom }}>
        {sel && <i style={{ left: sel[0] * zoom, width: sel[2] * zoom }} />}
        {marcas(ancho).map((m) => (
          <span key={m} style={{ left: m * zoom }}>
            {m}
          </span>
        ))}
      </div>
      <div className="lz-regla v" style={{ height: alto * zoom }}>
        {sel && <i style={{ top: sel[1] * zoom, height: sel[3] * zoom }} />}
        {marcas(alto).map((m) => (
          <span key={m} style={{ top: m * zoom }}>
            {m}
          </span>
        ))}
      </div>
    </>
  );
}

/** Edición en el sitio: un campo de texto encima del componente, con su tipo de letra. */
function EdicionEnSitio(p: {
  caja: { left: number; top: number; width: number; height: number };
  zona: "todo" | "arriba";
  estilo?: { fs: number; fw: string; ff: string; ta: string };
  zoom: number;
  valor: string;
  cambiar: (v: string) => void;
  terminar: (guardar: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const hecho = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const fin = (guardar: boolean) => {
    if (hecho.current) return;
    hecho.current = true;
    p.terminar(guardar);
  };
  const alto = p.zona === "arriba" ? Math.min(p.caja.height, Math.max(24, (p.estilo?.fs ?? 14) * 1.8 * p.zoom)) : p.caja.height;
  return (
    <input
      ref={ref}
      className="lz-edicion"
      aria-label="Editar el texto"
      style={{ left: p.caja.left, top: p.caja.top, width: Math.max(p.caja.width, 120), height: Math.max(alto, 22), fontSize: (p.estilo?.fs ?? 14) * p.zoom, fontWeight: p.estilo?.fw, fontFamily: p.estilo?.ff, textAlign: (p.estilo?.ta as "left" | undefined) ?? "left" }}
      value={p.valor}
      onChange={(e) => p.cambiar(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") fin(true);
        if (e.key === "Escape") fin(false);
      }}
      onBlur={() => fin(true)}
    />
  );
}

/**
 * Insertar rápido: buscar un componente por su nombre y añadirlo en lo seleccionado (o detrás). Flota sobre todo
 * el editor (no lo recorta el lienzo): se abre debajo del elemento y, si no cabe, encima; nunca se sale de la
 * pantalla. Se cierra al desplazar el lienzo.
 */
function InsertarRapido(p: { ancla: { izq: number; arriba: number; abajo: number }; elegir: (tipo: string) => void; cerrar: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const f = q.toLowerCase();
  const lista = componentesRegistrados().filter((d) => !f || d.nombre.toLowerCase().includes(f) || d.tipo.toLowerCase().includes(f) || (d.descripcion ?? "").toLowerCase().includes(f));
  const ref = useRef<HTMLInputElement>(null);
  const elegir = useCallback((t: string | undefined) => t && p.elegir(t), [p]);
  const caja = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  // El foco, cuando ya está colocado (oculto no se puede enfocar).
  const colocado = pos !== null;
  useEffect(() => {
    if (colocado) ref.current?.focus();
  }, [colocado]);
  useLayoutEffect(() => {
    const alto = 320; // buscador + lista (la lista se acorta si hace falta)
    const margen = 8;
    const debajo = window.innerHeight - p.ancla.abajo - margen * 2;
    const encima = p.ancla.arriba - margen * 2;
    const abajo = debajo >= Math.min(alto, 220) || debajo >= encima;
    const maxH = Math.max(140, Math.min(alto, abajo ? debajo : encima));
    const left = Math.min(Math.max(margen, p.ancla.izq), window.innerWidth - 268 - margen);
    setPos({ left, top: abajo ? p.ancla.abajo + margen : p.ancla.arriba - margen - maxH, maxH });
  }, [p.ancla]);
  useEffect(() => {
    const fuera = (e: PointerEvent) => caja.current && !caja.current.contains(e.target as Node) && p.cerrar();
    const desde = performance.now();
    // Desplazar el lienzo lo cierra (salvo el desplazamiento que lo trajo a la vista al abrirlo).
    const desplazar = (e: Event) => performance.now() - desde > 250 && caja.current && !caja.current.contains(e.target as Node) && p.cerrar();
    document.addEventListener("pointerdown", fuera, true);
    window.addEventListener("scroll", desplazar, true);
    return () => {
      document.removeEventListener("pointerdown", fuera, true);
      window.removeEventListener("scroll", desplazar, true);
    };
  }, [p]);
  return createPortal(
    <div
      ref={caja}
      className="lz-insertar"
      style={pos ? { left: pos.left, top: pos.top, height: pos.maxH } : { visibility: "hidden" }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <input
        ref={ref}
        placeholder="Insertar componente…"
        aria-label="Buscar componente para insertar"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setI(0);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "ArrowDown") setI(Math.min(i + 1, lista.length - 1));
          else if (e.key === "ArrowUp") setI(Math.max(i - 1, 0));
          else if (e.key === "Enter") elegir(lista[i]?.tipo);
          else if (e.key === "Escape") p.cerrar();
          else return;
          e.preventDefault();
        }}
      />
      <ul role="listbox">
        {lista.map((d, k) => (
          <li key={d.tipo} role="option" aria-selected={k === i} className={k === i ? "activo" : ""} onMouseEnter={() => setI(k)} onClick={() => elegir(d.tipo)}>
            <Icono nombre={d.icono ?? d.tipo} size={14} />
            <span>{d.nombre}</span>
            <small>{CATEGORIAS[d.categoria] ?? d.categoria}</small>
          </li>
        ))}
        {!lista.length && <li className="vacio">Nada con «{q}»</li>}
      </ul>
    </div>,
    document.body,
  );
}
