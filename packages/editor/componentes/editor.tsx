"use client";
import { BotonIA } from "./ia";
import { BotonPublicar } from "./publicar";
import { BotonEstilo } from "./estilo";
/**
 * Raíz del editor: barra superior (deshacer, rehacer, añadir, guardar), árbol, vista previa, propiedades y
 * problemas. Atajos: Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+S, Supr, Alt+↑ / Alt+↓.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { componentesRegistrados, construirRuta, parametrosRuta, type AppCargada, type CategoriaComponente } from "@velneo-builder/modelo";
import { AlertCircle, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, Columns2, ListTree, PanelRightClose, PanelRightOpen, X, ExternalLink, Eye, Loader2, Network, Plus, Database, Redo2, RotateCw, Save, Undo2, Zap, PenTool, ListChecks, Puzzle, Users, Menu as MenuIcono, Rows3, Filter, Scale } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { guardarDefinicion } from "@/app/acciones";
import { operacionAnadir, operacionDesplazar } from "@/lib/contexto";
import { Arbol, ArbolComponentes } from "./arbol";
import { CentroEventos } from "./eventos";
import { DatosPagina } from "./datos-pagina";
import { ProveedorEditor, useEditor } from "./estado";
import { Icono } from "./iconos";
import { MapaApp } from "./mapa";
import { VistaPlan } from "./plan";
import { VistaPropios } from "./propios";
import { VistaListas } from "./listas";
import { Coherencia } from "./coherencia";
import { VistaContextos } from "./contextos";
import { VistaLogica } from "./logica";
import { VistaMenu } from "./menu";
import { VistaRoles } from "./roles";
import { VigilanteEsquema } from "./vigilante-esquema";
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
  const [verAvisos, setVerAvisos] = useState(true);
  const enFoco = foco && centro === "diseno";
  const [inspector, setInspector] = useRecordado<"abierto" | "plegado">("vframe:inspector", "abierto");
  return (
    <div className={`editor ${enFoco ? "modo-foco" : ""} ${enFoco && inspector === "plegado" ? "inspector-plegado" : ""} ${seleccion.tipo === "nodo" ? "con-nodo" : ""}`}>
      <Barra origen={p.origen} />
      {p.avisos.length > 0 && verAvisos && (
        <div className="banda-aviso">
          <span>{p.avisos.join(" · ")}</span>
          <button type="button" className="banda-cerrar" aria-label="Ocultar el aviso" title="Ocultar" onClick={() => setVerAvisos(false)}>
            <X size={14} />
          </button>
        </div>
      )}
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
            <button type="button" role="tab" aria-selected={centro === "plan"} className={centro === "plan" ? "activa" : ""} onClick={() => setCentro("plan")} title="El guion de la app: personas, módulos y páginas">
              <ListChecks size={14} /> Plan
            </button>
            <button type="button" role="tab" aria-selected={centro === "propios"} className={centro === "propios" ? "activa" : ""} onClick={() => setCentro("propios")} title="Componentes y comandos propios de esta app">
              <Puzzle size={14} /> Propios
            </button>
            <button type="button" role="tab" aria-selected={centro === "listas"} className={centro === "listas" ? "activa" : ""} onClick={() => setCentro("listas")} title="Listas reutilizables: columnas, qué traen al abrirse, búsqueda, filtros y vistas">
              <Rows3 size={14} /> Listas
            </button>
            <button type="button" role="tab" aria-selected={centro === "contextos"} className={centro === "contextos" ? "activa" : ""} onClick={() => setCentro("contextos")} title="Contextos de datos: partes de una tabla («Artículos de EPIS») con sus campos">
              <Filter size={14} /> Contextos
            </button>
            <button type="button" role="tab" aria-selected={centro === "logica"} className={centro === "logica" ? "activa" : ""} onClick={() => setCentro("logica")} title="Lógica de negocio: reglas que VFRAME tiene en cuenta al generar, y lo que hace Velneo solo">
              <Scale size={14} /> Lógica
            </button>
            <button type="button" role="tab" aria-selected={centro === "menu"} className={centro === "menu" ? "activa" : ""} onClick={() => setCentro("menu")} title="El menú de la app: grupos, orden, iconos y quién ve cada opción">
              <MenuIcono size={14} /> Menú
            </button>
            <button type="button" role="tab" aria-selected={centro === "roles"} className={centro === "roles" ? "activa" : ""} onClick={() => setCentro("roles")} title="Roles: qué ve cada uno, qué permite su clave en Velneo y qué falta">
              <Users size={14} /> Roles
            </button>
            <button type="button" role="tab" aria-selected={centro === "datos"} className={centro === "datos" ? "activa" : ""} onClick={() => setCentro("datos")} title="Qué pide esta página a Velneo, por rol">
              <Database size={14} /> Datos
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
          {centro === "datos" && <DatosPagina />}
          {centro === "plan" && <VistaPlan />}
          {centro === "propios" && <VistaPropios />}
          {centro === "menu" && <VistaMenu />}
          {centro === "listas" && <VistaListas />}
          {centro === "contextos" && <VistaContextos />}
          {centro === "logica" && <VistaLogica />}
          {centro === "roles" && <VistaRoles />}
          {centro === "eventos" &&
            (dividir ? (
              <div className="centro-dividido">
                <CentroEventos />
                <VistaPrevia />
              </div>
            ) : (
              <CentroEventos />
            ))}
        </main>
        <aside className="lado lado-der">{enFoco ? <Inspector plegado={inspector === "plegado"} plegar={(v) => setInspector(v ? "plegado" : "abierto")} /> : <Panel />}</aside>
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
        <BotonIA />
        <BotonEstilo enBarra />
        <Desplazar />
      </div>
      <div className="barra-grupo barra-derecha">
        {e.mensaje && <span className={`mensaje mensaje-${e.mensaje.tipo}`}>{e.mensaje.texto}</span>}
        <VigilanteEsquema appId={e.appId} />
        <Coherencia />
        <Problemas origen={p.origen} />
        <BotonPublicar />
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
  const { app, pagina, seleccion, hacer } = useEditor();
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
          {Object.keys(app.app.componentes ?? {}).length > 0 && (
            <div>
              <div className="catalogo-grupo">De esta app</div>
              {Object.entries(app.app.componentes ?? {}).map(([k, d]) => (
                <button
                  key={k}
                  type="button"
                  role="menuitem"
                  className="catalogo-elemento"
                  onClick={() => {
                    const { op, id } = operacionAnadir(pagina, "propio", seleccion.tipo === "nodo" ? seleccion.nodo : null, { componente: k, valores: {} });
                    hacer(op, `Añadir ${d.nombre.toLowerCase()}`, { tipo: "nodo", pagina: pagina.id, nodo: id });
                    setAbierto(false);
                  }}
                >
                  <Icono nombre="propio" size={18} />
                  <span>
                    <strong>{d.nombre}</strong>
                    <small>
                      {d.tipo === "html" ? "HTML aislado" : "Compuesto"}
                      {d.descripcion ? ` · ${d.descripcion}` : ""}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          )}
          {porCategoria.map(([cat, ds]) => (
            <div key={cat}>
              <div className="catalogo-grupo">{cat}</div>
              {ds.filter((d) => d.tipo !== "propio" || Object.keys(app.app.componentes ?? {}).length > 0).map((d) => (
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

/**
 * Problemas de la app: un botón en la barra superior («Sin errores» / «2 errores · 5 avisos») que despliega la
 * lista. No ocupa alto del lienzo. Se abre solo si aparecen errores nuevos.
 */
