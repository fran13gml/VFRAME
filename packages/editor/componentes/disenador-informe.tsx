"use client";
/**
 * Diseñador visual de informes (INFORMES-DISENO.md §7, entrega I3a).
 *
 * Lienzo de la página en mm con las bandas apiladas (título, cabeceras, grupos, detalle, resumen, pies):
 *   · arrastrar para mover; el tirador de la esquina para el tamaño; el borde de abajo de la banda para su alto;
 *   · ajuste a 1 mm (Alt: libre) y guías que pegan a los bordes de los vecinos y de la banda;
 *   · Mayús+clic para elegir varios; alinear y repartir; flechas (Mayús: 5 mm), Supr, Ctrl+C / Ctrl+V / Ctrl+D;
 *   · arrastrar un campo de Velneo a una banda crea su texto con la fórmula y el formato de su tipo;
 *   · la tabla rápida se ve (gris) tal como se desplegará; «Convertir en bandas» la vuelve editable.
 * Cada cambio se guarda al soltar (una entrada de Ctrl+Z por gesto). Todo es app.json › informes.
 */
import { AlignCenterHorizontal, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, Copy, Image as Imagen, Minus, Plus, Square, Trash2, Type, Hash, Columns3, QrCode, ImagePlus, ChartColumn, Table2, FileStack } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as EventoPuntero } from "react";
import { anchoUtil, ETIQUETAS_GENERAR, FORMATOS_GENERAR, expandirTabla, formatoDeCampo, informesDeApp, type TablaCruzada as TablaCruzadaInforme, type SubInforme as SubInformeBanda, type BandaInforme, type ElementoInforme, type EstiloInforme, type Informe, type SubLista, type ColumnaTabla } from "@velneo-builder/modelo";
import { caja, elementoNuevo, enRuta, idNuevo, ranurasDe, vacia, type Caja, type Ranura, type Ruta } from "@/lib/disenador-informe";
import type { CampoEsquema } from "@velneo-builder/conector";
import { useEditor } from "./estado";
import { EditorColumnas, FORMATOS } from "./informe-columnas";
import { CampoColor, CampoFormula, CampoNumero, CampoTexto, Casilla, Etiqueta, Seleccion } from "./informe-controles";


type Cambiar = (c: Record<string, unknown>, que: string) => void;

let portapapeles: ElementoInforme[] = [];

const PALETA = [
  { tipo: "texto", nombre: "Texto", icono: <Type size={14} /> },
  { tipo: "linea", nombre: "Línea", icono: <Minus size={14} /> },
  { tipo: "rectangulo", nombre: "Rectángulo", icono: <Square size={14} /> },
  { tipo: "logo", nombre: "Logo", icono: <Imagen size={14} /> },
  { tipo: "numeroPagina", nombre: "Nº de página", icono: <Hash size={14} /> },
  { tipo: "codigo", nombre: "Código de barras o QR", icono: <QrCode size={14} /> },
  { tipo: "imagenCampo", nombre: "Imagen de un campo", icono: <ImagePlus size={14} /> },
  { tipo: "grafico", nombre: "Gráfico", icono: <ChartColumn size={14} /> },
] as const;

const TIPOS_GRAFICO = [
  ["barras", "Barras"],
  ["barrasHorizontales", "Barras horizontales"],
  ["lineas", "Líneas"],
  ["area", "Área"],
  ["tarta", "Tarta"],
  ["anillo", "Anillo"],
] as const;
const CALCULOS = [
  ["suma", "Suma"],
  ["cuenta", "Cuántos"],
  ["media", "Media"],
  ["minimo", "Mínimo"],
  ["maximo", "Máximo"],
] as const;

const ZOOM = [0.5, 0.75, 1, 1.25, 1.5] as const;
const PX_MM = 3.2;
const GUIA = 1.5;
const ajustar = (v: number, libre: boolean) => (libre ? Math.round(v * 10) / 10 : Math.round(v));

interface Arrastre {
  modo: "mover" | "tam" | "alto";
  ranura: string;
  ids: string[];
  x0: number;
  y0: number;
  orig: Record<string, Caja>;
  alto0: number;
}
interface Vivo {
  ranura: string;
  cajas: Record<string, Caja>;
  alto?: number;
  guiasX: number[];
  guiasY: number[];
}

