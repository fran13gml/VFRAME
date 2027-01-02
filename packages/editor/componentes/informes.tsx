"use client";
/**
 * Pestaña «Informes» (INFORMES-DISENO.md §7, entrega I1): los informes de la app como objeto propio.
 * - Crear: con el asistente (tabla y, si se quiere, por qué agrupar) o en blanco.
 * - Editar: nombre, roles, página, columnas de la tabla (título, fórmula, ancho, formato, total, orden) y la
 *   definición completa en JSON (grupos, variables, bandas). El diseñador visual llega en I3.
 * - Vista previa: el mismo motor y el mismo paginador que la app, con DATOS DE MUESTRA inventados desde el esquema
 *   (nunca datos reales, nunca a la IA).
 * Todo es app.json › informes (cambiarApp): se deshace con Ctrl+Z.
 */
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Informe,
  informeDeTabla,
  fichaDeTabla,
  documentoDeTablas,
  etiquetasDeTabla,
  aplicarEstiloCasa,
  PLANTILLAS_ETIQUETAS,
  type PlantillaEtiquetas,
  lineasPosibles,
  type ColumnaTabla,
} from "@velneo-builder/modelo";
import { useEditor } from "./estado";
import { SelectorRoles } from "./controles";
import { EditorColumnas } from "./informe-columnas";
import { VistaPreviaInforme } from "./informe-vista-previa";
import { EstiloCasaInforme, useEstiloCasa } from "./informe-casa";
import { PedirIAInforme } from "./informe-ia";
import { DisenadorInforme } from "./disenador-informe";
import { DatosDelInforme } from "./informe-datos";

const idLibre = (base: string, usados: Set<string>) => {
  let id = base.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "") || "informe";
  const b = id;
  for (let i = 2; usados.has(id); i++) id = `${b}_${i}`;
  return id;
};

