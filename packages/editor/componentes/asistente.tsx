"use client";
/**
 * Asistente de formularios (ASISTENTE-FORMULARIOS.md §2): de una tabla a una ficha, grupos, pestañas, acordeón o
 * formulario por pasos, en cinco pasos con vista previa a la derecha:
 *   1. qué y dónde (tabla, uso, destino) · 2. campos (y su control) · 3. organización (tablero: se arrastran los
 *   campos entre grupos o pasos) · 4. distribución (columnas, etiquetas, ancho de cada campo) · 5. botones.
 * Se genera una vez (definición normal) y se retoca a mano en el editor; se deshace con Ctrl+Z.
 */
import {
  ANCHOS_ASISTENTE,
  COMPONENTES_CAMPO,
  type Nodo,
  columnasQueOcupa,
  idLibre,
  NOMBRES_ANCHO,
  NOMBRES_CONTROL,
  proponerCampos,
  lineasPropuestas,
  proponerReparto,
  type AnchoAsistente,
  type BloquePlan,
  type CampoPropuesto,
  type ControlAsistente,
  type CriterioReparto,
  type FormaAsistente,
  type PlanAsistente,
  type UsoAsistente,
} from "@velneo-builder/modelo";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Database, Footprints, FormInput, Group, GripVertical, ListCollapse, PanelsTopLeft, Plus, RotateCcw, Search, Trash2, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { operacionesAsistente, type DestinoAsistente } from "@/lib/asistente";
import { navegacionPropuesta, type Operacion } from "@velneo-builder/modelo";
import { useEditor } from "./estado";

export type OrigenAsistente = { tipo: "formularios" } | { tipo: "paginas"; carpeta: string } | { tipo: "ficha"; pagina: string; nodo: string; tabla: string };

const PASOS = ["Qué y dónde", "Campos", "Organización", "Distribución", "Botones"] as const;
const FORMAS: { forma: FormaAsistente; titulo: string; detalle: string; icono: typeof Group; bloque: string }[] = [
  { forma: "ficha", titulo: "Ficha", detalle: "Todos los campos juntos", icono: FormInput, bloque: "bloque" },
  { forma: "grupos", titulo: "Grupos", detalle: "Cajas con título, una debajo de otra", icono: Group, bloque: "grupo" },
  { forma: "pestanas", titulo: "Pestañas", detalle: "Una pestaña por grupo de campos", icono: PanelsTopLeft, bloque: "pestaña" },
  { forma: "acordeon", titulo: "Acordeón", detalle: "Secciones plegables", icono: ListCollapse, bloque: "sección" },
  { forma: "pasos", titulo: "Por pasos", detalle: "Asistente para el usuario: Siguiente… Finalizar", icono: Footprints, bloque: "paso" },
];
const USOS: { uso: UsoAsistente; titulo: string; detalle: string }[] = [
  { uso: "edicion", titulo: "Alta y edición", detalle: "Lo normal: abre un registro o crea uno" },
  { uso: "alta", titulo: "Solo alta", detalle: "Siempre un registro nuevo" },
  { uso: "consulta", titulo: "Solo consulta", detalle: "Sin Guardar: los datos para leer" },
];
const TIPO_ARRASTRE = "application/x-vframe-campo";

/** Quita de los bloques los campos que ya no están y pone los nuevos en el primero. */
function sincronizar(bloques: BloquePlan[], campos: string[]): BloquePlan[] {
  const hay = new Set(campos);
  const b = bloques.map((x) => ({ ...x, campos: x.campos.filter((c) => hay.has(c)) }));
  const puestos = new Set(b.flatMap((x) => x.campos));
  const faltan = campos.filter((c) => !puestos.has(c));
  if (!b.length) return [{ id: "datos", titulo: "Datos", campos, columnas: 2 }];
  if (faltan.length) b[0] = { ...b[0]!, campos: [...b[0]!.campos, ...faltan] };
  return b;
}

