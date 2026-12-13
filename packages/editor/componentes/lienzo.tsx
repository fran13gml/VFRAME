"use client";
/**
 * Lienzo de diseño (LIENZO.md). La página en cajas ESQUEMÁTICAS con la misma maquetación que la app
 * (estiloLayout / estiloCelda / container queries); los datos reales se ven en la vista previa.
 *
 * Tanda 1: pantallas, zoom, selección sincronizada, migas.
 * Tanda 2: arrastrar y soltar (mover, desde la paleta, campos de Velneo), guía de caída, asas de tamaño,
 * envolver en layout / quitar layout, copiar, pegar y duplicar. Todo son operaciones normales (Ctrl+Z).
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
  idLibre,
  idsDe,
  caminoA,
  type Nodo,
  type Operacion,
  type Pagina,
  type PropsLayout,
  type TipoLayout,
} from "@velneo-builder/modelo";
import { Copy, ClipboardPaste, CopyPlus, Monitor, PanelLeftClose, PanelLeftOpen, Smartphone, Tablet, Ungroup, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { operacionAnadir, tablaFicha } from "@/lib/contexto";
import { dentroDeFormulario, indiceDeCaida, lineaDeCaida, operacionesEnvolver, operacionesQuitarLayout, operacionMover, operacionPegar, puedeCaer, type Caja } from "@/lib/lienzo";
import { useEditor } from "./estado";
import { Icono } from "./iconos";

const PANTALLAS = { escritorio: { ancho: 1280, icono: Monitor, nombre: "Escritorio" }, tablet: { ancho: 820, icono: Tablet, nombre: "Tablet" }, movil: { ancho: 390, icono: Smartphone, nombre: "Móvil" } } as const;
type Pantalla = keyof typeof PANTALLAS;
const FLECHA: Record<TipoLayout, string> = { vertical: "↓", horizontal: "→", rejilla: "▦", flujo: "↩", libre: "✥" };
const CATEGORIAS: Record<string, string> = { estructura: "Estructura", presentacion: "Presentación", datos: "Datos", campos: "Campos", acciones: "Acciones", relaciones: "Relaciones", personalizados: "Personalizados" };

// ---------------------------------------------------------------- arrastre (lo que se lleva el puntero)

/** Lo que se está arrastrando. En dragover el navegador no deja leer dataTransfer, así que va aquí. */
export type Arrastre = { clase: "mover"; nodo: string; tipo: string; dx: number; dy: number } | { clase: "nuevo"; tipo: string } | { clase: "campo"; campo: string; tabla: string };
let arrastre: Arrastre | null = null;
/** Para el árbol de Velneo: empezar a arrastrar un campo. */
export function arrastrarCampo(e: DragEvent, tabla: string, campo: string) {
  arrastre = { clase: "campo", campo, tabla };
  e.dataTransfer.setData("text/plain", `#${campo}`);
  e.dataTransfer.effectAllowed = "copy";
}
let portapapeles: Nodo | null = null;

interface Caida {
  contenedor: string;
  indice: number;
  linea: Caja | null;
  /** Posición en un layout libre (px sin zoom). */
  posicion?: { x: number; y: number };
  motivo?: string;
}

const cajaDe = (r: DOMRect): Caja => ({ x: r.left, y: r.top, ancho: r.width, alto: r.height });