export function VistaInformes() {
  const ed = useEditor();
  const { app, esquema, hacer } = ed;
  const crudos = (app.app.informes ?? {}) as Record<string, unknown>;
  const informes = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(crudos).map(([k, v]) => {
          const r = Informe.safeParse(v);
          return [k, r.success ? r.data : null] as const;
        }),
      ),
    [crudos],
  );
  const ids = Object.keys(crudos);
  const sel = ed.informeAbierto && ed.informeAbierto in crudos ? ed.informeAbierto : (ids[0] ?? null);
  const [tabla, setTabla] = useState("");
  const [agrupar, setAgrupar] = useState("");
  const [nombre, setNombre] = useState("");
  const [tipoNuevo, setTipoNuevo] = useState<"lista" | "fichas" | "documento" | "etiquetas" | "ia">("lista");
  const [plantilla, setPlantilla] = useState<PlantillaEtiquetas>("a4_3x8");
  const { casa } = useEstiloCasa();
  const [lineas, setLineas] = useState("");
  const t = esquema?.tablas.find((x) => x.id === tabla);
  const posiblesLineas = t ? lineasPosibles(t, esquema) : [];
  const tLineas = posiblesLineas.find((x) => x.id === lineas) ?? posiblesLineas[0];

  const cambiarTodos = (n: Record<string, unknown>, que: string) => hacer({ op: "cambiarApp", ruta: ["informes"], valor: n }, `Informe: ${que}`);
  const ponerNuevo = (inf: { nombre: string }) => {
    const id = idLibre(nombre.trim() || inf.nombre, new Set(ids));
    cambiarTodos({ ...crudos, [id]: inf }, `nuevo ${inf.nombre}`);
    ed.abrirInforme(id);
    setNombre("");
  };
  const crear = (enBlanco: boolean) => {
    let inf: unknown;
    const conNombre = nombre.trim() ? { nombre: nombre.trim() } : {};
    if (enBlanco || !t) inf = { nombre: nombre.trim() || "Informe nuevo", origen: { tipo: "manual" } };
    else if (tipoNuevo === "fichas") inf = fichaDeTabla(t, esquema, conNombre);
    else if (tipoNuevo === "documento" && tLineas) inf = documentoDeTablas(t, tLineas, esquema, conNombre);
    else if (tipoNuevo === "etiquetas") inf = etiquetasDeTabla(t, esquema, { ...conNombre, plantilla });
    else inf = informeDeTabla(t, esquema, { ...conNombre, ...(agrupar ? { agruparPor: agrupar } : {}) });
    // Los asistentes salen con el estilo de la casa (si la app lo tiene): sigue siendo definición normal.
    if (casa && !enBlanco && t) inf = aplicarEstiloCasa(inf as Informe, casa);
    const id = idLibre(nombre.trim() || (tipoNuevo === "lista" ? (t?.nombre ?? t?.id) : (inf as { nombre: string }).nombre) || "informe", new Set(ids));
    cambiarTodos({ ...crudos, [id]: inf }, `nuevo ${(inf as { nombre: string }).nombre}`);
    ed.abrirInforme(id);
    setNombre("");
  };

  return (
    <section className="vista-propios vista-informes" aria-label="Informes">
      <aside className="propios-lista">
        <div className="propios-cabecera">
          <strong>Informes</strong>
        </div>
        {ids.map((id) => {
          const inf = informes[id];
          const conError = ed.problemas.some((p) => p.nivel === "error" && p.donde.startsWith(`app.json › informes › ${id}`));
          return (
            <button key={id} type="button" className={`propios-item ${sel === id ? "activo" : ""}`} onClick={() => ed.abrirInforme(id)}>
              <span>{inf?.nombre ?? id}</span>
              <small className="prop-ayuda">
                {id}
                {conError || !inf ? " · con errores" : ""}
              </small>
            </button>
          );
        })}
        {!ids.length && <p className="prop-ayuda">Aún no hay informes. Crea uno con el asistente aquí abajo.</p>}
        <div className="propios-cabecera">
          <strong>Nuevo informe</strong>
        </div>
        <div className="listas-nueva">
          <select className="entrada" aria-label="Tipo del nuevo informe" value={tipoNuevo} onChange={(e) => setTipoNuevo(e.target.value as typeof tipoNuevo)}>
            <option value="lista">Listado (columnas y totales)</option>
            <option value="fichas">Fichas (un registro con sus campos)</option>
            <option value="documento">Documento (cabecera y líneas: albarán, factura…)</option>
            <option value="etiquetas">Etiquetas (hoja o rollo, con código de barras)</option>
            <option value="ia">Con IA (descríbelo)</option>
          </select>
          {tipoNuevo === "ia" ? (
            <PedirIAInforme etiqueta="Describe el informe nuevo" placeholder="«Listado de artículos por familia con el total de existencias», «albarán de pedidos con el logo»…" alAceptar={(inf) => ponerNuevo({ ...inf, origen: { tipo: "ia" } } as Informe)} />
          ) : (
            <>
          <select className="entrada" aria-label="Tabla del nuevo informe" value={tabla} onChange={(e) => (setTabla(e.target.value), setAgrupar(""), setLineas(""))}>
            <option value="">{tipoNuevo === "documento" ? "Tabla de la cabecera…" : "Elige la tabla…"}</option>
            {(esquema?.tablas ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre ? `${x.nombre} (${x.id})` : x.id}
              </option>
            ))}
          </select>
          {t && tipoNuevo === "documento" && (
            <select className="entrada" aria-label="Tabla de las líneas" value={tLineas?.id ?? ""} onChange={(e) => setLineas(e.target.value)}>
              {!posiblesLineas.length && <option value="">(ninguna tabla apunta a {t.id})</option>}
              {posiblesLineas.map((x) => (
                <option key={x.id} value={x.id}>
                  Líneas: {x.nombre ? `${x.nombre} (${x.id})` : x.id}
                </option>
              ))}
            </select>
          )}
          {tipoNuevo === "etiquetas" && (
            <select className="entrada" aria-label="Hoja de etiquetas" value={plantilla} onChange={(e) => setPlantilla(e.target.value as PlantillaEtiquetas)}>
              {Object.entries(PLANTILLAS_ETIQUETAS).map(([k, x]) => (
                <option key={k} value={k}>
                  {x.nombre}
                </option>
              ))}
            </select>
          )}
          {t && tipoNuevo === "lista" && (
            <select className="entrada" aria-label="Agrupar por" value={agrupar} onChange={(e) => setAgrupar(e.target.value)}>
              <option value="">Sin agrupar</option>
              {t.campos
                .filter((c) => c.enlace || c.tipo === "fecha" || (c.tipo === "texto" && c.velneo.longitud <= 40))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    Agrupar por {c.nombre || c.id}
                  </option>
                ))}
            </select>
          )}
          <input className="entrada" aria-label="Nombre del nuevo informe" placeholder="Nombre (opcional)" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <button type="button" className="boton" disabled={!t || (tipoNuevo === "documento" && !tLineas)} onClick={() => crear(false)} title="Sale con el estilo de la casa y «Página X de Y»; luego lo ajustas">
            <Plus size={13} /> Crear con el asistente
          </button>
          <button type="button" className="boton-texto" onClick={() => crear(true)}>
            En blanco
          </button>
            </>
          )}
        </div>
      </aside>
      <div className="propios-detalle">
        {sel ? (
          <EditorInforme
            key={sel}
            id={sel}
            crudo={crudos[sel]}
            alCambiar={(x, que) => cambiarTodos({ ...crudos, [sel]: x }, que)}
            alBorrar={() => {
              const n = { ...crudos };
              delete n[sel];
              cambiarTodos(n, `borrar ${informes[sel]?.nombre ?? sel}`);
              ed.abrirInforme(null);
            }}
          />
        ) : (
          <p className="prop-ayuda">Elige un informe a la izquierda o crea uno nuevo.</p>
        )}
      </div>
    </section>
  );
}

