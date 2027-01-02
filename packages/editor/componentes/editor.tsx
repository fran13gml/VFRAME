"use client";
import { PrepararVelneo } from "./preparar-velneo";
import { SimboloVelella } from "./marca";
import { notaSaludActual, Salud } from "./salud";
import { BotonBuscar, Buscador, esVistaDePagina, nombreVista } from "./proyecto";
import { BotonIA } from "./ia";
import { BotonPublicar } from "./publicar";
import { BotonEstilo } from "./estilo";
/**
 * Raíz del editor: barra superior (deshacer, rehacer, añadir, guardar), árbol, vista previa, propiedades y
 * problemas. Atajos: Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+S, Supr, Alt+↑ / Alt+↓.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { componentesRegistrados, construirRuta, parametrosRuta, type AppCargada, type CategoriaComponente } from "@velneo-builder/modelo";
import { ArrowLeft, AlertCircle, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, Columns2, ListTree, PanelRightClose, PanelRightOpen, X, ExternalLink, Eye, Loader2, Network, Plus, Database, Redo2, RotateCw, Save, Undo2, Zap, PenTool, ListChecks, Puzzle, Users, Menu as MenuIcono, Rows3, Filter, Scale } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { guardarDefinicion } from "@/app/acciones";
import { accionGuardarPropuesta } from "@/app/acciones-propuestas";
import { DialogoConflicto, DialogoNuevaPropuesta, FranjaPropuesta, VistaPropuestas } from "./propuestas";
import type { Conflicto } from "@/lib/guardar";
import { MenuCuenta, type InfoSesion } from "./acceso";
import { operacionAnadir, operacionDesplazar } from "@/lib/contexto";
import { Arbol, ArbolComponentes } from "./arbol";
import { CentroEventos } from "./eventos";
import { DatosPagina } from "./datos-pagina";
import { ProveedorEditor, useEditor, type InfoPropuesta } from "./estado";
import { Icono } from "./iconos";
import { MapaApp } from "./mapa";
import { VistaPlan } from "./plan";
import { VistaPropios } from "./propios";
import { VistaListas } from "./listas";
import { VistaInformes } from "./informes";
import { VistaDocumentacion } from "./documentacion";
import { VistaCorreos } from "./correos";
import { VistaContextos } from "./contextos";
import { VistaLogica } from "./logica";
import { VistaMenu } from "./menu";
import { VistaRoles } from "./roles";
import { VigilanteEsquema } from "./vigilante-esquema";
import { Lienzo } from "./lienzo";
import { Panel } from "./panel";
import { EVENTO_FOCO_IA } from "./pedir-ia";
import { EVENTO_GUARDADO, VistaDiario } from "./diario";

export function Editor(p: { appId: string; app: AppCargada; esquema: EsquemaLock | null; runtimeUrl: string; origen: string; avisos: string[]; propuesta?: InfoPropuesta | null; proteger?: boolean; revisiones?: Record<string, number>; sesion?: InfoSesion | null; entradaVista?: string | null }) {
  // En la nube, la vista previa necesita su cookie antes de nada: un marco oculto canjea el testigo (lib/vistas.ts).
  const [vistaLista, setVistaLista] = useState(!p.entradaVista);
  // El marco se pinta ya montado: si cargase antes de hidratar, React no vería su «load».
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  return (
    <VistaListaContexto.Provider value={vistaLista}>
      <ProveedorEditor appId={p.appId} app={p.app} esquema={p.esquema} runtimeUrl={p.runtimeUrl} propuesta={p.propuesta ?? null} proteger={!!p.proteger} {...(p.revisiones ? { revisiones: p.revisiones } : {})}>
        <Marco origen={p.origen} avisos={p.avisos} sesion={p.sesion ?? null} />
      </ProveedorEditor>
      {p.entradaVista && montado && <iframe hidden aria-hidden="true" tabIndex={-1} title="Preparar la vista previa" src={p.entradaVista} onLoad={() => setVistaLista(true)} />}
    </VistaListaContexto.Provider>
  );
}

/** ¿Tiene ya la vista previa su cookie? (siempre, fuera de la nube). */
const VistaListaContexto = createContext(true);