export function DisenadorInforme(p: { id?: string; inf: Informe; base: Record<string, unknown>; cambiar: Cambiar }) {
  const { esquema } = useEditor();
  const { inf, base, cambiar } = p;
  const ranuras = useMemo(() => ranurasDe(inf), [inf]);
  const util = anchoUtil(inf);
  const etq = inf.pagina.etiquetas;
  /** En una hoja de etiquetas, el detalle es una etiqueta: se dibuja con su ancho. */
  const anchoDe = useCallback((r: Pick<Ranura, "clave">) => (etq && r.clave.startsWith("detalle") ? etq.ancho : util), [etq, util]);
  // 0 = ajustar al ancho del lienzo (lo normal); si no, el zoom elegido.
  const [zoomElegido, setZoom] = useState<number>(0);
  const [anchoLienzo, setAnchoLienzo] = useState(0);
  const zoom = zoomElegido || Math.max(0.35, Math.min(1.6, anchoLienzo > 0 ? (anchoLienzo - 40) / (util * PX_MM) : 1));
  const z = PX_MM * zoom;
  const [sel, setSel] = useState<{ ranura: string | null; ids: string[]; lista?: number }>({ ranura: ranuras.find((r) => !r.deLaTabla)?.clave ?? null, ids: [] });
  const [vivo, setVivoEstado] = useState<Vivo | null>(null);
  const vivoRef = useRef<Vivo | null>(null);
  const setVivo = (v: Vivo | null) => {
    vivoRef.current = v;
    setVivoEstado(v);
  };
  const arrastre = useRef<Arrastre | null>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const ranura = ranuras.find((r) => r.clave === sel.ranura) ?? null;
  useEffect(() => {
    const el = lienzo.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setAnchoLienzo(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fuente = inf.recorre ? inf.datos[inf.recorre] : undefined;
  const tablaFila = fuente && fuente.tipo !== "proceso" ? (fuente.tabla ?? null) : null;
  const camposFila = esquema?.tablas.find((t) => t.id === tablaFila)?.campos ?? [];

  const guardarBanda = useCallback(
    (r: Ranura, b: BandaInforme | undefined, que: string) => {
      if (r.deLaTabla) return;
      cambiar(enRuta(base, r.ruta, b), que);
    },
    [base, cambiar],
  );
  const cambiarElementos = (r: Ranura, fn: (es: ElementoInforme[]) => ElementoInforme[], que: string, alto?: number) => guardarBanda(r, { ...r.banda, ...(alto !== undefined ? { alto } : {}), elementos: fn(r.banda.elementos) }, que);

  // ---------- arrastrar: mover, tamaño, alto de banda
  const empezar = (e: EventoPuntero, modo: Arrastre["modo"], r: Ranura, ids: string[]) => {
    if (r.deLaTabla || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const orig: Record<string, Caja> = {};
    for (const el of r.banda.elementos) if (ids.includes(el.id)) orig[el.id] = caja(el);
    arrastre.current = { modo, ranura: r.clave, ids, x0: e.clientX, y0: e.clientY, orig, alto0: r.banda.alto };
    lienzo.current?.focus();
  };
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      const a = arrastre.current;
      if (!a) return;
      const r = ranuras.find((x) => x.clave === a.ranura);
      if (!r) return;
      const libre = e.altKey;
      const dx = (e.clientX - a.x0) / z;
      const dy = (e.clientY - a.y0) / z;
      if (a.modo === "alto") return setVivo({ ranura: a.ranura, cajas: {}, alto: Math.max(2, ajustar(a.alto0 + dy, libre)), guiasX: [], guiasY: [] });
      const cajas: Record<string, Caja> = {};
      const guiasX: number[] = [];
      const guiasY: number[] = [];
      if (a.modo === "tam") {
        for (const [id, c] of Object.entries(a.orig)) cajas[id] = { ...c, ancho: Math.max(0.5, ajustar(c.ancho + dx, libre)), alto: c.alto === 0 ? 0 : Math.max(0.5, ajustar(c.alto + dy, libre)) };
        return setVivo({ ranura: a.ranura, cajas, guiasX, guiasY });
      }
      let mx = ajustar(dx, libre);
      let my = ajustar(dy, libre);
      // Guías: con un solo elemento, pega sus bordes a los de los vecinos y a los de la banda.
      if (a.ids.length === 1 && !libre) {
        const c = a.orig[a.ids[0]!]!;
        const otros = r.banda.elementos.filter((x) => x.id !== a.ids[0]);
        const xs = [0, anchoDe(r), ...otros.flatMap((o) => [o.x, o.x + o.ancho])];
        const ys = [0, r.banda.alto, ...otros.flatMap((o) => [o.y, o.y + o.alto])];
        const pegar = (pos: number, tam: number, cand: number[], guias: number[]) => {
          let mejor: { d: number; v: number } | null = null;
          for (const v of cand)
            for (const borde of [pos, pos + tam]) {
              const d = v - borde;
              if (Math.abs(d) <= GUIA && (!mejor || Math.abs(d) < Math.abs(mejor.d))) mejor = { d, v };
            }
          if (mejor) guias.push(mejor.v);
          return mejor ? pos + mejor.d : pos;
        };
        mx = pegar(c.x + mx, c.ancho, xs, guiasX) - c.x;
        my = pegar(c.y + my, c.alto, ys, guiasY) - c.y;
      }
      for (const [id, c] of Object.entries(a.orig)) cajas[id] = { ...c, x: Math.max(0, Math.round((c.x + mx) * 10) / 10), y: Math.max(0, Math.round((c.y + my) * 10) / 10) };
      setVivo({ ranura: a.ranura, cajas, guiasX, guiasY });
    };
    const soltar = () => {
      const a = arrastre.current;
      arrastre.current = null;
      const v = vivoRef.current;
      setVivo(null);
      {
        if (a && v) {
          const r = ranuras.find((x) => x.clave === a.ranura);
          if (r) {
            if (a.modo === "alto" && v.alto !== undefined && v.alto !== a.alto0) guardarBanda(r, { ...r.banda, alto: v.alto }, `alto de ${r.nombre.toLowerCase()}`);
            else if (Object.keys(v.cajas).length) {
              const cambio = Object.entries(v.cajas).some(([id, c]) => JSON.stringify(c) !== JSON.stringify(a.orig[id]));
              if (cambio) {
                const fondo = Math.max(r.banda.alto, ...Object.values(v.cajas).map((c) => c.y + c.alto));
                cambiarElementos(r, (es) => es.map((e) => (v.cajas[e.id] ? { ...e, ...v.cajas[e.id] } : e)), a.modo === "tam" ? "tamaño" : "mover", Math.ceil(fondo * 10) / 10);
              }
            }
          }
        }
      }
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    return () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranuras, z, anchoDe, guardarBanda]);

  // ---------- soltar campos y elementos de la paleta en una banda
  const alSoltar = (e: DragEvent, r: Ranura) => {
    e.preventDefault();
    if (r.deLaTabla) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - rect.left) / z;
    const y = (e.clientY - rect.top) / z;
    const campoId = e.dataTransfer.getData("text/vf-campo");
    const tipo = e.dataTransfer.getData("text/vf-elemento");
    const campo = campoId ? camposFila.find((c) => c.id === campoId) : undefined;
    if (!campo && !tipo) return;
    const nuevo = elementoNuevo(campo ? "campo" : tipo, r.banda, x, y, campo);
    cambiarElementos(r, (es) => [...es, nuevo], `añadir ${campo ? campo.id : tipo}`, Math.max(r.banda.alto, nuevo.y + nuevo.alto));
    setSel({ ranura: r.clave, ids: [nuevo.id] });
  };
  const anadir = (tipo: string) => {
    const r = ranura && !ranura.deLaTabla ? ranura : ranuras.find((x) => !x.deLaTabla);
    if (!r) return;
    const nuevo = elementoNuevo(tipo, r.banda, 2, 1, tipo === "imagenCampo" ? camposFila.find((c) => c.tipo === "objeto") : tipo === "grafico" ? (camposFila.find((c) => c.enlace) ?? camposFila.find((c) => c.tipo === "texto" && c.id !== "ID")) : undefined);
    cambiarElementos(r, (es) => [...es, nuevo], `añadir ${tipo}`, Math.max(r.banda.alto, nuevo.y + nuevo.alto));
    setSel({ ranura: r.clave, ids: [nuevo.id] });
  };

  // ---------- teclado
  const elegidos = ranura ? ranura.banda.elementos.filter((e) => sel.ids.includes(e.id)) : [];
  const alTeclear = (e: React.KeyboardEvent) => {
    if (!ranura || ranura.deLaTabla) return;
    const mod = e.ctrlKey || e.metaKey;
    const paso = e.shiftKey ? 5 : 1;
    const mov = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] }[e.key as "ArrowLeft"];
    if (mov && elegidos.length) {
      e.preventDefault();
      return cambiarElementos(ranura, (es) => es.map((x) => (sel.ids.includes(x.id) ? { ...x, x: Math.max(0, x.x + mov[0]!), y: Math.max(0, x.y + mov[1]!) } : x)), "mover");
    }
    if ((e.key === "Delete" || e.key === "Backspace") && elegidos.length) {
      e.preventDefault();
      cambiarElementos(ranura, (es) => es.filter((x) => !sel.ids.includes(x.id)), elegidos.length > 1 ? `quitar ${elegidos.length} elementos` : `quitar ${elegidos[0]!.id}`);
      return setSel({ ranura: ranura.clave, ids: [] });
    }
    if (e.key === "Escape") return setSel({ ranura: ranura.clave, ids: [] });
    if (mod && e.key.toLowerCase() === "c" && elegidos.length) {
      e.preventDefault();
      portapapeles = structuredClone(elegidos);
      return;
    }
    if (mod && (e.key.toLowerCase() === "v" || e.key.toLowerCase() === "d")) {
      const fuenteEls = e.key.toLowerCase() === "d" ? elegidos : portapapeles;
      if (!fuenteEls.length) return;
      e.preventDefault();
      const banda = { ...ranura.banda, elementos: [...ranura.banda.elementos] };
      const nuevos = fuenteEls.map((x) => {
        const n = { ...structuredClone(x), id: idNuevo(banda, x.id.replace(/\d+$/, "")), x: x.x + 2, y: x.y + 2 } as ElementoInforme;
        banda.elementos.push(n);
        return n;
      });
      cambiarElementos(ranura, (es) => [...es, ...nuevos], nuevos.length > 1 ? `pegar ${nuevos.length} elementos` : "pegar", Math.max(ranura.banda.alto, ...nuevos.map((n) => n.y + n.alto)));
      setSel({ ranura: ranura.clave, ids: nuevos.map((n) => n.id) });
    }
  };

  // ---------- alinear y repartir
  const alinear = (como: "izquierda" | "derecha" | "arriba" | "abajo" | "centro" | "ancho" | "repartir") => {
    if (!ranura || elegidos.length < 2) return;
    const minX = Math.min(...elegidos.map((e) => e.x));
    const maxX = Math.max(...elegidos.map((e) => e.x + e.ancho));
    const minY = Math.min(...elegidos.map((e) => e.y));
    const maxY = Math.max(...elegidos.map((e) => e.y + e.alto));
    const primero = elegidos[0]!;
    const orden = [...elegidos].sort((a, b) => a.x - b.x);
    const hueco = orden.length > 2 ? (maxX - minX - orden.reduce((s, e) => s + e.ancho, 0)) / (orden.length - 1) : 0;
    const xRepartida = new Map<string, number>();
    orden.reduce((x, e) => (xRepartida.set(e.id, Math.round(x * 10) / 10), x + e.ancho + hueco), minX);
    const nuevo = (e: ElementoInforme): Partial<Caja> =>
      ({
        izquierda: { x: minX },
        derecha: { x: maxX - e.ancho },
        arriba: { y: minY },
        abajo: { y: maxY - e.alto },
        centro: { x: Math.round(((minX + maxX) / 2 - e.ancho / 2) * 10) / 10 },
        ancho: { ancho: primero.ancho },
        repartir: orden.length > 2 ? { x: xRepartida.get(e.id)! } : {},
      })[como];
    cambiarElementos(ranura, (es) => es.map((e) => (sel.ids.includes(e.id) ? { ...e, ...nuevo(e) } : e)), `alinear (${como})`);
  };

  // ---------- bandas que faltan
  const faltan: { nombre: string; ruta: Ruta; alto: number }[] = [];
  const hay = new Set(ranuras.map((r) => r.clave));
  for (const [clave, nombre, alto] of [
    ["titulo", "Título", 18],
    ["cabeceraPagina", "Cabecera de página", 12],
    ["cabeceraColumnas", "Cabecera de columnas", 7],
    ["resumen", "Resumen", 10],
    ["piePagina", "Pie de página", 8],
    ["sinDatos", "Sin datos", 10],
  ] as const)
    if (!hay.has(clave)) faltan.push({ nombre, ruta: ["bandas", clave], alto });
  if (!inf.bandas.detalle?.length && !inf.tabla) faltan.push({ nombre: "Detalle", ruta: ["bandas", "detalle", 0], alto: 6 });
  inf.grupos.forEach((g, i) => {
    if (!hay.has(`grupoCab:${i}`)) faltan.push({ nombre: `Cabecera de ${g.nombre ?? g.id}`, ruta: ["grupos", i, "cabecera"], alto: 7 });
    if (!hay.has(`grupoPie:${i}`)) faltan.push({ nombre: `Pie de ${g.nombre ?? g.id}`, ruta: ["grupos", i, "pie"], alto: 7 });
  });
  const [nuevaBanda, setNuevaBanda] = useState("");

  const convertirTabla = () => {
    const ex = expandirTabla(inf) as unknown as Record<string, unknown>;
    cambiar({ bandas: ex.bandas, grupos: ex.grupos, variables: ex.variables, estilos: ex.estilos, tabla: undefined }, "convertir la tabla en bandas");
  };

  return (
    <div className="disenador" data-zoom={zoom}>
      <div className="disenador-barra" role="toolbar" aria-label="Herramientas del diseñador">
        {PALETA.map((x) => (
          <button
            key={x.tipo}
            type="button"
            className="boton"
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/vf-elemento", x.tipo)}
            onClick={() => anadir(x.tipo)}
            title={`${x.nombre}: arrástralo a una banda o pulsa para ponerlo en la elegida`}
          >
            {x.icono} {x.nombre}
          </button>
        ))}
        <span className="disenador-separador" />
        <span role="group" aria-label="Alinear" className="disenador-grupo">
          {(
            [
              ["izquierda", <AlignStartVertical key="i" size={14} />, "Alinear a la izquierda"],
              ["centro", <AlignCenterHorizontal key="c" size={14} />, "Centrar"],
              ["derecha", <AlignEndVertical key="d" size={14} />, "Alinear a la derecha"],
              ["arriba", <AlignStartHorizontal key="a" size={14} />, "Alinear arriba"],
              ["abajo", <AlignEndHorizontal key="b" size={14} />, "Alinear abajo"],
              ["ancho", <Copy key="w" size={14} />, "Igualar el ancho al primero"],
              ["repartir", <Columns3 key="r" size={14} />, "Repartir en horizontal"],
            ] as const
          ).map(([k, icono, t]) => (
            <button key={k} type="button" className="boton-icono" aria-label={t} title={t} disabled={elegidos.length < (k === "repartir" ? 3 : 2)} onClick={() => alinear(k)}>
              {icono}
            </button>
          ))}
        </span>
        <span className="disenador-separador" />
        {faltan.length > 0 && (
          <span className="disenador-grupo">
            <select className="entrada" aria-label="Banda nueva" value={nuevaBanda} onChange={(e) => setNuevaBanda(e.target.value)}>
              <option value="">Añadir banda…</option>
              {faltan.map((f, i) => (
                <option key={f.nombre} value={String(i)}>
                  {f.nombre}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="boton"
              disabled={nuevaBanda === ""}
              onClick={() => {
                const f = faltan[Number(nuevaBanda)]!;
                cambiar(enRuta(base, f.ruta, vacia(f.alto)), `banda ${f.nombre.toLowerCase()}`);
                setNuevaBanda("");
              }}
            >
              <Plus size={13} /> Añadir
            </button>
          </span>
        )}
        <select className="entrada disenador-zoom" aria-label="Zoom" value={zoomElegido} onChange={(e) => setZoom(Number(e.target.value))}>
          <option value={0}>Ajustar ({Math.round(zoom * 100)} %)</option>
          {ZOOM.map((x) => (
            <option key={x} value={x}>
              {Math.round(x * 100)} %
            </option>
          ))}
        </select>
      </div>
      {inf.tabla && (
        <div className="aviso disenador-aviso">
          Las bandas en gris son de la <strong>tabla rápida</strong>: sus columnas se editan en «General y columnas».{" "}
          <button type="button" className="boton-texto" onClick={convertirTabla}>
            Convertir la tabla en bandas
          </button>{" "}
          para moverlo todo a mano.
        </div>
      )}
      <div className="disenador-cuerpo">
        <aside className="disenador-campos" aria-label="Campos para arrastrar">
          <strong>{tablaFila ? `Campos de ${tablaFila}` : "Campos"}</strong>
          {!tablaFila && <p className="prop-ayuda">Elige en «Datos» qué fuente recorre el detalle para arrastrar sus campos.</p>}
          {camposFila.map((c) => (
            <div key={c.id} className="disenador-campo" draggable onDragStart={(e) => e.dataTransfer.setData("text/vf-campo", c.id)} title={`${c.nombre || c.id} · ${c.tipo}`}>
              <span>{c.nombre || c.id}</span>
              <small>{c.id}</small>
            </div>
          ))}
        </aside>
        <div className="disenador-lienzo" ref={lienzo} tabIndex={0} onKeyDown={alTeclear} aria-label="Lienzo del informe">
          <div className="disenador-pagina" style={{ width: util * z }}>
            {ranuras.map((r) => {
              const v = vivo?.ranura === r.clave ? vivo : null;
              const alto = v?.alto ?? r.banda.alto;
              return (
                <div key={r.clave} className={`disenador-ranura${sel.ranura === r.clave ? " elegida" : ""}${r.deLaTabla ? " de-la-tabla" : ""}`} data-ranura={r.clave}>
                  <button type="button" className="disenador-nombre" onClick={() => setSel({ ranura: r.clave, ids: [] })} aria-pressed={sel.ranura === r.clave}>
                    {r.nombre}
                    <small>{Math.round(alto * 10) / 10} mm</small>
                  </button>
                  <div
                    className={`disenador-banda${etq && r.clave.startsWith("detalle") ? " es-etiqueta" : ""}`}
                    style={{ width: anchoDe(r) * z, height: Math.max(alto, 0.5) * z, backgroundSize: `${z * 5}px ${z * 5}px`, ...(r.banda.fondo ? { backgroundColor: r.banda.fondo } : {}) }}
                    onPointerDown={(e) => e.target === e.currentTarget && setSel({ ranura: r.clave, ids: [] })}
                    onDragOver={(e) => !r.deLaTabla && e.preventDefault()}
                    onDrop={(e) => alSoltar(e, r)}
                  >
                    {r.banda.elementos.map((el) => {
                      const c = v?.cajas[el.id] ?? caja(el);
                      const elegido = sel.ranura === r.clave && sel.ids.includes(el.id);
                      return (
                        <div
                          key={el.id}
                          className={`disenador-elemento tipo-${el.tipo}${elegido ? " elegido" : ""}`}
                          data-id={el.id}
                          style={{ left: c.x * z, top: c.y * z, width: Math.max(c.ancho * z, 2), height: Math.max(c.alto * z, el.tipo === "linea" ? 2 : 4), ...estiloLienzo(el, z) }}
                          onPointerDown={(e) => {
                            const ids = e.shiftKey ? (elegido ? sel.ids.filter((x) => x !== el.id) : [...(sel.ranura === r.clave ? sel.ids : []), el.id]) : elegido ? sel.ids : [el.id];
                            setSel({ ranura: r.clave, ids });
                            if (!e.shiftKey) empezar(e, "mover", r, ids);
                          }}
                          title={el.id}
                        >
                          {contenido(el)}
                          {elegido && sel.ids.length === 1 && !r.deLaTabla && <span className="disenador-tirador" aria-label="Cambiar el tamaño" onPointerDown={(e) => empezar(e, "tam", r, [el.id])} />}
                        </div>
                      );
                    })}
                    {v?.guiasX.map((x) => <span key={`gx${x}`} className="disenador-guia vertical" style={{ left: x * z }} />)}
                    {v?.guiasY.map((y) => <span key={`gy${y}`} className="disenador-guia horizontal" style={{ top: y * z }} />)}
                    {!r.deLaTabla && <span className="disenador-alto" aria-label={`Alto de ${r.nombre}`} onPointerDown={(e) => empezar(e, "alto", r, [])} />}
                  </div>
                  {(r.banda.listas ?? []).map((l, i) => (
                    <button key={l.id} type="button" className="disenador-lista" onClick={() => setSel({ ranura: r.clave, ids: [], lista: i })} style={{ marginLeft: l.sangria * z, width: Math.max(40, (util - l.sangria) * z) }}>
                      Lista de <strong>{l.fuente}</strong>
                      {l.vinculo ? ` · ${l.vinculo.campo} = ${l.vinculo.valor}` : " · todas las filas"} · {l.tabla.columnas.map((c) => c.titulo).join(", ")}
                    </button>
                  ))}
                  {(r.banda.cruzadas ?? []).map((cz) => (
                    <button key={cz.id} type="button" className="disenador-lista disenador-cruzada" onClick={() => setSel({ ranura: r.clave, ids: [] })} style={{ marginLeft: cz.sangria * z, width: Math.max(40, (util - cz.sangria) * z) }}>
                      Tabla cruzada <strong>{cz.id}</strong> · {cz.filas} × {cz.columnas}
                    </button>
                  ))}
                  {(r.banda.subinformes ?? []).map((si) => (
                    <button key={si.id} type="button" className="disenador-lista disenador-subinforme" onClick={() => setSel({ ranura: r.clave, ids: [] })} style={{ marginLeft: si.sangria * z, width: Math.max(40, (util - si.sangria) * z) }}>
                      Subinforme <strong>{si.informe}</strong>
                      {Object.keys(si.parametros).length ? ` · ${Object.entries(si.parametros).map(([k, v]) => `${k} = ${v}`).join(", ")}` : ""}
                    </button>
                  ))}
                </div>
              );
            })}
            {!ranuras.length && <p className="prop-ayuda">El informe no tiene bandas: añade un título o un detalle con «Añadir banda».</p>}
          </div>
        </div>
        <aside className="disenador-propiedades" aria-label="Propiedades">
          {ranura && !ranura.deLaTabla && elegidos.length === 1 && (
            <PropiedadesElemento key={`${ranura.clave}/${elegidos[0]!.id}`} el={elegidos[0]!} inf={inf} alCambiar={(n, que) => cambiarElementos(ranura, (es) => es.map((x) => (x.id === n.id ? n : x)), que)} />
          )}
          {ranura && !ranura.deLaTabla && elegidos.length > 1 && <p className="prop-ayuda">{elegidos.length} elementos elegidos: alinéalos o repártelos con la barra; Supr los quita.</p>}
          {ranura && !ranura.deLaTabla && elegidos.length === 0 && (
            <PropiedadesBanda key={ranura.clave} r={ranura} inf={inf} idInforme={p.id} listaAbierta={sel.lista} alCambiar={(b, que) => guardarBanda(ranura, b, que)} />
          )}
          {ranura?.deLaTabla && <p className="prop-ayuda">Esta banda la crea la tabla rápida. Sus columnas se cambian en «General y columnas».</p>}
          {!ranura && <p className="prop-ayuda">Elige una banda o un elemento.</p>}
        </aside>
      </div>
    </div>
  );
}

function estiloLienzo(e: ElementoInforme, z: number): React.CSSProperties {
  const s: EstiloInforme = e.estiloPropio ?? {};
  const pt = (n: number) => n * 0.3528 * z;
  switch (e.tipo) {
    case "linea":
      return { borderTop: e.ancho > 0 || e.alto === 0 ? `${Math.max(1, pt(e.grosor))}px ${e.trazo === "continuo" ? "solid" : e.trazo === "discontinuo" ? "dashed" : "dotted"} ${e.color ?? "#1f2937"}` : undefined, borderLeft: e.ancho === 0 ? `${Math.max(1, pt(e.grosor))}px solid ${e.color ?? "#1f2937"}` : undefined };
    case "rectangulo":
      return { border: e.grosor > 0 ? `${Math.max(1, pt(e.grosor))}px solid ${e.color ?? "#1f2937"}` : "1px dashed #c3cad4", background: e.relleno, borderRadius: e.radio * z };
    default:
      return {
        fontSize: pt(s.tamano ?? 9),
        fontWeight: s.negrita ? 700 : undefined,
        fontStyle: s.cursiva ? "italic" : undefined,
        textDecoration: s.subrayado ? "underline" : undefined,
        color: s.color,
        background: s.fondo,
        textAlign: ({ izquierda: "left", centro: "center", derecha: "right", justificado: "justify" } as const)[s.alineacion ?? "izquierda"],
      };
  }
}

function contenido(e: ElementoInforme) {
  switch (e.tipo) {
    case "texto":
      return e.valor !== undefined ? <span className="disenador-formula">={e.valor}</span> : <span>{e.texto}</span>;
    case "numeroPagina":
      return <span className="disenador-formula">{e.plantilla}</span>;
    case "imagen":
      return <span className="disenador-imagen">{e.origen === "campo" ? `Imagen · ${e.valor ?? ""}` : "Logo"}</span>;
    case "grafico":
      return (
        <span className="disenador-grafico">
          <ChartColumn size={14} aria-hidden /> {TIPOS_GRAFICO.find((x) => x[0] === e.grafico)?.[1]} · por {e.categoria}
          {e.fuente ? ` · de ${e.fuente}` : ""}
        </span>
      );
    case "codigo":
      return (
        <span className="disenador-codigo">
          <QrCode size={12} aria-hidden /> {ETIQUETAS_GENERAR[e.formato]} · {e.valor}
        </span>
      );
    default:
      return null;
  }
}

// ---------------------------------------------------------------- propiedades

function PropiedadesElemento(p: { el: ElementoInforme; inf: Informe; alCambiar: (e: ElementoInforme, que: string) => void }) {
  const { el } = p;
  const poner = (c: Partial<ElementoInforme>, que: string) => {
    const n = { ...el, ...c } as Record<string, unknown>;
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    p.alCambiar(n as ElementoInforme, que);
  };
  const estilo = (c: Partial<EstiloInforme>) => {
    const n = { ...el.estiloPropio, ...c } as Record<string, unknown>;
    for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === false) delete n[k];
    poner({ estiloPropio: Object.keys(n).length ? (n as EstiloInforme) : undefined }, "estilo");
  };
  const s = el.estiloPropio ?? {};
  const nombres = { texto: "Texto", linea: "Línea", rectangulo: "Rectángulo", imagen: el.tipo === "imagen" && el.origen === "campo" ? "Imagen de un campo" : "Logo", numeroPagina: "Número de página", codigo: "Código", grafico: "Gráfico" } as const;
  return (
    <div className="inf-propiedades" data-elemento={el.id}>
      <h3>
        {nombres[el.tipo]} <small>{el.id}</small>
      </h3>
      <div className="inf-rejilla">
        <CampoNumero etiqueta="X (mm)" valor={el.x} min={0} alCambiar={(n) => poner({ x: n }, "posición")} />
        <CampoNumero etiqueta="Y (mm)" valor={el.y} min={0} alCambiar={(n) => poner({ y: n }, "posición")} />
        <CampoNumero etiqueta="Ancho (mm)" valor={el.ancho} min={0} alCambiar={(n) => poner({ ancho: n }, "tamaño")} />
        <CampoNumero etiqueta="Alto (mm)" valor={el.alto} min={0} alCambiar={(n) => poner({ alto: n }, "tamaño")} />
      </div>
      {el.tipo === "texto" && (
        <>
          <Seleccion
            etiqueta="Contenido"
            valor={el.valor !== undefined ? "formula" : "fijo"}
            opciones={[
              ["fijo", "Texto fijo"],
              ["formula", "Fórmula"],
            ]}
            alCambiar={(v) => (v === "formula" ? poner({ valor: el.texto ? `'${el.texto.replace(/'/g, "")}'` : "#ID", texto: undefined }, "fórmula") : poner({ texto: "Texto", valor: undefined }, "texto fijo"))}
          />
          {el.valor !== undefined ? (
            <CampoFormula etiqueta="Fórmula" valor={el.valor} obligatoria alCambiar={(t) => t && poner({ valor: t }, "fórmula")} placeholder="#CAMPO, var.total, param.desde…" />
          ) : (
            <CampoTexto etiqueta="Texto" valor={el.texto} alCambiar={(t) => poner({ texto: t ?? "" }, "texto")} />
          )}
          <div className="inf-rejilla">
            <Seleccion etiqueta="Formato" valor={el.formato?.tipo ?? ""} opciones={FORMATOS} alCambiar={(v) => poner({ formato: v ? { ...el.formato, tipo: v } : undefined }, "formato")} />
            {el.formato && ["numero", "moneda", "porcentaje"].includes(el.formato.tipo) && (
              <CampoNumero etiqueta="Decimales" valor={el.formato.decimales} min={0} max={6} vacio alCambiar={(n) => poner({ formato: { ...el.formato!, ...(n === undefined ? { decimales: undefined } : { decimales: n }) } }, "decimales")} />
            )}
          </div>
          <Casilla etiqueta="Crece si no cabe (y baja lo de debajo)" valor={el.crecer} alCambiar={(v) => poner({ crecer: v || undefined }, "crecer")} />
        </>
      )}
      {el.tipo === "numeroPagina" && <CampoTexto etiqueta="Plantilla ({pagina}, {paginas})" valor={el.plantilla} alCambiar={(t) => poner({ plantilla: t || "Página {pagina} de {paginas}" }, "plantilla")} />}
      {el.tipo === "linea" && (
        <div className="inf-rejilla">
          <CampoNumero etiqueta="Grosor (pt)" valor={el.grosor} min={0.1} max={6} alCambiar={(n) => poner({ grosor: n }, "grosor")} />
          <CampoColor etiqueta="Color" valor={el.color} alCambiar={(c) => poner({ color: c }, "color")} />
          <Seleccion
            etiqueta="Trazo"
            valor={el.trazo}
            opciones={[
              ["continuo", "Continuo"],
              ["discontinuo", "Discontinuo"],
              ["punteado", "Punteado"],
            ]}
            alCambiar={(v) => poner({ trazo: v }, "trazo")}
          />
        </div>
      )}
      {el.tipo === "rectangulo" && (
        <div className="inf-rejilla">
          <CampoNumero etiqueta="Borde (pt)" valor={el.grosor} min={0} max={6} alCambiar={(n) => poner({ grosor: n }, "borde")} />
          <CampoColor etiqueta="Color del borde" valor={el.color} alCambiar={(c) => poner({ color: c }, "color")} />
          <CampoColor etiqueta="Relleno" valor={el.relleno} quitable alCambiar={(c) => poner({ relleno: c }, "relleno")} />
          <CampoNumero etiqueta="Esquinas (mm)" valor={el.radio} min={0} max={20} alCambiar={(n) => poner({ radio: n }, "esquinas")} />
        </div>
      )}
      {el.tipo === "codigo" && (
        <>
          <Seleccion etiqueta="Tipo de código" valor={el.formato} opciones={FORMATOS_GENERAR.map((f) => [f, ETIQUETAS_GENERAR[f]] as const)} alCambiar={(v) => poner({ formato: v }, "tipo de código")} />
          <CampoFormula etiqueta="Lo que lleva el código" valor={el.valor} obligatoria alCambiar={(t) => t && poner({ valor: t }, "valor del código")} placeholder="#EAN, '(01)' + #GTIN + '(10)' + #LOTE" />
          {!["qr", "datamatrix", "gs1Qr", "gs1Datamatrix", "pdf417", "aztec"].includes(el.formato) && <Casilla etiqueta="Texto legible debajo" valor={el.textoLegible} alCambiar={(v) => poner({ textoLegible: v }, "texto legible")} />}
          <p className="prop-ayuda">Se dibuja en el servidor al imprimir. Un valor que no vale para el tipo (un EAN-13 con letras) sale como recuadro y se avisa.</p>
        </>
      )}
      {el.tipo === "grafico" && <PropiedadesGrafico el={el} inf={p.inf} poner={poner} />}
      {el.tipo === "imagen" && (
        <Seleccion
          etiqueta="Imagen"
          valor={el.origen}
          opciones={[
            ["logo", "El logo de la app"],
            ["campo", "Un campo objeto (imagen)"],
          ]}
          alCambiar={(v) => poner(v === "campo" ? { origen: "campo", valor: el.valor ?? "#IMG" } : { origen: "logo", valor: undefined }, "origen de la imagen")}
        />
      )}
      {el.tipo === "imagen" && el.origen === "campo" && <CampoFormula etiqueta="Campo de la imagen" valor={el.valor} obligatoria alCambiar={(t) => t && poner({ valor: t }, "campo de la imagen")} placeholder="#FOTO, datos.cabecera.FOTO" />}
      {el.tipo === "imagen" && (
        <Seleccion
          etiqueta="Ajuste"
          valor={el.ajuste}
          opciones={[
            ["encajar", "Encajar"],
            ["rellenar", "Rellenar"],
            ["estirar", "Estirar"],
          ]}
          alCambiar={(v) => poner({ ajuste: v }, "ajuste")}
        />
      )}
      {(el.tipo === "texto" || el.tipo === "numeroPagina") && (
        <fieldset className="inf-grupo">
          <legend>Letra</legend>
          <div className="inf-rejilla">
            <CampoNumero etiqueta="Tamaño (pt)" valor={s.tamano} min={4} max={72} vacio alCambiar={(n) => estilo({ tamano: n })} />
            <Seleccion
              etiqueta="Alineación"
              valor={s.alineacion ?? "izquierda"}
              opciones={[
                ["izquierda", "Izquierda"],
                ["centro", "Centro"],
                ["derecha", "Derecha"],
                ["justificado", "Justificado"],
              ]}
              alCambiar={(v) => estilo({ alineacion: v === "izquierda" ? undefined : v })}
            />
            <Seleccion
              etiqueta="Vertical"
              valor={s.vertical ?? "arriba"}
              opciones={[
                ["arriba", "Arriba"],
                ["centro", "Centro"],
                ["abajo", "Abajo"],
              ]}
              alCambiar={(v) => estilo({ vertical: v === "arriba" ? undefined : v })}
            />
            <Seleccion etiqueta="Tipografía" valor={s.fuente ?? "cuerpo"} opciones={[["cuerpo", "Cuerpo"], ["titulos", "Títulos"], ["mono", "Monoespaciada"]]} alCambiar={(v) => estilo({ fuente: v === "cuerpo" ? undefined : v })} />
          </div>
          <div className="inf-casillas">
            <Casilla etiqueta="Negrita" valor={s.negrita} alCambiar={(v) => estilo({ negrita: v })} />
            <Casilla etiqueta="Cursiva" valor={s.cursiva} alCambiar={(v) => estilo({ cursiva: v })} />
            <Casilla etiqueta="Subrayado" valor={s.subrayado} alCambiar={(v) => estilo({ subrayado: v })} />
          </div>
          <div className="inf-rejilla">
            <CampoColor etiqueta="Color" valor={s.color} quitable alCambiar={(c) => estilo({ color: c })} />
            <CampoColor etiqueta="Fondo" valor={s.fondo} quitable alCambiar={(c) => estilo({ fondo: c })} />
            <CampoNumero etiqueta="Margen interior (mm)" valor={s.relleno} min={0} max={20} vacio alCambiar={(n) => estilo({ relleno: n })} />
          </div>
          {Object.keys(p.inf.estilos).length > 0 && (
            <Seleccion etiqueta="Estilo con nombre" valor={el.estilo ?? ""} opciones={[["", "(ninguno)"], ...Object.keys(p.inf.estilos).map((k) => [k, k] as const)]} alCambiar={(v) => poner({ estilo: v || undefined }, "estilo con nombre")} />
          )}
        </fieldset>
      )}
      {el.tipo === "texto" && <FormatoCondicional el={el} alCambiar={(reglas, que) => poner({ estiloSi: reglas.length ? reglas : undefined }, que)} />}
      <CampoFormula etiqueta="Solo se ve si…" valor={el.visibleSi} alCambiar={(t) => poner({ visibleSi: t }, "visible si")} placeholder="#TOTAL > 0" />
    </div>
  );
}

type ElGrafico = Extract<ElementoInforme, { tipo: "grafico" }>;

/** Gráfico: tipo, de qué filas (su ámbito u otra fuente), categoría, series, orden, «Otros», título y rótulos. */
function PropiedadesGrafico(p: { el: ElGrafico; inf: Informe; poner: (c: Partial<ElGrafico>, que: string) => void }) {
  const { el, poner } = p;
  const otras = Object.keys(p.inf.datos);
  return (
    <fieldset className="inf-grupo inf-grafico">
      <legend>Gráfico</legend>
      <div className="inf-rejilla">
        <Seleccion etiqueta="Tipo de gráfico" valor={el.grafico} opciones={TIPOS_GRAFICO} alCambiar={(v) => poner({ grafico: v }, "tipo de gráfico")} />
        <Seleccion etiqueta="Filas del gráfico" valor={el.fuente ?? ""} opciones={[["", "Las de la banda (el grupo, o todas)"], ...otras.map((k) => [k, `Todas las de ${k}`] as const)]} alCambiar={(v) => poner({ fuente: v || undefined }, "filas del gráfico")} />
      </div>
      <CampoFormula etiqueta="Categoría (eje o porciones)" valor={el.categoria} obligatoria alCambiar={(t) => t && poner({ categoria: t }, "categoría del gráfico")} placeholder="#FAM.NAME, month(#FECHA)" />
      {el.series.map((x, i) => {
        const n = i + 1;
        const cambiar = (c: Partial<ElGrafico["series"][number]>, que: string) => poner({ series: el.series.map((y, j) => (j === i ? ({ ...y, ...c } as typeof y) : y)) }, que);
        return (
          <div key={i} className="inf-regla" data-serie={n}>
            <div className="inf-rejilla">
              <CampoTexto etiqueta={`Serie ${n}`} valor={x.nombre} alCambiar={(t) => t && cambiar({ nombre: t }, `nombre de la serie ${n}`)} />
              <Seleccion etiqueta={`Cálculo de la serie ${n}`} valor={x.calculo} opciones={CALCULOS} alCambiar={(v) => cambiar({ calculo: v, ...(v !== "cuenta" && !x.valor ? { valor: "#ID" } : {}) }, `cálculo de la serie ${n}`)} />
              <CampoColor etiqueta={`Color de la serie ${n}`} valor={x.color} quitable alCambiar={(c) => cambiar({ color: c }, `color de la serie ${n}`)} />
            </div>
            {x.calculo !== "cuenta" && <CampoFormula etiqueta={`Valor de la serie ${n}`} valor={x.valor} obligatoria alCambiar={(t) => t && cambiar({ valor: t }, `valor de la serie ${n}`)} placeholder="#IMPORTE" />}
            {el.series.length > 1 && (
              <button type="button" className="boton-texto" onClick={() => poner({ series: el.series.filter((_, j) => j !== i) }, `quitar la serie ${n}`)}>
                <Trash2 size={12} /> Quitar la serie {n}
              </button>
            )}
          </div>
        );
      })}
      {el.series.length < 6 && (
        <button type="button" className="boton" onClick={() => poner({ series: [...el.series, { nombre: `Serie ${el.series.length + 1}`, calculo: "cuenta" }] }, "añadir una serie")}>
          <Plus size={13} /> Serie
        </button>
      )}
      <div className="inf-rejilla">
        <Seleccion
          etiqueta="Orden de las categorías"
          valor={el.orden}
          opciones={[
            ["categoria", "Por categoría"],
            ["valorDesc", "De más a menos"],
            ["valorAsc", "De menos a más"],
          ]}
          alCambiar={(v) => poner({ orden: v }, "orden del gráfico")}
        />
        <CampoNumero etiqueta="Solo las primeras (resto en «Otros»)" valor={el.maximo} min={1} max={100} vacio alCambiar={(n) => poner({ maximo: n }, "primeras del gráfico")} />
        <CampoTexto etiqueta="Título del gráfico" valor={el.titulo} alCambiar={(t) => poner({ titulo: t || undefined }, "título del gráfico")} />
      </div>
      <div className="inf-casillas">
        <Casilla etiqueta="Leyenda" valor={el.leyenda} alCambiar={(v) => poner({ leyenda: v }, "leyenda")} />
        <Casilla etiqueta="Valores encima" valor={el.etiquetas} alCambiar={(v) => poner({ etiquetas: v }, "valores encima")} />
      </div>
      <p className="prop-ayuda">En la cabecera o el pie de un grupo usa las filas del grupo; en el título o el resumen, todas. Se dibuja en el servidor al imprimir.</p>
    </fieldset>
  );
}

/** Tablas cruzadas de una banda (pivote). */
function CruzadasDeBanda(p: { b: BandaInforme; inf: Informe; poner: (c: Partial<BandaInforme>, que: string) => void }) {
  const cruzadas = p.b.cruzadas ?? [];
  const otras = Object.keys(p.inf.datos);
  const cambiar = (i: number, c: Partial<TablaCruzadaInforme>, que: string) => p.poner({ cruzadas: cruzadas.map((x, j) => (j === i ? ({ ...x, ...c } as TablaCruzadaInforme) : x)) }, que);
  return (
    <fieldset className="inf-grupo">
      <legend>Tablas cruzadas</legend>
      {cruzadas.map((cz, i) => (
        <details key={cz.id} className="inf-lista" open>
          <summary>
            Tabla cruzada <strong>{cz.id}</strong>
          </summary>
          <Seleccion etiqueta={`Filas de origen de ${cz.id}`} valor={cz.fuente ?? ""} opciones={[["", "Las de la banda (el grupo, o todas)"], ...otras.map((k) => [k, `Todas las de ${k}`] as const)]} alCambiar={(v) => cambiar(i, { fuente: v || undefined }, `origen de ${cz.id}`)} />
          <CampoFormula etiqueta={`En las filas (${cz.id})`} valor={cz.filas} obligatoria alCambiar={(t) => t && cambiar(i, { filas: t }, `filas de ${cz.id}`)} placeholder="#FAM.NAME" />
          <CampoFormula etiqueta={`En las columnas (${cz.id})`} valor={cz.columnas} obligatoria alCambiar={(t) => t && cambiar(i, { columnas: t }, `columnas de ${cz.id}`)} placeholder="month(#FECHA)" />
          <div className="inf-rejilla">
            <Seleccion etiqueta={`Cálculo de ${cz.id}`} valor={cz.calculo} opciones={CALCULOS} alCambiar={(v) => cambiar(i, { calculo: v, ...(v !== "cuenta" && !cz.valor ? { valor: "#ID" } : {}) }, `cálculo de ${cz.id}`)} />
            <CampoTexto etiqueta={`Título de ${cz.id}`} valor={cz.titulo} alCambiar={(t) => cambiar(i, { titulo: t || undefined }, `título de ${cz.id}`)} />
            <CampoTexto etiqueta={`Cabecera de las filas (${cz.id})`} valor={cz.tituloFilas} alCambiar={(t) => cambiar(i, { tituloFilas: t ?? "" }, `cabecera de filas de ${cz.id}`)} />
            <CampoNumero etiqueta={`Columnas como mucho (${cz.id})`} valor={cz.maxColumnas} min={1} max={60} alCambiar={(n) => n && cambiar(i, { maxColumnas: n }, `tope de columnas de ${cz.id}`)} />
          </div>
          {cz.calculo !== "cuenta" && <CampoFormula etiqueta={`Valor de las celdas (${cz.id})`} valor={cz.valor} obligatoria alCambiar={(t) => t && cambiar(i, { valor: t }, `valor de ${cz.id}`)} placeholder="#IMPORTE" />}
          <div className="inf-casillas">
            <Casilla etiqueta={`Columna de totales (${cz.id})`} valor={cz.totalFilas} alCambiar={(v) => cambiar(i, { totalFilas: v }, `columna de totales de ${cz.id}`)} />
            <Casilla etiqueta={`Fila de totales (${cz.id})`} valor={cz.totalColumnas} alCambiar={(v) => cambiar(i, { totalColumnas: v }, `fila de totales de ${cz.id}`)} />
          </div>
          <button type="button" className="boton-texto" onClick={() => p.poner({ cruzadas: cruzadas.filter((_, j) => j !== i).length ? cruzadas.filter((_, j) => j !== i) : undefined }, `quitar ${cz.id}`)}>
            <Trash2 size={12} /> Quitar la tabla cruzada
          </button>
        </details>
      ))}
      {cruzadas.length < 4 && (
        <button
          type="button"
          className="boton"
          onClick={() => {
            const usados = new Set(cruzadas.map((x) => x.id));
            let id = "cruzada1";
            for (let n = 1; usados.has(id); n++) id = `cruzada${n}`;
            p.poner({ cruzadas: [...cruzadas, { id, filas: "#ID", columnas: "#ID", calculo: "cuenta", tituloFilas: "", anchoFilas: 40, totalFilas: true, totalColumnas: true, maxColumnas: 20, ordenColumnas: "asc", sangria: 0, separacion: 2 }] }, "tabla cruzada");
          }}
        >
          <Table2 size={13} /> Tabla cruzada
        </button>
      )}
    </fieldset>
  );
}

/** Subinformes de una banda: otro informe de la app con sus parámetros por fórmula. */
function SubinformesDeBanda(p: { b: BandaInforme; inf: Informe; id: string | undefined; poner: (c: Partial<BandaInforme>, que: string) => void }) {
  const { app } = useEditor();
  const todos = informesDeApp({ informes: app.app.informes as Record<string, unknown> | undefined });
  const otros = Object.keys(todos).filter((k) => k !== p.id);
  const subs = p.b.subinformes ?? [];
  const cambiar = (i: number, c: Partial<SubInformeBanda>, que: string) => p.poner({ subinformes: subs.map((x, j) => (j === i ? ({ ...x, ...c } as SubInformeBanda) : x)) }, que);
  return (
    <fieldset className="inf-grupo">
      <legend>Subinformes</legend>
      {!otros.length && <p className="prop-ayuda">Crea otro informe para ponerlo aquí dentro (las ventas de cada cliente, las líneas de cada pedido con su diseño…).</p>}
      {subs.map((si, i) => {
        const prm = todos[si.informe]?.parametros ?? {};
        return (
          <details key={si.id} className="inf-lista" open>
            <summary>
              Subinforme <strong>{todos[si.informe]?.nombre ?? si.informe}</strong>
            </summary>
            <Seleccion etiqueta={`Informe de ${si.id}`} valor={si.informe} opciones={otros.map((k) => [k, todos[k]!.nombre] as const)} alCambiar={(v) => cambiar(i, { informe: v, parametros: {} }, `informe de ${si.id}`)} />
            {Object.entries(prm).map(([k, x]) => (
              <CampoFormula key={k} etiqueta={`${x.etiqueta ?? k}${x.obligatorio ? " *" : ""} (${si.id})`} valor={si.parametros[k]} obligatoria={x.obligatorio} alCambiar={(t) => { const n = { ...si.parametros }; if (t) n[k] = t; else delete n[k]; cambiar(i, { parametros: n }, `parámetro ${k} de ${si.id}`); }} placeholder="#ID" />
            ))}
            <CampoNumero etiqueta={`Sangría de ${si.id} (mm)`} valor={si.sangria} min={0} max={200} alCambiar={(n) => cambiar(i, { sangria: n ?? 0 }, `sangría de ${si.id}`)} />
            <button type="button" className="boton-texto" onClick={() => p.poner({ subinformes: subs.filter((_, j) => j !== i).length ? subs.filter((_, j) => j !== i) : undefined }, `quitar ${si.id}`)}>
              <Trash2 size={12} /> Quitar el subinforme
            </button>
          </details>
        );
      })}
      {otros.length > 0 && subs.length < 4 && (
        <button
          type="button"
          className="boton"
          onClick={() => {
            const usados = new Set(subs.map((x) => x.id));
            let id = "sub1";
            for (let n = 1; usados.has(id); n++) id = `sub${n}`;
            p.poner({ subinformes: [...subs, { id, informe: otros[0]!, parametros: {}, sangria: 0, separacion: 2 }] }, "subinforme");
          }}
        >
          <FileStack size={13} /> Subinforme
        </button>
      )}
      <p className="prop-ayuda">Se pintan sus bandas (no su página) debajo de esta, con los parámetros calculados en cada fila.</p>
    </fieldset>
  );
}

type ReglaEstilo = NonNullable<ElementoInforme["estiloSi"]>[number];

/** Formato condicional: la primera condición que se cumple suma su estilo (negrita, cursiva, color, fondo). */
function FormatoCondicional(p: { el: ElementoInforme; alCambiar: (r: ReglaEstilo[], que: string) => void }) {
  const reglas = p.el.estiloSi ?? [];
  const cambiar = (i: number, c: Partial<EstiloInforme>, que: string) =>
    p.alCambiar(
      reglas.map((r, j) => {
        if (j !== i) return r;
        const e = { ...r.estilo, ...c } as Record<string, unknown>;
        for (const k of Object.keys(e)) if (e[k] === undefined || e[k] === false) delete e[k];
        return { ...r, estilo: e as EstiloInforme };
      }),
      que,
    );
  return (
    <fieldset className="inf-grupo inf-condicional">
      <legend>Formato condicional</legend>
      {!reglas.length && <p className="prop-ayuda">Cambia el aspecto según los datos: en rojo si es negativo, en negrita si pasa de un importe… La primera condición que se cumple manda.</p>}
      {reglas.map((r, i) => {
        const n = i + 1;
        return (
          <div key={i} className="inf-regla" data-regla={n}>
            <CampoFormula etiqueta={`Condición ${n}`} valor={r.si} obligatoria alCambiar={(t) => t && p.alCambiar(reglas.map((x, j) => (j === i ? { ...x, si: t } : x)), `condición ${n}`)} placeholder="#IMPORTE < 0" />
            <div className="inf-casillas">
              <Casilla etiqueta={`Negrita (condición ${n})`} valor={r.estilo.negrita} alCambiar={(v) => cambiar(i, { negrita: v }, `negrita de la condición ${n}`)} />
              <Casilla etiqueta={`Cursiva (condición ${n})`} valor={r.estilo.cursiva} alCambiar={(v) => cambiar(i, { cursiva: v }, `cursiva de la condición ${n}`)} />
            </div>
            <div className="inf-rejilla">
              <CampoColor etiqueta={`Color (condición ${n})`} valor={r.estilo.color} quitable alCambiar={(c) => cambiar(i, { color: c }, `color de la condición ${n}`)} />
              <CampoColor etiqueta={`Fondo (condición ${n})`} valor={r.estilo.fondo} quitable alCambiar={(c) => cambiar(i, { fondo: c }, `fondo de la condición ${n}`)} />
            </div>
            <button type="button" className="boton-texto" onClick={() => p.alCambiar(reglas.filter((_, j) => j !== i), `quitar la condición ${n}`)}>
              <Trash2 size={12} /> Quitar la condición {n}
            </button>
          </div>
        );
      })}
      {reglas.length < 10 && (
        <button type="button" className="boton" onClick={() => p.alCambiar([...reglas, { si: "#ID < 0", estilo: { color: "#b91c1c" } }], "añadir una condición")}>
          <Plus size={13} /> Condición
        </button>
      )}
    </fieldset>
  );
}

function PropiedadesBanda(p: { r: Ranura; inf: Informe; idInforme?: string; listaAbierta?: number; alCambiar: (b: BandaInforme | undefined, que: string) => void }) {
  const { esquema } = useEditor();
  const { r, inf } = p;
  const b = r.banda;
  const poner = (c: Partial<BandaInforme>, que: string) => {
    const n = { ...b, ...c } as Record<string, unknown>;
    for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === false) delete n[k];
    p.alCambiar(n as BandaInforme, que);
  };
  const otras = Object.keys(inf.datos).filter((k) => k !== inf.recorre);
  const listas = b.listas ?? [];
  // Abierta: la que se eligió en el lienzo y la que se acaba de añadir.
  const [abiertas, setAbiertas] = useState<Set<string>>(() => new Set(p.listaAbierta !== undefined && listas[p.listaAbierta] ? [listas[p.listaAbierta]!.id] : []));
  const ponerListas = (ls: SubLista[], que: string) => poner({ listas: ls.length ? ls : undefined }, que);
  const campoTabla = (fuente: string): readonly CampoEsquema[] => {
    const f = inf.datos[fuente];
    const t = f && f.tipo !== "proceso" ? f.tabla : undefined;
    return esquema?.tablas.find((x) => x.id === t)?.campos ?? [];
  };
  return (
    <div className="inf-propiedades" data-banda={r.clave}>
      <h3>{r.nombre}</h3>
      <div className="inf-rejilla">
        <CampoNumero etiqueta="Alto (mm)" valor={b.alto} min={0} max={2000} alCambiar={(n) => poner({ alto: n }, "alto")} />
        <CampoColor etiqueta="Fondo" valor={b.fondo} quitable alCambiar={(c) => poner({ fondo: c }, "fondo")} />
      </div>
      <div className="inf-casillas">
        <Casilla etiqueta="Crece con sus textos" valor={b.crecer} alCambiar={(v) => poner({ crecer: v }, "crecer")} />
        <Casilla etiqueta="Mantener con la siguiente" valor={b.mantenerJunto} alCambiar={(v) => poner({ mantenerJunto: v }, "mantener junto")} />
        <Casilla etiqueta="Página nueva antes" valor={b.saltoAntes} alCambiar={(v) => poner({ saltoAntes: v }, "salto antes")} />
        <Casilla etiqueta="Página nueva después" valor={b.saltoDespues} alCambiar={(v) => poner({ saltoDespues: v }, "salto después")} />
      </div>
      <CampoFormula etiqueta="Solo se ve si…" valor={b.visibleSi} alCambiar={(t) => poner({ visibleSi: t }, "visible si")} />
      <fieldset className="inf-grupo">
        <legend>Listas de otra fuente</legend>
        {!otras.length && <p className="prop-ayuda">Añade otra fuente en «Datos» para poner aquí sus filas (las líneas de cada pedido, los cobros…).</p>}
        {listas.map((l, i) => (
          <details
            key={l.id}
            className="inf-lista"
            open={abiertas.has(l.id)}
            onToggle={(e) => {
              const abierta = (e.currentTarget as HTMLDetailsElement).open;
              setAbiertas((a) => (abierta === a.has(l.id) ? a : new Set(abierta ? [...a, l.id] : [...a].filter((x) => x !== l.id))));
            }}
          >
            <summary>
              Lista <strong>{l.id}</strong> de {l.fuente}
            </summary>
            <Seleccion etiqueta="Fuente" valor={l.fuente} opciones={otras.map((k) => [k, k] as const)} alCambiar={(v) => ponerListas(listas.map((x, j) => (j === i ? { ...x, fuente: v, vinculo: undefined } : x)), "fuente de la lista")} />
            {r.conFila ? (
              <div className="inf-rejilla">
                <Seleccion
                  etiqueta="Vinculada por"
                  valor={l.vinculo?.campo ?? ""}
                  opciones={[["", "(todas las filas)"], ...campoTabla(l.fuente).map((c) => [c.id, `${c.nombre || c.id} (${c.id})`] as const)]}
                  alCambiar={(v) => ponerListas(listas.map((x, j) => (j === i ? { ...x, vinculo: v ? { campo: v, valor: x.vinculo?.valor ?? "#ID" } : undefined } : x)), "campo del vínculo")}
                />
                {l.vinculo && <CampoFormula etiqueta="Igual a (fila de la banda)" valor={l.vinculo.valor} obligatoria alCambiar={(t) => t && ponerListas(listas.map((x, j) => (j === i ? { ...x, vinculo: { campo: x.vinculo!.campo, valor: t } } : x)), "valor del vínculo")} />}
              </div>
            ) : (
              <p className="prop-ayuda">En esta banda no hay fila en curso: la lista saca todas sus filas.</p>
            )}
            <div className="inf-rejilla">
              <CampoTexto etiqueta="Título" valor={l.titulo} alCambiar={(t) => ponerListas(listas.map((x, j) => (j === i ? { ...x, titulo: t } : x)), "título de la lista")} />
              <CampoNumero etiqueta="Sangría (mm)" valor={l.sangria} min={0} max={200} alCambiar={(n) => ponerListas(listas.map((x, j) => (j === i ? { ...x, sangria: n ?? 0 } : x)), "sangría")} />
              <CampoTexto etiqueta="Si no hay filas" valor={l.sinDatos} alCambiar={(t) => ponerListas(listas.map((x, j) => (j === i ? { ...x, sinDatos: t } : x)), "sin datos de la lista")} />
            </div>
            <EditorColumnas nombre={l.id} columnas={l.tabla.columnas} campos={campoTabla(l.fuente)} alCambiar={(cs, que) => ponerListas(listas.map((x, j) => (j === i ? { ...x, tabla: { ...x.tabla, columnas: cs } } : x)), que)} />
            <button type="button" className="boton-texto" onClick={() => ponerListas(listas.filter((_, j) => j !== i), `quitar la lista ${l.id}`)}>
              <Trash2 size={12} /> Quitar la lista
            </button>
          </details>
        ))}
        {otras.length > 0 && (
          <button
            type="button"
            className="boton"
            onClick={() => {
              const fuente = otras[0]!;
              const campos = campoTabla(fuente);
              const usados = new Set(listas.map((x) => x.id));
              let id = "lista1";
              for (let n = 1; usados.has(id); n++) id = `lista${n}`;
              const columnas: ColumnaTabla[] = campos.length ? campos.slice(0, 3).map((c) => ({ titulo: c.nombre || c.id, valor: `#${c.id}`, ...(formatoDeCampo(c) ? { formato: formatoDeCampo(c)! } : {}) })) : [{ titulo: "Columna", valor: "#ID" }];
              setAbiertas((a) => new Set([...a, id]));
              ponerListas([...listas, { id, fuente, sangria: 0, separacion: 2, tabla: { columnas, alto: 6, cebra: true } }], "lista de otra fuente");
            }}
          >
            <Plus size={13} /> Lista de otra fuente
          </button>
        )}
      </fieldset>
      <CruzadasDeBanda b={b} inf={inf} poner={poner} />
      <SubinformesDeBanda b={b} inf={inf} id={p.idInforme} poner={poner} />
      <button type="button" className="boton-texto peligro" onClick={() => p.alCambiar(undefined, `quitar ${r.nombre.toLowerCase()}`)}>
        <Trash2 size={12} /> Quitar la banda
      </button>
      <Etiqueta texto="">
        <span className="prop-ayuda">Arrastra campos o elementos a la banda; el borde de abajo cambia su alto.</span>
      </Etiqueta>
    </div>
  );
}
