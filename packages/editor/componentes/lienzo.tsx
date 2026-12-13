"use client";
/**
 * Lienzo de diseño (LIENZO.md). La página en cajas ESQUEMÁTICAS con la misma maquetación que la app
 * (estiloLayout / estiloCelda / container queries); los datos reales se ven en la vista previa.
 *
 * Tanda 1: pantallas, zoom, selección sincronizada, migas.
 * Tanda 2: arrastrar y soltar (mover, desde la paleta, campos de Velneo), guía de caída, asas de tamaño,
 *          envolver en layout / quitar layout, copiar, pegar y duplicar.
 * Tanda 3: selección múltiple con referencia, barra de maquetación (alinear, repartir, igualar, cuadrícula,
 *          dimensiones, flechas), orden de tabulación, columnas de la rejilla de datos arrastrando y asistente
 *          de campos (varios campos → rejilla de 2 columnas).
 * Todo son operaciones normales del modelo (Ctrl+Z las deshace).
 */
import {
  buscarNodo,
  clasesLayout,
  componentesRegistrados,
  CSS_MAQUETACION,
  declaracion,
  duplicarNodo,
  estiloCelda,
  estiloLayout,
  caminoA,
  type Nodo,
  type Operacion,
  type Pagina,
  type PropsLayout,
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
  ClipboardPaste,
  Copy,
  CopyPlus,
  Grid3x3,
  ListOrdered,
  Monitor,
  MoveHorizontal,
  MoveVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Ruler,
  Scaling,
  Smartphone,
  Tablet,
  Ungroup,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type DragEvent, type MouseEvent as RMouseEvent, type ReactNode } from "react";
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
import { Icono } from "./iconos";

const PANTALLAS = { escritorio: { ancho: 1280, icono: Monitor, nombre: "Escritorio" }, tablet: { ancho: 820, icono: Tablet, nombre: "Tablet" }, movil: { ancho: 390, icono: Smartphone, nombre: "Móvil" } } as const;
type Pantalla = keyof typeof PANTALLAS;
const FLECHA: Record<TipoLayout, string> = { vertical: "↓", horizontal: "→", rejilla: "▦", flujo: "↩", libre: "✥" };
const CATEGORIAS: Record<string, string> = { estructura: "Estructura", presentacion: "Presentación", datos: "Datos", campos: "Campos", acciones: "Acciones", relaciones: "Relaciones", personalizados: "Personalizados" };
const PASO_CUADRICULA = 10;
/** Componentes que reciben el foco (los que cuentan en el orden de tabulación). */
const ENFOCABLES = new Set(["campo", "boton", "rejilla"]);

// ---------------------------------------------------------------- arrastre (lo que se lleva el puntero)

/** Lo que se está arrastrando. En dragover el navegador no deja leer dataTransfer, así que va aquí. */
type Arrastre =
  | { clase: "mover"; nodo: string; tipo: string; dx: number; dy: number }
  | { clase: "nuevo"; tipo: string }
  | { clase: "campos"; campos: string[]; tabla: string }
  | { clase: "columna"; rejilla: string; i: number };
let arrastre: Arrastre | null = null;

/** Para el árbol de Velneo: empezar a arrastrar uno o varios campos (con un letrero «N campos»). */
export function arrastrarCampos(e: DragEvent, tabla: string, campos: string[]) {
  arrastre = { clase: "campos", campos, tabla };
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
  arrastre = null;
}
let portapapeles: Nodo | null = null;
/** En un asa: que el navegador no empiece a arrastrar la caja o la columna que la contiene. */
const sinArrastre = (e: { preventDefault(): void; stopPropagation(): void }) => {
  e.preventDefault();
  e.stopPropagation();
};

interface Caida {
  contenedor: string;
  indice: number;
  linea: Caja | null;
  /** Posición en un layout libre (px sin zoom). */
  posicion?: { x: number; y: number };
  motivo?: string;
}

const cajaDe = (r: DOMRect): Caja => ({ x: r.left, y: r.top, ancho: r.width, alto: r.height });
const tipoLayoutDe = (n: Nodo | undefined | null): TipoLayout | null => (n?.tipo === "layout" ? (((n.props ?? {}) as { tipo?: TipoLayout }).tipo ?? "vertical") : null);

/** Lo que comparten todas las cajas (en lugar de pasarlo de padre a hijo). */
interface CtxLienzo {
  pagina: Pagina;
  multi: string[];
  referencia: string | null;
  elegir: (id: string, e?: RMouseEvent) => void;
  zoom: number;
  paso: number;
  dimensiones: boolean;
  ordenTab: Map<string, number> | null;
  sobre: (e: DragEvent<HTMLDivElement>, contenedor: Nodo, tipo: TipoLayout | "pila") => void;
  soltar: (e: DragEvent<HTMLDivElement>) => void;
  caida: Caida | null;
  setCaida: (c: Caida | null) => void;
}
const Ctx = createContext<CtxLienzo | null>(null);
const useLienzo = () => useContext(Ctx)!;

