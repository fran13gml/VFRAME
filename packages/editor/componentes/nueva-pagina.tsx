"use client";
/**
 * Ventana «Nueva página»: título, punto de partida (en blanco, lista, ficha, lista + ficha), tabla, carpeta,
 * quién la ve e identificador y ruta (se rellenan solos; se pueden cambiar). Lo que crea es definición normal.
 */
import { deducirContexto, todasLasCarpetas, type Contexto, type Operacion } from "@velneo-builder/modelo";
import { Check, ChevronDown, ChevronRight, Database, FileText, FormInput, PanelsLeftRight, Rows3, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { plantilla, propuestaPagina, rutasChocan, type TipoPlantilla } from "@/lib/plantillas";
import { Selector, SelectorRoles } from "./controles";
import { useEditor } from "./estado";

const TIPOS: { tipo: TipoPlantilla; titulo: string; detalle: string; icono: typeof FileText }[] = [
  { tipo: "blanco", titulo: "En blanco", detalle: "Una sección vacía para empezar desde cero (inicio, avisos…)", icono: FileText },
  { tipo: "lista", titulo: "Lista de una tabla", detalle: "Rejilla con las columnas principales", icono: Rows3 },
  { tipo: "ficha", titulo: "Ficha de una tabla", detalle: "Alta, edición y baja de un registro", icono: FormInput },
  { tipo: "listaFicha", titulo: "Lista + ficha", detalle: "Las dos páginas, ya enlazadas: nuevo, editar, volver", icono: PanelsLeftRight },
];

const ID_VALIDO = /^[a-z][a-zA-Z0-9_]*$/;
const RUTA_VALIDA = /^\/[a-z0-9\-/:_]*(\?)?$/;

export function NuevaPagina(p: { carpeta: string; alCerrar: () => void }) {
  const { app, esquema, hacer } = useEditor();
  const [tipo, setTipo] = useState<TipoPlantilla>("blanco");
  const [tablaId, setTablaId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [titulo, setTitulo] = useState("");
  const [carpeta, setCarpeta] = useState(p.carpeta);
  const [roles, setRoles] = useState<string[]>([]);
  const [esInicio, setEsInicio] = useState(false);
  const [avanzado, setAvanzado] = useState(false);
  // Identificador y ruta: propuestos a partir del título hasta que la persona los toca.
  const [idManual, setIdManual] = useState<string | null>(null);
  const [rutaManual, setRutaManual] = useState<string | null>(null);
  // Contexto (CONTEXTOS-DATOS.md): «¿todos o solo unos?». Uno que ya existe, o uno nuevo deducido de «¿de qué?».
  const [ctxElegido, setCtxElegido] = useState("");
  const [deQue, setDeQue] = useState("");

  const ids = app.paginas.map((x) => x.id);
  const tabla = esquema?.tablas.find((t) => t.id === tablaId) ?? null;
  const conTabla = tipo !== "blanco";
  const propuesta = propuestaPagina(titulo || "pagina", ids, tipo);
  const id = idManual ?? propuesta.id;
  const ruta = rutaManual ?? propuesta.ruta;

  const tablas = useMemo(() => {
    const f = filtro.toLowerCase();
    return (esquema?.tablas ?? []).filter((t) => !f || `${t.id} ${t.nombre}`.toLowerCase().includes(f));
  }, [esquema, filtro]);

  const contextosTabla = Object.entries(app.app.contextos ?? {}).filter(([, c]) => c.tabla === tabla?.id);
  const contexto = useMemo((): { id: string; def: Contexto; nuevo: boolean } | null => {
    if (!tabla) return null;
    if (ctxElegido && ctxElegido !== "_nuevo") {
      const c = app.app.contextos?.[ctxElegido];
      return c ? { id: ctxElegido, def: c, nuevo: false } : null;
    }
    if (ctxElegido !== "_nuevo" || !deQue.trim()) return null;
    const d = deducirContexto(tabla, deQue, esquema, { app: app.app });
    if (!d) return null;
    let cid = d.id;
    for (let i = 2; app.app.contextos?.[cid]; i++) cid = `${d.id}_${i}`;
    return { id: cid, def: d.contexto, nuevo: true };
  }, [tabla, ctxElegido, deQue, esquema, app.app]);

  const hecho = useMemo(() => {
    if (!titulo.trim() || !ID_VALIDO.test(id) || (conTabla && !tabla)) return { paginas: [], listas: {} };
    return plantilla(
      { tipo, titulo: titulo.trim(), id, ruta, ...(carpeta ? { carpeta } : {}), ...(roles.length ? { roles } : {}), ...(tabla ? { tabla } : {}), esquema, ...(contexto ? { contexto: { id: contexto.id, def: contexto.def } } : {}), logica: app.app.logica ?? [] },
      ids,
      Object.keys(app.app.listas ?? {}),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, titulo, id, ruta, carpeta, roles, tabla, esquema, ids.join("|"), app.app.listas, contexto, app.app.logica]);
  const paginas = hecho.paginas;

  // Problemas antes de crear: se explican en la propia ventana.
  const problemas: string[] = [];
  if (!titulo.trim()) problemas.push("Escribe el título");
  if (conTabla && !tabla) problemas.push("Elige la tabla");
  if (!ID_VALIDO.test(id)) problemas.push("Identificador: empieza por minúscula; solo letras, números y _");
  else if (ids.includes(id)) problemas.push(`Ya hay una página con el identificador ${id}`);
  if (!RUTA_VALIDA.test(ruta)) problemas.push("Ruta: empieza por / (p. ej. /clientes o /cliente/:clave?)");
  for (const nueva of paginas) {
    const choca = app.paginas.find((x) => rutasChocan(x.ruta, nueva.ruta));
    if (choca) problemas.push(`La ruta ${nueva.ruta} coincide con la de «${choca.titulo ?? choca.id}» (${choca.ruta})`);
  }

  const crear = () => {
    if (problemas.length || !paginas.length) return;
    const ops: Operacion[] = [];
    if (carpeta && !(app.app.carpetas ?? []).includes(carpeta)) {
      ops.push({ op: "cambiarApp", ruta: ["carpetas"], valor: [...new Set([...todasLasCarpetas(app), carpeta])].sort() });
    }
    if (contexto?.nuevo) ops.push({ op: "cambiarApp", ruta: ["contextos"], valor: { ...(app.app.contextos ?? {}), [contexto.id]: contexto.def } });
    // La lista reutilizable de la página (columnas y carga inicial con sentido común), antes que la página que la usa.
    if (Object.keys(hecho.listas).length) ops.push({ op: "cambiarApp", ruta: ["listas"], valor: { ...(app.app.listas ?? {}), ...hecho.listas } });
    for (const pg of paginas) ops.push({ op: "crearPagina", pagina: pg });
    if (esInicio) ops.push({ op: "cambiarApp", ruta: ["inicio"], valor: paginas[0]!.id });
    hacer(ops, paginas.length > 1 ? `Nuevas páginas ${paginas.map((x) => x.id).join(" y ")}` : `Nueva página ${paginas[0]!.id}`, { tipo: "pagina", pagina: paginas[0]!.id });
    p.alCerrar();
  };

  const carpetas = todasLasCarpetas(app);

  return createPortal(
    <div className="ventana-fondo" onMouseDown={(e) => e.target === e.currentTarget && p.alCerrar()}>
      <div
        className="ventana ventana-nueva-pagina"
        role="dialog"
        aria-modal="true"
        aria-label="Nueva página"
        onKeyDown={(e) => {
          if (e.key === "Escape") p.alCerrar();
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) crear();
        }}
      >
        <header className="ventana-cabecera">
          <div>
            <div className="ventana-titulo">Nueva página</div>
            <div className="ventana-sub">Todo lo que se crea aquí se puede cambiar después en el editor.</div>
          </div>
          <button type="button" className="boton-icono" title="Cerrar (Esc)" onClick={p.alCerrar}>
            <X size={16} />
          </button>
        </header>

        <div className="ventana-principal nueva-pagina">
          <div className="paso-titulo">1. Punto de partida</div>
          <div className="tarjetas-tipo" role="radiogroup">
            {TIPOS.map((t) => (
              <button key={t.tipo} type="button" role="radio" aria-checked={tipo === t.tipo} className={`tarjeta-tipo ${tipo === t.tipo ? "activa" : ""}`} onClick={() => setTipo(t.tipo)}>
                <t.icono size={18} className="icono" />
                <strong>{t.titulo}</strong>
                <span>{t.detalle}</span>
              </button>
            ))}
          </div>

          {conTabla && (
            <>
              <div className="paso-titulo">2. Tabla de Velneo</div>
              {esquema ? (
                <div className="elegir-tabla">
                  <label className="buscador">
                    <Search size={13} />
                    <input autoFocus placeholder={`Buscar entre ${esquema.tablas.length} tablas…`} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
                  </label>
                  <div className="lista-tablas" role="listbox">
                    {tablas.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="option"
                        aria-selected={tablaId === t.id}
                        className={`dato ${tablaId === t.id ? "usado" : ""}`}
                        onClick={() => {
                          setTablaId(t.id);
                          if (!titulo.trim()) setTitulo(t.nombre);
                        }}
                      >
                        <span className="dato-marca">{tablaId === t.id ? <Check size={12} /> : <Database size={12} />}</span>
                        <code>{t.id}</code>
                        <span className="dato-nombre">{t.nombre}</span>
                        <span className="dato-tipo">{t.campos.length} campos</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="prop-problema prop-problema-error">No hay esquema de Velneo: falta esquema.lock.json en la carpeta de la app.</div>
              )}
              {tabla && (
                <div className="nueva-contexto">
                  <label className="campo-form">
                    <span>¿Todos los registros o solo unos?</span>
                    <select className="entrada" aria-label="Contexto de la página" value={ctxElegido} onChange={(e) => setCtxElegido(e.target.value)}>
                      <option value="">Todos los de {tabla.nombre || tabla.id}</option>
                      {contextosTabla.map(([cid, c]) => (
                        <option key={cid} value={cid}>
                          {c.nombre}
                        </option>
                      ))}
                      <option value="_nuevo">Solo unos (nuevo contexto)…</option>
                    </select>
                  </label>
                  {ctxElegido === "_nuevo" && (
                    <label className="campo-form">
                      <span>¿De qué?</span>
                      <input
                        className="entrada"
                        aria-label="De qué son los registros"
                        placeholder="p. ej. de EPIS"
                        value={deQue}
                        onChange={(e) => {
                          setDeQue(e.target.value);
                          const d = e.target.value.trim() ? deducirContexto(tabla, e.target.value, esquema, { app: app.app }) : null;
                          if (d && (!titulo.trim() || titulo === tabla.nombre || titulo.startsWith(`${tabla.nombre} de`))) setTitulo(d.contexto.nombre);
                        }}
                      />
                    </label>
                  )}
                  {contexto?.nuevo && (
                    <p className="prop-ayuda" aria-label="Contexto propuesto">
                      «{contexto.def.nombre}»: {contexto.def.revisar.some((r) => r.tipo === "campoNuevo") ? `${tabla.id} no tiene con qué distinguirlos; se propone crear ${contexto.def.filtros[0]?.campo} en Velneo (pestaña Contextos).` : contexto.def.revisar.length ? `falta elegir el valor de ${contexto.def.revisar[0]!.campo} (pestaña Contextos).` : `filtra por ${contexto.def.filtros.map((f) => f.campo).join(", ") || contexto.def.carga?.busqueda}.`}{" "}
                      Importan {contexto.def.campos.importan.slice(0, 6).join(", ")}
                      {contexto.def.campos.sobran.length ? `; sobran ${contexto.def.campos.sobran.slice(0, 5).join(", ")}` : ""}.
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          <div className="paso-titulo">{conTabla ? "3" : "2"}. Datos de la página</div>
          <div className="rejilla-campos">
            <label className="campo-form">
              <span>Título</span>
              <input className="entrada" autoFocus={!conTabla} value={titulo} placeholder={tipo === "blanco" ? "Inicio" : "Clientes"} onChange={(e) => setTitulo(e.target.value)} />
            </label>
            <label className="campo-form">
              <span>Carpeta</span>
              <Selector opciones={carpetas.map((c) => ({ valor: c, etiqueta: c.replace(/\//g, " › ") }))} valor={carpeta || undefined} vacio="(sin carpeta)" alCambiar={(v) => setCarpeta(v ?? "")} />
            </label>
            <div className="campo-form campo-form-ancho">
              <span>Quién la ve</span>
              <SelectorRoles valor={roles} alCambiar={setRoles} />
            </div>
            <label className="campo-form campo-form-ancho casilla">
              <input type="checkbox" checked={esInicio} onChange={(e) => setEsInicio(e.target.checked)} /> Es la página de inicio de la app (la primera que se ve al entrar)
            </label>
          </div>

          <button type="button" className="boton-plegar" onClick={() => setAvanzado(!avanzado)}>
            {avanzado ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Identificador y ruta
            {!avanzado && (
              <span className="prop-ayuda">
                {" "}
                · <code>{id}</code> · <code>{ruta}</code>
              </span>
            )}
          </button>
          {avanzado && (
            <div className="rejilla-campos">
              <label className="campo-form">
                <span>Identificador</span>
                <input className="entrada entrada-mono" value={id} onChange={(e) => setIdManual(e.target.value)} />
                <small>Como el identificador de un objeto en vDevelop. Lo usan las acciones «navegar».</small>
              </label>
              <label className="campo-form">
                <span>Ruta (dirección en el navegador)</span>
                <input className="entrada entrada-mono" value={ruta} onChange={(e) => setRutaManual(e.target.value)} />
                <small>
                  <code>:clave</code> es un parámetro; con <code>?</code> al final es opcional.
                </small>
              </label>
            </div>
          )}

          {paginas.length > 0 && (
            <div className="resumen-creacion">
              <div className="paso-titulo">Se creará</div>
              {paginas.map((x) => (
                <div key={x.id} className="resumen-pagina">
                  <FileText size={14} />
                  <strong>{x.titulo}</strong>
                  <code>{x.ruta}</code>
                  <span className="prop-ayuda">{describir(x)}</span>
                </div>
              ))}
              {carpeta && <div className="prop-ayuda">En la carpeta {carpeta.replace(/\//g, " › ")}.</div>}
            </div>
          )}
        </div>

        <footer className="ventana-pie">
          <span className="prop-ayuda pie-problemas">{problemas[0] ?? ""}</span>
          <button type="button" className="boton-secundario" onClick={p.alCerrar}>
            Cancelar
          </button>
          <button type="button" className="boton" disabled={problemas.length > 0} onClick={crear}>
            <Check size={15} /> Crear {paginas.length > 1 ? `${paginas.length} páginas` : "página"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function describir(p: ReturnType<typeof plantilla>["paginas"][number]): string {
  const tipos = new Set<string>();
  const ver = (n: { tipo: string; hijos?: unknown[] }) => {
    tipos.add(n.tipo);
    (n.hijos as typeof n[] | undefined)?.forEach(ver);
  };
  ver(p.raiz);
  if (tipos.has("formulario")) {
    const campos = JSON.stringify(p.raiz).match(/"tipo":"campo"/g)?.length ?? 0;
    return `ficha con ${campos} campos`;
  }
  if (tipos.has("rejilla")) return "rejilla con sus columnas";
  return "en blanco";
}
