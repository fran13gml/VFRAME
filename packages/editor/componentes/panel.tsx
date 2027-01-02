"use client";
/**
 * Panel de propiedades: componente (generado por su declaración), página (con sus fuentes) o app.
 * Todo cambio es una operación de edición (se puede deshacer).
 */
import { BotonEstilo } from "./estilo";
import {
  buscarNodo,
  caminoA,
  controlDeducido,
  etiquetaDeVariable,
  declaracion,
  ErrorCarpeta,
  operacionesMoverPagina,
  todasLasCarpetas,
  EDITOR_COMUNES,
  propiedadesDe,
  VARIANTES,
  type Fuente,
  type MetaProp,
  type Nodo,
  type Pagina,
  subramasDe,
  usosDeObjeto,
  propVisible,
} from "@velneo-builder/modelo";
import { contextosDePagina, convertirEnLista, expandirListas, nodoParaCampo, esFormulario, navegacionPropuesta, operacionesDesvincular, parametrosRuta, ponerEnMenu, quitarDelMenu, rutaFormulario, usosDeFormularios } from "@velneo-builder/modelo";
import { AlertCircle, Check, ChevronDown, ChevronRight, Database, ListPlus, Plus, Search, Trash2, WandSparkles } from "lucide-react";
import { Asistente } from "./asistente";
import { AyudaDePagina } from "./ayuda-pagina";
import { useState, type ReactNode } from "react";
import { datosDeNodo, operacionesAnadirCampos, tabla, tablaDeFuente, tablaFicha, type ProblemaUbicado } from "@/lib/contexto";
import { GrupoEventos, VariablesPagina } from "./eventos";
import { BotonesFila, EditorPropiedad, EntradaFormula, Fila, mover, Selector, SelectorCampo, SelectorRoles } from "./controles";
import { PedirIA, TarjetaPropuestaIA } from "./pedir-ia";
import { QuienTocoEsto } from "./diario";
import { useEditor } from "./estado";
import { Icono } from "./iconos";

export function Panel() {
  const { seleccion, pagina } = useEditor();
  if (seleccion.tipo === "app" || !pagina) return <PanelApp />;
  if (seleccion.tipo === "pagina") return <PanelPagina pagina={pagina} />;
  const n = buscarNodo(pagina.raiz, seleccion.nodo)?.nodo;
  return n ? <PanelNodo pagina={pagina} nodo={n} /> : <PanelPagina pagina={pagina} />;
}