type Pestana = "diseno" | "datos" | "general" | "definicion" | "vista";

function EditorInforme(p: { id: string; crudo: unknown; alCambiar: (x: unknown, que: string) => void; alBorrar: () => void }) {
  const ed = useEditor();
  const [pestana, setPestana] = useState<Pestana>("diseno");
  const r = Informe.safeParse(p.crudo);
  const problemas = ed.problemas.filter((x) => x.donde.startsWith(`app.json › informes › ${p.id}`));
  const base = (p.crudo ?? {}) as Record<string, unknown>;
  const cambiar = (c: Record<string, unknown>, que: string) => {
    const n = { ...base, ...c };
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    p.alCambiar(n, que);
  };
  return (
    <div className="lista-detalle informe-detalle">
      <div className="propios-editor-cabecera">
        <input className="entrada lista-nombre" aria-label="Nombre del informe" value={String(base.nombre ?? "")} onChange={(e) => e.target.value && cambiar({ nombre: e.target.value }, "nombre")} />
        <span className="prop-ayuda">{p.id}</span>
        <button type="button" className="boton-icono" aria-label="Borrar el informe" title="Borrar el informe" onClick={p.alBorrar}>
          <Trash2 size={14} />
        </button>
      </div>
      <details className="informe-ia-caja">
        <summary>
          <Sparkles size={13} /> Pedir un cambio a la IA
        </summary>
        <PedirIAInforme actual={p.crudo} alAceptar={(inf, peticion) => p.alCambiar({ ...inf, origen: (base.origen as object | undefined) ?? { tipo: "ia" } }, `IA: ${peticion.slice(0, 60)}`)} />
      </details>
      <EstiloCasaInforme inf={r.success ? r.data : (p.crudo as Informe)} alCambiar={cambiar} />
      <div className="pestanas-editor" role="tablist">
        {(
          [
            ["diseno", "Diseño"],
            ["datos", "Datos"],
            ["general", "General y columnas"],
            ["definicion", "Definición"],
            ["vista", "Vista previa"],
          ] as const
        ).map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={pestana === k} className={`boton-texto ${pestana === k ? "activo" : ""}`} onClick={() => setPestana(k)}>
            {t}
          </button>
        ))}
      </div>
      {problemas.length > 0 && (
        <ul className="lista-problemas">
          {problemas.map((x, i) => (
            <li key={i} className={x.nivel}>
              {x.donde.replace(`app.json › informes › ${p.id}`, "").replace(/^ › /, "") || "Informe"}: {x.mensaje}
            </li>
          ))}
        </ul>
      )}
      {pestana === "diseno" && (r.success ? <DisenadorInforme id={p.id} inf={r.data} base={base} cambiar={cambiar} /> : <p className="prop-ayuda">La definición no es válida: corrígela en «Definición».</p>)}
      {pestana === "datos" && (r.success ? <DatosDelInforme inf={r.data} base={base} cambiar={cambiar} /> : <p className="prop-ayuda">La definición no es válida: corrígela en «Definición».</p>)}
      {pestana === "definicion" && <EditorJson id={p.id} crudo={p.crudo} alCambiar={(x) => p.alCambiar(x, "definición")} />}
      {pestana === "general" && (r.success ? <General inf={r.data} base={base} cambiar={cambiar} /> : <p className="prop-ayuda">La definición no es válida: corrígela en «Definición».</p>)}
      {pestana === "vista" && (r.success ? <VistaPreviaInforme inf={r.data} /> : <p className="prop-ayuda">La definición no es válida: corrígela en «Definición».</p>)}
    </div>
  );
}

