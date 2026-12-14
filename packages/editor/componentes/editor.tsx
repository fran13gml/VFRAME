"use client";
/**
 * Raíz del editor: barra superior (deshacer, rehacer, añadir, guardar), árbol, vista previa, propiedades y
 * problemas. Atajos: Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+S, Supr, Alt+↑ / Alt+↓.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { componentesRegistrados, construirRuta, parametrosRuta, type AppCargada, type CategoriaComponente } from "@velneo-builder/modelo";
import { AlertCircle, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Columns2, ExternalLink, Eye, Loader2, Network, Plus, Redo2, RotateCw, Save, Undo2, Zap, PenTool } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { guardarDefinicion } from "@/app/acciones";
import { operacionAnadir, operacionDesplazar } from "@/lib/contexto";
import { Arbol } from "./arbol";
import { CentroEventos } from "./eventos";
import { ProveedorEditor, useEditor } from "./estado";
import { Icono } from "./iconos";
import { MapaApp } from "./mapa";
import { Lienzo } from "./lienzo";
import { Panel } from "./panel";

export function Editor(p: { appId: string; app: AppCargada; esquema: EsquemaLock | null; runtimeUrl: string; origen: string; avisos: string[] }) {
  return (
    <ProveedorEditor appId={p.appId} app={p.app} esquema={p.esquema} runtimeUrl={p.runtimeUrl}>
      <Marco origen={p.origen} avisos={p.avisos} />
    </ProveedorEditor>
  );
}

function Marco(p: { origen: string; avisos: string[] }) {
  const { centro, setCentro, dividir, setDividir, pagina, foco, seleccion } = useEditor();
  const nManejadores = Object.keys(pagina?.manejadores ?? {}).length;
  return (
    <div className={`editor ${foco && centro === "diseno" ? "modo-foco" : ""} ${seleccion.tipo === "nodo" ? "con-nodo" : ""}`}>
      <Barra origen={p.origen} />
      {p.avisos.length > 0 && <div className="banda-aviso">{p.avisos.join(" · ")}</div>}
      <div className="editor-cuerpo">
        <aside className="lado lado-izq">
          <Arbol />
        </aside>
        <main className="centro">
          <div className="pestanas pestanas-centro" role="tablist">
            <button type="button" role="tab" aria-selected={centro === "vista"} className={centro === "vista" ? "activa" : ""} onClick={() => setCentro("vista")}>
              <Eye size={14} /> Vista previa
            </button>
            <button type="button" role="tab" aria-selected={centro === "diseno"} className={centro === "diseno" ? "activa" : ""} onClick={() => setCentro("diseno")}>
              <PenTool size={14} /> Diseño
            </button>
            <button type="button" role="tab" aria-selected={centro === "eventos"} className={centro === "eventos" ? "activa" : ""} onClick={() => setCentro("eventos")}>
              <Zap size={14} /> Eventos {nManejadores > 0 && <span className="contador">{nManejadores}</span>}
            </button>
            <button type="button" role="tab" aria-selected={centro === "mapa"} className={centro === "mapa" ? "activa" : ""} onClick={() => setCentro("mapa")}>
              <Network size={14} /> Mapa
            </button>
            {centro === "eventos" && (
              <button type="button" className={`pestana-accion ${dividir ? "activa" : ""}`} aria-pressed={dividir} title="Ver el código y la vista previa a la vez (para probar)" onClick={() => setDividir(!dividir)}>
                <Columns2 size={14} /> Dividir
              </button>
            )}
          </div>
          {centro === "vista" && <VistaPrevia />}
          {centro === "diseno" && <Lienzo />}
          {centro === "mapa" && <MapaApp alAbrirVistaPrevia={() => setCentro("vista")} />}
          {centro === "eventos" &&
            (dividir ? (
              <div className="centro-dividido">
                <CentroEventos />
                <VistaPrevia />
              </div>
            ) : (
              <CentroEventos />
            ))}
          <Problemas />
        </main>
        <aside className="lado lado-der">
          <Panel />
        </aside>
      </div>
      <Atajos />
    </div>
  );
}

// ---------------------------------------------------------------- barra superior

function Barra(p: { origen: string }) {
  const e = useEditor();
  const [guardando, iniciar] = useTransition();
  const ultimo = e.historial.pasado.at(-1)?.etiqueta;
  const siguiente = e.historial.futuro[0]?.etiqueta;
  const guardar = () =>
    iniciar(async () => {
      const r = await guardarDefinicion(e.appId, e.app.app as unknown as Record<string, unknown>, e.app.paginas as unknown as Record<string, unknown>[]);
      if (r.ok) e.marcarGuardado();
      else e.avisar({ tipo: "error", texto: r.mensaje });
    });
  // Ctrl+S desde los atajos.
  useEffect(() => {
    const h = () => guardar();
    window.addEventListener("vframe:guardar", h);
    return () => window.removeEventListener("vframe:guardar", h);
  });
  const errores = e.problemas.filter((x) => x.nivel === "error").length;
  return (
    <header className="barra">
      <div className="marca-vframe">
        {/* Enlace normal (no de Next): si hay cambios sin guardar, el navegador pregunta antes de salir. */}
        <a href="/" className="volver-apps" title="Volver a la lista de apps">
          <span className="logo">V</span> VFRAME
        </a>
        <span className="barra-app">{e.app.app.nombre}</span>
      </div>
      <div className="barra-grupo">
        <button type="button" className="boton-icono grande" disabled={!e.historial.puedeDeshacer} title={ultimo ? `Deshacer: ${ultimo} (Ctrl+Z)` : "Deshacer"} onClick={e.deshacer}>
          <Undo2 size={16} />
        </button>
        <button type="button" className="boton-icono grande" disabled={!e.historial.puedeRehacer} title={siguiente ? `Rehacer: ${siguiente} (Ctrl+Shift+Z)` : "Rehacer"} onClick={e.rehacer}>
          <Redo2 size={16} />
        </button>
        <span className="separador" />
        <Catalogo />
        <Desplazar />
      </div>
      <div className="barra-grupo barra-derecha">
        {e.mensaje && <span className={`mensaje mensaje-${e.mensaje.tipo}`}>{e.mensaje.texto}</span>}
        <span className={`estado-validacion ${errores ? "con-errores" : ""}`} title={p.origen}>
          {errores ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />} {errores ? `${errores} errores` : "Sin errores"}
        </span>
        <button type="button" className="boton" onClick={guardar} disabled={guardando || e.cambios === 0} title="Guardar (Ctrl+S)">
          {guardando ? <Loader2 size={15} className="gira" /> : <Save size={15} />} Guardar
          {e.cambios > 0 && <span className="punto-cambios" />}
        </button>
      </div>
    </header>
  );
}