export function Lienzo() {
  const ed = useEditor();
  const { pagina, seleccion, seleccionar, hacer, avisar, esquema } = ed;
  const [pantalla, setPantalla] = useState<Pantalla>("escritorio");
  const [zoomManual, setZoomManual] = useState<number | null>(null);
  const [paleta, setPaleta] = useState(true);
  const [caida, setCaida] = useState<Caida | null>(null);
  const fondo = useRef<HTMLDivElement>(null);
  const [disponible, setDisponible] = useState(1200);
  useEffect(() => {
    const el = fondo.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDisponible(el.clientWidth - 56));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (!pagina) return <div className="lienzo-vacio">Abre una página para diseñarla.</div>;
  const sel = seleccion.tipo === "nodo" && seleccion.pagina === pagina.id ? seleccion.nodo : null;
  const nodoSel = sel ? buscarNodo(pagina.raiz, sel) : null;
  const ruta = sel ? (caminoA(pagina.raiz, sel) ?? []) : [];
  const elegir = (id: string) => seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
  const ancho = PANTALLAS[pantalla].ancho;
  const zoom = zoomManual ?? Math.min(1, Math.max(0.4, disponible / ancho));
  const setZoom = (f: (z: number) => number) => setZoomManual(f(zoom));

  // ---- soltar
  const sobre = (e: DragEvent<HTMLDivElement>, contenedor: Nodo, tipo: TipoLayout | "pila") => {
    if (!arrastre) return;
    e.preventDefault();
    e.stopPropagation();
    const tipoNuevo = arrastre.clase === "campo" ? "campo" : arrastre.tipo;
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
      const x = Math.max(0, Math.round((e.clientX - caja.left) / zoom - dx));
      const y = Math.max(0, Math.round((e.clientY - caja.top) / zoom - dy));
      setCaida({ contenedor: contenedor.id, indice: (contenedor.hijos ?? []).length, linea: { x: e.clientX - dx * zoom, y: e.clientY - dy * zoom, ancho: 60, alto: 24 }, posicion: { x, y } });
      return;
    }
    const celdas = [...e.currentTarget.children].filter((c) => c.classList.contains("vf-celda") && !c.querySelector(".lz-arrastrando")) as HTMLElement[];
    const ids = celdas.map((c) => c.dataset.celda!);
    const cajas = celdas.map((c) => cajaDe(c.getBoundingClientRect()));
    const iVisible = indiceDeCaida(tipo, cajas, e.clientX, e.clientY);
    // Índice en los hijos reales (la celda del que se mueve no cuenta para la guía).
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
    if (!a || !c) return;
    if (c.motivo) return avisar({ tipo: "error", texto: c.motivo });
    const conPosicion = (id: string): Operacion[] => (c.posicion ? [{ op: "cambiarNodo", pagina: pagina.id, nodo: id, ruta: ["posicion"], valor: c.posicion }] : []);
    if (a.clase === "mover") {
      const b = buscarNodo(pagina.raiz, a.nodo);
      const mismoLibre = c.posicion && b?.padre?.id === c.contenedor;
      const mover = mismoLibre ? null : operacionMover(pagina, a.nodo, c.contenedor, c.indice);
      const ops = [...(mover ? [mover] : []), ...conPosicion(a.nodo)];
      if (ops.length) hacer(ops, c.posicion ? "Mover (posición)" : "Mover", { tipo: "nodo", pagina: pagina.id, nodo: a.nodo });
      return;
    }
    if (a.clase === "nuevo") {
      const { op, id } = operacionAnadir(pagina, a.tipo, null);
      if (op.op !== "insertarNodo") return;
      hacer([{ ...op, padre: c.contenedor, posicion: c.indice }, ...conPosicion(id)], `Añadir ${declaracion(a.tipo)?.nombre ?? a.tipo}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
      return;
    }
    // Campo de Velneo → control del tipo del campo (con su etiqueta), solo en la ficha de su tabla.
    const t = tablaFicha(pagina, c.contenedor, esquema);
    const ficha = dentroDeFormulario(pagina, c.contenedor);
    if (!ficha) return avisar({ tipo: "error", texto: "Los campos se sueltan dentro de una ficha (formulario)" });
    if (t && t.id !== a.tabla) return avisar({ tipo: "error", texto: `Esta ficha es de ${t.id}: el campo ${a.tabla}.${a.campo} no es de su tabla` });
    const id = idLibre(`campo_${a.campo.toLowerCase()}`, idsDe(pagina.raiz));
    hacer([{ op: "insertarNodo", pagina: pagina.id, padre: c.contenedor, posicion: c.indice, nodo: { id, tipo: "campo", props: { campo: a.campo } } }, ...conPosicion(id)], `Añadir campo ${a.campo}`, {
      tipo: "nodo",
      pagina: pagina.id,
      nodo: id,
    });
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
    // Dentro de lo seleccionado si admite hijos; si no, detrás.
    // (Si lo seleccionado es lo copiado, la copia va detrás, no dentro de sí mismo.)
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
    if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest("input, textarea, select")) return;
    const k = e.key.toLowerCase();
    if (k === "c") copiar();
    else if (k === "v") pegar();
    else if (k === "d") duplicar();
    else return;
    e.preventDefault();
  };

  const porCategoria = new Map<string, ReturnType<typeof componentesRegistrados>>();
  for (const d of componentesRegistrados()) porCategoria.set(d.categoria, [...(porCategoria.get(d.categoria) ?? []), d]);

  return (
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
        {nodoSel?.padre && (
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
            </select>
            {nodoSel.nodo.tipo === "layout" && (
              <button type="button" className="lienzo-icono" title="Quitar el layout (deja su contenido en su sitio)" onClick={quitarLayout}>
                <Ungroup size={15} />
              </button>
            )}
            <button type="button" className="lienzo-icono" title="Copiar (Ctrl+C)" onClick={copiar}>
              <Copy size={15} />
            </button>
            <button type="button" className="lienzo-icono" title="Pegar (Ctrl+V)" onClick={pegar}>
              <ClipboardPaste size={15} />
            </button>
            <button type="button" className="lienzo-icono" title="Duplicar (Ctrl+D)" onClick={duplicar}>
              <CopyPlus size={15} />
            </button>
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
            <p className="paleta-nota">Los campos se arrastran desde la pestaña «Velneo» (izquierda) a una ficha.</p>
          </aside>
        )}
        <div
          className="lienzo-fondo"
          ref={fondo}
          onClick={() => seleccionar({ tipo: "pagina", pagina: pagina.id })}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setCaida(null);
          }}
        >
          <div className="lienzo-escala" style={{ width: ancho * zoom }}>
            <div className="lienzo-hoja vf-pagina" style={{ width: ancho, transform: `scale(${zoom})` }}>
              <CajaNodo nodo={pagina.raiz} pagina={pagina} tipoPadre={null} sel={sel} elegir={elegir} raiz zoom={zoom} sobre={sobre} soltar={soltar} caida={caida} />
            </div>
          </div>
          {caida?.linea && <div className={`guia-caida ${caida.posicion ? "guia-libre" : ""}`} style={{ left: caida.linea.x, top: caida.linea.y, width: caida.linea.ancho, height: caida.linea.alto }} />}
          {caida?.motivo && <div className="caida-no">{caida.motivo}</div>}
        </div>
      </div>
    </div>
  );
}

interface PropsCaja {
  nodo: Nodo;
  pagina: Pagina;
  tipoPadre: TipoLayout | null;
  sel: string | null;
  elegir: (id: string) => void;
  raiz?: boolean;
  zoom: number;
  sobre: (e: DragEvent<HTMLDivElement>, contenedor: Nodo, tipo: TipoLayout | "pila") => void;
  soltar: (e: DragEvent<HTMLDivElement>) => void;
  caida: Caida | null;
}

function CajaNodo(pr: PropsCaja) {
  const { nodo, tipoPadre, sel, elegir, raiz } = pr;
  const { esquema, pagina, hacer } = useEditor();
  const [arrastrando, setArrastrando] = useState(false);
  const decl = declaracion(nodo.tipo);
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const esLayout = nodo.tipo === "layout";
  const tl = esLayout ? ((p.tipo as TipoLayout | undefined) ?? "vertical") : null;
  const condicional = !!nodo.visibleSi;

  let contenido: ReactNode;
  if (decl?.hijos) {
    const hijos = nodo.hijos ?? [];
    const pl = p as PropsLayout;
    const tipoDrop: TipoLayout | "pila" = tl ?? "pila";
    contenido = (
      <div
        className={`${esLayout ? clasesLayout(pl) : "lz-pila"} lz-contenido ${pr.caida?.contenedor === nodo.id ? (pr.caida.motivo ? "caida-mal" : "caida-bien") : ""}`}
        style={esLayout ? estiloLayout({ ...pl, margen: Math.max(pl.margen ?? 0, 6) }) : undefined}
        data-contenedor={nodo.id}
        onDragOver={(e) => pr.sobre(e, nodo, tipoDrop)}
        onDrop={pr.soltar}
      >
        {hijos.length === 0 && <div className="lz-hueco">{esLayout ? "Layout vacío: arrastra componentes aquí" : "Vacío: arrastra componentes aquí"}</div>}
        {hijos.map((h) => (
          <div key={h.id} className="vf-celda" data-celda={h.id} style={estiloCelda(tl ?? "vertical", h.tamano, h.posicion)}>
            <CajaNodo {...pr} nodo={h} tipoPadre={tl} raiz={false} />
          </div>
        ))}
      </div>
    );
  } else {
    contenido = <Esquema nodo={nodo} campos={nodo.tipo === "rejilla" ? nombreCampos(esquema, pagina?.fuentes, p) : todosLosCampos(esquema, pagina?.fuentes)} />;
  }

  // Asas de tamaño (solo lo seleccionado, dentro de un layout).
  const asa = (eje: "ancho" | "alto") => (ev: React.PointerEvent<HTMLSpanElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    const celda = (ev.currentTarget.closest(".vf-celda") as HTMLElement | null) ?? null;
    if (!celda || !pagina) return;
    const r0 = celda.getBoundingClientRect();
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const mover = (e: PointerEvent) => {
      if (eje === "ancho") {
        const w = Math.max(40, Math.round((r0.width + e.clientX - x0) / pr.zoom));
        celda.style.flex = `0 0 ${w}px`;
        celda.style.width = `${w}px`;
      } else celda.style.height = `${Math.max(24, Math.round((r0.height + e.clientY - y0) / pr.zoom))}px`;
    };
    const fin = (e: PointerEvent) => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", fin);
      const t = { ...(nodo.tamano ?? {}) } as Record<string, unknown>;
      if (eje === "ancho") {
        const w = Math.max(40, Math.round((r0.width + e.clientX - x0) / pr.zoom));
        if (tipoPadre === "rejilla") {
          // En una rejilla, el ancho son columnas.
          const cont = celda.parentElement!;
          const cols = Number(getComputedStyle(cont).gridTemplateColumns.split(" ").length) || 1;
          const anchoCol = cont.getBoundingClientRect().width / pr.zoom / cols;
          const span = Math.max(1, Math.min(cols, Math.round(w / anchoCol)));
          if (span > 1) t.columnas = span;
          else delete t.columnas;
        } else t.ancho = w;
      } else t.alto = Math.max(24, Math.round((r0.height + e.clientY - y0) / pr.zoom));
      celda.style.flex = "";
      celda.style.width = "";
      celda.style.height = "";
      hacer({ op: "cambiarNodo", pagina: pagina.id, nodo: nodo.id, ruta: ["tamano"], valor: Object.keys(t).length ? t : undefined }, eje === "ancho" ? "Cambiar el ancho" : "Cambiar el alto");
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", fin);
  };

  const titulo = (p.titulo ?? p.texto ?? p.etiqueta) as string | undefined;
  const seleccionado = sel === nodo.id;
  return (
    <div
      className={`lz-nodo lz-t-${nodo.tipo} ${decl?.hijos ? "lz-contenedor" : "lz-hoja-nodo"} ${seleccionado ? "seleccionado" : ""} ${condicional ? "condicional" : ""} ${raiz ? "lz-raiz" : ""} ${arrastrando ? "lz-arrastrando" : ""}`}
      data-nodo={nodo.id}
      data-padre={tipoPadre ?? undefined}
      draggable={!raiz}
      onDragStart={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        arrastre = { clase: "mover", nodo: nodo.id, tipo: nodo.tipo, dx: (e.clientX - r.left) / pr.zoom, dy: (e.clientY - r.top) / pr.zoom };
        e.dataTransfer.setData("text/plain", nodo.id);
        e.dataTransfer.effectAllowed = "move";
        elegir(nodo.id);
        // Después del primer pintado (si no, el navegador captura la imagen ya atenuada).
        requestAnimationFrame(() => setArrastrando(true));
      }}
      onDragEnd={() => {
        setArrastrando(false);
        arrastre = null;
      }}
      onClick={(e) => {
        e.stopPropagation();
        elegir(nodo.id);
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
      {seleccionado && tipoPadre && (
        <>
          {tipoPadre !== "vertical" && <span className="asa asa-ancho-lz" role="separator" aria-label="Cambiar el ancho" onPointerDown={asa("ancho")} />}
          <span className="asa asa-alto-lz" role="separator" aria-label="Cambiar el alto" onPointerDown={asa("alto")} />
        </>
      )}
    </div>
  );
}

/** Nombres de los campos (para que la caja diga «Nombre», no NAME). */
function nombreCampos(esquema: ReturnType<typeof useEditor>["esquema"], fuentes: Record<string, unknown> | undefined, p: Record<string, unknown>): Record<string, string> {
  const f = typeof p.fuente === "string" ? (fuentes?.[p.fuente] as { tabla?: string } | undefined) : undefined;
  const t = esquema?.tablas.find((x) => x.id === f?.tabla);
  return Object.fromEntries((t?.campos ?? []).map((c) => [c.id, c.nombre || c.id]));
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

/** Dibujo esquemático de un componente sin hijos. */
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
    case "rejilla": {
      const cols = ((p.columnas as (string | { campo: string; titulo?: string })[] | undefined) ?? []).map((c) => (typeof c === "string" ? { campo: c } : c));
      return (
        <div className="lz-rejilla">
          <div className="lz-fila lz-cabecera">
            {cols.map((c) => (
              <span key={c.campo}>{("titulo" in c && c.titulo) || campos[c.campo] || c.campo}</span>
            ))}
          </div>
          {[0, 1, 2].map((i) => (
            <div key={i} className="lz-fila">
              {cols.map((c) => (
                <span key={c.campo}>
                  <i />
                </span>
              ))}
            </div>
          ))}
          <div className="lz-pie">Fuente: {String(p.fuente ?? "—")}</div>
        </div>
      );
    }
    default:
      return <div className="lz-generico">{declaracion(nodo.tipo)?.descripcion ?? nodo.tipo}</div>;
  }
}