function Grupo(p: { titulo: string; children: ReactNode; plegado?: boolean; contador?: number }) {
  const [abierto, setAbierto] = useState(!p.plegado);
  return (
    <section className="grupo">
      <button type="button" className="grupo-titulo" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        {abierto ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        {p.titulo}
        {p.contador ? <span className="contador">{p.contador}</span> : null}
      </button>
      {abierto && <div className="grupo-cuerpo">{p.children}</div>}
    </section>
  );
}

function ProblemasGenerales(p: { problemas: ProblemaUbicado[] }) {
  if (!p.problemas.length) return null;
  return (
    <div className="problemas-panel">
      {p.problemas.map((x, i) => (
        <div key={i} className={`prop-problema prop-problema-${x.nivel}`}>
          <AlertCircle size={12} /> {x.mensaje}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- componente

function PanelNodo(p: { pagina: Pagina; nodo: Nodo }) {
  const { app, esquema, problemas, hacer } = useEditor();
  const { pagina, nodo } = p;
  const decl = declaracion(nodo.tipo);
  const mios = problemas.filter((x) => x.pagina === pagina.id && x.nodo === nodo.id);
  const props = nodo.props ?? {};
  const cambiar = (ruta: (string | number)[], valor: unknown, etiqueta: string) =>
    hacer({ op: "cambiarNodo", pagina: pagina.id, nodo: nodo.id, ruta, valor }, `${etiqueta} (${nodo.id})`);
  const deProp = (k: string) => mios.filter((x) => x.ruta[0] === k || (x.ruta[0] === "props" && x.ruta[1] === k));
  const usados = new Set<ProblemaUbicado>();
  const ficha = tablaFicha(pagina, nodo.id, esquema);

  if (!decl) return <div className="panel-vacio">Componente desconocido: {nodo.tipo}</div>;
  const lista = propiedadesDe(decl.propiedades);
  const metas = new Map(lista.map(([k, , m]) => [k, m] as const));
  const grupos = new Map<string, [string, MetaProp][]>();
  for (const [k, , m] of lista) {
    // Las que dependen de otra (el origen de un combo…) solo salen cuando aplican.
    if (!propVisible(m, props as Record<string, unknown>, metas)) continue;
    const g = m.grupo ?? "General";
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g)!.push([k, m]);
  }
  const tablaDe = (m: MetaProp) => {
    const ed = m.editor;
    if (ed.control === "formula" && ed.contexto === "fila") return tablaDeFuente(pagina, props.fuente, esquema);
    if (ed.control === "lista") return tablaDeFuente(pagina, props.fuente, esquema) ?? ficha;
    return ficha;
  };

  const pintar = (k: string, m: MetaProp) => {
    const pr = deProp(k);
    pr.forEach((x) => usados.add(x));
    return (
      <EditorPropiedad
        key={k}
        nombre={k}
        meta={m}
        valor={props[k]}
        entorno={{ pagina, tabla: tablaDe(m), hermanas: props, problemas: pr }}
        alCambiar={(v) => cambiar(["props", k], v, m.etiqueta)}
      />
    );
  };

  return (
    <div className="panel">
      <header className="panel-cabecera">
        <Icono nombre={decl.icono ?? nodo.tipo} />
        <div>
          <div className="panel-titulo">{decl.nombre}</div>
          <div className="panel-sub">
            <code>{nodo.id}</code> {decl.descripcion && `· ${decl.descripcion}`}
          </div>
        </div>
      </header>

      <div className="panel-ia">
        <QuienTocoEsto pagina={pagina.id} nodo={nodo.id} />
        <PedirIA ambito={{ tipo: "nodo", pagina: pagina.id, nodo: nodo.id }} etiqueta={`Componente · ${nodo.id}`} placeholder="Pídeselo: «que solo se vea si…», «en rojo si…»" />
        <TarjetaPropuestaIA ambito={{ tipo: "nodo", pagina: pagina.id, nodo: nodo.id }} />
      </div>

      <DatosTabla pagina={pagina} nodo={nodo} />
      {nodo.tipo === "rejilla" && <ConvertirEnLista pagina={pagina} nodo={nodo} />}
      {nodo.tipo === "lista" && <ConvertirEnCopia pagina={pagina} nodo={nodo} />}

      {[...grupos.entries()].map(([g, ps]) => {
        const normales = ps.filter(([, m]) => !m.avanzada);
        const avanzadas = ps.filter(([, m]) => m.avanzada);
        return (
          <Grupo key={g} titulo={g}>
            {normales.map(([k, m]) => pintar(k, m))}
            {avanzadas.length > 0 && (
              <Grupo titulo="Más opciones" plegado>
                {avanzadas.map(([k, m]) => pintar(k, m))}
              </Grupo>
            )}
          </Grupo>
        );
      })}

      {(() => {
        const camino = caminoA(pagina.raiz, nodo.id);
        const padre = camino && camino.length > 1 ? camino[camino.length - 2]! : null;
        if (padre?.tipo !== "layout") return null;
        const tipo = ((padre.props ?? {}) as { tipo?: string }).tipo ?? "vertical";
        return (
          <Grupo titulo="En el layout">
            <EditorTamano
              tipoPadre={tipo}
              tamano={nodo.tamano}
              posicion={nodo.posicion}
              alCambiar={(t) => cambiar(["tamano"], t, "Tamaño en el layout")}
              alMover={(pos) => cambiar(["posicion"], pos, "Posición")}
            />
          </Grupo>
        );
      })()}

      {(() => {
        // Hijo directo de una ficha ERP: en qué sección va (UX-EDITOR-Y-APP.md §2.1).
        const camino = caminoA(pagina.raiz, nodo.id);
        const padre = camino && camino.length > 1 ? camino[camino.length - 2]! : null;
        if (padre?.tipo !== "formulario" || (padre.props as { disposicion?: string } | undefined)?.disposicion !== "erp") return null;
        return (
          <Grupo titulo="En la ficha ERP">
            <label className="prop">
              <span className="prop-etiqueta">Sección</span>
              <select className="entrada" aria-label="Sección de la ficha" value={nodo.seccion ?? "importa"} onChange={(e) => cambiar(["seccion"], e.target.value === "importa" ? undefined : e.target.value, "Sección de la ficha")}>
                <option value="identificacion">Identificación (arriba)</option>
                <option value="importa">Lo que importa (cuerpo)</option>
                <option value="mas">Más datos (plegado)</option>
              </select>
              <small className="prop-ayuda">Las líneas, la actividad y los documentos van solos en pestañas; los botones principales, en la barra.</small>
            </label>
          </Grupo>
        );
      })()}

      <Grupo titulo="Seguridad y condiciones" plegado={!(nodo.roles || nodo.visibleSi || nodo.activoSi || nodo.soloLecturaSi || nodo.obligatorioSi || nodo.estiloSi)}>
        {(Object.keys(EDITOR_COMUNES) as (keyof typeof EDITOR_COMUNES)[])
          .filter((k) => k !== "estiloSi" && (!EDITOR_COMUNES[k].soloEditables || decl.editable))
          .map((k) => {
            const m = EDITOR_COMUNES[k];
            const pr = deProp(k);
            pr.forEach((x) => usados.add(x));
            return (
              <EditorPropiedad
                key={k}
                nombre={k}
                meta={{ ...m, requerida: false }}
                valor={nodo[k]}
                entorno={{ pagina, tabla: ficha, hermanas: props, problemas: pr }}
                alCambiar={(v) => cambiar([k], v, m.etiqueta)}
              />
            );
          })}
        <EditorEstilos nodo={nodo} pagina={pagina} tablaFicha={ficha} alCambiar={(v) => cambiar(["estiloSi"], v, "Estilo si")} />
      </Grupo>

      {typeof nodo.props?.formulario === "string" && nodo.props.formulario && <UsoFormulario pagina={pagina} nodo={nodo} />}

      {((decl.senales?.length ?? 0) > 0 || typeof nodo.props?.formulario === "string" || (nodo.tipo === "propio" && !!app.app.componentes?.[String(nodo.props?.componente ?? "")]?.senales?.length)) && (
        <Grupo titulo="Eventos" contador={p.pagina.conexiones.filter((c) => c.control === nodo.id).length}>
          <GrupoEventos pagina={pagina} control={nodo.id} />
        </Grupo>
      )}

      <ProblemasGenerales problemas={mios.filter((x) => !usados.has(x) && !deProp("estiloSi").includes(x))} />
    </div>
  );
}

// ---------------------------------------------------------------- datos de la tabla, en contexto

const AYUDA_DATOS = {
  columna: "Clic en un campo para añadirlo o quitarlo de las columnas.",
  fichaCampo: "Clic en un campo para añadirlo a la ficha.",
  enlazar: "Clic en otro campo para que este control lo muestre.",
  consulta: "Campos de la ficha. Clic para copiar #CAMPO y pegarlo en una fórmula.",
} as const;

function DatosTabla(p: { pagina: Pagina; nodo: Nodo }) {
  const { esquema, hacer, avisar, seleccionar } = useEditor();
  const [filtro, setFiltro] = useState("");
  const [asistente, setAsistente] = useState(false);
  const d = datosDeNodo(p.pagina, p.nodo, esquema);
  if (!d) return null;
  const { tabla: t, modo, usados } = d;
  const f = filtro.toLowerCase();
  const campos = t.campos.filter((c) => !f || `${c.id} ${c.nombre}`.toLowerCase().includes(f));
  const faltan = t.campos.filter((c) => !usados.has(c.id));
  const columnas = (p.nodo.props?.columnas as (string | { campo: string })[] | undefined) ?? [];
  const cambiar = (ruta: (string | number)[], valor: unknown, etiqueta: string) => hacer({ op: "cambiarNodo", pagina: p.pagina.id, nodo: p.nodo.id, ruta, valor }, etiqueta);

  const pulsar = (id: string) => {
    switch (modo) {
      case "columna":
        if (usados.has(id)) cambiar(["props", "columnas"], columnas.filter((c) => (typeof c === "string" ? c : c.campo) !== id), `Quitar columna ${id}`);
        else cambiar(["props", "columnas"], [...columnas, id], `Añadir columna ${id}`);
        return;
      case "fichaCampo": {
        const { ops } = operacionesAnadirCampos(p.pagina, p.nodo.id, [id], (c) => nodoParaCampo(esquema, tablaFicha(p.pagina, p.nodo.id, esquema), c));
        hacer(ops, `Añadir ${id} a la ficha`);
        return;
      }
      case "enlazar":
        cambiar(["props", "campo"], id, `Campo ${id}`);
        return;
      case "consulta":
        void navigator.clipboard?.writeText(`#${id}`);
        avisar({ tipo: "info", texto: `#${id} copiado` });
    }
  };

  return (
    <Grupo titulo={`Datos de ${t.id}`} contador={modo === "consulta" || modo === "enlazar" ? undefined : usados.size}>
      <div className="datos-cabecera">
        <span className="datos-tabla">
          <Database size={13} /> {t.nombre}
        </span>
        {modo === "fichaCampo" && (
          <button type="button" className="enlace" title="Añade campos organizados en grupos, pestañas, acordeón o pasos" onClick={() => setAsistente(true)}>
            <WandSparkles size={13} /> Asistente
          </button>
        )}
        {asistente && <Asistente origen={{ tipo: "ficha", pagina: p.pagina.id, nodo: p.nodo.id, tabla: t.id }} alCerrar={() => setAsistente(false)} />}
        {modo === "fichaCampo" && faltan.length > 0 && (
          <button
            type="button"
            className="enlace"
            title="Añade al final de la ficha un control por cada campo que todavía no está"
            onClick={() => {
              if (!confirm(`¿Añadir a la ficha los ${faltan.length} campos que faltan?`)) return;
              hacer(operacionesAnadirCampos(p.pagina, p.nodo.id, faltan.map((c) => c.id), (c) => nodoParaCampo(esquema, tablaFicha(p.pagina, p.nodo.id, esquema), c)).ops, `Añadir ${faltan.length} campos a la ficha`);
            }}
          >
            <ListPlus size={13} /> Añadir los que faltan ({faltan.length})
          </button>
        )}
      </div>
      <div className="prop-ayuda">{AYUDA_DATOS[modo]}</div>
      {t.campos.length > 10 && (
        <label className="buscador buscador-panel">
          <Search size={13} />
          <input placeholder={`Buscar en ${t.campos.length} campos…`} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        </label>
      )}
      <div className="datos-lista">
        {campos.map((c) => {
          const usado = usados.has(c.id);
          return (
            <button key={c.id} type="button" className={`dato ${usado ? "usado" : ""}`} onClick={() => pulsar(c.id)} title={usado && modo === "columna" ? "Clic para quitar la columna" : c.nombre}>
              <span className="dato-marca">{usado ? <Check size={12} /> : modo === "consulta" || modo === "enlazar" ? null : <Plus size={12} />}</span>
              <code>{c.id}</code>
              <span className="dato-nombre">{c.nombre}</span>
              <span className="dato-tipo">{c.calculado ? "calc." : c.tipo}</span>
            </button>
          );
        })}
      </div>
      {modo === "fichaCampo" && usados.size > 0 && (
        <div className="prop-ayuda">
          Los campos de la ficha están en el árbol, dentro de <button type="button" className="enlace" onClick={() => seleccionar({ tipo: "nodo", pagina: p.pagina.id, nodo: p.nodo.id })}>{p.nodo.id}</button>.
        </div>
      )}
    </Grupo>
  );
}

function EditorEstilos(p: { nodo: Nodo; pagina: Pagina; tablaFicha: ReturnType<typeof tablaFicha>; alCambiar: (v: unknown) => void }) {
  const l = p.nodo.estiloSi ?? [];
  const poner = (n: typeof l) => p.alCambiar(n.length ? n : undefined);
  return (
    <Fila etiqueta="Estilo si" ayuda={EDITOR_COMUNES.estiloSi.ayuda} ancho>
      <div className="lista-editable">
        {l.map((e, i) => (
          <div className="fila-estilo" key={i}>
            <EntradaFormula valor={e.condicion} tabla={p.tablaFicha} pagina={p.pagina} alCambiar={(t) => poner(l.map((x, j) => (j === i ? { ...x, condicion: t } : x)))} />
            <Selector opciones={VARIANTES.map((v) => ({ valor: v, etiqueta: v }))} valor={e.variante} alCambiar={(v) => v && poner(l.map((x, j) => (j === i ? { ...x, variante: v as typeof e.variante } : x)))} />
            <BotonesFila indice={i} total={l.length} mover={(a, b) => poner(mover(l, a, b))} quitar={() => poner(l.filter((_, j) => j !== i))} />
          </div>
        ))}
        <button type="button" className="boton-secundario boton-pequeno" onClick={() => poner([...l, { condicion: "true", variante: "destacado" }])}>
          <Plus size={13} /> Añadir estilo
        </button>
      </div>
    </Fila>
  );
}

// ---------------------------------------------------------------- página

function PanelPagina(p: { pagina: Pagina }) {
  const { problemas, hacer, app, avisar, esquema, seleccionar } = useEditor();
  const { pagina } = p;
  const formulario = esFormulario(pagina);
  const usos = formulario ? (usosDeFormularios(app.paginas).get(pagina.id) ?? []) : [];
  const enMenu = (app.app.navegacion?.menu ?? []).some((m) => m.pagina === pagina.id);
  /** Página ↔ formulario: cambia el tipo y la ruta (un formulario la tiene interna); se deshace con Ctrl+Z. */
  const convertir = () => {
    if (formulario) {
      if (usos.length && !confirm(`Se usa en ${usos.map((u) => `${u.pagina} › ${u.nodo}`).join(", ")}: esos sitios se quedarán vacíos. ¿Convertirlo en página?`)) return;
      const ruta = `/${pagina.id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}${pagina.tabla ? "/:clave?" : ""}`;
      hacer([{ op: "cambiarPagina", pagina: pagina.id, ruta: ["tipo"], valor: undefined }, { op: "cambiarPagina", pagina: pagina.id, ruta: ["ruta"], valor: ruta }], `Convertir ${pagina.id} en página`);
    } else {
      hacer([{ op: "cambiarPagina", pagina: pagina.id, ruta: ["tipo"], valor: "formulario" }, { op: "cambiarPagina", pagina: pagina.id, ruta: ["ruta"], valor: rutaFormulario(pagina.id, !!pagina.tabla) }], `Convertir ${pagina.id} en formulario reutilizable`);
    }
  };
  const mios = problemas.filter((x) => x.pagina === pagina.id && x.nodo === null);
  const cambiar = (ruta: (string | number)[], valor: unknown, etiqueta: string) => hacer({ op: "cambiarPagina", pagina: pagina.id, ruta, valor }, `${etiqueta} (${pagina.id})`);
  const de = (k: string) => mios.filter((x) => x.ruta[0] === k);
  return (
    <div className="panel">
      <header className="panel-cabecera">
        <Icono nombre={formulario ? "formularioReutilizable" : "pagina"} />
        <div>
          <div className="panel-titulo">{pagina.titulo ?? pagina.id}</div>
          <div className="panel-sub">
            {formulario ? "Formulario reutilizable" : "Página"} <code>{pagina.id}</code>
            {app.app.inicio === pagina.id && " · página de inicio"}
          </div>
        </div>
      </header>
      {formulario && (
        <Grupo titulo="Formulario reutilizable">
          <Fila etiqueta="Tabla asociada" ayuda="Dentro de una ficha de esta tabla trabaja con el mismo registro y el mismo «Guardar». Fuera, cada uso dice la clave del registro." problemas={de("tabla")}>
            <Selector
              opciones={(esquema?.tablas ?? []).map((t) => ({ valor: t.id, etiqueta: `${t.id} · ${t.nombre}` }))}
              valor={pagina.tabla}
              vacio="(sin tabla: variables, filtros, asistentes)"
              alCambiar={(t) => hacer([{ op: "cambiarPagina", pagina: pagina.id, ruta: ["tabla"], valor: t }, { op: "cambiarPagina", pagina: pagina.id, ruta: ["ruta"], valor: rutaFormulario(pagina.id, !!t) }], `Tabla de ${pagina.id}`)}
            />
          </Fila>
          <Fila etiqueta="Para qué sirve" ayuda="Lo ve quien lo usa al elegirlo.">
            <input className="entrada" value={pagina.descripcion ?? ""} onChange={(e) => cambiar(["descripcion"], e.target.value || undefined, "Descripción")} />
          </Fila>
          <Fila etiqueta="Señales propias" ayuda="Las emite con «Emitir señal» y quien lo usa las conecta a sus manejadores (p. ej. «Al elegir»)." problemas={de("senales")}>
            <EditorSenalesFormulario pagina={pagina} cambiar={cambiar} />
          </Fila>
          <Fila etiqueta="¿Quién lo usa?">
            {usos.length ? (
              <ul className="lista-usos">
                {usos.map((u) => (
                  <li key={`${u.pagina}/${u.nodo}`}>
                    <button type="button" className="enlace" onClick={() => seleccionar({ tipo: "nodo", pagina: u.pagina, nodo: u.nodo })}>
                      {app.paginas.find((x) => x.id === u.pagina)?.titulo ?? u.pagina} › {u.nodo}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="prop-ayuda">Nadie todavía: ponlo en una subvista, una pestaña, una pila o un acordeón.</span>
            )}
          </Fila>
        </Grupo>
      )}
      <Grupo titulo={formulario ? "Datos" : "Página"}>
        <Fila etiqueta="Título" problemas={de("titulo")}>
          <input className="entrada" value={pagina.titulo ?? ""} onChange={(e) => cambiar(["titulo"], e.target.value || undefined, "Título")} />
        </Fila>
        {!formulario && <Fila etiqueta="Ruta" ayuda="Dirección en el navegador: /clientes · /cliente/:clave (parámetro) · /cliente/:clave? (parámetro opcional)" requerida problemas={de("ruta")}>
          <input className="entrada entrada-mono" value={pagina.ruta} onChange={(e) => cambiar(["ruta"], e.target.value, "Ruta")} />
        </Fila>}
        {!formulario && <Fila etiqueta="Carpeta" ayuda="Solo organiza el editor (como en vDevelop): no cambia la ruta ni el menú.">
          <Selector
            opciones={todasLasCarpetas(app).map((c) => ({ valor: c, etiqueta: c.replace(/\//g, " › ") }))}
            valor={pagina.carpeta}
            vacio="(sin carpeta)"
            alCambiar={(c) => {
              try {
                const ops = operacionesMoverPagina(app, pagina.id, c ?? "");
                if (ops.length) hacer(ops, `Mover ${pagina.id} a ${c ?? "la raíz"}`);
              } catch (e) {
                if (e instanceof ErrorCarpeta) avisar({ tipo: "error", texto: e.message });
                else throw e;
              }
            }}
          />
        </Fila>}
        <Fila etiqueta="Roles que la ven" ayuda="Seguridad: el resto ve «No tienes permiso» y no se piden sus datos." problemas={de("roles")}>
          <SelectorRoles valor={pagina.roles} alCambiar={(r) => cambiar(["roles"], r.length ? r : undefined, "Roles")} />
        </Fila>
      </Grupo>
      <ContextosPagina pagina={pagina} />
      <Grupo titulo="Fuentes de datos" contador={Object.keys(pagina.fuentes ?? {}).length}>
        <EditorFuentes pagina={pagina} problemas={mios.filter((x) => x.ruta[0] === "fuentes")} cambiar={cambiar} />
      </Grupo>
      <Grupo titulo="Variables de la página" contador={Object.keys(pagina.variables ?? {}).length} plegado={!Object.keys(pagina.variables ?? {}).length}>
        <div className="prop-ayuda">Las comparten todos los manejadores de la página y duran mientras está abierta. En MAYÚSCULAS, sin prefijo.</div>
        <VariablesPagina pagina={pagina} />
      </Grupo>
      <Grupo titulo="Eventos" contador={pagina.conexiones.filter((c) => c.control === "").length}>
        <GrupoEventos pagina={pagina} control="" />
      </Grupo>
      {!formulario && <NavegacionPagina pagina={pagina} />}
      <QuienUsa pagina={pagina} />
      <Grupo titulo="Ayuda para el usuario" plegado={!pagina.ayuda}>
        <AyudaDePagina pagina={pagina} />
      </Grupo>
      {app.app.inicio !== pagina.id && !enMenu && (
        <div className="panel-acciones-pie">
          <button type="button" className="boton-secundario" onClick={convertir} title={formulario ? "Pasa a ser una página con su ruta" : "Pasa a ser un formulario reutilizable: sin ruta, para ponerlo dentro de otras páginas"}>
            {formulario ? "Convertir en página" : "Convertir en formulario reutilizable"}
          </button>
        </div>
      )}
      <ProblemasGenerales problemas={mios.filter((x) => !["titulo", "ruta", "roles", "fuentes", "manejadores", "variables", "tabla", "senales"].includes(x.ruta[0] ?? ""))} />
    </div>
  );
}

/** Componente que usa un formulario reutilizable: abrirlo para editarlo, o desvincular (copiarlo aquí). */
function UsoFormulario(p: { pagina: Pagina; nodo: Nodo }) {
  const { app, hacer, avisar, seleccionar } = useEditor();
  const fid = String(p.nodo.props?.formulario ?? "");
  const f = app.paginas.find((x) => x.id === fid && esFormulario(x));
  if (!f) return null;
  return (
    <div className="panel-acciones-pie uso-formulario">
      <span className="prop-ayuda">
        Usa <strong>{f.titulo ?? f.id}</strong>: al cambiarlo, cambia aquí y en sus otros usos.
      </span>
      <button type="button" className="boton-secundario" onClick={() => seleccionar({ tipo: "pagina", pagina: f.id })}>
        Abrir el formulario
      </button>
      <button
        type="button"
        className="boton-secundario"
        title="Copia el formulario aquí: deja de cambiar con él y se puede retocar"
        onClick={() => {
          const r = operacionesDesvincular(app.paginas, p.pagina.id, p.nodo.id);
          if ("error" in r) return avisar({ tipo: "error", texto: r.error });
          if (confirm(`Se copia «${f.titulo ?? f.id}» en ${p.nodo.id}: sus componentes, fuentes, variables y manejadores pasan a esta página y ya no cambiarán con el formulario. ¿Seguir?`)) hacer(r.ops, `Desvincular ${p.nodo.id} de ${f.id}`);
        }}
      >
        Desvincular (copiar aquí)
      </button>
    </div>
  );
}

/** Señales propias de un formulario reutilizable: id (para «Emitir señal») y nombre (lo ve quien lo usa). */
function EditorSenalesFormulario(p: { pagina: Pagina; cambiar: (ruta: (string | number)[], valor: unknown, etiqueta: string) => void }) {
  const lista = p.pagina.senales ?? [];
  const poner = (l: typeof lista) => p.cambiar(["senales"], l.length ? l : undefined, "Señales");
  return (
    <div className="lista-editable">
      {lista.map((s, i) => (
        <div key={i} className="fila-senal">
          <input className="entrada entrada-mono" value={s.id} aria-label="Id" onChange={(e) => poner(lista.map((x, j) => (j === i ? { ...x, id: e.target.value.replace(/[^A-Za-z0-9]/g, "") } : x)))} />
          <input className="entrada" value={s.nombre} aria-label="Nombre" onChange={(e) => poner(lista.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
          <button type="button" className="boton-icono peligro" aria-label="Quitar" onClick={() => poner(lista.filter((_, j) => j !== i))}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button type="button" className="boton-secundario" onClick={() => poner([...lista, { id: `alSenal${lista.length + 1}`, nombre: `Señal ${lista.length + 1}` }])}>
        <Plus size={14} /> Añadir señal
      </button>
    </div>
  );
}

/** «¿Quién usa esta página?»: los sitios de la app que la abren como objeto, con lo que le dan y lo que recogen. */
function QuienUsa({ pagina }: { pagina: Pagina }) {
  const { app, seleccionar, abrirManejador, setCentro } = useEditor();
  const usos = usosDeObjeto(app.paginas, "pagina", pagina.id, (x) => subramasDe(x).map((y) => y.lista));
  const vars = Object.entries(pagina.variables ?? {}) as [string, { entrada?: boolean; salida?: boolean; obligatoria?: boolean }][];
  const entradas = vars.filter(([, d]) => d.entrada).map(([k, d]) => `${k}${d.obligatoria ? "*" : ""}`);
  const salidas = vars.filter(([, d]) => d.salida).map(([k]) => k);
  return (
    <Grupo titulo="Como objeto" contador={usos.length} plegado={!usos.length && !entradas.length && !salidas.length}>
      <div className="objeto-interfaz">
        <div>
          <span className="objeto-etiqueta">Recibe</span> {entradas.length ? entradas.join(", ") : <em>nada</em>}
        </div>
        <div>
          <span className="objeto-etiqueta">Devuelve</span> {salidas.length ? salidas.join(", ") : <em>nada</em>}
        </div>
        <div className="prop-ayuda">Marca las variables de la página como Entrada / Salida para que otras páginas la abran en una ventana o un panel y reciban su resultado.</div>
      </div>
      <div className="objeto-usos">
        <strong>¿Quién usa esta página?</strong>
        {usos.length === 0 && <div className="prop-ayuda">Nadie la abre como objeto todavía.</div>}
        {usos.map((u, n) => (
          <button
            key={n}
            type="button"
            className="objeto-uso"
            title="Ir al manejador"
            onClick={() => {
              seleccionar({ tipo: "pagina", pagina: u.pagina });
              abrirManejador(u.manejador);
              setCentro("eventos");
            }}
          >
            <span className="objeto-uso-donde">
              {u.pagina} › {u.manejador}
            </span>
            <span className="chip-mini">{u.cmd === "abrirObjeto" ? "Abrir objeto" : "Manejador de objeto"}</span>
            {(u.entradas.length > 0 || u.salidas.length > 0) && (
              <span className="objeto-uso-io">
                {u.entradas.length > 0 && <>da {u.entradas.join(", ")}</>}
                {u.entradas.length > 0 && u.salidas.length > 0 && " · "}
                {u.salidas.length > 0 && <>recoge {u.salidas.join(", ")}</>}
              </span>
            )}
          </button>
        ))}
      </div>
    </Grupo>
  );
}

const OPERADORES = ["eq", "ne", "gt", "gte", "lt", "lte", "between", "contains", "notContains", "empty", "notEmpty"] as const;

function EditorFuentes(p: { pagina: Pagina; problemas: ProblemaUbicado[]; cambiar: (ruta: (string | number)[], valor: unknown, etiqueta: string) => void }) {
  const { esquema, app } = useEditor();
  /** Regla de datos de la app para una tabla (se aplica siempre; aquí solo se enseña). */
  const reglaDe = (t: string | undefined) => (t ? app.app.reglasDatos?.[t] : undefined);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [nueva, setNueva] = useState("");
  const tablas = (esquema?.tablas ?? []).map((t) => ({ valor: t.id, etiqueta: `${t.id} · ${t.nombre}` }));
  const fuentes = Object.entries(p.pagina.fuentes ?? {});
  const poner = (nombre: string, f: Fuente | undefined, etiqueta: string) => p.cambiar(["fuentes", nombre], f, etiqueta);

  return (
    <div className="lista-editable">
      {fuentes.map(([nombre, f]) => (
        <div className="tarjeta-lista" key={nombre}>
          <div className="tarjeta-cabecera">
            <button type="button" className="boton-plegar" onClick={() => setAbierta(abierta === nombre ? null : nombre)}>
              {abierta === nombre ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <Database size={13} />
              <span>
                <code>{nombre}</code> · {f.tipo === "busqueda" ? `búsqueda ${f.busqueda}` : `${f.tipo} de ${f.tabla}`}
              </span>
            </button>
            <button type="button" className="boton-icono peligro" title="Quitar fuente" onClick={() => poner(nombre, undefined, "Quitar fuente")}>
              <Trash2 size={13} />
            </button>
          </div>
          {abierta === nombre && (
            <div className="tarjeta-cuerpo">
              <Fila etiqueta="Tipo">
                <Selector
                  opciones={[
                    { valor: "lista", etiqueta: "Lista de una tabla" },
                    { valor: "registro", etiqueta: "Un registro (ficha)" },
                    { valor: "busqueda", etiqueta: "Búsqueda de Velneo" },
                  ]}
                  valor={f.tipo}
                  alCambiar={(t) => {
                    if (!t || t === f.tipo) return;
                    const tablaActual = "tabla" in f ? f.tabla : (esquema?.tablas[0]?.id ?? "");
                    const n: Fuente =
                      t === "lista"
                        ? ({ tipo: "lista", tabla: tablaActual } as Fuente)
                        : t === "registro"
                          ? ({ tipo: "registro", tabla: tablaActual, clave: "param.clave" } as Fuente)
                          : ({ tipo: "busqueda", busqueda: esquema?.busquedas[0]?.id ?? "" } as Fuente);
                    poner(nombre, n, "Tipo de fuente");
                  }}
                />
              </Fila>
              {"tabla" in f && (
                <Fila etiqueta="Tabla" requerida>
                  <Selector opciones={tablas} valor={f.tabla} alCambiar={(t) => t && poner(nombre, { ...f, tabla: t }, "Tabla")} />
                </Fila>
              )}
              {f.tipo === "registro" && (
                <>
                  <Fila etiqueta="Clave" ayuda="Fórmula; vacía = alta. Ej.: param.clave" ancho>
                    <EntradaFormula valor={typeof f.clave === "string" ? f.clave : String(f.clave ?? "")} tabla={null} pagina={p.pagina} alCambiar={(t) => poner(nombre, { ...f, clave: t }, "Clave")} />
                  </Fila>
                  <Fila etiqueta="Campo clave" ayuda="Por defecto, el ID de la tabla.">
                    <SelectorCampo tabla={tabla(esquema, f.tabla)} valor={f.campoClave} vacio="ID (por defecto)" alCambiar={(c) => poner(nombre, { ...f, campoClave: c } as Fuente, "Campo clave")} />
                  </Fila>
                </>
              )}
              {f.tipo === "lista" && (
                <>
                  <Fila etiqueta="Filas por página">
                    <input className="entrada entrada-numero" inputMode="numeric" value={f.pagina ?? ""} placeholder="20" onChange={(e) => poner(nombre, { ...f, pagina: e.target.value ? Number(e.target.value) : undefined } as Fuente, "Filas por página")} />
                  </Fila>
                  <Fila etiqueta="Orden" ayuda="Campos separados por comas; - delante = descendente. Ej.: NAME, -PVP">
                    <input className="entrada entrada-mono" value={(f.orden ?? []).join(", ")} onChange={(e) => poner(nombre, { ...f, orden: e.target.value.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) } as Fuente, "Orden")} />
                  </Fila>
                  <Fila etiqueta="Filtros" ayuda="Se cumplen todos (Y)." ancho>
                    <div className="lista-editable">
                      {(f.filtros ?? []).map((fl, i) => {
                        const filtros = f.filtros ?? [];
                        const setF = (n: typeof fl) => poner(nombre, { ...f, filtros: filtros.map((x, j) => (j === i ? n : x)) }, "Filtro");
                        return (
                          <div className="fila-filtro" key={i}>
                            <SelectorCampo tabla={tabla(esquema, f.tabla)} valor={fl.campo} alCambiar={(c) => c && setF({ ...fl, campo: c })} />
                            <Selector opciones={OPERADORES.map((o) => ({ valor: o, etiqueta: o }))} valor={fl.op} alCambiar={(o) => o && setF({ ...fl, op: o as typeof fl.op })} />
                            {!["empty", "notEmpty"].includes(fl.op) && (
                              <EntradaFormula valor={typeof fl.valor === "string" ? fl.valor : fl.valor === undefined ? "" : JSON.stringify(fl.valor)} tabla={null} pagina={p.pagina} alCambiar={(t) => setF({ ...fl, valor: t })} />
                            )}
                            <button type="button" className="boton-icono peligro" onClick={() => poner(nombre, { ...f, filtros: filtros.filter((_, j) => j !== i) }, "Quitar filtro")}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                      <button type="button" className="boton-secundario boton-pequeno" onClick={() => poner(nombre, { ...f, filtros: [...(f.filtros ?? []), { campo: "NAME", op: "contains", valor: "''" }] }, "Añadir filtro")}>
                        <Plus size={13} /> Añadir filtro
                      </button>
                    </div>
                  </Fila>
                </>
              )}
              {f.tipo === "busqueda" && <EditorFuenteBusqueda f={f} pagina={p.pagina} alCambiar={(nf, que) => poner(nombre, nf, que)} />}
              {(() => {
                const r = reglaDe("tabla" in f ? f.tabla : undefined);
                if (!r) return null;
                const texto = r.filtros.map((x) => `${x.campo} ${x.op}${x.valor === undefined ? "" : ` ${Array.isArray(x.valor) ? x.valor.join(" y ") : String(x.valor)}`}`).join(" y ");
                return (
                  <div className="regla-datos" title="app.json › reglasDatos: el servidor la aplica a toda lectura y escritura de esta tabla">
                    <strong>Filtro obligatorio (de la app):</strong> <code>{texto || "solo valores de alta"}</code>
                    {r.exentos.length > 0 && <span> · salvo {r.exentos.join(", ")}</span>}
                    {r.descripcion && <div className="prop-ayuda">{r.descripcion}</div>}
                  </div>
                );
              })()}
              {p.problemas.filter((x) => x.ruta[1] === nombre).map((x, i) => (
                <div key={i} className={`prop-problema prop-problema-${x.nivel}`}>
                  <AlertCircle size={12} /> {x.mensaje}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="fila-nueva">
        <input className="entrada entrada-mono" placeholder="nombre de la fuente" value={nueva} onChange={(e) => setNueva(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))} />
        <button
          type="button"
          className="boton-secundario boton-pequeno"
          disabled={!/^[a-z][a-zA-Z0-9_]*$/.test(nueva) || nueva in p.pagina.fuentes || !esquema?.tablas.length}
          onClick={() => {
            poner(nueva, { tipo: "lista", tabla: esquema!.tablas[0]!.id } as Fuente, "Nueva fuente");
            setAbierta(nueva);
            setNueva("");
          }}
        >
          <Plus size={13} /> Nueva fuente
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- app

function PanelApp() {
  const { app, hacer, problemas, setCentro } = useEditor();
  const mios = problemas.filter((x) => x.pagina === null);
  const cambiar = (ruta: string[], valor: unknown, etiqueta: string) => hacer({ op: "cambiarApp", ruta, valor }, etiqueta);
  return (
    <div className="panel">
      <header className="panel-cabecera">
        <Icono nombre="app" />
        <div>
          <div className="panel-titulo">{app.app.nombre}</div>
          <div className="panel-sub">
            App <code>{app.app.id}</code> · formato {app.app.modelo}
          </div>
        </div>
      </header>
      <Grupo titulo="App">
        <Fila etiqueta="Nombre" requerida>
          <input className="entrada" value={app.app.nombre} onChange={(e) => cambiar(["nombre"], e.target.value, "Nombre de la app")} />
        </Fila>
        <Fila etiqueta="Página de inicio" requerida>
          <Selector opciones={app.paginas.map((p) => ({ valor: p.id, etiqueta: p.titulo ?? p.id }))} valor={app.app.inicio} alCambiar={(v) => v && cambiar(["inicio"], v, "Página de inicio")} />
        </Fila>
        <Fila etiqueta="Zona horaria" ayuda="La de la instancia de Velneo (las fechas llegan sin zona).">
          <input className="entrada" value={(app.app as { zonaHoraria?: string }).zonaHoraria ?? ""} placeholder="Europe/Madrid" onChange={(e) => cambiar(["zonaHoraria"], e.target.value || undefined, "Zona horaria")} />
        </Fila>
      </Grupo>
      <Grupo titulo="Estilo">
        <div className="prop-ayuda">{app.app.tema?.sistema ? `Sistema de diseño «${app.app.tema.sistema}»` : "Tema de serie"}: colores, letra, forma, claro y oscuro, logo y aspecto de los componentes.</div>
        <BotonEstilo />
      </Grupo>
      <Grupo titulo="Roles" contador={app.app.roles.length}>
        {app.app.roles.map((r) => (
          <div className="fila-info" key={r.id}>
            <code>{r.id}</code> {r.nombre} <span className="prop-ayuda">clave en {r.apiKeyEnv}</span>
          </div>
        ))}
        <div className="prop-ayuda">Las claves de cada rol van en el .env (nunca pasan por el editor).</div>
        <button type="button" className="boton-secundario" onClick={() => setCentro("roles")}>
          Gestionar los roles
        </button>
      </Grupo>
      <NavegacionApp />
      <ProblemasGenerales problemas={mios} />
    </div>
  );
}

/**
 * Navegación de la app (ENTRADA-Y-NAVEGACION.md): menú con grupos, inicio por rol, acciones rápidas, buscador y
 * empresas. Cada cambio es una operación `cambiarApp` (se deshace con Ctrl+Z y la puede generar la IA igual).
 */
function NavegacionApp() {
  const { app, hacer, setCentro } = useEditor();
  const nav = app.app.navegacion ?? { menu: [] };
  const menu = nav.menu ?? [];
  const acciones = nav.acciones ?? [];
  const buscador = nav.buscador ?? [];
  const paginas = app.paginas.filter((p) => !esFormulario(p)).map((p) => ({ valor: p.id, etiqueta: p.titulo ?? p.id }));
  const cambiarMenu = (l: typeof menu, que: string) => hacer({ op: "cambiarApp", ruta: ["navegacion", "menu"], valor: l }, `Menú: ${que}`);
  const sesion = app.app.sesion;
  return (
    <>
      <Grupo titulo="Menú" contador={menu.length}>
        {menu.map((m, i) => (
          <div className="fila-lista" key={m.id} data-menu={m.id}>
            <input className="entrada" value={m.texto} aria-label="Texto" onChange={(e) => cambiarMenu(menu.map((x) => (x.id === m.id ? { ...x, texto: e.target.value } : x)), "texto")} />
            <input className="entrada" value={m.grupo ?? ""} placeholder="Grupo (Ventas/Clientes)" aria-label="Grupo" onChange={(e) => cambiarMenu(menu.map((x) => (x.id === m.id ? { ...x, grupo: e.target.value || undefined } : x)), "grupo")} />
            <input className="entrada" value={m.icono ?? ""} placeholder="Icono (package)" aria-label="Icono" onChange={(e) => cambiarMenu(menu.map((x) => (x.id === m.id ? { ...x, icono: e.target.value || undefined } : x)), "icono")} />
            <Selector opciones={paginas} valor={m.pagina} alCambiar={(v) => v && cambiarMenu(menu.map((x) => (x.id === m.id ? { ...x, pagina: v } : x)), "página")} />
            <BotonesFila indice={i} total={menu.length} mover={(de, a) => cambiarMenu(mover(menu, de, a), "orden")} quitar={() => cambiarMenu(menu.filter((x) => x.id !== m.id), `quitar ${m.texto}`)} />
          </div>
        ))}
        <div className="prop-ayuda">Los grupos se anidan con «/». Lo que ve cada rol se filtra solo (roles del elemento o de la página).</div>
        <button type="button" className="boton-secundario" onClick={() => setCentro("menu")}>
          Editar el menú (vista completa)
        </button>
      </Grupo>
      <Grupo titulo="Inicio por rol" plegado>
        {app.app.roles.map((r) => (
          <Fila key={r.id} etiqueta={r.nombre}>
            <Selector
              opciones={paginas}
              valor={nav.inicioPorRol?.[r.id]}
              vacio={`(la de la app)`}
              alCambiar={(v) => {
                const m = { ...(nav.inicioPorRol ?? {}) };
                if (v) m[r.id] = v;
                else delete m[r.id];
                hacer({ op: "cambiarApp", ruta: ["navegacion", "inicioPorRol"], valor: Object.keys(m).length ? m : undefined }, `Inicio de ${r.nombre}`);
              }}
            />
          </Fila>
        ))}
      </Grupo>
      <Grupo titulo="Acciones rápidas" contador={acciones.length} plegado={!acciones.length}>
        {acciones.map((a) => (
          <div className="fila-lista" key={a.id}>
            <input className="entrada" value={a.texto} aria-label="Texto" onChange={(e) => hacer({ op: "cambiarApp", ruta: ["navegacion", "acciones"], valor: acciones.map((x) => (x.id === a.id ? { ...x, texto: e.target.value } : x)) }, "Acción rápida: texto")} />
            <input
              className="entrada"
              value={(a.palabras ?? []).join(", ")}
              placeholder="Palabras (alta, crear)"
              aria-label="Palabras"
              onChange={(e) => {
                const palabras = e.target.value.split(",").map((x) => x.trim()).filter(Boolean);
                hacer({ op: "cambiarApp", ruta: ["navegacion", "acciones"], valor: acciones.map((x) => (x.id === a.id ? { ...x, palabras: palabras.length ? palabras : undefined } : x)) }, "Acción rápida: palabras");
              }}
            />
            <code>{a.pagina}</code>
            <button type="button" className="boton-icono" title="Quitar" onClick={() => hacer({ op: "cambiarApp", ruta: ["navegacion", "acciones"], valor: acciones.filter((x) => x.id !== a.id) }, `Quitar acción ${a.texto}`)}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        <div className="prop-ayuda">Se añaden desde cada página (grupo «Navegación») o con el asistente.</div>
      </Grupo>
      <Grupo titulo="Buscador universal" contador={buscador.length} plegado={!buscador.length}>
        {buscador.map((b) => (
          <div className="fila-lista" key={b.id}>
            <input className="entrada" value={b.texto} aria-label="Texto" onChange={(e) => hacer({ op: "cambiarApp", ruta: ["navegacion", "buscador"], valor: buscador.map((x) => (x.id === b.id ? { ...x, texto: e.target.value } : x)) }, "Buscador: texto")} />
            <span className="prop-ayuda">
              {b.tabla} · {b.busqueda ? `búsqueda ${b.busqueda}` : `campo ${b.campo}`} → {b.pagina}
            </span>
            <button type="button" className="boton-icono" title="Quitar" onClick={() => hacer({ op: "cambiarApp", ruta: ["navegacion", "buscador"], valor: buscador.filter((x) => x.id !== b.id) }, `Quitar ${b.texto} del buscador`)}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </Grupo>
      {app.app.login && sesion && (
        <Grupo titulo="Empresas" plegado={!sesion.empresas}>
          <label className="casilla">
            <input
              type="checkbox"
              checked={!!sesion.empresas}
              onChange={(e) => hacer({ op: "cambiarApp", ruta: ["sesion", "empresas"], valor: e.target.checked ? { proceso: "FWK_SESION_EMPRESAS", variable: "EMPRESA" } : undefined }, e.target.checked ? "Elegir empresa al entrar" : "Sin elegir empresa")}
            />{" "}
            Elegir empresa al entrar (FWK_SESION_EMPRESAS)
          </label>
          {sesion.empresas && (
            <Fila etiqueta="Variable de sesión" ayuda="Recibe la empresa elegida; tiene que estar declarada en las variables de sesión.">
              <Selector opciones={Object.keys(sesion.variables).map((v) => ({ valor: v, etiqueta: v }))} valor={sesion.empresas.variable} alCambiar={(v) => v && hacer({ op: "cambiarApp", ruta: ["sesion", "empresas", "variable"], valor: v }, "Variable de empresa")} />
            </Fila>
          )}
        </Grupo>
      )}
    </>
  );
}

/** Navegación de una página: ponerla en el menú, «Nuevo …» y buscador (las mismas operaciones que el asistente). */
function NavegacionPagina({ pagina }: { pagina: Pagina }) {
  const { app, hacer, esquema } = useEditor();
  const nav = app.app.navegacion;
  const enMenu = (nav?.menu ?? []).find((m) => m.pagina === pagina.id && !m.parametros);
  const accion = (nav?.acciones ?? []).find((a) => a.pagina === pagina.id);
  const enBuscador = (nav?.buscador ?? []).find((b) => b.pagina === pagina.id);
  const params = parametrosRuta(pagina.ruta);
  const registro = Object.values(pagina.fuentes).find((f) => f.tipo === "registro") as { tabla: string } | undefined;
  const t = registro ? esquema?.tablas.find((x) => x.id === registro.tabla) : undefined;
  const textos = (t?.campos ?? []).filter((c) => c.tipo === "texto" && !c.calculado).map((c) => c.id);
  const parametroClave = params.find((x) => x === "clave") ?? params[0];
  const obligatorios = /:[a-z0-9_]+(\/|$)/i.test(pagina.ruta);
  return (
    <Grupo titulo="Navegación" plegado={!enMenu && !accion && !enBuscador}>
      <label className="casilla">
        <input
          type="checkbox"
          checked={!!enMenu}
          disabled={obligatorios && !enMenu}
          onChange={(e) => hacer(e.target.checked ? ponerEnMenu(app.app, { texto: pagina.titulo ?? pagina.id, pagina: pagina.id, ...(pagina.carpeta ? { grupo: pagina.carpeta } : {}) }) : quitarDelMenu(app.app, pagina.id), e.target.checked ? `Poner ${pagina.id} en el menú` : `Quitar ${pagina.id} del menú`)}
        />{" "}
        En el menú{obligatorios ? " (necesita parámetros: no se puede)" : ""}
      </label>
      {!accion && (!obligatorios || !params.length) && (
        <button type="button" className="boton-secundario" onClick={() => hacer(navegacionPropuesta(app.app, { pagina, alta: {} }), `Acción rápida para ${pagina.id}`)}>
          <Plus size={13} /> Acción rápida «Nuevo …»
        </button>
      )}
      {accion && <div className="fila-info">Acción rápida: {accion.texto}</div>}
      {!enBuscador && t && parametroClave && textos.length > 0 && (
        <button
          type="button"
          className="boton-secundario"
          onClick={() => hacer(navegacionPropuesta(app.app, { pagina, tabla: t.id, plural: t.nombre, buscador: { campo: textos[0]!, columnas: textos.slice(0, 3), parametro: parametroClave } }), `${pagina.id} en el buscador`)}
        >
          <Search size={13} /> Buscar {t.nombre} en el buscador universal
        </button>
      )}
      {enBuscador && <div className="fila-info">En el buscador como «{enBuscador.texto}» (campo {enBuscador.campo ?? enBuscador.busqueda})</div>}
    </Grupo>
  );
}

type FBusqueda = Extract<Fuente, { tipo: "busqueda" }>;
const CONTROLES_BUSQUEDA = { texto: "Texto", numero: "Número", fecha: "Fecha", fechaHora: "Fecha y hora", hora: "Hora", sino: "Sí / No", opciones: "Opciones" } as const;

/**
 * Fuente de búsqueda: cada variable es FIJA (fórmula, la pone el servidor), la pregunta el USUARIO (formulario de
 * búsqueda, FILTROS-REJILLA §8) o va SIN VALOR (Velneo usa su contenido inicial). Sin `preguntar`, todas las no
 * fijas se preguntan con el control deducido; al tocar la configuración de una se fija la lista.
 */
function EditorFuenteBusqueda({ f, pagina, alCambiar }: { f: FBusqueda; pagina: Pagina; alCambiar: (f: FBusqueda, que: string) => void }) {
  const { esquema } = useEditor();
  const b = esquema?.busquedas.find((x) => x.id === f.busqueda);
  const vars = b?.variables ?? [];
  const fijas = f.variables ?? {};
  const preguntadas = f.preguntar ? Object.keys(f.preguntar) : vars.map((v) => v.id).filter((v) => !(v in fijas));
  const modo = (v: string) => (v in fijas ? "fija" : preguntadas.includes(v) ? "usuario" : "nada");
  const materializar = () => f.preguntar ?? Object.fromEntries(preguntadas.map((x) => [x, {}]));
  const ponerModo = (v: string, m: string) => {
    const vs = { ...fijas };
    const pr = { ...materializar() };
    delete vs[v];
    delete pr[v];
    if (m === "fija") vs[v] = "''";
    if (m === "usuario") pr[v] = {};
    alCambiar({ ...f, variables: vs, preguntar: pr }, `${v}: ${m}`);
  };
  const ponerPregunta = (v: string, cambio: Record<string, unknown>) => {
    const pr = { ...materializar() };
    const actual: Record<string, unknown> = { ...(pr[v] ?? {}), ...cambio };
    for (const k of Object.keys(actual)) if (actual[k] === undefined || actual[k] === "" || actual[k] === false) delete actual[k];
    pr[v] = actual as NonNullable<FBusqueda["preguntar"]>[string];
    alCambiar({ ...f, preguntar: pr }, v);
  };
  return (
    <>
      <Fila etiqueta="Búsqueda" requerida>
        <Selector opciones={(esquema?.busquedas ?? []).map((x) => ({ valor: x.id, etiqueta: x.id }))} valor={f.busqueda} alCambiar={(x) => x && alCambiar({ ...f, busqueda: x }, "Búsqueda")} />
      </Fila>
      <Fila etiqueta="Tabla de los resultados" ayuda="La API no la dice: elígela para que las columnas tengan su tipo (hasta que el inspector la dé sola).">
        <Selector opciones={(esquema?.tablas ?? []).map((t) => ({ valor: t.id, etiqueta: `${t.id}${t.nombre ? ` · ${t.nombre}` : ""}` }))} valor={f.tabla} vacio="Sin indicar" alCambiar={(t) => alCambiar(t ? { ...f, tabla: t } : (({ tabla: _t, ...r }) => r as FBusqueda)(f), "Tabla")} />
      </Fila>
      <Fila etiqueta="Buscar al abrir" ayuda="Si no falta ninguna obligatoria, busca al abrir la página; si no, espera al primer Intro.">
        <input type="checkbox" checked={f.buscarAlAbrir !== false} onChange={(e) => alCambiar({ ...f, buscarAlAbrir: e.target.checked }, "Buscar al abrir")} />
      </Fila>
      {vars.map((v) => {
        const m = modo(v.id);
        const pr = f.preguntar?.[v.id] ?? {};
        return (
          <div key={v.id} className="variable-busqueda">
            <Fila etiqueta={v.id} ayuda={`Tipo en Velneo: ${v.tipo}`} ancho>
              <div className="chips">
                {(
                  [
                    ["fija", "Fija (fórmula)"],
                    ["usuario", "La elige el usuario"],
                    ["nada", "Sin valor"],
                  ] as const
                ).map(([k, t]) => (
                  <button key={k} type="button" className={`chip ${m === k ? "activo" : ""}`} onClick={() => m !== k && ponerModo(v.id, k)}>
                    {t}
                  </button>
                ))}
              </div>
            </Fila>
            {m === "fija" && (
              <Fila etiqueta="Valor" ancho>
                <EntradaFormula valor={String(fijas[v.id] ?? "")} tabla={null} pagina={pagina} alCambiar={(t) => alCambiar({ ...f, variables: { ...fijas, [v.id]: t || "''" } }, v.id)} />
              </Fila>
            )}
            {m === "usuario" && (
              <>
                <Fila etiqueta="Etiqueta">
                  <input className="entrada" value={pr.etiqueta ?? ""} placeholder={etiquetaDeVariable(v.id)} onChange={(e) => ponerPregunta(v.id, { etiqueta: e.target.value })} />
                </Fila>
                <Fila etiqueta="Control">
                  <Selector
                    opciones={Object.entries(CONTROLES_BUSQUEDA).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
                    valor={pr.control}
                    vacio={`Automático (${CONTROLES_BUSQUEDA[controlDeducido(v.id, v.tipo)].toLowerCase()})`}
                    alCambiar={(c) => ponerPregunta(v.id, { control: c })}
                  />
                </Fila>
                {pr.control === "opciones" && (
                  <Fila etiqueta="Opciones" ayuda="Una por línea: valor=texto" ancho>
                    <textarea
                      className="entrada entrada-mono"
                      rows={3}
                      defaultValue={(pr.opciones ?? []).map((o) => `${o.valor}=${o.texto}`).join("\n")}
                      onBlur={(e) =>
                        ponerPregunta(v.id, {
                          opciones: e.target.value
                            .split("\n")
                            .map((l) => l.trim())
                            .filter(Boolean)
                            .map((l) => {
                              const [valor, ...t] = l.split("=");
                              return { valor: valor!.trim(), texto: (t.join("=") || valor!).trim() };
                            }),
                        })
                      }
                    />
                  </Fila>
                )}
                <Fila etiqueta="Obligatoria">
                  <input type="checkbox" checked={!!pr.obligatoria} onChange={(e) => ponerPregunta(v.id, { obligatoria: e.target.checked })} />
                </Fila>
                <Fila etiqueta="Valor inicial" ancho>
                  <EntradaFormula valor={pr.inicial ?? ""} tabla={null} pagina={pagina} alCambiar={(t) => ponerPregunta(v.id, { inicial: t || undefined })} />
                </Fila>
              </>
            )}
          </div>
        );
      })}
      {vars.length > 0 && <div className="prop-ayuda">Las parejas desde-hasta (DESDE_X / HASTA_X, X_INI / X_FIN…) se juntan solas en un rango. Se busca con Intro.</div>}
    </>
  );
}

type MedidaUI = string | number;

/**
 * «Ancho / alto en layout» de Velneo (LIENZO.md §4): automático, fijo en píxeles o proporcional (peso),
 * columnas que ocupa en una rejilla y posición X/Y en un layout libre.
 */
function EditorTamano(p: {
  tipoPadre: string;
  tamano: { ancho?: MedidaUI; alto?: MedidaUI; columnas?: number } | undefined;
  posicion: { x: number; y: number } | undefined;
  alCambiar: (t: unknown) => void;
  alMover: (pos: unknown) => void;
}) {
  const t = p.tamano ?? {};
  const poner = (k: "ancho" | "alto" | "columnas", v: unknown) => {
    const n: Record<string, unknown> = { ...t, [k]: v };
    if (v === undefined || v === "auto") delete n[k];
    p.alCambiar(Object.keys(n).length ? n : undefined);
  };
  const medida = (k: "ancho" | "alto", etiqueta: string) => {
    const v = t[k];
    const modo = v === undefined || v === "auto" ? "auto" : typeof v === "number" ? "fijo" : "proporcional";
    return (
      <Fila etiqueta={etiqueta}>
        <div className="medida">
          <select className="entrada" value={modo} onChange={(e) => poner(k, e.target.value === "auto" ? undefined : e.target.value === "fijo" ? 200 : "1*")}>
            <option value="auto">Automático</option>
            <option value="fijo">Fijo (px)</option>
            {p.tipoPadre !== "libre" && <option value="proporcional">Proporcional</option>}
          </select>
          {modo === "fijo" && <input className="entrada" type="number" min={1} max={4000} value={v as number} onChange={(e) => poner(k, Math.max(1, Number(e.target.value) || 1))} />}
          {modo === "proporcional" && (
            <input className="entrada" type="number" min={0.1} step={0.5} value={Number(String(v).slice(0, -1))} title="Peso: 2 ocupa el doble que 1" onChange={(e) => poner(k, `${Math.max(0.1, Number(e.target.value) || 1)}*`)} />
          )}
        </div>
      </Fila>
    );
  };
  return (
    <>
      {p.tipoPadre !== "vertical" && medida("ancho", "Ancho")}
      {medida("alto", "Alto")}
      {p.tipoPadre === "vertical" && medida("ancho", "Ancho")}
      {p.tipoPadre === "rejilla" && (
        <Fila etiqueta="Columnas que ocupa">
          <input className="entrada" type="number" min={1} max={12} value={t.columnas ?? 1} onChange={(e) => poner("columnas", Number(e.target.value) > 1 ? Number(e.target.value) : undefined)} />
        </Fila>
      )}
      {p.tipoPadre === "libre" && (
        <Fila etiqueta="Posición (X, Y)">
          <div className="medida">
            <input className="entrada" type="number" min={0} value={p.posicion?.x ?? 0} onChange={(e) => p.alMover({ x: Math.max(0, Number(e.target.value) || 0), y: p.posicion?.y ?? 0 })} />
            <input className="entrada" type="number" min={0} value={p.posicion?.y ?? 0} onChange={(e) => p.alMover({ x: p.posicion?.x ?? 0, y: Math.max(0, Number(e.target.value) || 0) })} />
          </div>
        </Fila>
      )}
    </>
  );
}

/** Una rejilla de la página pasa a ser una lista reutilizable de la app (y la rejilla, un uso de ella). */
function ConvertirEnLista(p: { pagina: Pagina; nodo: Nodo }) {
  const { app, hacer, avisar, abrirLista } = useEditor();
  return (
    <div className="convertir-lista">
      <button
        type="button"
        className="boton-secundario"
        title="La guarda como lista de la app (columnas, carga, búsqueda, filtros, vistas y ficha que abre) para usarla en otras páginas"
        onClick={() => {
          const r = convertirEnLista(p.pagina, p.nodo.id, Object.keys(app.app.listas ?? {}));
          if (!r.ok) return avisar({ tipo: "error", texto: r.mensaje });
          hacer(r.operaciones, `Convertir ${p.nodo.id} en lista reutilizable`, { tipo: "nodo", pagina: p.pagina.id, nodo: p.nodo.id });
          if (r.avisos.length) avisar({ tipo: "info", texto: r.avisos.join(" · ") });
          abrirLista(r.id);
        }}
      >
        Convertir en lista reutilizable
      </button>
    </div>
  );
}

/** El uso de una lista pasa a ser una rejilla propia de la página (copia): deja de seguir los cambios de la lista. */
function ConvertirEnCopia(p: { pagina: Pagina; nodo: Nodo }) {
  const { app, hacer, avisar } = useEditor();
  return (
    <div className="convertir-lista">
      <button
        type="button"
        className="boton-secundario"
        title="Copia la lista en esta página como una rejilla normal; los cambios de la lista ya no le llegarán"
        onClick={() => {
          const solo = { ...p.pagina, raiz: { id: "_", tipo: "seccion", hijos: [p.nodo] } } as Pagina;
          const { pagina: e, problemas } = expandirListas(solo, app.app.listas as Record<string, unknown> | undefined);
          const r = e.raiz.hijos?.[0];
          const rejilla = r?.tipo === "seccion" && r.id === `${p.nodo.id}_caja` ? r.hijos?.find((h) => h.id === p.nodo.id) : r;
          if (!rejilla || rejilla.tipo !== "rejilla" || problemas.some((x) => x.nivel === "error")) return avisar({ tipo: "error", texto: problemas[0]?.mensaje ?? "No se ha podido copiar la lista" });
          const { listaOrigen: _o, ...props } = (rejilla.props ?? {}) as Record<string, unknown>;
          const nuevasFuentes = Object.fromEntries(Object.entries(e.fuentes ?? {}).filter(([k]) => !(k in (p.pagina.fuentes ?? {}))));
          const nuevosManejadores = Object.fromEntries(Object.entries(e.manejadores ?? {}).filter(([k]) => !(k in (p.pagina.manejadores ?? {}))));
          const nuevasConexiones = (e.conexiones ?? []).filter((c) => !(p.pagina.conexiones ?? []).includes(c));
          hacer(
            [
              { op: "cambiarNodo", pagina: p.pagina.id, nodo: p.nodo.id, ruta: ["tipo"], valor: "rejilla" },
              { op: "cambiarNodo", pagina: p.pagina.id, nodo: p.nodo.id, ruta: ["props"], valor: props },
              { op: "cambiarPagina", pagina: p.pagina.id, ruta: ["fuentes"], valor: { ...(p.pagina.fuentes ?? {}), ...nuevasFuentes } },
              { op: "cambiarPagina", pagina: p.pagina.id, ruta: ["manejadores"], valor: { ...(p.pagina.manejadores ?? {}), ...nuevosManejadores } },
              { op: "cambiarPagina", pagina: p.pagina.id, ruta: ["conexiones"], valor: [...(p.pagina.conexiones ?? []), ...nuevasConexiones] },
            ],
            `Convertir ${p.nodo.id} en copia`,
            { tipo: "nodo", pagina: p.pagina.id, nodo: p.nodo.id },
          );
        }}
      >
        Convertir en copia (rejilla propia)
      </button>
    </div>
  );
}

/** «Contextos de esta página»: a través de qué contextos mira sus tablas (uno por tabla; el servidor los aplica). */
function ContextosPagina({ pagina }: { pagina: Pagina }) {
  const { app, hacer, setCentro } = useEditor();
  const todos = Object.entries(app.app.contextos ?? {});
  if (!todos.length) return null;
  const propios = new Set(pagina.contextos ?? []);
  const porLista = contextosDePagina(app.app, { ...pagina, contextos: [] });
  return (
    <Grupo titulo="Contextos de datos" contador={propios.size + porLista.length}>
      {todos.map(([id, c]) => (
        <label key={id} className="plan-check" title={porLista.includes(id) ? "Lo pone una lista de la página" : undefined}>
          <input
            type="checkbox"
            aria-label={`Contexto ${c.nombre}`}
            checked={propios.has(id) || porLista.includes(id)}
            disabled={porLista.includes(id)}
            onChange={(e) => {
              const n = e.target.checked ? [...propios, id] : [...propios].filter((x) => x !== id);
              hacer({ op: "cambiarPagina", pagina: pagina.id, ruta: ["contextos"], valor: n.length ? n : undefined }, `Contextos (${pagina.id})`);
            }}
          />{" "}
          {c.nombre} <span className="prop-ayuda">({c.tabla})</span>
        </label>
      ))}
      <div className="prop-ayuda">En esta página, todo lo de esa tabla (listas, ficha, buscadores) solo ve y crea registros del contexto.</div>
      <button type="button" className="boton-secundario" onClick={() => setCentro("contextos")}>
        Gestionar los contextos
      </button>
    </Grupo>
  );
}
