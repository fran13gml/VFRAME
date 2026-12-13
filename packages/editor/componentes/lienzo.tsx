"use client";
/**
 * Lienzo de diseño (LIENZO.md), tanda 1: la página en cajas ESQUEMÁTICAS con la misma maquetación que la app
 * (estiloLayout / estiloCelda / container queries). Los datos reales se ven en la vista previa.
 * Clic selecciona (sincronizado con el árbol y el panel). Pantallas: escritorio, tablet y móvil.
 */
import { clasesLayout, CSS_MAQUETACION, declaracion, estiloCelda, estiloLayout, type Nodo, type PropsLayout, type TipoLayout } from "@velneo-builder/modelo";
import { Monitor, Smartphone, Tablet, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { caminoA } from "@velneo-builder/modelo";
import { useEditor } from "./estado";
import { Icono } from "./iconos";

const PANTALLAS = { escritorio: { ancho: 1280, icono: Monitor, nombre: "Escritorio" }, tablet: { ancho: 820, icono: Tablet, nombre: "Tablet" }, movil: { ancho: 390, icono: Smartphone, nombre: "Móvil" } } as const;
type Pantalla = keyof typeof PANTALLAS;
const FLECHA: Record<TipoLayout, string> = { vertical: "↓", horizontal: "→", rejilla: "▦", flujo: "↩", libre: "✥" };

export function Lienzo() {
  const { pagina, seleccion, seleccionar } = useEditor();
  const [pantalla, setPantalla] = useState<Pantalla>("escritorio");
  const [zoomManual, setZoomManual] = useState<number | null>(null);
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
  const ruta = sel ? (caminoA(pagina.raiz, sel) ?? []) : [];
  const elegir = (id: string) => seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
  const ancho = PANTALLAS[pantalla].ancho;
  // Por defecto, ajustar al ancho disponible (sin pasar del 100 %); los botones de zoom lo fijan a mano.
  const zoom = zoomManual ?? Math.min(1, Math.max(0.4, disponible / ancho));
  const setZoom = (f: (z: number) => number) => setZoomManual(f(zoom));

  return (
    <div className="lienzo">
      <style>{CSS_MAQUETACION}</style>
      <div className="lienzo-barra">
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
      <div className="lienzo-fondo" ref={fondo} onClick={() => seleccionar({ tipo: "pagina", pagina: pagina.id })}>
        <div className="lienzo-escala" style={{ width: ancho * zoom }}>
        <div className="lienzo-hoja vf-pagina" style={{ width: ancho, transform: `scale(${zoom})` }}>
          <CajaNodo nodo={pagina.raiz} tipoPadre={null} sel={sel} elegir={elegir} raiz />
        </div>
        </div>
      </div>
    </div>
  );
}

function CajaNodo({ nodo, tipoPadre, sel, elegir, raiz }: { nodo: Nodo; tipoPadre: TipoLayout | null; sel: string | null; elegir: (id: string) => void; raiz?: boolean }) {
  const { esquema, pagina } = useEditor();
  const decl = declaracion(nodo.tipo);
  const p = (nodo.props ?? {}) as Record<string, unknown>;
  const esLayout = nodo.tipo === "layout";
  const tl = esLayout ? ((p.tipo as TipoLayout | undefined) ?? "vertical") : null;
  const condicional = !!nodo.visibleSi;

  let contenido: ReactNode;
  if (decl?.hijos) {
    const hijos = nodo.hijos ?? [];
    const pl = p as PropsLayout;
    contenido = (
      <div className={esLayout ? clasesLayout(pl) : "lz-pila"} style={esLayout ? estiloLayout({ ...pl, margen: Math.max(pl.margen ?? 0, 6) }) : undefined}>
        {hijos.length === 0 && <div className="lz-hueco">{esLayout ? "Layout vacío: añade componentes aquí" : "Vacío: añade componentes"}</div>}
        {hijos.map((h) => (
          <div key={h.id} className="vf-celda" style={estiloCelda(tl ?? "vertical", h.tamano, h.posicion)}>
            <CajaNodo nodo={h} tipoPadre={tl} sel={sel} elegir={elegir} />
          </div>
        ))}
      </div>
    );
  } else {
    contenido = <Esquema nodo={nodo} campos={nodo.tipo === "rejilla" ? nombreCampos(esquema, pagina?.fuentes, p) : todosLosCampos(esquema, pagina?.fuentes)} />;
  }

  const titulo = (p.titulo ?? p.texto ?? p.etiqueta) as string | undefined;
  return (
    <div
      className={`lz-nodo lz-t-${nodo.tipo} ${decl?.hijos ? "lz-contenedor" : "lz-hoja-nodo"} ${sel === nodo.id ? "seleccionado" : ""} ${condicional ? "condicional" : ""} ${raiz ? "lz-raiz" : ""}`}
      data-nodo={nodo.id}
      data-padre={tipoPadre ?? undefined}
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