function General(p: { inf: Informe; base: Record<string, unknown>; cambiar: (c: Record<string, unknown>, que: string) => void }) {
  const { esquema } = useEditor();
  const { inf, base, cambiar } = p;
  const fuente = inf.recorre ? inf.datos[inf.recorre] : undefined;
  const tablaFila = fuente && fuente.tipo !== "proceso" ? (fuente.tabla ?? null) : null;
  const campos = esquema?.tablas.find((x) => x.id === tablaFila)?.campos ?? [];
  const pagina = (base.pagina ?? {}) as Record<string, unknown>;
  const tabla = base.tabla as { columnas: ColumnaTabla[] } & Record<string, unknown> | undefined;
  const columnas = tabla?.columnas ?? [];
  const setColumnas = (cs: ColumnaTabla[], que: string) => cambiar({ tabla: { ...tabla, columnas: cs } }, que);
  return (
    <div className="informe-general">
      <label className="plan-campo">
        <span>Descripción</span>
        <input className="entrada" aria-label="Descripción del informe" value={inf.descripcion ?? ""} onChange={(e) => cambiar({ descripcion: e.target.value || undefined }, "descripción")} />
      </label>
      <div className="plan-campo">
        <span>Quién puede imprimirlo (sin roles, todos)</span>
        <SelectorRoles valor={inf.roles} alCambiar={(r) => cambiar({ roles: r.length ? r : undefined }, "roles")} />
      </div>
      <div className="fila-controles">
        <label className="plan-campo">
          <span>Papel</span>
          <select className="entrada" aria-label="Tamaño de papel" value={typeof inf.pagina.tamano === "string" ? inf.pagina.tamano : "A4"} onChange={(e) => cambiar({ pagina: { ...pagina, tamano: e.target.value } }, "papel")}>
            {["A4", "A5", "A3", "Carta", "Oficio"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="plan-campo">
          <span>Orientación</span>
          <select className="entrada" aria-label="Orientación" value={inf.pagina.orientacion} onChange={(e) => cambiar({ pagina: { ...pagina, orientacion: e.target.value } }, "orientación")}>
            <option value="vertical">Vertical</option>
            <option value="horizontal">Horizontal</option>
          </select>
        </label>
      </div>
      {Object.keys(inf.parametros).length > 0 && (
        <p className="prop-ayuda">
          Parámetros: {Object.entries(inf.parametros).map(([k, x]) => `${x.etiqueta ?? k}${x.obligatorio ? " *" : ""}`).join(", ")} (en «Definición»). Se preguntan al abrir el informe si no llegan del comando «Informe de la app».
        </p>
      )}
      {tabla ? (
        <>
          <h3 className="informe-subtitulo">Columnas</h3>
          <EditorColumnas columnas={columnas} campos={campos} alCambiar={setColumnas} />
        </>
      ) : (
        <p className="prop-ayuda">Este informe no usa la tabla rápida: sus bandas se editan en «Diseño».</p>
      )}
    </div>
  );
}

function EditorJson(p: { id: string; crudo: unknown; alCambiar: (x: unknown) => void }) {
  const inicial = useMemo(() => JSON.stringify(p.crudo ?? {}, null, 2), [p.crudo]);
  const [texto, setTexto] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setTexto(inicial), [inicial]);
  const aplicar = () => {
    try {
      const v = JSON.parse(texto);
      setError(null);
      p.alCambiar(v);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="informe-json">
      <p className="prop-ayuda">
        Bandas (título, cabecera y pie de página, cabecera de columnas, detalle, resumen, sin datos), grupos con cabecera y pie, variables (por fila o acumuladas: suma, media, cuenta, mínimo, máximo, distintos; por informe, grupo o página; corridas para saldos y «suma y sigue»). Varias fuentes: cada banda puede llevar «listas» de otra fuente, vinculadas a su fila (vinculo: campo y valor, p. ej. PED = #ID) o sueltas; dentro, #CAMPO es su fila y padre.CAMPO la de la banda. Medidas en mm. Fórmulas: #CAMPO, param.X, var.X, datos.X.CAMPO, grupo.X.valor, usuario.X, $SESION.
      </p>
      <textarea className="entrada mono" aria-label="Definición del informe en JSON" rows={28} spellCheck={false} value={texto} onChange={(e) => setTexto(e.target.value)} />
      {error && (
        <div className="aviso aviso-error" role="alert">
          JSON no válido: {error}
        </div>
      )}
      <div className="fila-controles">
        <button type="button" className="boton boton-primario" disabled={texto === inicial} onClick={aplicar}>
          Aplicar
        </button>
        <button type="button" className="boton-texto" disabled={texto === inicial} onClick={() => (setTexto(inicial), setError(null))}>
          Descartar
        </button>
      </div>
    </div>
  );
}