export function Lienzo() {
  const ed = useEditor();
  const { pagina, seleccion, seleccionar, hacer, avisar, esquema } = ed;
  const [pantalla, setPantalla] = useState<Pantalla>("escritorio");
  const [zoomManual, setZoomManual] = useState<number | null>(null);
  const [paleta, setPaleta] = useState(true);
  const [caida, setCaida] = useState<Caida | null>(null);
  const [multi, setMulti] = useState<string[]>([]);
  const [cuadricula, setCuadricula] = useState(true);
  const [dimensiones, setDimensiones] = useState(false);
  const [modoTab, setModoTab] = useState(false);
  const contadorTab = useRef<Record<string, number>>({});
  const fondo = useRef<HTMLDivElement>(null);
  const [disponible, setDisponible] = useState(1200);
  useEffect(() => {
    const el = fondo.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDisponible(el.clientWidth - 56));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sel = pagina && seleccion.tipo === "nodo" && seleccion.pagina === pagina.id ? seleccion.nodo : null;
  // La selección múltiple vive aquí; la del editor es la REFERENCIA (la última pulsada, como en vDevelop).
  useEffect(() => {
    setMulti((m) => (!sel ? [] : m.includes(sel) ? m.filter((id) => pagina && buscarNodo(pagina.raiz, id)) : [sel]));
  }, [sel, pagina]);
  if (!pagina) return <div className="lienzo-vacio">Abre una página para diseñarla.</div>;
  const nodoSel = sel ? buscarNodo(pagina.raiz, sel) : null;
  const ruta = sel ? (caminoA(pagina.raiz, sel) ?? []) : [];
  const elegir = (id: string, e?: RMouseEvent) => {
    if (modoTab) return clicOrden(id);
    if (e && (e.ctrlKey || e.metaKey || e.shiftKey) && id !== pagina.raiz.id) {
      const ya = multi.includes(id);
      // Ctrl/Mayús+clic en uno marcado que no es la referencia → pasa a ser la referencia (el Alt+clic de vDevelop).
      if (ya && id !== sel) return seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
      const nuevo = ya ? multi.filter((x) => x !== id) : [...multi.filter((x) => x !== pagina.raiz.id), id];
      setMulti(nuevo);
      const ref = nuevo[nuevo.length - 1];
      return ref ? seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: ref }) : seleccionar({ tipo: "pagina", pagina: pagina.id });
    }
    setMulti([id]);
    seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
  };
  const ancho = PANTALLAS[pantalla].ancho;
  const zoom = zoomManual ?? Math.min(1, Math.max(0.4, disponible / ancho));
  const setZoom = (f: (z: number) => number) => setZoomManual(f(zoom));
  const paso = cuadricula ? PASO_CUADRICULA : 0;

  // ---- lo seleccionado, en grupo
  const padres = new Set(multi.map((id) => buscarNodo(pagina.raiz, id)?.padre?.id ?? ""));
  const padreComun = padres.size === 1 ? buscarNodo(pagina.raiz, [...padres][0]!)?.nodo : null;
  const tipoComun = tipoLayoutDe(padreComun);
  const libreComun = tipoComun === "libre";
  /** Cajas en coordenadas de la definición: x/y de `posicion`, ancho y alto medidos (sin zoom). */
  const medir = (): Record<string, Caja> => {
    const r: Record<string, Caja> = {};
    for (const id of multi) {
      const el = fondo.current?.querySelector<HTMLElement>(`.vf-celda[data-celda="${CSS.escape(id)}"]`);
      const n = buscarNodo(pagina.raiz, id)?.nodo;
      if (!el || !n) continue;
      const b = el.getBoundingClientRect();
      r[id] = { x: n.posicion?.x ?? 0, y: n.posicion?.y ?? 0, ancho: Math.round(b.width / zoom), alto: Math.round(b.height / zoom) };
    }
    return r;
  };
  const alinear = (modo: ModoAlinear) => sel && hacer(operacionesAlinear(pagina, multi, modo, medir(), sel), "Alinear");
  const repartir = (eje: "h" | "v") => hacer(operacionesRepartir(pagina, multi, eje, medir()), "Repartir");
  const igualar = (que: "ancho" | "alto" | "tamano") => sel && hacer(operacionesIgualar(pagina, multi, que, sel, medir()), que === "tamano" ? "Igualar tamaño" : `Igualar ${que}`);

  // ---- orden de tabulación (en web = orden del documento; solo se fija a mano en un libre)
  const numerosTab = new Map<string, number>();
  if (modoTab) {
    const recorrer = (n: Nodo) => {
      if (ENFOCABLES.has(n.tipo)) numerosTab.set(n.id, numerosTab.size + 1);
      (n.hijos ?? []).forEach(recorrer);
    };
    recorrer(pagina.raiz);
  }
  const clicOrden = (id: string) => {
    seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
    const b = buscarNodo(pagina.raiz, id);
    if (!b?.padre || !ENFOCABLES.has(b.nodo.tipo)) return;
    if (tipoLayoutDe(b.padre) !== "libre") return avisar({ tipo: "info", texto: "Aquí el orden es el visual: para cambiarlo, mueve el control. Se fija a mano solo en un layout libre." });
    const n = contadorTab.current[b.padre.id] ?? 0;
    contadorTab.current[b.padre.id] = n + 1;
    const op = operacionOrdenTab(pagina, id, n);
    if (op) hacer(op, `Orden de tabulación: ${id} → ${n + 1}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
  };
  const libreDeSel = nodoSel ? (tipoLayoutDe(nodoSel.nodo) === "libre" ? nodoSel.nodo : tipoLayoutDe(nodoSel.padre) === "libre" ? nodoSel.padre : null) : null;

  // ---- soltar
  const sobre = (e: DragEvent<HTMLDivElement>, contenedor: Nodo, tipo: TipoLayout | "pila") => {
    if (!arrastre || arrastre.clase === "columna") return;
    e.preventDefault();
    e.stopPropagation();
    const tipoNuevo = arrastre.clase === "campos" ? "campo" : arrastre.tipo;
    const p = puedeCaer(pagina, tipoNuevo, contenedor.id, arrastre.clase === "mover" ? arrastre.nodo : undefined);
    const caja = e.currentTarget.getBoundingClientRect();
    if (!p.ok) {
      e.dataTransfer.dropEffect = "none";
      setCaida({ contenedor: contenedor.id, indice: 0, linea: null, motivo: p.motivo });
      return;
    }
    e.dataTransfer.dropEffect = arrastre.clase === "mover" ? "move" : "copy";
    if (tipo === "libre") {
      const dx = arrastre.clase === "mover" ? arrastre.dx : 0;
      const dy = arrastre.clase === "mover" ? arrastre.dy : 0;
      const x = Math.max(0, ajustar((e.clientX - caja.left) / zoom - dx, paso));
      const y = Math.max(0, ajustar((e.clientY - caja.top) / zoom - dy, paso));
      setCaida({ contenedor: contenedor.id, indice: (contenedor.hijos ?? []).length, linea: { x: caja.left + x * zoom, y: caja.top + y * zoom, ancho: 60, alto: 24 }, posicion: { x, y } });
      return;
    }
    const celdas = [...e.currentTarget.children].filter((c) => c.classList.contains("vf-celda") && !c.querySelector(":scope > .lz-arrastrando")) as HTMLElement[];
    const ids = celdas.map((c) => c.dataset.celda!);
    const cajas = celdas.map((c) => cajaDe(c.getBoundingClientRect()));
    const iVisible = indiceDeCaida(tipo, cajas, e.clientX, e.clientY);
    const hijos = (contenedor.hijos ?? []).map((h) => h.id);
    const indice = iVisible >= ids.length ? hijos.length : hijos.indexOf(ids[iVisible]!);
    setCaida({ contenedor: contenedor.id, indice, linea: lineaDeCaida(tipo, cajas, iVisible, cajaDe(caja)) });
  };

  const soltar = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const a = arrastre;
    const c = caida;
    arrastre = null;
    setCaida(null);
    if (!a || !c || a.clase === "columna") return;
    if (c.motivo) return avisar({ tipo: "error", texto: c.motivo });
    const conPosicion = (id: string): Operacion[] => (c.posicion ? [{ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: c.posicion }] : []);
    if (a.clase === "mover") {
      const b = buscarNodo(pagina.raiz, a.nodo);
      const mismoLibre = !!c.posicion && b?.padre?.id === c.contenedor;
      const mover = mismoLibre ? null : operacionMover(pagina, a.nodo, c.contenedor, c.indice);
      const ops = [...(mover ? [mover] : []), ...conPosicion(a.nodo)];
      // En un libre, los demás seleccionados del mismo contenedor se mueven con él (mismo desplazamiento).
      if (mismoLibre && c.posicion && multi.includes(a.nodo)) {
        const o = b!.nodo.posicion ?? { x: 0, y: 0 };
        const dx = c.posicion.x - o.x;
        const dy = c.posicion.y - o.y;
        for (const id of multi) {
          const m = buscarNodo(pagina.raiz, id);
          if (id === a.nodo || m?.padre?.id !== c.contenedor) continue;
          const p = m.nodo.posicion ?? { x: 0, y: 0 };
          ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: { x: Math.max(0, p.x + dx), y: Math.max(0, p.y + dy) } });
        }
      }
      if (ops.length) hacer(ops, c.posicion ? "Mover (posición)" : "Mover", { tipo: "nodo", pagina: pagina.id, nodo: a.nodo });
      return;
    }
    if (a.clase === "nuevo") {
      const { op, id } = operacionAnadir(pagina, a.tipo, null);
      if (op.op !== "insertarNodo") return;
      hacer([{ ...op, padre: c.contenedor, posicion: c.indice }, ...conPosicion(id)], `Añadir ${declaracion(a.tipo)?.nombre ?? a.tipo}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
      return;
    }
    // Campos de Velneo → asistente de campos (solo en la ficha de su tabla).
    const t = tablaFicha(pagina, c.contenedor, esquema);
    if (!dentroDeFormulario(pagina, c.contenedor)) return avisar({ tipo: "error", texto: "Los campos se sueltan dentro de una ficha (formulario)" });
    if (t && t.id !== a.tabla) return avisar({ tipo: "error", texto: `Esta ficha es de ${t.id}: los campos de ${a.tabla} no son de su tabla` });
    const r = operacionesSoltarCampos(pagina, c.contenedor, c.indice, a.campos);
    if (r.ops.length && c.posicion) r.ops.push({ op: "cambiarNodo", pagina: pagina.id, nodo: r.seleccion!, ruta: ["posicion"], valor: c.posicion });
    if (r.ops.length) hacer(r.ops, a.campos.length > 1 ? `Añadir ${a.campos.length - r.repetidos.length} campos` : `Añadir campo ${a.campos[0]}`, { tipo: "nodo", pagina: pagina.id, nodo: r.seleccion! });
    if (r.repetidos.length) avisar({ tipo: "info", texto: `Ya estaban en la ficha (no se repiten): ${r.repetidos.join(", ")}` });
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
    // También al portapapeles del sistema (para pegarlo en otra pestaña o app); si el navegador no deja, da igual.
    navigator.clipboard?.writeText(JSON.stringify(nodoSel.nodo, null, 2)).catch(() => {});
    avisar({ tipo: "info", texto: `Copiado: ${nodoSel.nodo.id}` });
  };
  const pegar = () => {
    if (!portapapeles) return avisar({ tipo: "info", texto: "No hay nada copiado" });
    // Dentro de lo seleccionado si admite hijos; si no, detrás. (Si lo seleccionado es lo copiado, detrás.)
    const dentro = nodoSel && declaracion(nodoSel.nodo.tipo)?.hijos && nodoSel.nodo.id !== portapapeles.id;
    const destino = nodoSel && dentro ? { padre: nodoSel.nodo.id, pos: (nodoSel.nodo.hijos ?? []).length } : nodoSel?.padre ? { padre: nodoSel.padre.id, pos: nodoSel.posicion + 1 } : { padre: pagina.raiz.id, pos: (pagina.raiz.hijos ?? []).length };
    const p = puedeCaer(pagina, portapapeles.tipo, destino.padre);
    if (!p.ok) return avisar({ tipo: "error", texto: p.motivo });
    const { op, id } = operacionPegar(pagina, portapapeles, destino.padre, destino.pos);
    hacer(op, "Pegar", { tipo: "nodo", pagina: pagina.id, nodo: id });
  };
  const duplicar = () => {
    if (!nodoSel?.padre) return;
    const op = duplicarNodo(ed.app, pagina.id, nodoSel.nodo.id);
    hacer(op, "Duplicar", op.op === "insertarNodo" ? { tipo: "nodo", pagina: pagina.id, nodo: op.nodo.id } : undefined);
  };
  const teclas = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, textarea, select")) return;
    const flecha = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    // Flechas en un libre: 1 px (Mayús: un paso de cuadrícula, o 10 px).
    if (flecha && !e.altKey && !e.ctrlKey && !e.metaKey && libreComun && multi.length) {
      const d = e.shiftKey ? paso || 10 : 1;
      const ops: Operacion[] = multi.map((id) => {
        const p = buscarNodo(pagina.raiz, id)!.nodo.posicion ?? { x: 0, y: 0 };
        return { op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: { x: Math.max(0, p.x + flecha[0] * d), y: Math.max(0, p.y + flecha[1] * d) } };
      });
      hacer(ops, "Mover con las flechas");
      e.preventDefault();
      return;
    }
    if (e.key === "Delete" && multi.length > 1) {
      // Sin los que estén dentro de otro seleccionado (se van con él).
      const ids = multi.filter((id) => !multi.some((o) => o !== id && (caminoA(pagina.raiz, id) ?? []).some((n) => n.id === o)));
      hacer(
        ids.map((id): Operacion => ({ op: "borrarNodo", pagina: pagina.id, nodo: id })),
        `Borrar ${ids.length} componentes`,
        { tipo: "pagina", pagina: pagina.id },
      );
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === "Escape" && modoTab) return salirTab();
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "c") copiar();
    else if (k === "v") pegar();
    else if (k === "d") duplicar();
    else return;
    e.preventDefault();
  };
  const salirTab = () => {
    setModoTab(false);
    contadorTab.current = {};
  };

  const porCategoria = new Map<string, ReturnType<typeof componentesRegistrados>>();
  for (const d of componentesRegistrados()) porCategoria.set(d.categoria, [...(porCategoria.get(d.categoria) ?? []), d]);
  const B = ({ titulo, activo = true, onClick, children, pulsado }: { titulo: string; activo?: boolean; onClick: () => void; children: ReactNode; pulsado?: boolean }) => (
    <button type="button" className="lienzo-icono" title={titulo} aria-label={titulo} disabled={!activo} aria-pressed={pulsado} onClick={onClick}>
      {children}
    </button>
  );
  const motivoLibre = libreComun ? "" : " (solo en un layout libre, con todos en el mismo)";

  return (
    <Ctx.Provider value={{ pagina, multi, referencia: sel, elegir, zoom, paso, dimensiones, ordenTab: modoTab ? numerosTab : null, sobre, soltar, caida, setCaida }}>
      <div className="lienzo" tabIndex={-1} onKeyDown={teclas}>
        <style>{CSS_MAQUETACION}</style>
        <div className="lienzo-barra">
          <button type="button" className="lienzo-icono" aria-label={paleta ? "Ocultar componentes" : "Mostrar componentes"} onClick={() => setPaleta(!paleta)}>
            {paleta ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </button>
          <div className="lienzo-pantallas" role="radiogroup" aria-label="Pantalla">
            {(Object.keys(PANTALLAS) as Pantalla[]).map((k) => {
              const P = PANTALLAS[k];
              return (
                <button key={k} type="button" role="radio" aria-checked={pantalla === k} className={pantalla === k ? "activa" : ""} title={`${P.nombre} (${P.ancho} px)`} onClick={() => setPantalla(k)}>
                  <P.icono size={14} /> {P.nombre}
                </button>
              );
            })}
          </div>
          <div className="lienzo-zoom">
            <button type="button" aria-label="Alejar" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))}>
              <ZoomOut size={14} />
            </button>
            <button type="button" className="lienzo-ajustar" title="Ajustar al ancho" aria-pressed={zoomManual === null} onClick={() => setZoomManual(null)}>
              {Math.round(zoom * 100)} %
            </button>
            <button type="button" aria-label="Acercar" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}>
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
              <B titulo="Pegar (Ctrl+V)" onClick={pegar}>
                <ClipboardPaste size={15} />
              </B>
              <B titulo="Duplicar (Ctrl+D)" onClick={duplicar}>
                <CopyPlus size={15} />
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
        </div>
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
          <B titulo={`Cuadrícula de ${PASO_CUADRICULA} px (al soltar y al cambiar el tamaño)`} pulsado={cuadricula} onClick={() => setCuadricula(!cuadricula)}>
            <Grid3x3 size={15} />
          </B>
          <B titulo="Mostrar las dimensiones de lo seleccionado" pulsado={dimensiones} onClick={() => setDimensiones(!dimensiones)}>
            <Ruler size={15} />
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
          <span className="lienzo-pista">
            {modoTab
              ? "Orden de tabulación: pulsa los controles de un layout libre en orden. En los demás layouts el orden es el visual."
              : multi.length > 1
                ? `${multi.length} seleccionados · referencia: ${sel} (Ctrl+clic en otro para cambiarla)`
                : "Ctrl o Mayús + clic: seleccionar varios"}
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
                        arrastre = { clase: "nuevo", tipo: d.tipo };
                        e.dataTransfer.setData("text/plain", d.tipo);
                        e.dataTransfer.effectAllowed = "copy";
                      }}
                      onDragEnd={() => {
                        arrastre = null;
                        setCaida(null);
                      }}
                      onClick={() => {
                        const { op, id } = operacionAnadir(pagina, d.tipo, sel);
                        if (op.op === "insertarNodo") {
                          const p = puedeCaer(pagina, d.tipo, op.padre);
                          if (!p.ok) return avisar({ tipo: "error", texto: p.motivo });
                        }
                        hacer(op, `Añadir ${d.nombre}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
                      }}
                    >
                      <Icono nombre={d.icono ?? d.tipo} size={14} />
                      <span>{d.nombre}</span>
                    </div>
                  ))}
                </div>
              ))}
              <p className="paleta-nota">
                Los campos se arrastran desde la pestaña «Velneo» a una ficha (varios con Ctrl o Mayús + clic) o a una rejilla de datos, como columnas.
              </p>
            </aside>
          )}
          <div
            className={`lienzo-fondo ${modoTab ? "modo-tab" : ""}`}
            ref={fondo}
            onClick={() => seleccionar({ tipo: "pagina", pagina: pagina.id })}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setCaida(null);
            }}
          >
            <div className="lienzo-escala" style={{ width: ancho * zoom }}>
              <div className="lienzo-hoja vf-pagina" style={{ width: ancho, transform: `scale(${zoom})` }}>
                <CajaNodo nodo={pagina.raiz} tipoPadre={null} raiz />
              </div>
            </div>
            {caida?.linea && <div className={`guia-caida ${caida.posicion ? "guia-libre" : ""}`} style={{ left: caida.linea.x, top: caida.linea.y, width: caida.linea.ancho, height: caida.linea.alto }} />}
            {caida?.motivo && <div className="caida-no">{caida.motivo}</div>}
          </div>
        </div>
      </div>
    </Ctx.Provider>
  );
}

function CajaNodo({ nodo, tipoPadre, raiz }: { nodo: Nodo; tipoPadre: TipoLayout | null; raiz?: boolean }) {
  const lz = useLienzo();
  const { esquema, hacer } = useEditor();
  const { pagina } = lz;
  const [arrastrando, setArrastrando] = useState(false);
  const yo = useRef<HTMLDivElement>(null);
  const decl = declaracion(nodo.tipo);
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const esLayout = nodo.tipo === "layout";
  const tl = esLayout ? ((p.tipo as TipoLayout | undefined) ?? "vertical") : null;
  const condicional = !!nodo.visibleSi;
  const seleccionado = lz.referencia === nodo.id;
  const marcado = !seleccionado && lz.multi.includes(nodo.id);

  let contenido: ReactNode;
  if (decl?.hijos) {
    const hijos = nodo.hijos ?? [];
    const pl = p as PropsLayout;
    const tipoDrop: TipoLayout | "pila" = tl ?? "pila";
    contenido = (
      <div
        className={`${esLayout ? clasesLayout(pl) : "lz-pila"} lz-contenido ${tl === "libre" && lz.paso ? "lz-cuadricula" : ""} ${lz.caida?.contenedor === nodo.id ? (lz.caida.motivo ? "caida-mal" : "caida-bien") : ""}`}
        style={esLayout ? estiloLayout({ ...pl, margen: Math.max(pl.margen ?? 0, 6) }) : undefined}
        data-contenedor={nodo.id}
        onDragOver={(e) => lz.sobre(e, nodo, tipoDrop)}
        onDrop={lz.soltar}
      >
        {hijos.length === 0 && <div className="lz-hueco">{esLayout ? "Layout vacío: arrastra componentes aquí" : "Vacío: arrastra componentes aquí"}</div>}
        {hijos.map((h) => (
          <div key={h.id} className="vf-celda" data-celda={h.id} style={estiloCelda(tl ?? "vertical", h.tamano, h.posicion)}>
            <CajaNodo nodo={h} tipoPadre={tl} />
          </div>
        ))}
      </div>
    );
  } else if (nodo.tipo === "rejilla") {
    contenido = <EsquemaRejilla nodo={nodo} seleccionado={seleccionado} />;
  } else {
    contenido = <Esquema nodo={nodo} campos={todosLosCampos(esquema, pagina.fuentes)} />;
  }

  // Asas de tamaño (lo seleccionado, dentro de un layout).
  const asa = (eje: "ancho" | "alto") => (ev: React.PointerEvent<HTMLSpanElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    const celda = (ev.currentTarget.closest(".vf-celda") as HTMLElement | null) ?? null;
    if (!celda) return;
    const r0 = celda.getBoundingClientRect();
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const medidaW = (e: PointerEvent) => Math.max(40, ajustar((r0.width + e.clientX - x0) / lz.zoom, lz.paso));
    const medidaH = (e: PointerEvent) => Math.max(20, ajustar((r0.height + e.clientY - y0) / lz.zoom, lz.paso));
    const mover = (e: PointerEvent) => {
      if (eje === "ancho") {
        const w = medidaW(e);
        celda.style.flex = `0 0 ${w}px`;
        celda.style.width = `${w}px`;
      } else celda.style.height = `${medidaH(e)}px`;
    };
    const fin = (e: PointerEvent) => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", fin);
      const t = { ...(nodo.tamano ?? {}) } as Record<string, unknown>;
      if (eje === "ancho") {
        const w = medidaW(e);
        if (tipoPadre === "rejilla") {
          // En una rejilla, el ancho son columnas.
          const cont = celda.parentElement!;
          const cols = getComputedStyle(cont).gridTemplateColumns.split(" ").length || 1;
          const anchoCol = cont.getBoundingClientRect().width / lz.zoom / cols;
          const span = Math.max(1, Math.min(cols, Math.round(w / anchoCol)));
          if (span > 1) t.columnas = span;
          else delete t.columnas;
        } else t.ancho = w;
      } else t.alto = medidaH(e);
      celda.style.flex = "";
      celda.style.width = "";
      celda.style.height = "";
      hacer({ op: "cambiarNodo", pagina: pagina.id, nodo: nodo.id, ruta: ["tamano"], valor: Object.keys(t).length ? t : undefined }, eje === "ancho" ? "Cambiar el ancho" : "Cambiar el alto");
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", fin);
  };

  const titulo = (p.titulo ?? p.texto ?? p.etiqueta) as string | undefined;
  const numeroTab = lz.ordenTab?.get(nodo.id);
  return (
    <div
      ref={yo}
      className={`lz-nodo lz-t-${nodo.tipo} ${decl?.hijos ? "lz-contenedor" : "lz-hoja-nodo"} ${seleccionado ? "seleccionado" : ""} ${marcado ? "marcado" : ""} ${condicional ? "condicional" : ""} ${raiz ? "lz-raiz" : ""} ${arrastrando ? "lz-arrastrando" : ""}`}
      data-nodo={nodo.id}
      data-padre={tipoPadre ?? undefined}
      draggable={!raiz && !lz.ordenTab}
      onDragStart={(e) => {
        if ((e.target as HTMLElement).closest(".lz-col")) return; // arrastrar una columna, no la rejilla
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        arrastre = { clase: "mover", nodo: nodo.id, tipo: nodo.tipo, dx: (e.clientX - r.left) / lz.zoom, dy: (e.clientY - r.top) / lz.zoom };
        e.dataTransfer.setData("text/plain", nodo.id);
        e.dataTransfer.effectAllowed = "move";
        if (!lz.multi.includes(nodo.id)) lz.elegir(nodo.id);
        // Después del primer pintado (si no, el navegador captura la imagen ya atenuada).
        requestAnimationFrame(() => setArrastrando(true));
      }}
      onDragEnd={() => {
        setArrastrando(false);
        arrastre = null;
        lz.setCaida(null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        lz.elegir(nodo.id, e);
      }}
    >
      <div className="lz-etiqueta" title={`${decl?.nombre ?? nodo.tipo} · ${nodo.id}${condicional ? ` · visible si ${nodo.visibleSi}` : ""}`}>
        <Icono nombre={decl?.icono ?? nodo.tipo} size={12} />
        <span>{decl?.nombre ?? nodo.tipo}</span>
        {tl && <span className="lz-flecha">{FLECHA[tl]}</span>}
        {decl?.hijos && titulo && <em>{titulo}</em>}
        <code>{nodo.id}</code>
      </div>
      {contenido}
      {numeroTab !== undefined && <span className={`lz-tab ${tipoPadre === "libre" ? "lz-tab-libre" : ""}`}>{numeroTab}</span>}
      {lz.dimensiones && (seleccionado || marcado) && <Dimensiones de={yo} />}
      {seleccionado && tipoPadre && !lz.ordenTab && (
        <>
          {tipoPadre !== "vertical" && <span className="asa asa-ancho-lz" role="separator" aria-label="Cambiar el ancho" onPointerDown={asa("ancho")} onMouseDown={sinArrastre} onDragStart={sinArrastre} />}
          <span className="asa asa-alto-lz" role="separator" aria-label="Cambiar el alto" onPointerDown={asa("alto")} onMouseDown={sinArrastre} onDragStart={sinArrastre} />
        </>
      )}
    </div>
  );
}

/** Ancho × alto de una caja (en px de la app, sin zoom). */
function Dimensiones({ de }: { de: React.RefObject<HTMLDivElement | null> }) {
  const { zoom } = useLienzo();
  const [t, setT] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = de.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setT([Math.round(r.width / zoom), Math.round(r.height / zoom)]);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [de, zoom]);
  return t ? <span className="lz-dimensiones">{`${t[0]} × ${t[1]}`}</span> : null;
}

/**
 * La rejilla de datos en el lienzo: las columnas se editan aquí mismo. Soltar campos de su tabla añade columnas
 * (con guía), arrastrar una cabecera las reordena y, con la rejilla seleccionada, × quita y el asa cambia el ancho.
 */
function EsquemaRejilla({ nodo, seleccionado }: { nodo: Nodo; seleccionado: boolean }) {
  const lz = useLienzo();
  const { esquema, hacer, avisar } = useEditor();
  const { pagina } = lz;
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const tabla = tablaDeFuente(pagina, p.fuente, esquema);
  const nombres = Object.fromEntries((tabla?.campos ?? []).map((c) => [c.id, c.nombre || c.id]));
  const cols = ((p.columnas as (string | { campo: string; titulo?: string; ancho?: number })[] | undefined) ?? []).map((c) => (typeof c === "string" ? { campo: c } : c));
  const cab = useRef<HTMLDivElement>(null);
  const cajasCabecera = () => [...(cab.current?.querySelectorAll<HTMLElement>(":scope > .lz-col") ?? [])].map((s) => cajaDe(s.getBoundingClientRect()));
  const sobre = (e: DragEvent<HTMLDivElement>) => {
    const a = arrastre;
    const esCampo = a?.clase === "campos";
    const esCol = a?.clase === "columna" && a.rejilla === nodo.id;
    if (!a || (!esCampo && !esCol)) return; // lo demás (mover componentes) lo decide el contenedor
    e.preventDefault();
    e.stopPropagation();
    if (a.clase === "campos" && tabla && a.tabla !== tabla.id) {
      e.dataTransfer.dropEffect = "none";
      lz.setCaida({ contenedor: nodo.id, indice: 0, linea: null, motivo: `Esta rejilla es de ${tabla.id}: los campos de ${a.tabla} no son de su tabla` });
      return;
    }
    e.dataTransfer.dropEffect = esCampo ? "copy" : "move";
    const cajas = cajasCabecera();
    const i = indiceDeCaida("horizontal", cajas, e.clientX, 0);
    const linea = lineaDeCaida("horizontal", cajas, i, cajaDe(cab.current!.getBoundingClientRect()));
    const r = e.currentTarget.getBoundingClientRect();
    lz.setCaida({ contenedor: nodo.id, indice: i, linea: { ...linea, y: r.top, alto: r.height } });
  };
  const soltar = (e: DragEvent<HTMLDivElement>) => {
    const a = arrastre;
    if (!a || (a.clase !== "campos" && !(a.clase === "columna" && a.rejilla === nodo.id))) return;
    e.preventDefault();
    e.stopPropagation();
    const c = lz.caida;
    arrastre = null;
    lz.setCaida(null);
    if (!c) return;
    if (c.motivo) return avisar({ tipo: "error", texto: c.motivo });
    if (a.clase === "columna") {
      const op = operacionMoverColumna(pagina, nodo.id, a.i, c.indice);
      if (op) hacer(op, "Mover columna", { tipo: "nodo", pagina: pagina.id, nodo: nodo.id });
      return;
    }
    if (a.clase !== "campos") return;
    const { op, repetidos } = operacionAnadirColumnas(pagina, nodo.id, a.campos, c.indice);
    if (op) hacer(op, a.campos.length > 1 ? "Añadir columnas" : `Añadir columna ${a.campos[0]}`, { tipo: "nodo", pagina: pagina.id, nodo: nodo.id });
    if (repetidos.length) avisar({ tipo: "info", texto: `Ya eran columnas (no se repiten): ${repetidos.join(", ")}` });
  };
  const anchoCol = (i: number) => (ev: React.PointerEvent<HTMLSpanElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    const col = ev.currentTarget.parentElement!;
    const w0 = col.getBoundingClientRect().width;
    const x0 = ev.clientX;
    const w = (e: PointerEvent) => Math.max(40, ajustar((w0 + e.clientX - x0) / lz.zoom, lz.paso));
    const mover = (e: PointerEvent) => {
      col.style.flex = `0 0 ${w(e)}px`;
    };
    const fin = (e: PointerEvent) => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", fin);
      col.style.flex = "";
      const op = operacionAnchoColumna(pagina, nodo.id, i, w(e));
      if (op) hacer(op, "Ancho de columna");
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", fin);
  };
  const estiloCol = (c: { ancho?: number }) => (c.ancho ? { flex: `0 0 ${c.ancho}px` } : undefined);
  return (
    <div className={`lz-rejilla ${lz.caida?.contenedor === nodo.id ? (lz.caida.motivo ? "caida-mal" : "caida-bien") : ""}`} onDragOver={sobre} onDrop={soltar}>
      <div className="lz-fila lz-cabecera" ref={cab}>
        {cols.map((c, i) => (
          <span
            key={c.campo}
            className="lz-col"
            data-col={c.campo}
            style={estiloCol(c)}
            draggable
            title={`${c.campo}${c.ancho ? ` · ${c.ancho} px` : ""}\nArrastra para reordenar`}
            onDragStart={(e) => {
              e.stopPropagation();
              arrastre = { clase: "columna", rejilla: nodo.id, i };
              e.dataTransfer.setData("text/plain", c.campo);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => {
              arrastre = null;
              lz.setCaida(null);
            }}
          >
            {c.titulo || nombres[c.campo] || c.campo}
            {seleccionado && cols.length > 1 && (
              <button
                type="button"
                className="lz-col-quitar"
                aria-label={`Quitar la columna ${c.campo}`}
                onClick={(e) => {
                  e.stopPropagation();
                  const op = operacionQuitarColumna(pagina, nodo.id, i);
                  if (op) hacer(op, `Quitar columna ${c.campo}`);
                }}
              >
                <X size={10} />
              </button>
            )}
            {seleccionado && <span className="lz-col-asa" role="separator" aria-label={`Ancho de ${c.campo}`} onPointerDown={anchoCol(i)} onMouseDown={sinArrastre} onDragStart={sinArrastre} />}
          </span>
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="lz-fila">
          {cols.map((c) => (
            <span key={c.campo} style={estiloCol(c)}>
              <i />
            </span>
          ))}
        </div>
      ))}
      <div className="lz-pie">
        Fuente: {String(p.fuente ?? "—")}
        {seleccionado && " · suelta campos aquí para añadir columnas"}
      </div>
    </div>
  );
}

/** Nombres de los campos de todas las tablas de la página (para los campos de una ficha). */
function todosLosCampos(esquema: ReturnType<typeof useEditor>["esquema"], fuentes: Record<string, unknown> | undefined): Record<string, string> {
  const r: Record<string, string> = {};
  for (const f of Object.values(fuentes ?? {}) as { tabla?: string }[]) {
    const t = esquema?.tablas.find((x) => x.id === f.tabla);
    for (const c of t?.campos ?? []) r[c.id] ??= c.nombre || c.id;
  }
  return r;
}

/** Dibujo esquemático de un componente sin hijos (la rejilla tiene el suyo). */
function Esquema({ nodo, campos }: { nodo: Nodo; campos: Record<string, string> }) {
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  switch (nodo.tipo) {
    case "texto":
      return <div className={`lz-texto lz-texto-${String(p.estilo ?? "normal")}`}>{String(p.texto ?? "")}</div>;
    case "boton":
      return <div className="lz-boton">{String(p.texto ?? "Botón")}</div>;
    case "campo":
      return (
        <div className="lz-campo">
          <span>{String(p.etiqueta ?? campos[String(p.campo)] ?? p.campo ?? "Campo")}</span>
          <div className="lz-entrada">{String(p.campo ?? "")}</div>
        </div>
      );
    default:
      return <div className="lz-generico">{declaracion(nodo.tipo)?.descripcion ?? nodo.tipo}</div>;
  }
}