function Marco(p: { origen: string; avisos: string[]; sesion: InfoSesion | null }) {
  const { centro, setCentro, dividir, setDividir, pagina, foco, seleccion } = useEditor();
  const nManejadores = Object.keys(pagina?.manejadores ?? {}).length;
  const [verAvisos, setVerAvisos] = useState(true);
  const enFoco = foco && centro === "diseno";
  const [inspector, setInspector] = useRecordado<"abierto" | "plegado">("vframe:inspector", "abierto");
  return (
    <div className={`editor ${enFoco ? "modo-foco" : ""} ${enFoco && inspector === "plegado" ? "inspector-plegado" : ""} ${seleccion.tipo === "nodo" ? "con-nodo" : ""}`}>
      <Barra origen={p.origen} sesion={p.sesion ?? null} />
      <FranjaPropuesta />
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
          {esVistaDePagina(centro) ? (
            <div className="pestanas pestanas-centro" role="tablist" aria-label="Vistas de la página">
              <button type="button" role="tab" aria-selected={centro === "vista"} className={centro === "vista" ? "activa" : ""} onClick={() => setCentro("vista")}>
                <Eye size={14} /> Vista previa
              </button>
              <button type="button" role="tab" aria-selected={centro === "diseno"} className={centro === "diseno" ? "activa" : ""} onClick={() => setCentro("diseno")}>
                <PenTool size={14} /> Diseño
              </button>
              <button type="button" role="tab" aria-selected={centro === "eventos"} className={centro === "eventos" ? "activa" : ""} onClick={() => setCentro("eventos")}>
                <Zap size={14} /> Eventos {nManejadores > 0 && <span className="contador">{nManejadores}</span>}
              </button>
              {pagina && <span className="centro-ruta">{pagina.ruta}</span>}
              {centro === "eventos" && (
                <button type="button" className={`pestana-accion ${dividir ? "activa" : ""}`} aria-pressed={dividir} title="Ver el código y la vista previa a la vez (para probar)" onClick={() => setDividir(!dividir)}>
                  <Columns2 size={14} /> Dividir
                </button>
              )}
            </div>
          ) : (
            <div className="centro-cabecera">
              <h2>{nombreVista(centro)}</h2>
              {pagina && (
                <button type="button" className="boton-secundario boton-pequeno" onClick={() => setCentro("vista")} title="Volver a la página abierta">
                  <ArrowLeft size={13} /> {pagina.titulo ?? pagina.id}
                </button>
              )}
            </div>
          )}
          {centro === "vista" && <VistaPrevia />}
          {centro === "diseno" && <Lienzo />}
          {centro === "mapa" && <MapaApp alAbrirVistaPrevia={() => setCentro("vista")} />}
          {centro === "datos" && <DatosPagina />}
          {centro === "plan" && <VistaPlan />}
          {centro === "propios" && <VistaPropios />}
          {centro === "menu" && <VistaMenu />}
          {centro === "listas" && <VistaListas />}
          {centro === "informes" && <VistaInformes />}
          {centro === "documentacion" && <VistaDocumentacion />}
          {centro === "correos" && <VistaCorreos />}
          {centro === "contextos" && <VistaContextos />}
          {centro === "logica" && <VistaLogica />}
          {centro === "roles" && <VistaRoles />}
          {centro === "diario" && <VistaDiario />}
          {centro === "propuestas" && <VistaPropuestas />}
          {centro === "velneo" && <PrepararVelneo />}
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
      <Buscador />
    </div>
  );
}

// ---------------------------------------------------------------- barra superior

function Barra(p: { origen: string; sesion?: InfoSesion | null }) {
  const e = useEditor();
  const [guardando, iniciar] = useTransition();
  const ultimo = e.historial.pasado.at(-1)?.etiqueta;
  const siguiente = e.historial.futuro[0]?.etiqueta;
  const [pedirPropuesta, setPedirPropuesta] = useState(false);
  const [conflicto, setConflicto] = useState<Conflicto | null>(null);
  const soloLectura = p.sesion?.permiso === "lectura";
  const guardar = () =>
    iniciar(async () => {
      if (soloLectura) return e.avisar({ tipo: "error", texto: "Tu permiso en este espacio es de solo lectura: no se guarda" });
      const app = e.app.app as unknown as Record<string, unknown>;
      const paginas = e.app.paginas as unknown as Record<string, unknown>[];
      const info = { etiquetas: e.etiquetas, ...(notaSaludActual !== null ? { salud: notaSaludActual } : {}) };
      // En una propuesta se guarda en ella; la app principal no se toca hasta fusionarla.
      const r = e.propuesta ? await accionGuardarPropuesta(e.appId, e.propuesta.id, app, paginas, info) : await guardarDefinicion(e.appId, app, paginas, info, e.revisiones);
      if (r.ok) {
        e.marcarGuardado("revisiones" in r ? (r.revisiones as Record<string, number> | undefined) : undefined);
        window.dispatchEvent(new Event(EVENTO_GUARDADO));
      } else if ("protegida" in r && r.protegida) setPedirPropuesta(true);
      else if ("conflicto" in r && r.conflicto) setConflicto(r.conflicto as Conflicto);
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
          <SimboloVelella tam={22} fondo="oscuro" /> VELELLA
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
        <BotonBuscar />
        <Salud />
        <BotonPublicar />
        {soloLectura ? (
          <span className="chip barra-solo-lectura" title="Puedes mirar y probar cambios, pero no guardarlos">
            Solo lectura
          </span>
        ) : (
          <button type="button" className="boton" onClick={guardar} disabled={guardando || e.cambios === 0} title={e.propuesta ? `Guardar en la propuesta «${e.propuesta.titulo}» (Ctrl+S)` : "Guardar (Ctrl+S)"}>
            {guardando ? <Loader2 size={15} className="gira" /> : <Save size={15} />} Guardar
            {e.cambios > 0 && <span className="punto-cambios" />}
          </button>
        )}
        <MenuCuenta sesion={p.sesion ?? null} oscuro />
      </div>
      {pedirPropuesta && <DialogoNuevaPropuesta conCambios alCerrar={() => setPedirPropuesta(false)} />}
      {conflicto && <DialogoConflicto conflicto={conflicto} alCerrar={() => setConflicto(null)} />}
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
  const vistaLista = useContext(VistaListaContexto);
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
      {!vistaLista ? <div className="vista-previa vacia">Preparando la vista previa…</div> : url ? <iframe key={`${url}|${guardados}|${recargas}`} className="vista-marco" src={url} title={`Vista previa de ${pagina.id}`} /> : <div className="vista-previa vacia">{error}</div>}
    </section>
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
      } else if (mod && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === "i") {
        // Ctrl+I: pedir a la IA sobre lo que tienes delante (IA-EN-CONTEXTO).
        ev.preventDefault();
        window.dispatchEvent(new CustomEvent(EVENTO_FOCO_IA, { detail: { atendido: false } }));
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