function Problemas(p: { origen: string }) {
  const { problemas, validando, seleccionar, setCentro, centro } = useEditor();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const errores = problemas.filter((x) => x.nivel === "error");
  const avisos = problemas.filter((x) => x.nivel === "aviso");
  const antes = useRef(errores.length);
  useEffect(() => {
    if (errores.length > antes.current) setAbierto(true);
    antes.current = errores.length;
  }, [errores.length]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (ev: PointerEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) setAbierto(false);
    };
    const esc = (ev: KeyboardEvent) => ev.key === "Escape" && setAbierto(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", esc);
    };
  }, [abierto]);
  const texto = errores.length ? `${errores.length} ${errores.length === 1 ? "error" : "errores"}` : "Sin errores";
  return (
    <div className="problemas-boton" ref={ref}>
      <button
        type="button"
        className={`estado-validacion ${errores.length ? "con-errores" : ""} ${validando ? "validando" : ""}`}
        aria-expanded={abierto}
        aria-busy={validando}
        data-validando={validando ? "1" : undefined}
        title={`Problemas de la app · ${p.origen}`}
        onClick={() => setAbierto(!abierto)}
      >
        {errores.length ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />} {texto}
        {avisos.length > 0 && <span className="estado-avisos">· {avisos.length} {avisos.length === 1 ? "aviso" : "avisos"}</span>}
        <ChevronDown size={13} />
      </button>
      {abierto && (
        <section className="problemas-pop" aria-label="Problemas">
          <header>
            <strong>Problemas</strong>
            <span className="marca marca-error">{errores.length}</span>
            <span className="marca marca-aviso">{avisos.length}</span>
          </header>
          <div className="problemas-lista">
            {problemas.length === 0 && <div className="prop-ayuda">Todo correcto: la app valida contra el esquema de Velneo.</div>}
            {[...errores, ...avisos].map((x, i) => (
              <button
                key={i}
                type="button"
                className={`problema problema-${x.nivel}`}
                onClick={() => {
                  if (x.pagina && x.nodo) seleccionar({ tipo: "nodo", pagina: x.pagina, nodo: x.nodo });
                  else if (x.pagina) seleccionar({ tipo: "pagina", pagina: x.pagina });
                  else seleccionar({ tipo: "app" });
                  if (centro === "mapa") setCentro("diseno");
                  setAbierto(false);
                }}
              >
                {x.nivel === "error" ? <AlertCircle size={13} /> : <AlertTriangle size={13} />}
                <span className="problema-texto">{x.mensaje}</span>
                <span className="problema-donde">{x.donde}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- inspector (modo foco)

/** Un valor de la interfaz que se recuerda entre sesiones (en este navegador). */
function useRecordado<T extends string>(clave: string, inicial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(inicial);
  useEffect(() => {
    try {
      const g = localStorage.getItem(clave);
      if (g) setV(g as T);
    } catch {
      /* sin almacenamiento: vale el inicial */
    }
  }, [clave]);
  return [
    v,
    (n: T) => {
      setV(n);
      try {
        localStorage.setItem(clave, n);
      } catch {
        /* nada */
      }
    },
  ];
}

/**
 * En modo foco, la columna derecha es un inspector: arriba el árbol de la página (clic = elegir, como en el
 * lienzo), abajo las propiedades de lo elegido. Se pliega a una tira estrecha y se separan las dos partes
 * arrastrando la línea entre ellas.
 */
function Inspector(p: { plegado: boolean; plegar: (v: boolean) => void }) {
  const { seleccion, pagina } = useEditor();
  const [verArbol, setVerArbol] = useRecordado<"si" | "no">("vframe:inspector-arbol", "si");
  const [altoArbol, setAltoArbol] = useRecordado<string>("vframe:inspector-alto", "36");
  const caja = useRef<HTMLDivElement>(null);
  const nombre = seleccion.tipo === "nodo" ? seleccion.nodo : seleccion.tipo === "pagina" ? "Página" : "App";
  if (p.plegado) {
    return (
      <div className="inspector inspector-tira">
        <button type="button" className="boton-icono" title="Abrir el inspector (árbol y propiedades)" aria-label="Abrir el inspector" onClick={() => p.plegar(false)}>
          <PanelRightOpen size={16} />
        </button>
        <span className="inspector-tira-texto">{nombre}</span>
      </div>
    );
  }
  return (
    <div className="inspector" ref={caja} style={{ ["--alto-arbol" as string]: `${altoArbol}%` }}>
      <header className="inspector-cabecera">
        <button type="button" className={`inspector-pestana ${verArbol === "si" ? "activa" : ""}`} aria-pressed={verArbol === "si"} title="Mostrar u ocultar el árbol de la página" onClick={() => setVerArbol(verArbol === "si" ? "no" : "si")}>
          <ListTree size={14} /> Árbol
        </button>
        <span className="inspector-nombre" title={nombre}>
          {pagina ? (pagina.titulo ?? pagina.id) : ""}
        </span>
        <button type="button" className="boton-icono" title="Plegar el inspector" aria-label="Plegar el inspector" onClick={() => p.plegar(true)}>
          <PanelRightClose size={16} />
        </button>
      </header>
      {verArbol === "si" && (
        <>
          <div className="inspector-arbol">
            <ArbolComponentes sinTitulo />
          </div>
          <div
            className="inspector-separador"
            role="separator"
            aria-orientation="horizontal"
            title="Arrastra para repartir el alto entre el árbol y las propiedades"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId) || !caja.current) return;
              const r = caja.current.getBoundingClientRect();
              setAltoArbol(String(Math.round(Math.min(75, Math.max(12, ((e.clientY - r.top) / r.height) * 100)))));
            }}
          />
        </>
      )}
      <div className="inspector-propiedades">
        <Panel />
      </div>
    </div>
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