export function Asistente(p: { origen: OrigenAsistente; alCerrar: () => void }) {
  const { app, esquema, hacer } = useEditor();
  const enFicha = p.origen.tipo === "ficha";
  const [paso, setPaso] = useState(0);
  const [tablaId, setTablaId] = useState<string | null>(enFicha ? (p.origen as { tabla: string }).tabla : null);
  const [filtroTabla, setFiltroTabla] = useState("");
  const [uso, setUso] = useState<UsoAsistente>("edicion");
  const [destino, setDestino] = useState<DestinoAsistente["tipo"]>(enFicha ? "ficha" : p.origen.tipo === "paginas" ? "pagina" : "formulario");
  const [titulo, setTitulo] = useState("");
  const [campos, setCampos] = useState<CampoPropuesto[]>([]);
  const [filtro, setFiltro] = useState("");
  const [forma, setForma] = useState<FormaAsistente>("ficha");
  const [criterio, setCriterio] = useState<CriterioReparto>("tipo");
  const [bloques, setBloques] = useState<BloquePlan[]>([]);
  const [resumen, setResumen] = useState(true);
  const [opPasos, setOpPasos] = useState<PlanAsistente["pasos"]>({ indicador: "numeros", validarAlAvanzar: true, permitirSaltar: true, textoFinalizar: "Finalizar" });
  const [botones, setBotones] = useState({ textoGuardar: "Guardar", permitirEliminar: true, volver: true });
  /** Navegación de la página nueva (ENTRADA-Y-NAVEGACION §7): las mismas operaciones que usarán conceptos e IA. */
  const [nav, setNav] = useState({ accion: true, buscador: true });
  /** Plurales elegidos como líneas (pedido → líneas), si el inspector los conoce. */
  const [lineas, setLineas] = useState<string[]>([]);

  const tabla = esquema?.tablas.find((t) => t.id === tablaId) ?? null;
  const tablas = useMemo(() => {
    const f = filtroTabla.toLowerCase();
    return (esquema?.tablas ?? []).filter((t) => !f || `${t.id} ${t.nombre}`.toLowerCase().includes(f));
  }, [esquema, filtroTabla]);

  // Desde una ficha: los campos que ya tiene no se proponen (se pueden marcar igual).
  const yaEnFicha = useMemo(() => {
    const s = new Set<string>();
    if (p.origen.tipo !== "ficha") return s;
    const o = p.origen;
    const buscar = (n: Nodo): Nodo | null => (n.id === o.nodo ? n : (n.hijos ?? []).map(buscar).find((x) => x) ?? null);
    const ver = (n: Nodo) => {
      const c = n.props?.campo;
      if (typeof c === "string" && (COMPONENTES_CAMPO.has(n.tipo) || n.tipo === "imagen")) s.add(c);
      const v = n.props?.valor;
      if (n.tipo === "etiquetaValor" && typeof v === "string" && /^#[A-Z0-9_]+$/.test(v)) s.add(v.slice(1));
      (n.hijos ?? []).forEach(ver);
    };
    const pg = app.paginas.find((x) => x.id === o.pagina);
    const f = pg ? buscar(pg.raiz) : null;
    if (f) ver(f);
    return s;
  }, [p.origen, app.paginas]);
  const propuestos = (t: NonNullable<typeof tabla>) => proponerCampos(t, esquema, uso).map((c) => (yaEnFicha.has(c.campo) ? { ...c, incluido: false, motivo: "Ya está en la ficha" } : c));
  // Campos propuestos al elegir la tabla o cambiar el uso.
  useEffect(() => {
    if (tabla) setCampos(propuestos(tabla));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabla, esquema, uso]);
  const incluidos = campos.filter((c) => c.incluido);
  const claves = incluidos.map((c) => c.campo).join("|");
  const planCampos = useMemo(() => incluidos.map(({ campo, control, etiqueta, obligatorio, ayuda, ancho }) => ({ campo, control, ancho, ...(etiqueta ? { etiqueta } : {}), ...(obligatorio ? { obligatorio } : {}), ...(ayuda ? { ayuda } : {}) })), [campos]); // eslint-disable-line react-hooks/exhaustive-deps

  const rehacer = (f = forma, c = criterio) => tabla && setBloques(proponerReparto(planCampos, tabla, c, f));
  // Primera propuesta, y los bloques siguen a los campos elegidos.
  useEffect(() => {
    if (!tabla) return;
    setBloques((b) => (b.length ? sincronizar(b, claves ? claves.split("|") : []) : proponerReparto(planCampos, tabla, criterio, forma)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claves, tabla]);

  const plan: PlanAsistente | null = tabla ? { tabla: tabla.id, uso, campos: planCampos, forma, bloques, resumen, pasos: opPasos, lineas } : null;
  const plurales = useMemo(() => (tabla ? lineasPropuestas(tabla, esquema) : []), [tabla, esquema]);
  const nombreBloque = FORMAS.find((f) => f.forma === forma)!.bloque;

  const creado = useMemo(() => {
    if (!plan || !incluidos.length) return null;
    try {
      const d: DestinoAsistente = destino === "ficha" && p.origen.tipo === "ficha" ? { tipo: "ficha", pagina: p.origen.pagina, nodo: p.origen.nodo } : destino === "pagina" ? { tipo: "pagina", titulo: titulo || tabla!.nombre, ...(p.origen.tipo === "paginas" && p.origen.carpeta ? { carpeta: p.origen.carpeta } : {}) } : { tipo: "formulario", titulo: titulo || tabla!.nombre };
      return operacionesAsistente(app.paginas, esquema, plan, d, botones);
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) } as const;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan && JSON.stringify(plan), destino, titulo, botones, app.paginas]);

  const problemas: string[] = [];
  if (!tabla) problemas.push("Elige la tabla");
  else if (!incluidos.length) problemas.push("Marca al menos un campo");
  if (creado && "error" in creado) problemas.push(creado.error);
  const opsNavegacion = (): Operacion[] => {
    if (destino !== "pagina" || !creado || "error" in creado || !creado.pagina || !tabla) return [];
    const textos = incluidos.map((c) => c.campo).filter((c) => tabla.campos.find((x) => x.id === c)?.tipo === "texto");
    return navegacionPropuesta(app.app, {
      pagina: creado.pagina,
      tabla: tabla.id,
      singular: (creado.pagina.titulo ?? tabla.nombre).toLowerCase(),
      plural: tabla.nombre,
      ...(nav.accion && uso !== "consulta" ? { alta: {} } : {}),
      ...(nav.buscador && uso !== "alta" && textos.length ? { buscador: { campo: textos[0]!, columnas: incluidos.map((c) => c.campo).slice(0, 3), parametro: "clave" } } : {}),
    });
  };
  const crear = () => {
    if (problemas.length || !creado || "error" in creado) return;
    hacer([...creado.ops, ...opsNavegacion()], creado.etiqueta, creado.seleccionar);
    p.alCerrar();
  };

  const cambiarCampo = (id: string, cambio: Partial<CampoPropuesto>) => setCampos((l) => l.map((c) => (c.campo === id ? { ...c, ...cambio } : c)));
  const cambiarBloque = (id: string, cambio: Partial<BloquePlan>) => setBloques((l) => l.map((b) => (b.id === id ? { ...b, ...cambio } : b)));
  const moverCampo = (campo: string, destinoBloque: string, posicion?: number) =>
    setBloques((l) => {
      const sin = l.map((b) => ({ ...b, campos: b.campos.filter((c) => c !== campo) }));
      return sin.map((b) => {
        if (b.id !== destinoBloque) return b;
        const c = [...b.campos];
        c.splice(posicion ?? c.length, 0, campo);
        return { ...b, campos: c };
      });
    });
  const anadirBloque = () => {
    const id = idLibre(nombreBloque === "paso" ? "paso" : "grupo", bloques.map((b) => b.id));
    const n = bloques.length + 1;
    setBloques((l) => [...l, { id, titulo: nombreBloque === "paso" ? `Paso ${n}` : `Grupo ${n}`, campos: [], columnas: 2 }]);
  };
  const quitarBloque = (id: string) =>
    setBloques((l) => {
      const q = l.find((b) => b.id === id)!;
      const resto = l.filter((b) => b.id !== id);
      if (resto.length) resto[0] = { ...resto[0]!, campos: [...resto[0]!.campos, ...q.campos] };
      return resto;
    });

  const puedeIr = (i: number) => i === 0 || !!tabla;
  const nombreCampo = (id: string) => {
    const c = campos.find((x) => x.campo === id);
    return c?.etiqueta || c?.nombre || id;
  };

  return createPortal(
    <div className="ventana-fondo" onMouseDown={(e) => e.target === e.currentTarget && p.alCerrar()}>
      <div className="ventana ventana-asistente" role="dialog" aria-modal="true" aria-label="Asistente de formularios" onKeyDown={(e) => e.key === "Escape" && p.alCerrar()}>
        <header className="ventana-cabecera">
          <div>
            <div className="ventana-titulo">
              <WandSparkles size={16} className="icono-acento" /> Asistente de formularios
            </div>
            <div className="ventana-sub">Genera una ficha a partir de una tabla. Lo que crea es definición normal: después se cambia todo en el editor.</div>
          </div>
          <button type="button" className="boton-icono" title="Cerrar (Esc)" onClick={p.alCerrar}>
            <X size={16} />
          </button>
        </header>

        <div className="asistente-cuerpo">
          <nav className="asistente-pasos" aria-label="Pasos del asistente">
            <ol>
              {PASOS.map((t, i) => (
                <li key={t}>
                  <button type="button" className={i === paso ? "activo" : i < paso ? "hecho" : ""} aria-current={i === paso ? "step" : undefined} disabled={!puedeIr(i)} onClick={() => setPaso(i)}>
                    <span className="asistente-num">{i < paso ? <Check size={12} /> : i + 1}</span>
                    {t}
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <div className="asistente-principal">
            {paso === 0 && (
              <>
                <div className="paso-titulo">Tabla de Velneo</div>
                {enFicha ? (
                  <div className="resumen-pagina">
                    <Database size={14} /> <code>{tabla?.id}</code> {tabla?.nombre} <span className="prop-ayuda">(la de la ficha)</span>
                  </div>
                ) : esquema ? (
                  <div className="elegir-tabla">
                    <label className="buscador">
                      <Search size={13} />
                      <input autoFocus placeholder={`Buscar entre ${esquema.tablas.length} tablas…`} value={filtroTabla} onChange={(e) => setFiltroTabla(e.target.value)} />
                    </label>
                    <div className="lista-tablas" role="listbox" aria-label="Tablas">
                      {tablas.map((t) => (
                        <button key={t.id} type="button" role="option" aria-selected={tablaId === t.id} className={`dato ${tablaId === t.id ? "usado" : ""}`} onClick={() => { setTablaId(t.id); setBloques([]); setLineas([]); }}>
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
                <div className="paso-titulo">Para qué</div>
                <div className="tarjetas-tipo tarjetas-3" role="radiogroup" aria-label="Para qué">
                  {USOS.map((u) => (
                    <button key={u.uso} type="button" role="radio" aria-checked={uso === u.uso} className={`tarjeta-tipo ${uso === u.uso ? "activa" : ""}`} onClick={() => setUso(u.uso)}>
                      <strong>{u.titulo}</strong>
                      <span>{u.detalle}</span>
                    </button>
                  ))}
                </div>
                {!enFicha && (
                  <>
                    <div className="paso-titulo">Dónde</div>
                    <div className="tarjetas-tipo tarjetas-2" role="radiogroup" aria-label="Dónde">
                      <button type="button" role="radio" aria-checked={destino === "formulario"} className={`tarjeta-tipo ${destino === "formulario" ? "activa" : ""}`} onClick={() => setDestino("formulario")}>
                        <strong>Formulario reutilizable (recomendado)</strong>
                        <span>Se pone en cualquier página: subvista, pestaña, pila, acordeón. Al cambiarlo, cambia en todas.</span>
                      </button>
                      <button type="button" role="radio" aria-checked={destino === "pagina"} className={`tarjeta-tipo ${destino === "pagina" ? "activa" : ""}`} onClick={() => setDestino("pagina")}>
                        <strong>Página nueva</strong>
                        <span>Con su dirección, el registro de la tabla y la ficha.</span>
                      </button>
                    </div>
                    <label className="campo-form">
                      <span>Nombre</span>
                      <input className="entrada" value={titulo} placeholder={tabla?.nombre ?? (destino === "pagina" ? "Ficha de cliente" : "Datos del cliente")} onChange={(e) => setTitulo(e.target.value)} />
                    </label>
                  </>
                )}
              </>
            )}

            {paso === 1 && tabla && (
              <>
                <div className="asistente-barra">
                  <label className="buscador">
                    <Search size={13} />
                    <input placeholder={`Buscar en ${tabla.campos.length} campos…`} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
                  </label>
                  <span className="prop-ayuda">{incluidos.length} marcados</span>
                  <button type="button" className="enlace" onClick={() => setCampos((l) => l.map((c) => ({ ...c, incluido: c.elegible })))}>Todos</button>
                  <button type="button" className="enlace" onClick={() => setCampos((l) => l.map((c) => ({ ...c, incluido: false })))}>Ninguno</button>
                  <button type="button" className="enlace" onClick={() => setCampos(propuestos(tabla))}>
                    <RotateCcw size={12} /> Los propuestos
                  </button>
                </div>
                <table className="asistente-campos">
                  <thead>
                    <tr>
                      <th />
                      <th>Campo</th>
                      <th>Control</th>
                      <th>Etiqueta</th>
                      <th title="Obligatorio">Oblig.</th>
                      <th>Ayuda</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campos
                      .filter((c) => !filtro || `${c.campo} ${c.nombre}`.toLowerCase().includes(filtro.toLowerCase()))
                      .map((c) => (
                        <tr key={c.campo} className={c.incluido ? "" : "fuera"}>
                          <td>
                            <input type="checkbox" checked={c.incluido} disabled={!c.elegible} aria-label={`Incluir ${c.campo}`} onChange={(e) => cambiarCampo(c.campo, { incluido: e.target.checked })} />
                          </td>
                          <td>
                            <code>{c.campo}</code> <span className="dato-nombre">{c.nombre}</span>
                            <div className="dato-tipo">
                              {c.tipo}
                              {!c.incluido && c.motivo ? ` · ${c.motivo}` : ""}
                            </div>
                          </td>
                          <td>
                            <select className="entrada" value={c.control} disabled={c.controles.length < 2} aria-label={`Control de ${c.campo}`} onChange={(e) => cambiarCampo(c.campo, { control: e.target.value as ControlAsistente })}>
                              {c.controles.map((x) => (
                                <option key={x} value={x}>
                                  {NOMBRES_CONTROL[x]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input className="entrada" value={c.etiqueta ?? ""} placeholder={c.nombre} aria-label={`Etiqueta de ${c.campo}`} onChange={(e) => cambiarCampo(c.campo, { etiqueta: e.target.value })} />
                          </td>
                          <td>
                            <input type="checkbox" checked={!!c.obligatorio} disabled={c.control === "dato" || c.control === "imagen" || uso === "consulta"} aria-label={`${c.campo} obligatorio`} onChange={(e) => cambiarCampo(c.campo, { obligatorio: e.target.checked })} />
                          </td>
                          <td>
                            <input className="entrada" value={c.ayuda ?? ""} aria-label={`Ayuda de ${c.campo}`} onChange={(e) => cambiarCampo(c.campo, { ayuda: e.target.value })} />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {esquema?.inspector ? (
                  plurales.length > 0 && (
                    <fieldset className="asis-lineas">
                      <legend>Líneas (plurales de {tabla?.nombre})</legend>
                      {plurales.map((l) => (
                        <label key={l.id} className="chip-check">
                          <input
                            type="checkbox"
                            checked={lineas.includes(l.id)}
                            onChange={(e) => setLineas((x) => (e.target.checked ? [...x, l.id] : x.filter((y) => y !== l.id)))}
                          />
                          {l.nombre} <span className="sutil">({l.tabla} por {l.campoEnlace})</span>
                        </label>
                      ))}
                      <p className="prop-ayuda">Se ponen al final de la ficha, enlazadas con la cabecera, con sus primeras columnas (luego se cambian).</p>
                    </fieldset>
                  )
                ) : (
                  <p className="prop-ayuda">Sin inspector de esquema (FWK_INSPECTOR) no se sabe a qué tabla apunta cada puntero ni qué líneas tiene la tabla: los punteros van como campo normal.</p>
                )}
              </>
            )}

            {paso === 2 && tabla && (
              <>
                <div className="tarjetas-tipo tarjetas-5" role="radiogroup" aria-label="Forma">
                  {FORMAS.map((f) => (
                    <button
                      key={f.forma}
                      type="button"
                      role="radio"
                      aria-checked={forma === f.forma}
                      className={`tarjeta-tipo ${forma === f.forma ? "activa" : ""}`}
                      onClick={() => {
                        setForma(f.forma);
                        // De una ficha a varios bloques (o al revés): nueva propuesta.
                        if ((f.forma === "ficha") !== (forma === "ficha") || bloques.length < 2) rehacer(f.forma);
                      }}
                    >
                      <f.icono size={18} className="icono" />
                      <strong>{f.titulo}</strong>
                      <span>{f.detalle}</span>
                    </button>
                  ))}
                </div>
                {forma !== "ficha" && (
                  <div className="asistente-barra">
                    <label className="campo-form campo-linea">
                      <span>Propuesta</span>
                      <select className="entrada" value={criterio} onChange={(e) => { const c = e.target.value as CriterioReparto; setCriterio(c); rehacer(forma, c); }}>
                        <option value="tipo">Por tipo de dato (datos, importes, fechas, relaciones…)</option>
                        <option value="prefijo">Por prefijo del campo (DIR_*, FAC_*…)</option>
                        <option value="ninguno">Sin propuesta: todo en el primero</option>
                      </select>
                    </label>
                    <button type="button" className="enlace" onClick={() => rehacer()}>
                      <RotateCcw size={12} /> Rehacer propuesta
                    </button>
                    {forma === "pasos" && (
                      <label className="casilla">
                        <input type="checkbox" checked={resumen} onChange={(e) => setResumen(e.target.checked)} /> Último paso «Resumen y confirmar»
                      </label>
                    )}
                  </div>
                )}
                <Tablero bloques={bloques} forma={forma} nombreBloque={nombreBloque} nombreCampo={nombreCampo} cambiarBloque={cambiarBloque} moverCampo={moverCampo} anadir={anadirBloque} quitar={quitarBloque} resumen={forma === "pasos" && resumen} />
              </>
            )}

            {paso === 3 && tabla && (
              <div className="asistente-distribucion">
                {(forma === "ficha" ? [{ ...(bloques[0] ?? { id: "datos", titulo: "Datos", columnas: 2 }), campos: bloques.flatMap((b) => b.campos) } as BloquePlan] : bloques).map((b) => (
                  <section key={b.id} className="asistente-bloque">
                    <div className="asistente-bloque-cabecera">
                      <strong>{forma === "ficha" ? "Ficha" : b.titulo}</strong>
                      <label>
                        Columnas{" "}
                        <select className="entrada" value={b.columnas} onChange={(e) => (forma === "ficha" ? setBloques((l) => l.map((x, i) => (i === 0 ? { ...x, columnas: Number(e.target.value) as BloquePlan["columnas"] } : x))) : cambiarBloque(b.id, { columnas: Number(e.target.value) as BloquePlan["columnas"] }))}>
                          {[1, 2, 3, 4].map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Etiquetas{" "}
                        <select className="entrada" value={b.etiquetas ?? "arriba"} onChange={(e) => { const v = e.target.value as "arriba" | "izquierda"; if (forma === "ficha") setBloques((l) => l.map((x, i) => (i === 0 ? { ...x, etiquetas: v } : x))); else cambiarBloque(b.id, { etiquetas: v }); }}>
                          <option value="arriba">Arriba</option>
                          <option value="izquierda">A la izquierda</option>
                        </select>
                      </label>
                    </div>
                    {b.campos.map((c) => {
                      const cp = campos.find((x) => x.campo === c);
                      if (!cp) return null;
                      return (
                        <div key={c} className="asistente-ancho">
                          <span>{nombreCampo(c)}</span>
                          <div className="segmentos" role="radiogroup" aria-label={`Ancho de ${nombreCampo(c)}`}>
                            {ANCHOS_ASISTENTE.map((a) => (
                              <button key={a} type="button" role="radio" aria-checked={cp.ancho === a} className={cp.ancho === a ? "activo" : ""} disabled={b.columnas === 1} onClick={() => cambiarCampo(c, { ancho: a as AnchoAsistente })}>
                                {NOMBRES_ANCHO[a]}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                ))}
                <p className="prop-ayuda">El ancho se propone por la longitud del campo en Velneo. En el móvil todo va en una columna.</p>
              </div>
            )}

            {paso === 4 && tabla && (
              <>
                {forma === "pasos" ? (
                  <div className="rejilla-campos">
                    <label className="campo-form">
                      <span>Indicador</span>
                      <select className="entrada" value={opPasos.indicador} onChange={(e) => setOpPasos({ ...opPasos, indicador: e.target.value as PlanAsistente["pasos"]["indicador"] })}>
                        <option value="numeros">Números con títulos (arriba)</option>
                        <option value="barra">Barra de progreso</option>
                        <option value="lateral">Lista lateral</option>
                      </select>
                    </label>
                    <label className="campo-form">
                      <span>Texto del último botón</span>
                      <input className="entrada" value={opPasos.textoFinalizar} onChange={(e) => setOpPasos({ ...opPasos, textoFinalizar: e.target.value })} />
                      <small>Guarda el registro (solo al finalizar).</small>
                    </label>
                    <label className="casilla">
                      <input type="checkbox" checked={opPasos.validarAlAvanzar} onChange={(e) => setOpPasos({ ...opPasos, validarAlAvanzar: e.target.checked })} /> Validar los campos de cada paso al avanzar
                    </label>
                    <label className="casilla">
                      <input type="checkbox" checked={opPasos.permitirSaltar} onChange={(e) => setOpPasos({ ...opPasos, permitirSaltar: e.target.checked })} /> Volver a un paso pulsando el indicador
                    </label>
                  </div>
                ) : (
                  uso !== "consulta" && (
                    <div className="rejilla-campos">
                      <label className="campo-form">
                        <span>Texto de Guardar</span>
                        <input className="entrada" value={botones.textoGuardar} disabled={destino === "formulario"} onChange={(e) => setBotones({ ...botones, textoGuardar: e.target.value })} />
                        {destino === "formulario" && <small>El «Guardar» es el de la ficha donde se ponga el formulario.</small>}
                      </label>
                    </div>
                  )
                )}
                {uso === "edicion" && destino !== "formulario" && (
                  <label className="casilla">
                    <input type="checkbox" checked={botones.permitirEliminar} onChange={(e) => setBotones({ ...botones, permitirEliminar: e.target.checked })} /> Botón Eliminar (con confirmación)
                  </label>
                )}
                {destino === "pagina" && (
                  <label className="casilla">
                    <input type="checkbox" checked={botones.volver} onChange={(e) => setBotones({ ...botones, volver: e.target.checked })} /> Botón «Volver» (a la página anterior)
                  </label>
                )}
                {destino === "pagina" && uso !== "consulta" && (
                  <label className="casilla">
                    <input type="checkbox" checked={nav.accion} onChange={(e) => setNav({ ...nav, accion: e.target.checked })} /> Acción rápida «Nuevo …» en el buscador (Ctrl+K)
                  </label>
                )}
                {destino === "pagina" && uso !== "alta" && (
                  <label className="casilla">
                    <input type="checkbox" checked={nav.buscador} onChange={(e) => setNav({ ...nav, buscador: e.target.checked })} /> Buscar registros de {tabla?.nombre ?? "la tabla"} en el buscador universal
                  </label>
                )}
                {creado && !("error" in creado) && (
                  <div className="resumen-creacion">
                    <div className="paso-titulo">Se creará</div>
                    <div className="resumen-pagina">
                      <WandSparkles size={14} />
                      <strong>{destino === "ficha" ? "En la ficha elegida" : creado.pagina?.titulo}</strong>
                      {destino === "pagina" && <code>{creado.pagina?.ruta}</code>}
                      <span className="prop-ayuda">
                        {incluidos.length} campos · {FORMAS.find((f) => f.forma === forma)!.titulo.toLowerCase()}
                        {forma !== "ficha" ? ` (${bloques.filter((b) => b.campos.length).length}${forma === "pasos" && resumen ? " + resumen" : ""})` : ""}
                      </span>
                    </div>
                    {creado.avisos.map((a) => (
                      <div key={a} className="prop-ayuda">
                        ⚠ {a}
                      </div>
                    ))}
                    <div className="prop-ayuda">Se genera una vez: después se retoca a mano. Ctrl+Z lo deshace.</div>
                  </div>
                )}
              </>
            )}
          </div>

          <aside className="asistente-vista" aria-label="Vista previa">
            <div className="paso-titulo">Vista previa</div>
            {plan && incluidos.length ? <VistaPrevia plan={plan} nombreCampo={nombreCampo} campos={campos} /> : <p className="prop-ayuda">Elige la tabla y sus campos para ver cómo queda.</p>}
          </aside>
        </div>

        <footer className="ventana-pie">
          <span className="prop-ayuda pie-problemas">{problemas[0] ?? ""}</span>
          {paso > 0 && (
            <button type="button" className="boton-secundario" onClick={() => setPaso(paso - 1)}>
              Anterior
            </button>
          )}
          {paso < PASOS.length - 1 ? (
            <button type="button" className="boton" disabled={!tabla} onClick={() => setPaso(paso + 1)}>
              Siguiente
            </button>
          ) : (
            <button type="button" className="boton" disabled={problemas.length > 0} onClick={crear}>
              <Check size={15} /> Crear
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** Tablero de reparto: una columna por grupo, pestaña, sección o paso; los campos se arrastran (o se mueven con los botones). */
function Tablero(p: {
  bloques: BloquePlan[];
  forma: FormaAsistente;
  nombreBloque: string;
  resumen: boolean;
  nombreCampo: (id: string) => string;
  cambiarBloque: (id: string, c: Partial<BloquePlan>) => void;
  moverCampo: (campo: string, bloque: string, posicion?: number) => void;
  anadir: () => void;
  quitar: (id: string) => void;
}) {
  const [sobre, setSobre] = useState<string | null>(null);
  const leer = (e: DragEvent) => e.dataTransfer.getData(TIPO_ARRASTRE);
  const ficha = p.forma === "ficha";
  const bloques = ficha ? [{ ...(p.bloques[0] ?? { id: "datos", titulo: "Ficha", columnas: 2 }), titulo: "Ficha", campos: p.bloques.flatMap((b) => b.campos) } as BloquePlan] : p.bloques;
  return (
    <div className="tablero" role="list" aria-label="Reparto de campos">
      {bloques.map((b, bi) => (
        <section
          key={b.id}
          role="listitem"
          className={`tablero-columna ${sobre === b.id ? "soltar-aqui" : ""}`}
          aria-label={b.titulo}
          onDragOver={(e) => {
            if (ficha || !e.dataTransfer.types.includes(TIPO_ARRASTRE)) return;
            e.preventDefault();
            setSobre(b.id);
          }}
          onDragLeave={() => setSobre(null)}
          onDrop={(e) => {
            const c = leer(e);
            setSobre(null);
            if (c) p.moverCampo(c, b.id);
          }}
        >
          <div className="tablero-cabecera">
            {p.forma === "pasos" && <span className="asistente-num">{bi + 1}</span>}
            {ficha ? <strong>Todos los campos</strong> : <input className="entrada tablero-titulo" value={b.titulo} aria-label={`Título de ${p.nombreBloque} ${bi + 1}`} onChange={(e) => p.cambiarBloque(b.id, { titulo: e.target.value })} />}
            <span className="dato-tipo">{b.campos.length}</span>
            {!ficha && bloques.length > 1 && (
              <button type="button" className="boton-icono" title={`Quitar ${p.nombreBloque} (sus campos pasan al primero)`} onClick={() => p.quitar(b.id)}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
          <div className="tablero-tarjetas">
            {b.campos.map((c, i) => (
              <div
                key={c}
                className="tablero-tarjeta"
                draggable={!ficha}
                onDragStart={(e) => {
                  e.dataTransfer.setData(TIPO_ARRASTRE, c);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDrop={(e) => {
                  const x = leer(e);
                  if (!x || x === c) return;
                  e.stopPropagation();
                  setSobre(null);
                  p.moverCampo(x, b.id, b.campos.filter((y) => y !== x).indexOf(c));
                }}
              >
                {!ficha && <GripVertical size={13} className="tablero-asa" aria-hidden />}
                <span className="tablero-nombre">{p.nombreCampo(c)}</span>
                <code>{c}</code>
                <span className="tablero-mover">
                  <button type="button" className="boton-icono" title="Subir" disabled={i === 0} onClick={() => p.moverCampo(c, b.id, i - 1)}>
                    <ArrowUp size={12} />
                  </button>
                  <button type="button" className="boton-icono" title="Bajar" disabled={i === b.campos.length - 1} onClick={() => p.moverCampo(c, b.id, i + 1)}>
                    <ArrowDown size={12} />
                  </button>
                  {!ficha && (
                    <>
                      <button type="button" className="boton-icono" title={`Al ${p.nombreBloque} anterior`} disabled={bi === 0} onClick={() => p.moverCampo(c, bloques[bi - 1]!.id)}>
                        <ArrowLeft size={12} />
                      </button>
                      <button type="button" className="boton-icono" title={`Al ${p.nombreBloque} siguiente`} disabled={bi === bloques.length - 1} onClick={() => p.moverCampo(c, bloques[bi + 1]!.id)}>
                        <ArrowRight size={12} />
                      </button>
                    </>
                  )}
                </span>
              </div>
            ))}
            {!b.campos.length && <div className="tablero-vacio">Arrastra campos aquí</div>}
          </div>
        </section>
      ))}
      {p.resumen && (
        <section className="tablero-columna tablero-resumen" role="listitem">
          <div className="tablero-cabecera">
            <span className="asistente-num">{bloques.length + 1}</span>
            <strong>Resumen y confirmar</strong>
          </div>
          <div className="tablero-vacio">Lo escrito en los pasos anteriores, con «Cambiar» para volver a cada uno.</div>
        </section>
      )}
      {!ficha && (
        <button type="button" className="tablero-anadir" onClick={p.anadir}>
          <Plus size={14} /> Añadir {p.nombreBloque}
        </button>
      )}
    </div>
  );
}

/** Boceto del resultado: la forma, los bloques en su rejilla y cada campo con su ancho y su control. */
function VistaPrevia(p: { plan: PlanAsistente; campos: CampoPropuesto[]; nombreCampo: (id: string) => string }) {
  const [activo, setActivo] = useState(0);
  const { plan } = p;
  const bloques = plan.forma === "ficha" ? [{ ...(plan.bloques[0] ?? { id: "d", titulo: "", columnas: 2 }), campos: plan.bloques.flatMap((b) => b.campos) } as BloquePlan] : plan.bloques.filter((b) => b.campos.length);
  const conResumen = plan.forma === "pasos" && plan.resumen;
  const total = bloques.length + (conResumen ? 1 : 0);
  const i = Math.min(activo, Math.max(0, total - 1));
  const rejilla = (b: BloquePlan) => (
    <div className={`vp-rejilla ${b.etiquetas === "izquierda" ? "vp-izquierda" : ""}`} style={{ gridTemplateColumns: `repeat(${b.columnas}, minmax(0, 1fr))` }}>
      {b.campos.map((c) => {
        const cp = p.campos.find((x) => x.campo === c);
        if (!cp) return null;
        return (
          <div key={c} className={`vp-campo vp-${cp.control}`} style={{ gridColumn: `span ${columnasQueOcupa(cp.ancho, b.columnas)}` }}>
            <span className="vp-etiqueta">
              {p.nombreCampo(c)}
              {cp.obligatorio ? " *" : ""}
            </span>
            <span className="vp-control">{cp.control === "interruptor" ? <i className="vp-toggle" /> : cp.control === "dato" ? "Valor" : cp.control === "imagen" ? "Imagen" : cp.control === "combo" || cp.control === "buscadorMaestro" ? "▾" : ""}</span>
          </div>
        );
      })}
    </div>
  );
  const titulos = [...bloques.map((b) => b.titulo), ...(conResumen ? ["Resumen y confirmar"] : [])];
  return (
    <div className="vp">
      {plan.forma === "pestanas" && (
        <div className="vp-pestanas">
          {titulos.map((t, k) => (
            <button key={k} type="button" className={k === i ? "activo" : ""} onClick={() => setActivo(k)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {plan.forma === "pasos" && plan.pasos.indicador !== "barra" && (
        <ol className={`vp-pasos ${plan.pasos.indicador === "lateral" ? "vp-lateral" : ""}`}>
          {titulos.map((t, k) => (
            <li key={k}>
              <button type="button" className={k === i ? "activo" : k < i ? "hecho" : ""} onClick={() => setActivo(k)}>
                <span>{k < i ? "✓" : k + 1}</span> {t}
              </button>
            </li>
          ))}
        </ol>
      )}
      {plan.forma === "pasos" && plan.pasos.indicador === "barra" && (
        <div className="vp-barra">
          <small>
            Paso {i + 1} de {total} · {titulos[i]}
          </small>
          <div>
            <span style={{ width: `${((i + 1) / Math.max(1, total)) * 100}%` }} />
          </div>
        </div>
      )}
      {(plan.forma === "ficha" || plan.forma === "grupos") &&
        bloques.map((b) => (
          <div key={b.id} className={plan.forma === "grupos" ? "vp-grupo" : ""}>
            {plan.forma === "grupos" && <div className="vp-grupo-titulo">{b.titulo}</div>}
            {rejilla(b)}
          </div>
        ))}
      {plan.forma === "acordeon" &&
        bloques.map((b, k) => (
          <div key={b.id} className="vp-seccion">
            <button type="button" className="vp-seccion-titulo" onClick={() => setActivo(k)}>
              {k === i ? "▾" : "▸"} {b.titulo}
            </button>
            {k === i && rejilla(b)}
          </div>
        ))}
      {(plan.forma === "pestanas" || plan.forma === "pasos") &&
        (i < bloques.length ? (
          rejilla(bloques[i]!)
        ) : (
          <div className="vp-resumen">
            {bloques.map((b) => (
              <div key={b.id}>
                <strong>{b.titulo}</strong> <u>Cambiar</u>
                <div>{b.campos.map(p.nombreCampo).join(" · ")}</div>
              </div>
            ))}
          </div>
        ))}
      <div className="vp-botones">
        {plan.forma === "pasos" ? (
          <>
            {i > 0 && <span className="vp-boton secundario">Anterior</span>}
            <span className="vp-boton">{i === total - 1 ? plan.pasos.textoFinalizar || "Finalizar" : "Siguiente"}</span>
          </>
        ) : plan.uso !== "consulta" ? (
          <span className="vp-boton">Guardar</span>
        ) : null}
      </div>
    </div>
  );
}