function Desplazar() {
  const { seleccion, pagina, hacer } = useEditor();
  if (seleccion.tipo !== "nodo" || !pagina) return null;
  const sube = operacionDesplazar(pagina, seleccion.nodo, -1);
  const baja = operacionDesplazar(pagina, seleccion.nodo, 1);
  return (
    <>
      <button type="button" className="boton-icono grande" disabled={!sube} title="Subir (Alt+↑)" onClick={() => sube && hacer(sube, `Subir ${seleccion.nodo}`)}>
        <ArrowUp size={16} />
      </button>
      <button type="button" className="boton-icono grande" disabled={!baja} title="Bajar (Alt+↓)" onClick={() => baja && hacer(baja, `Bajar ${seleccion.nodo}`)}>
        <ArrowDown size={16} />
      </button>
    </>
  );
}

const CATEGORIAS: Record<CategoriaComponente, string> = {
  estructura: "Estructura",
  datos: "Datos",
  campos: "Fichas y campos",
  acciones: "Acciones",
  presentacion: "Presentación",
  relaciones: "Relaciones",
  personalizados: "Propios",
};

function Catalogo() {
  const { pagina, seleccion, hacer } = useEditor();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, [abierto]);
  const porCategoria = useMemo(() => {
    const m = new Map<string, ReturnType<typeof componentesRegistrados>>();
    for (const d of componentesRegistrados()) {
      const c = CATEGORIAS[d.categoria];
      if (!m.has(c)) m.set(c, []);
      m.get(c)!.push(d);
    }
    return [...m.entries()];
  }, []);
  return (
    <div className="catalogo" ref={ref}>
      <button type="button" className="boton boton-secundario" disabled={!pagina} onClick={() => setAbierto(!abierto)} title="Añadir componente">
        <Plus size={15} /> Añadir
      </button>
      {abierto && pagina && (
        <div className="catalogo-menu" role="menu">
          {porCategoria.map(([cat, ds]) => (
            <div key={cat}>
              <div className="catalogo-grupo">{cat}</div>
              {ds.map((d) => (
                <button
                  key={d.tipo}
                  type="button"
                  role="menuitem"
                  className="catalogo-elemento"
                  onClick={() => {
                    const { op, id } = operacionAnadir(pagina, d.tipo, seleccion.tipo === "nodo" ? seleccion.nodo : null);
                    hacer(op, `Añadir ${d.nombre.toLowerCase()}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
                    setAbierto(false);
                  }}
                >
                  <Icono nombre={d.icono ?? d.tipo} size={18} />
                  <span>
                    <strong>{d.nombre}</strong>
                    <small>{d.descripcion}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- vista previa

function VistaPrevia() {
  const { pagina, runtimeUrl, guardados, cambios } = useEditor();
  const [params, setParams] = useState<Record<string, string>>({});
  const [recargas, setRecargas] = useState(0);
  if (!pagina) return <div className="vista-previa vacia">Elige una página para verla.</div>;
  const nombres = parametrosRuta(pagina.ruta);
  let url: string | null = null;
  let error: string | null = null;
  try {
    url = `${runtimeUrl}${construirRuta(pagina.ruta, Object.fromEntries(nombres.map((n) => [n, params[`${pagina.id}.${n}`] ?? ""])))}`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return (
    <section className="vista-previa">
      <div className="vista-barra">
        <span className="vista-url">{url ?? pagina.ruta}</span>
        {nombres.map((n) => (
          <label key={n} className="vista-param">
            {n}
            <input value={params[`${pagina.id}.${n}`] ?? ""} placeholder={pagina.ruta.includes(`:${n}?`) ? "(vacío)" : "obligatorio"} onChange={(e) => setParams({ ...params, [`${pagina.id}.${n}`]: e.target.value })} />
          </label>
        ))}
        {cambios > 0 && <span className="vista-pendiente">Cambios sin guardar: la vista previa muestra lo guardado</span>}
        <button type="button" className="boton-icono" title="Recargar" onClick={() => setRecargas(recargas + 1)}>
          <RotateCw size={14} />
        </button>
        {url && (
          <a className="boton-icono" href={url} target="_blank" rel="noreferrer" title="Abrir en otra pestaña">
            <ExternalLink size={14} />
          </a>
        )}
      </div>
      {url ? <iframe key={`${url}|${guardados}|${recargas}`} className="vista-marco" src={url} title={`Vista previa de ${pagina.id}`} /> : <div className="vista-previa vacia">{error}</div>}
    </section>
  );
}

// ---------------------------------------------------------------- problemas

function Problemas() {
  const { problemas, seleccionar } = useEditor();
  const [abierto, setAbierto] = useState(true);
  const errores = problemas.filter((p) => p.nivel === "error");
  const avisos = problemas.filter((p) => p.nivel === "aviso");
  return (
    <section className={`problemas ${abierto ? "abierto" : ""}`}>
      <button type="button" className="problemas-cabecera" onClick={() => setAbierto(!abierto)}>
        Problemas
        <span className="marca marca-error">{errores.length}</span>
        <span className="marca marca-aviso">{avisos.length}</span>
      </button>
      {abierto && (
        <div className="problemas-lista">
          {problemas.length === 0 && <div className="prop-ayuda">Todo correcto: la app valida contra el esquema de Velneo.</div>}
          {[...errores, ...avisos].map((p, i) => (
            <button
              key={i}
              type="button"
              className={`problema problema-${p.nivel}`}
              onClick={() => {
                if (p.pagina && p.nodo) seleccionar({ tipo: "nodo", pagina: p.pagina, nodo: p.nodo });
                else if (p.pagina) seleccionar({ tipo: "pagina", pagina: p.pagina });
                else seleccionar({ tipo: "app" });
              }}
            >
              {p.nivel === "error" ? <AlertCircle size={13} /> : <AlertTriangle size={13} />}
              <span className="problema-texto">{p.mensaje}</span>
              <span className="problema-donde">{p.donde}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- atajos

function Atajos() {
  const e = useEditor();
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      const escribiendo = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        window.dispatchEvent(new Event("vframe:guardar"));
      } else if (mod && !escribiendo && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) e.rehacer();
        else e.deshacer();
      } else if (mod && !escribiendo && ev.key.toLowerCase() === "y") {
        ev.preventDefault();
        e.rehacer();
      } else if (!escribiendo && e.seleccion.tipo === "nodo" && e.pagina) {
        if (ev.key === "Delete" && e.seleccion.nodo !== e.pagina.raiz.id) {
          e.hacer({ op: "borrarNodo", pagina: e.pagina.id, nodo: e.seleccion.nodo }, `Borrar ${e.seleccion.nodo}`, { tipo: "pagina", pagina: e.pagina.id });
        } else if (ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown")) {
          const op = operacionDesplazar(e.pagina, e.seleccion.nodo, ev.key === "ArrowUp" ? -1 : 1);
          if (op) {
            ev.preventDefault();
            e.hacer(op, `Mover ${e.seleccion.nodo}`);
          }
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [e]);
  // Aviso al cerrar con cambios sin guardar.
  useEffect(() => {
    const h = (ev: BeforeUnloadEvent) => {
      if (e.cambios > 0) ev.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [e.cambios]);
  return null;
}
