"use client";
/**
 * Mapa de la app, como en Figma: una tarjeta por página (con su esquema), flechas de navegación y el análisis
 * (huérfanas, rotas, parámetros, roles). Solo para ver: un clic en una tarjeta abre la página; doble clic, su vista
 * previa; un clic en una flecha selecciona el botón o la acción que la provoca.
 *
 * Moverse: arrastrar el fondo o la rueda; zoom con Ctrl + rueda (o el gesto de pellizcar), o los botones.
 */
import { AlertTriangle, Home, Maximize, Menu, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { calcularMapa, type Flecha, type Tarjeta } from "@/lib/mapa";
import { useEditor } from "./estado";

const ANCHO = 232;
const ALTO = 184;
const SEP_X = 96;
const SEP_Y = 44;
const MARGEN = 60;

interface Caja {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Flechas agrupadas por pareja origen → destino (una sola línea con todas sus etiquetas). */
interface Enlace {
  clave: string;
  desde: string;
  hasta: string;
  flechas: Flecha[];
  problema: boolean;
}

export function MapaApp(p: { alAbrirVistaPrevia: () => void }) {
  const { app, problemas, seleccion, seleccionar } = useEditor();
  const mapa = useMemo(() => calcularMapa(app), [app]);
  const [vista, setVista] = useState({ x: 0, y: 0, z: 1 });
  const [encima, setEncima] = useState<string | null>(null);
  const [verAvisos, setVerAvisos] = useState(true);
  const lienzo = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  // Cajas: tarjetas, páginas que no existen (destino de flechas rotas) y el menú.
  const cajas = useMemo(() => {
    const m = new Map<string, Caja>();
    const pos = (col: number, fila: number) => ({ x: MARGEN + col * (ANCHO + SEP_X), y: MARGEN + fila * (ALTO + SEP_Y) });
    for (const t of mapa.tarjetas) m.set(t.pagina.id, { id: t.pagina.id, ...pos(t.columna + (mapa.conMenu ? 1 : 0), t.fila), w: ANCHO, h: ALTO });
    const ultima = Math.max(0, ...mapa.tarjetas.map((t) => t.columna)) + (mapa.conMenu ? 2 : 1);
    let fila = 0;
    for (const f of mapa.flechas) if (f.rota && !m.has(`?${f.hasta}`)) m.set(`?${f.hasta}`, { id: `?${f.hasta}`, ...pos(ultima, fila++), w: ANCHO, h: 64 });
    if (mapa.conMenu) m.set("menu", { id: "menu", ...pos(0, 0), w: 150, h: 64 });
    return m;
  }, [mapa]);

  const enlaces = useMemo(() => {
    const m = new Map<string, Enlace>();
    for (const f of mapa.flechas) {
      const hasta = f.rota ? `?${f.hasta}` : f.hasta;
      const clave = `${f.desde}>${hasta}`;
      const e = m.get(clave) ?? { clave, desde: f.desde, hasta, flechas: [], problema: false };
      e.flechas.push(f);
      e.problema ||= f.rota || f.faltan.length > 0 || f.rolesSinAcceso.length > 0;
      m.set(clave, e);
    }
    return [...m.values()];
  }, [mapa]);

  const ajustar = () => {
    const el = lienzo.current;
    if (!el || !cajas.size) return;
    const xs = [...cajas.values()];
    const ancho = Math.max(...xs.map((c) => c.x + c.w)) + MARGEN;
    const alto = Math.max(...xs.map((c) => c.y + c.h)) + MARGEN;
    // Nunca tan pequeño que no se lea: si no cabe, se empieza por la izquierda (Inicio) y se desplaza.
    const z = Math.min(1.1, Math.max(0.65, Math.min(el.clientWidth / ancho, el.clientHeight / alto)));
    setVista({ z, x: Math.max(0, (el.clientWidth - ancho * z) / 2), y: Math.max(0, (el.clientHeight - alto * z) / 2) });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(ajustar, [cajas.size]);

  const zoom = (factor: number, cx?: number, cy?: number) =>
    setVista((v) => {
      const el = lienzo.current;
      const px = cx ?? (el ? el.clientWidth / 2 : 0);
      const py = cy ?? (el ? el.clientHeight / 2 : 0);
      const z = Math.min(2, Math.max(0.25, v.z * factor));
      return { z, x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z };
    });

  const rueda = (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const r = lienzo.current!.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    } else setVista((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
  };
  // React registra wheel como pasivo: para que Ctrl+rueda no haga zoom de la página entera, se bloquea aquí.
  useEffect(() => {
    const el = lienzo.current;
    if (!el) return;
    const evitar = (e: globalThis.WheelEvent) => e.preventDefault();
    el.addEventListener("wheel", evitar, { passive: false });
    return () => el.removeEventListener("wheel", evitar);
  }, []);

  const abierta = seleccion.tipo === "app" ? null : seleccion.pagina;
  const relacionadas = encima ? new Set(enlaces.filter((e) => e.desde === encima || e.hasta === encima).flatMap((e) => [e.desde, e.hasta])) : null;
  const problemasDe = (id: string) => problemas.filter((x) => x.pagina === id && x.nivel === "error").length;
  const ancho = Math.max(0, ...[...cajas.values()].map((c) => c.x + c.w)) + MARGEN * 2;
  const alto = Math.max(0, ...[...cajas.values()].map((c) => c.y + c.h)) + MARGEN * 2;

  return (
    <section className="mapa">
      <div className="vista-barra mapa-barra">
        <span className="mapa-leyenda">
          {mapa.tarjetas.length} páginas · {mapa.flechas.length} navegaciones
        </span>
        {mapa.avisos.length > 0 && (
          <button type="button" className={`mapa-chip-avisos ${verAvisos ? "activo" : ""}`} onClick={() => setVerAvisos(!verAvisos)}>
            <AlertTriangle size={13} /> {mapa.avisos.length} {mapa.avisos.length === 1 ? "aviso" : "avisos"}
          </button>
        )}
        <span className="mapa-zoom">
          <button type="button" className="boton-icono" title="Alejar" onClick={() => zoom(1 / 1.2)}>
            <Minus size={14} />
          </button>
          <span>{Math.round(vista.z * 100)}%</span>
          <button type="button" className="boton-icono" title="Acercar" onClick={() => zoom(1.2)}>
            <Plus size={14} />
          </button>
          <button type="button" className="boton-icono" title="Ajustar a la pantalla" onClick={ajustar}>
            <Maximize size={14} />
          </button>
        </span>
      </div>

      <div
        ref={lienzo}
        className="mapa-lienzo"
        onWheel={rueda}
        onPointerDown={(e: PointerEvent) => {
          if ((e.target as HTMLElement).closest(".mapa-tarjeta, .mapa-enlace, .mapa-avisos")) return;
          arrastre.current = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const a = arrastre.current;
          if (a) setVista((v) => ({ ...v, x: a.vx + e.clientX - a.x, y: a.vy + e.clientY - a.y }));
        }}
        onPointerUp={() => (arrastre.current = null)}
      >
        <div className="mapa-plano" style={{ transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.z})`, width: ancho, height: alto }}>
          <svg className="mapa-flechas" width={ancho} height={alto}>
            <defs>
              <marker id="punta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="punta" />
              </marker>
              <marker id="punta-mal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="punta-mal" />
              </marker>
            </defs>
            {enlaces.map((e) => {
              const a = cajas.get(e.desde);
              const b = cajas.get(e.hasta);
              if (!a || !b) return null;
              const { d, lx, ly } = trazo(a, b);
              const apagado = relacionadas && !(relacionadas.has(e.desde) && relacionadas.has(e.hasta));
              const etiqueta = e.flechas.length > 2 ? `${e.flechas[0]!.etiqueta} +${e.flechas.length - 1}` : e.flechas.map((f) => f.etiqueta).join(" · ");
              return (
                <g
                  key={e.clave}
                  className={`mapa-enlace ${e.problema ? "mal" : ""} ${apagado ? "apagado" : ""}`}
                  onClick={() => {
                    const f = e.flechas[0]!;
                    if (f.nodo && f.desde !== "menu") seleccionar({ tipo: "nodo", pagina: f.desde, nodo: f.nodo });
                    else seleccionar({ tipo: "app" });
                  }}
                >
                  <title>{e.flechas.map((f) => problemaTexto(f) ?? f.etiqueta).join("\n")}</title>
                  <path d={d} className="trazo-ancho" />
                  <path d={d} className="trazo" markerEnd={`url(#${e.problema ? "punta-mal" : "punta"})`} />
                  <text x={lx} y={ly} className="mapa-etiqueta">
                    {etiqueta.length > 34 ? `${etiqueta.slice(0, 33)}…` : etiqueta}
                  </text>
                </g>
              );
            })}
          </svg>

          {mapa.conMenu && (
            <div className="mapa-tarjeta mapa-menu" style={pos(cajas.get("menu")!)} onClick={() => seleccionar({ tipo: "app" })}>
              <Menu size={16} /> Menú de la app
            </div>
          )}
          {[...cajas.values()]
            .filter((c) => c.id.startsWith("?"))
            .map((c) => (
              <div key={c.id} className="mapa-tarjeta mapa-fantasma" style={pos(c)}>
                <strong>{c.id.slice(1) || "(sin página)"}</strong>
                <span>Esta página no existe</span>
              </div>
            ))}
          {mapa.tarjetas.map((t) => (
            <TarjetaPagina
              key={t.pagina.id}
              t={t}
              caja={cajas.get(t.pagina.id)!}
              errores={problemasDe(t.pagina.id)}
              abierta={abierta === t.pagina.id}
              apagada={!!relacionadas && !relacionadas.has(t.pagina.id) && encima !== t.pagina.id}
              alEncima={(si) => setEncima(si ? t.pagina.id : null)}
              alAbrir={() => seleccionar({ tipo: "pagina", pagina: t.pagina.id })}
              alVer={() => {
                seleccionar({ tipo: "pagina", pagina: t.pagina.id });
                p.alAbrirVistaPrevia();
              }}
            />
          ))}
        </div>

        {verAvisos && mapa.avisos.length > 0 && (
          <div className="mapa-avisos">
            <div className="mapa-avisos-titulo">Lo que el mapa ha encontrado</div>
            {mapa.avisos.map((a, i) => {
              const f = a.flecha ? mapa.flechas.find((x) => x.id === a.flecha) : null;
              return (
                <button
                  key={i}
                  type="button"
                  className={`mapa-aviso aviso-${a.tipo}`}
                  onClick={() => {
                    if (a.pagina) seleccionar({ tipo: "pagina", pagina: a.pagina });
                    else if (f?.nodo && f.desde !== "menu") seleccionar({ tipo: "nodo", pagina: f.desde, nodo: f.nodo });
                    else seleccionar({ tipo: "app" });
                  }}
                >
                  <AlertTriangle size={12} />
                  <span>{a.texto}</span>
                </button>
              );
            })}
          </div>
        )}
        {mapa.tarjetas.length === 0 && <div className="mapa-vacio">La app no tiene páginas todavía.</div>}
      </div>
    </section>
  );
}

const pos = (c: Caja) => ({ left: c.x, top: c.y, width: c.w, height: c.h });

function problemaTexto(f: Flecha): string | null {
  if (f.rota) return `${f.etiqueta}: la página «${f.hasta}» no existe`;
  if (f.faltan.length) return `${f.etiqueta}: falta pasar ${f.faltan.join(", ")}`;
  if (f.rolesSinAcceso.length) return `${f.etiqueta}: ${f.rolesSinAcceso.join(", ")} no puede entrar en el destino`;
  return null;
}

/** Curva entre dos cajas: hacia delante, de lado a lado; hacia atrás o en la misma columna, por arriba; a sí misma, un lazo. */
function trazo(a: Caja, b: Caja): { d: string; lx: number; ly: number } {
  if (a.id === b.id) {
    const x = a.x + a.w - 40;
    const y = a.y;
    return { d: `M ${x} ${y} C ${x} ${y - 46}, ${x + 70} ${y - 46}, ${x + 40} ${y + 2}`, lx: x + 30, ly: y - 40 };
  }
  if (b.x > a.x + a.w / 2) {
    const x1 = a.x + a.w;
    const y1 = a.y + Math.min(a.h / 2, 60);
    const x2 = b.x;
    const y2 = b.y + Math.min(b.h / 2, 60);
    const c = Math.max(40, (x2 - x1) / 2);
    return { d: `M ${x1} ${y1} C ${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2 - 2} ${y2}`, lx: (x1 + x2) / 2, ly: (y1 + y2) / 2 - 6 };
  }
  // Hacia atrás o en la misma columna: sale por arriba y entra por arriba.
  const x1 = a.x + a.w / 2;
  const y1 = a.y;
  const x2 = b.x + b.w / 2 + (b.x === a.x ? 30 : 0);
  const y2 = b.y;
  const alto = Math.min(y1, y2) - 50;
  return { d: `M ${x1} ${y1} C ${x1} ${alto}, ${x2} ${alto}, ${x2} ${y2 - 2}`, lx: (x1 + x2) / 2, ly: alto + 18 };
}

function TarjetaPagina(p: { t: Tarjeta; caja: Caja; errores: number; abierta: boolean; apagada: boolean; alEncima: (si: boolean) => void; alAbrir: () => void; alVer: () => void }) {
  const { t } = p;
  // Los campos seguidos de una ficha se dibujan juntos.
  const bloques: { tipo: string; texto?: string; n?: number }[] = [];
  for (const e of t.esquema) {
    const ultimo = bloques[bloques.length - 1];
    if (e.tipo === "campo" && ultimo?.tipo === "campo") ultimo.n = (ultimo.n ?? 1) + 1;
    else bloques.push({ ...e, ...(e.tipo === "campo" ? { n: 1 } : {}) });
  }
  return (
    <div
      className={`mapa-tarjeta ${p.abierta ? "abierta" : ""} ${t.huerfana ? "huerfana" : ""} ${p.apagada ? "apagada" : ""}`}
      style={pos(p.caja)}
      onMouseEnter={() => p.alEncima(true)}
      onMouseLeave={() => p.alEncima(false)}
      onClick={p.alAbrir}
      onDoubleClick={p.alVer}
      title="Clic: abrir la página · doble clic: verla en la vista previa"
    >
      <div className="mapa-cabecera">
        {t.esInicio && <Home size={14} className="icono-inicio" aria-label="Página de inicio" />}
        <strong>{t.pagina.titulo ?? t.pagina.id}</strong>
        {p.errores > 0 && <span className="marca marca-error">{p.errores}</span>}
      </div>
      <div className="mapa-ruta">{t.pagina.ruta}</div>
      <div className="mapa-esquema">
        {bloques.slice(0, 5).map((b, i) => (
          <Bloque key={i} b={b} />
        ))}
        {bloques.length === 0 && <span className="mapa-en-blanco">En blanco</span>}
      </div>
      <div className="mapa-pie">
        {t.pagina.carpeta && <span className="chip-mini">{t.pagina.carpeta.replace(/\//g, " › ")}</span>}
        {t.tablas.map((x) => (
          <span key={x} className="chip-mini chip-tabla">
            {x}
          </span>
        ))}
        {t.pagina.roles && <span className="chip-mini">{t.pagina.roles.join(", ")}</span>}
        {t.huerfana && <span className="chip-mini chip-aviso">nadie llega</span>}
      </div>
    </div>
  );
}

function Bloque({ b }: { b: { tipo: string; texto?: string; n?: number } }) {
  switch (b.tipo) {
    case "boton":
      return <span className="bloque bloque-boton">{b.texto ?? "Botón"}</span>;
    case "rejilla":
      return (
        <span className="bloque bloque-rejilla">
          <i />
          <i />
          <i />
        </span>
      );
    case "campo":
      return (
        <span className="bloque bloque-campos">
          {Array.from({ length: Math.min(b.n ?? 1, 3) }, (_, i) => (
            <i key={i} />
          ))}
          {(b.n ?? 1) > 3 && <em>+{(b.n ?? 1) - 3} campos</em>}
        </span>
      );
    case "formulario":
      return <span className="bloque bloque-ficha">Ficha</span>;
    case "texto":
      return <span className="bloque bloque-texto">{b.texto ?? "Texto"}</span>;
    default:
      return <span className="bloque bloque-otro">{b.tipo}</span>;
  }
}
