"use client";
/**
 * Controles del panel de propiedades. Cada propiedad se pinta según su `MetaProp` (prop.* en el modelo):
 * el editor no conoce ningún componente concreto.
 */
import { SelectorIcono } from "./selector-icono";
import type { CampoEsquema, EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { columnasMaestro, buscarNodo, controlPorTipo, describirTipo, ETIQUETAS_TIPO, metaDe, parametrosRuta, TIPOS_VARIABLE, VARIABLE_USUARIO, type ColumnaLinea, type FiltroPanel, type SerieGrafico, type MetaProp, type Nodo, type Pagina, type TipoVariable, datosDePlantilla, type PlantillaCorreo } from "@velneo-builder/modelo";
import { AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Plus, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { etiquetaCampo, tablaDeFuente, type ProblemaUbicado } from "@/lib/contexto";
import { useEditor } from "./estado";
import { EntradaFormula } from "./formula";
import { EditorJson, EditorSeries, GaleriaGraficos } from "./controles-graficos";
import { EditorFiltrosPanel } from "./controles-filtros";
import { EditorEntradasObjeto, EditorSalidasObjeto, SelectorManejadorObjeto, SelectorVariableObjeto } from "./controles-objetos";

export { EntradaFormula };

export interface EntornoProp {
  pagina: Pagina;
  /** Tabla de los #CAMPO disponibles en esta propiedad (ficha o fila), si la hay. */
  tabla: TablaEsquema | null;
  /** Valores de las propiedades hermanas (para `propFuente`). */
  hermanas: Record<string, unknown>;
  problemas: ProblemaUbicado[];
  /** Más cosas para el autocompletado de fórmulas (variables locales, resultado.x…). */
  extra?: { texto: string; detalle: string }[];
  /** Manejador al que pertenece la instrucción (para sus variables locales). */
  manejador?: string;
  /** Rejilla del «Interfaz: Procesar» que contiene la instrucción (para «Modificar campo»). */
  procesar?: string | null;
}

// ---------------------------------------------------------------- envoltorio de una propiedad

export function Fila(props: { etiqueta: string; ayuda?: string | undefined; requerida?: boolean; problemas?: ProblemaUbicado[]; children: ReactNode; ancho?: boolean }) {
  const id = useId();
  const idEtiqueta = `${id}-etiqueta`;
  // La etiqueta nombra el primer control de dentro (campo, selector, interruptor…), sea cual sea: antes apuntaba
  // a un div y los campos del panel no tenían nombre para un lector de pantalla.
  useEffect(() => {
    const el = document.getElementById(id)?.querySelector<HTMLElement>("input, textarea, select, [role=combobox], [role=switch], [role=radiogroup]");
    if (el && !el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby")) el.setAttribute("aria-labelledby", idEtiqueta);
  });
  return (
    <div className={`prop ${props.ancho ? "prop-ancha" : ""}`}>
      <label className="prop-etiqueta" id={idEtiqueta} title={props.ayuda}>
        {props.etiqueta}
        {props.requerida && <span className="prop-requerida">*</span>}
      </label>
      <div className="prop-control" id={id}>
        {props.children}
      </div>
      {props.ayuda && <div className="prop-ayuda">{props.ayuda}</div>}
      {props.problemas?.map((p, i) => (
        <div key={i} className={`prop-problema prop-problema-${p.nivel}`}>
          <AlertCircle size={12} /> {p.mensaje}
        </div>
      ))}
    </div>
  );
}

/** Pinta la propiedad `nombre` según su meta. `alCambiar(undefined)` la quita (vuelve al valor por defecto). */
export function EditorPropiedad(props: { nombre: string; meta: MetaProp; valor: unknown; alCambiar: (v: unknown) => void; entorno: EntornoProp }) {
  const { meta, valor, alCambiar, entorno } = props;
  const { app, esquema, hacer, abrirLista } = useEditor();
  const ed = meta.editor;
  const problemas = entorno.problemas;
  const comun = { etiqueta: meta.etiqueta, ayuda: meta.ayuda, requerida: meta.requerida, problemas };

  switch (ed.control) {
    case "texto":
      return (
        <Fila {...comun}>
          <CampoTexto valor={valor} defecto={meta.defecto} multilinea={!!ed.multilinea} placeholder={ed.placeholder} alCambiar={(t) => alCambiar(t === "" && !meta.requerida ? undefined : t)} />
        </Fila>
      );
    case "numero":
      return (
        <Fila {...comun}>
          <input
            className="entrada entrada-numero"
            inputMode="decimal"
            value={valor === undefined || valor === null ? "" : String(valor)}
            placeholder={meta.defecto !== undefined ? String(meta.defecto) : ""}
            onChange={(e) => {
              const t = e.target.value.replace(",", ".");
              if (t === "") return alCambiar(undefined);
              const n = Number(t);
              if (Number.isFinite(n)) alCambiar(ed.entero ? Math.round(n) : n);
            }}
          />
        </Fila>
      );
    case "booleano":
      return (
        <Fila {...comun}>
          <Interruptor activo={valor === undefined ? meta.defecto === true : valor === true} alCambiar={(b) => alCambiar(b === meta.defecto ? undefined : b)} />
        </Fila>
      );
    case "opciones":
      return (
        <Fila {...comun}>
          <Segmentado opciones={ed.opciones} valor={(valor as string | undefined) ?? (meta.defecto as string | undefined)} alCambiar={(v) => alCambiar(v === meta.defecto ? undefined : v)} />
        </Fila>
      );
    case "formula":
      return (
        <Fila {...comun} ancho>
          <EntradaFormula
            titulo={meta.etiqueta}
            valor={typeof valor === "string" ? valor : valor === undefined || valor === null ? "" : String(valor)}
            tabla={entorno.tabla}
            pagina={entorno.pagina}
            {...(entorno.extra ? { extra: entorno.extra } : {})}
            alCambiar={(t) => alCambiar(t === "" ? (meta.requerida ? "" : undefined) : t)}
          />
        </Fila>
      );
    case "campo": {
      const tabla =
        ed.de === "ficha"
          ? entorno.tabla
          : "propTabla" in ed.de
            ? (esquema?.tablas.find((t) => t.id === entorno.hermanas[(ed.de as { propTabla: string }).propTabla]) ?? null)
            : tablaDeFuente(entorno.pagina, entorno.hermanas[ed.de.propFuente], esquema);
      return (
        <Fila {...comun}>
          <SelectorCampo tabla={tabla} valor={valor as string | undefined} alCambiar={(c) => alCambiar(c)} />
        </Fila>
      );
    }
    case "fuente": {
      const nombres = Object.entries(entorno.pagina.fuentes ?? {})
        .filter(([, f]) => !ed.tipos || ed.tipos.includes(f.tipo))
        .map(([k, f]) => ({ valor: k, etiqueta: `${k} · ${f.tipo === "busqueda" ? `búsqueda ${f.busqueda}` : `${f.tipo} de ${f.tabla}`}` }));
      return (
        <Fila {...comun}>
          <Selector opciones={nombres} valor={valor as string | undefined} vacio="Elige una fuente…" alCambiar={alCambiar} />
          {nombres.length === 0 && <div className="prop-ayuda">La página no tiene fuentes de este tipo: créalas en las propiedades de la página.</div>}
        </Fila>
      );
    }
    case "icono":
      return (
        <Fila {...comun}>
          <SelectorIcono valor={valor as string | undefined} alCambiar={(v) => alCambiar(v || undefined)} />
        </Fila>
      );
    case "pagina": {
      return (
        <Fila {...comun}>
          <Selector opciones={app.paginas.filter((p) => p.tipo !== "formulario").map((p) => ({ valor: p.id, etiqueta: `${p.titulo ?? p.id} · ${p.ruta}` }))} valor={valor as string | undefined} vacio="Elige una página…" alCambiar={alCambiar} />
        </Fila>
      );
    }
    case "formularioApp": {
      // Formularios reutilizables de la app (no el propio: no se puede usar dentro de sí mismo).
      const lista = app.paginas.filter((p) => p.tipo === "formulario" && p.id !== entorno.pagina.id);
      const elegido = lista.find((p) => p.id === valor);
      return (
        <Fila {...comun}>
          <Selector opciones={lista.map((p) => ({ valor: p.id, etiqueta: `${p.titulo ?? p.id}${p.tabla ? ` · ${p.tabla}` : ""}` }))} valor={(valor as string | undefined) || undefined} vacio="(contenido puesto aquí)" alCambiar={(v) => alCambiar(v ?? "")} />
          {elegido?.descripcion && <div className="prop-ayuda">{elegido.descripcion}</div>}
        </Fila>
      );
    }
    case "listaReutilizable": {
      // Listas reutilizables de la app (pestaña «Listas»): elegir una y abrirla para editarla.
      const listas = (app.app.listas ?? {}) as Record<string, { nombre: string; tabla: string; descripcion?: string }>;
      const elegida = typeof valor === "string" ? listas[valor] : undefined;
      return (
        <Fila {...comun}>
          <Selector opciones={Object.entries(listas).map(([k, l]) => ({ valor: k, etiqueta: `${l.nombre} · ${l.tabla}` }))} valor={(valor as string | undefined) || undefined} vacio="(elige una lista)" alCambiar={(v) => alCambiar(v ?? "")} />
          {elegida?.descripcion && <div className="prop-ayuda">{elegida.descripcion}</div>}
          {elegida && (
            <button type="button" className="boton-texto" onClick={() => abrirLista(valor as string)} title="Columnas, qué trae al abrirse, búsqueda, filtros y vistas (afecta a todas las páginas que la usan)">
              Abrir la lista
            </button>
          )}
        </Fila>
      );
    }
    case "informe": {
      // Informes de la app (pestaña «Informes»).
      const informes = (app.app.informes ?? {}) as Record<string, { nombre?: string; descripcion?: string }>;
      const elegido = typeof valor === "string" ? informes[valor] : undefined;
      return (
        <Fila {...comun}>
          <Selector opciones={Object.entries(informes).map(([k, x]) => ({ valor: k, etiqueta: x.nombre ?? k }))} valor={(valor as string | undefined) || undefined} vacio="(elige un informe)" alCambiar={(v) => alCambiar(v ?? "")} />
          {elegido?.descripcion && <div className="prop-ayuda">{elegido.descripcion}</div>}
        </Fila>
      );
    }
    case "plantillaCorreo": {
      // Plantillas de correo de la app (vista «Correos»).
      const pls = ((app.app.correos as { plantillas?: Record<string, { nombre?: string; tabla?: string }> } | undefined)?.plantillas ?? {}) as Record<string, { nombre?: string; tabla?: string }>;
      const elegida = typeof valor === "string" ? pls[valor] : undefined;
      return (
        <Fila {...comun}>
          <Selector opciones={Object.entries(pls).map(([k, x]) => ({ valor: k, etiqueta: x.nombre ?? k }))} valor={(valor as string | undefined) || undefined} vacio="(elige una plantilla)" alCambiar={(v) => alCambiar(v ?? "")} />
          {elegida?.tabla && <div className="prop-ayuda">Registro de {elegida.tabla}: pon su clave en «Registro (clave)».</div>}
          {!Object.keys(pls).length && <div className="prop-ayuda">La app aún no tiene plantillas: créalas en «Correos».</div>}
        </Fila>
      );
    }
    case "datosCorreo": {
      const pl = ((app.app.correos as { plantillas?: Record<string, unknown> } | undefined)?.plantillas ?? {})[entorno.hermanas[ed.propPlantilla] as string] as PlantillaCorreo | undefined;
      const lista = pl ? datosDePlantilla(pl) : [];
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      if (!lista.length) return null;
      return (
        <Fila {...comun} ancho>
          {lista.map((k) => (
            <div key={k} className="argumento">
              <span className="argumento-nombre" title={`datos.${k} en la plantilla`}>
                {k}
              </span>
              <EntradaFormula
                titulo={`Dato ${k}`}
                valor={typeof actual[k] === "string" ? (actual[k] as string) : actual[k] === undefined ? "" : String(actual[k])}
                tabla={entorno.tabla}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[k];
                  else n[k] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
        </Fila>
      );
    }
    case "parametrosInforme": {
      const inf = ((app.app.informes ?? {}) as Record<string, { parametros?: Record<string, { tipo?: string; obligatorio?: boolean; etiqueta?: string }> }>)[entorno.hermanas[ed.propInforme] as string];
      const lista = Object.entries(inf?.parametros ?? {});
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      if (!lista.length) return null;
      return (
        <Fila {...comun} ancho>
          {lista.map(([k, d]) => (
            <div key={k} className="argumento">
              <span className="argumento-nombre" title={`${d.etiqueta ?? k} · ${d.tipo ?? "texto"}${d.obligatorio ? " · obligatorio" : ""}`}>
                {k}
                {d.obligatorio && <span className="prop-requerida">*</span>}
              </span>
              <EntradaFormula
                titulo={`Parámetro ${k}`}
                valor={typeof actual[k] === "string" ? (actual[k] as string) : actual[k] === undefined ? "" : String(actual[k])}
                tabla={null}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[k];
                  else n[k] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
        </Fila>
      );
    }
    case "entradasLista": {
      const l = ((app.app.listas ?? {}) as Record<string, { entradas?: Record<string, { tipo: string; obligatoria?: boolean }> }>)[entorno.hermanas[ed.propLista] as string];
      const entradas = Object.entries(l?.entradas ?? {});
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      if (!entradas.length) return null;
      return (
        <Fila {...comun} ancho>
          {entradas.map(([k, d]) => (
            <div key={k} className="argumento">
              <span className="argumento-nombre" title={`${d.tipo}${d.obligatoria ? " · obligatoria" : ""}`}>
                {k}
                {d.obligatoria && <span className="prop-requerida">*</span>}
              </span>
              <EntradaFormula
                titulo={`Entrada ${k}`}
                valor={typeof actual[k] === "string" ? (actual[k] as string) : actual[k] === undefined ? "" : String(actual[k])}
                tabla={null}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[k];
                  else n[k] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
        </Fila>
      );
    }
    case "entradasFormulario": {
      const f = app.paginas.find((x) => x.id === entorno.hermanas[ed.propFormulario] && x.tipo === "formulario");
      const entradas = Object.entries(f?.variables ?? {}).filter(([, d]) => d.entrada);
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      if (!entradas.length) return null;
      return (
        <Fila {...comun} ancho>
          {entradas.map(([k, d]) => (
            <div key={k} className="argumento">
              <span className="argumento-nombre" title={`${d.tipo}${d.obligatoria ? " · obligatoria" : ""}${d.inicial !== undefined ? ` · si no: ${d.inicial}` : ""}`}>
                {k}
                {d.obligatoria && <span className="prop-requerida">*</span>}
              </span>
              <EntradaFormula
                titulo={`Entrada ${k}`}
                valor={typeof actual[k] === "string" ? (actual[k] as string) : actual[k] === undefined ? "" : String(actual[k])}
                tabla={null}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[k];
                  else n[k] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
        </Fila>
      );
    }
    case "roles":
      return (
        <Fila {...comun}>
          <SelectorRoles valor={valor as string[] | undefined} alCambiar={(r) => alCambiar(r.length ? r : undefined)} />
        </Fila>
      );
    case "control": {
      const nodos: Nodo[] = [];
      const padre = ed.propPadre ? entorno.hermanas[ed.propPadre] : undefined;
      const ver = (n: Nodo, p: Nodo | null) => {
        if ((!ed.tipos || ed.tipos.includes(n.tipo)) && (!ed.propPadre || p?.id === padre)) nodos.push(n);
        (n.hijos ?? []).forEach((h) => ver(h, n));
      };
      ver(entorno.pagina.raiz, null);
      return (
        <Fila {...comun}>
          <Selector opciones={nodos.map((n) => ({ valor: n.id, etiqueta: `${n.id} · ${n.tipo}` }))} valor={valor as string | undefined} vacio="Elige un control…" alCambiar={alCambiar} />
        </Fila>
      );
    }
    case "variable": {
      if (ed.ambito === "sesion") {
        const vars = Object.keys(app.app.sesion?.variables ?? {});
        return (
          <Fila {...comun}>
            <Selector opciones={vars.map((v) => ({ valor: v, etiqueta: `$${v}` }))} valor={valor as string | undefined} vacio="Elige una variable de sesión…" alCambiar={alCambiar} />
            {vars.length === 0 && <div className="prop-ayuda">La app no declara variables de sesión (app › sesión).</div>}
          </Fila>
        );
      }
      return <ElegirVariable nombre={typeof valor === "string" ? valor : ""} entorno={entorno} comun={comun} alCambiar={alCambiar} />;
    }
    case "proceso":
      return (
        <Fila {...comun}>
          <Selector opciones={(esquema?.procesos ?? []).map((x) => ({ valor: x.id, etiqueta: x.id }))} valor={(valor as string | undefined) || undefined} vacio="Elige un proceso…" alCambiar={(v) => alCambiar(v ?? "")} />
          {!esquema && <div className="prop-ayuda">Sin esquema no se pueden listar los procesos.</div>}
        </Fila>
      );
    case "destinoFicheros": {
      const doc = app.app.documentos;
      const destinos = Object.entries(doc?.destinos ?? {}).filter(([, d]) => !ed.solo || d.tipo === ed.solo);
      return (
        <Fila {...comun}>
          <Selector
            opciones={destinos.map(([id, d]) => ({ valor: id, etiqueta: `${id} · ${d.tipo === "disco" ? "disco del servidor" : "gestor documental"}${id === doc?.porDefecto ? " (por defecto)" : ""}` }))}
            valor={(valor as string | undefined) || undefined}
            vacio={doc ? `Por defecto (${doc.porDefecto})` : "Por defecto"}
            alCambiar={(v) => alCambiar(v ?? "")}
          />
          {!doc && <div className="prop-ayuda">La app no declara dónde van los ficheros (app.json › documentos).</div>}
        </Fila>
      );
    }
    case "carpetaDisco": {
      const doc = app.app.documentos;
      const idDestino = (entorno.hermanas[ed.propDestino] as string | undefined) || doc?.porDefecto;
      const destino = idDestino ? doc?.destinos[idDestino] : undefined;
      const carpetas = destino?.tipo === "disco" ? Object.entries(destino.carpetas) : [];
      return (
        <Fila {...comun}>
          <Selector
            opciones={carpetas.map(([id, c]) => ({ valor: id, etiqueta: c.descripcion ? `${id} · ${c.descripcion}` : id }))}
            valor={(valor as string | undefined) || undefined}
            vacio={destino?.tipo === "proceso" ? "Sin carpeta (gestor documental)" : "Elige una carpeta…"}
            alCambiar={(v) => alCambiar(v ?? "")}
          />
          {!doc && <div className="prop-ayuda">Declara las carpetas en app.json › documentos.</div>}
        </Fila>
      );
    }
    case "tabla":
      return (
        <Fila {...comun}>
          <Selector opciones={(esquema?.tablas ?? []).map((t) => ({ valor: t.id, etiqueta: `${t.id} · ${t.nombre}` }))} valor={(valor as string | undefined) || undefined} vacio="Elige una tabla…" alCambiar={(v) => alCambiar(v ?? "")} />
          {!esquema && <div className="prop-ayuda">Sin esquema no se pueden listar las tablas.</div>}
        </Fila>
      );
    case "tablaEstatica": {
      const t = esquema?.tablasEstaticas.find((x) => x.id === valor);
      return (
        <Fila {...comun}>
          <Selector opciones={(esquema?.tablasEstaticas ?? []).map((x) => ({ valor: x.id, etiqueta: `${x.id} · ${x.nombre} (${x.items.length})` }))} valor={(valor as string | undefined) || undefined} vacio="Elige una tabla estática…" alCambiar={(v) => alCambiar(v ?? "")} />
          {t && (
            <div className="chips chips-estatica" aria-label="Elementos">
              {t.items.slice(0, 12).map((i) => (
                <span key={i.id} className="chip-mini" title={i.id}>
                  {i.nombre}
                </span>
              ))}
              {t.items.length > 12 && <span className="chip-mini">+{t.items.length - 12}</span>}
            </div>
          )}
          {esquema && !esquema.tablasEstaticas.length && <div className="prop-ayuda">La instancia no tiene tablas estáticas con acceso web.</div>}
        </Fila>
      );
    }
    case "busqueda":
      return (
        <Fila {...comun}>
          <Selector opciones={(esquema?.busquedas ?? []).map((x) => ({ valor: x.id, etiqueta: x.id }))} valor={(valor as string | undefined) || undefined} vacio="Elige una búsqueda…" alCambiar={(v) => alCambiar(v ?? "")} />
          {!esquema && <div className="prop-ayuda">Sin esquema no se pueden listar las búsquedas.</div>}
        </Fila>
      );
    case "entradasObjeto":
      return <EditorEntradasObjeto valor={valor} entorno={entorno} comun={comun} alCambiar={alCambiar} />;
    case "salidasObjeto":
      return <EditorSalidasObjeto valor={valor} entorno={entorno} comun={comun} alCambiar={alCambiar} />;
    case "manejadorObjeto":
      return <SelectorManejadorObjeto valor={valor} entorno={entorno} comun={comun} alCambiar={alCambiar} />;
    case "variableObjeto":
      return <SelectorVariableObjeto valor={valor} sentido={ed.sentido} entorno={entorno} comun={comun} alCambiar={alCambiar} />;
    case "argumentos": {
      const proc = (ed.de === "busqueda" ? esquema?.busquedas : esquema?.procesos)?.find((x) => x.id === entorno.hermanas[ed.propProceso]);
      const vars = (proc?.variables ?? []).filter((v) => v.id !== VARIABLE_USUARIO);
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      if (!proc) return null;
      return (
        <Fila {...comun} ancho>
          {proc.variables.some((v) => v.id === VARIABLE_USUARIO) && <div className="prop-ayuda">{VARIABLE_USUARIO} se rellena sola con el usuario de la sesión.</div>}
          {vars.length === 0 && <div className="prop-ayuda">{ed.de === "busqueda" ? "La búsqueda" : "El proceso"} no tiene variables de entrada.</div>}
          {vars.map((v) => (
            <div key={v.id} className="argumento">
              <span className="argumento-nombre" title={v.tipo}>
                {v.id}
              </span>
              <EntradaFormula
                titulo={`${proc.id} · ${v.id}`}
                valor={typeof actual[v.id] === "string" ? (actual[v.id] as string) : actual[v.id] === undefined ? "" : String(actual[v.id])}
                tabla={entorno.tabla}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[v.id];
                  else n[v.id] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
        </Fila>
      );
    }
    case "componentePropio": {
      const defs = Object.entries(app.app.componentes ?? {});
      return (
        <Fila {...comun}>
          <Selector opciones={defs.map(([k, d]) => ({ valor: k, etiqueta: `${d.nombre} · ${d.tipo === "html" ? "HTML" : "compuesto"}` }))} valor={(valor as string | undefined) || undefined} vacio="Elige un componente propio…" alCambiar={(v) => alCambiar(v ?? "")} />
          {!defs.length && <div className="prop-ayuda">La app no tiene componentes propios: pídeselos a la IA o créalos en «Propios».</div>}
        </Fila>
      );
    }
    case "valoresPropio": {
      const def = app.app.componentes?.[String(entorno.hermanas[ed.propComponente] ?? "")];
      if (!def) return null;
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      const poner = (k: string, v: unknown) => {
        const n = { ...actual };
        if (v === undefined || v === "") delete n[k];
        else n[k] = v;
        alCambiar(n);
      };
      const entradas = Object.entries(def.propiedades ?? {});
      if (!entradas.length) return null;
      return (
        <Fila {...comun} ancho>
          {entradas.map(([k, pr]) => {
            const v = actual[k];
            let control: ReactNode;
            if (pr.tipo === "booleano") control = <input type="checkbox" checked={v === undefined ? pr.defecto === true : v === true} onChange={(e) => poner(k, e.target.checked)} aria-label={pr.etiqueta} />;
            else if (pr.tipo === "numero")
              control = <input className="entrada entrada-numero" inputMode="decimal" aria-label={pr.etiqueta} value={typeof v === "number" ? String(v) : ""} placeholder={pr.defecto !== undefined ? String(pr.defecto) : ""} onChange={(e) => poner(k, e.target.value === "" || Number.isNaN(Number(e.target.value.replace(",", "."))) ? undefined : Number(e.target.value.replace(",", ".")))} />;
            else if (pr.tipo === "opciones") control = <Selector opciones={(pr.opciones ?? []).map((o) => ({ valor: o, etiqueta: o }))} valor={typeof v === "string" ? v : undefined} vacio={pr.defecto !== undefined ? String(pr.defecto) : "Elige…"} alCambiar={(x) => poner(k, x)} />;
            else if (pr.tipo === "fuente")
              control = <Selector opciones={Object.entries(entorno.pagina.fuentes ?? {}).map(([f, x]) => ({ valor: f, etiqueta: `${f} · ${x.tipo}` }))} valor={typeof v === "string" ? v : undefined} vacio="Elige una fuente…" alCambiar={(x) => poner(k, x)} />;
            else if (pr.tipo === "campo") control = <SelectorCampo tabla={tablaDeFuente(entorno.pagina, actual[pr.deFuente ?? ""], esquema)} valor={typeof v === "string" ? v : undefined} alCambiar={(x) => poner(k, x)} />;
            else if (pr.tipo === "icono") control = <SelectorIcono valor={typeof v === "string" ? v : undefined} alCambiar={(x) => poner(k, x || undefined)} />;
            else if (pr.tipo === "formula")
              control = <EntradaFormula titulo={`${def.nombre} · ${pr.etiqueta}`} valor={typeof v === "string" ? v : ""} tabla={entorno.tabla} pagina={entorno.pagina} {...(entorno.extra ? { extra: entorno.extra } : {})} alCambiar={(t) => poner(k, t)} />;
            else control = <CampoTexto valor={v} defecto={pr.defecto} multilinea={false} placeholder={undefined} alCambiar={(t) => poner(k, t)} />;
            return (
              <div key={k} className="argumento" title={pr.ayuda}>
                <span className="argumento-nombre">
                  {pr.etiqueta}
                  {pr.requerida && <span className="prop-requerida">*</span>}
                </span>
                {control}
              </div>
            );
          })}
        </Fila>
      );
    }
    case "comandoPropio": {
      const cmds = Object.entries(app.app.comandos ?? {});
      return (
        <Fila {...comun}>
          <Selector opciones={cmds.map(([k, c]) => ({ valor: k, etiqueta: `${k} · ${c.nombre}` }))} valor={(valor as string | undefined) || undefined} vacio="Elige un comando propio…" alCambiar={(v) => alCambiar(v ?? "")} />
          {!cmds.length && <div className="prop-ayuda">La app no tiene comandos propios.</div>}
        </Fila>
      );
    }
    case "argumentosComando": {
      const cmd = app.app.comandos?.[String(entorno.hermanas[ed.propComando] ?? "")];
      if (!cmd) return null;
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      return (
        <Fila {...comun} ancho>
          {Object.entries(cmd.parametros ?? {}).map(([k, x]) => (
            <div key={k} className="argumento">
              <span className="argumento-nombre" title={x.tipo}>
                {x.etiqueta ?? k}
                {x.requerido && <span className="prop-requerida">*</span>}
              </span>
              <EntradaFormula
                titulo={`${cmd.nombre} · ${k}`}
                valor={typeof actual[k] === "string" ? (actual[k] as string) : ""}
                tabla={entorno.tabla}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[k];
                  else n[k] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
          {cmd.salida && <div className="prop-ayuda">Devuelve {cmd.salida}.</div>}
        </Fila>
      );
    }
    case "parametrosRuta": {
      const destino = app.paginas.find((x) => x.id === entorno.hermanas[ed.propPagina]);
      const nombres = destino ? parametrosRuta(destino.ruta) : [];
      const actual = (valor as Record<string, unknown> | undefined) ?? {};
      if (!nombres.length) return null;
      return (
        <Fila {...comun} ancho>
          {nombres.map((k) => (
            <div key={k} className="argumento">
              <span className="argumento-nombre" title={destino!.ruta.includes(`:${k}?`) ? "Opcional" : "Obligatorio"}>
                {k}
                {!destino!.ruta.includes(`:${k}?`) && <span className="prop-requerida">*</span>}
              </span>
              <EntradaFormula
                titulo={`Parámetro ${k}`}
                valor={typeof actual[k] === "string" ? (actual[k] as string) : actual[k] === undefined ? "" : String(actual[k])}
                tabla={entorno.tabla}
                pagina={entorno.pagina}
                {...(entorno.extra ? { extra: entorno.extra } : {})}
                alCambiar={(t) => {
                  const n = { ...actual };
                  if (t === "") delete n[k];
                  else n[k] = t;
                  alCambiar(n);
                }}
              />
            </div>
          ))}
        </Fila>
      );
    }
    case "fuentesPagina": {
      const sel = (valor as string[] | undefined) ?? [];
      return (
        <Fila {...comun}>
          <div className="chips">
            {Object.keys(entorno.pagina.fuentes ?? {}).map((f) => (
              <button
                key={f}
                type="button"
                className={`chip ${sel.includes(f) ? "activo" : ""}`}
                onClick={() => {
                  const l = sel.includes(f) ? sel.filter((x) => x !== f) : [...sel, f];
                  alCambiar(l.length ? l : undefined);
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </Fila>
      );
    }
    case "manejador":
      return (
        <Fila {...comun}>
          <Selector opciones={Object.keys(entorno.pagina.manejadores ?? {}).map((m) => ({ valor: m, etiqueta: m }))} valor={valor as string | undefined} vacio="Elige un manejador…" alCambiar={alCambiar} />
        </Fila>
      );
    case "columnas":
      return (
        <Fila {...comun} ancho>
          <EditorColumnas valor={(valor as Columna[] | undefined) ?? []} tabla={tablaDeFuente(entorno.pagina, entorno.hermanas[ed.propFuente], esquema)} alCambiar={alCambiar} />
        </Fila>
      );
    case "filtrosPanel":
      return (
        <Fila {...comun} ancho>
          <EditorFiltrosPanel valor={(valor as FiltroPanel[] | undefined) ?? []} pagina={entorno.pagina} esquema={esquema} alCambiar={alCambiar} />
        </Fila>
      );
    case "columnasLinea": {
      const tabla = esquema?.tablas.find((t) => t.id === entorno.hermanas[ed.propTabla]) ?? null;
      return (
        <Fila {...comun} ancho>
          <EditorColumnasLinea valor={(valor as ColumnaLinea[] | undefined) ?? []} tabla={tabla} tablas={esquema?.tablas ?? []} pagina={entorno.pagina} tablaFicha={entorno.tabla} alCambiar={(v) => alCambiar(v)} />
        </Fila>
      );
    }
    case "campos": {
      const tabla = ed.deTabla ? (esquema?.tablas.find((t) => t.id === entorno.hermanas[ed.propFuente]) ?? null) : tablaDeFuente(entorno.pagina, entorno.hermanas[ed.propFuente], esquema);
      const fuente = entorno.pagina.fuentes?.[entorno.hermanas[ed.propFuente] as string];
      if (fuente?.tipo === "busqueda") {
        return (
          <Fila {...comun}>
            <div className="prop-ayuda">Una búsqueda de Velneo no admite filtros ni orden del usuario: se filtra con sus variables.</div>
          </Fila>
        );
      }
      return (
        <Fila {...comun} ancho>
          <EditorCampos valor={(valor as string[] | undefined) ?? []} tabla={tabla} solo={ed.solo} alCambiar={(l) => alCambiar(l.length ? l : undefined)} />
        </Fila>
      );
    }
    case "valoresCampos":
      return (
        <Fila {...comun} ancho>
          <EditorValoresCampos
            valor={(valor as Record<string, unknown> | undefined) ?? {}}
            tabla={ed.de === "procesar" && entorno.procesar ? tablaDeValores("procesar", entorno, esquema) : entorno.tabla}
            pagina={entorno.pagina}
            {...(ed.de !== "ficha" ? { tablaCampos: ed.de === "procesar" && !entorno.procesar ? entorno.tabla : tablaDeValores(ed.de, entorno, esquema), nuevo: (campo: string) => (typeof ed.de === "object" && "propControl" in ed.de ? "''" : `#${campo}`) } : {})}
            {...(ed.de === "procesar" && !entorno.procesar && !entorno.tabla ? { aviso: "Pon esta línea dentro de «Por cada ficha» de un «Interfaz: Procesar», o en un evento de una ficha: de ahí salen los campos." } : {})}
            alCambiar={(m) => alCambiar(Object.keys(m).length ? m : undefined)}
          />
        </Fila>
      );
    case "tipoGrafico":
      return (
        <Fila {...comun} ancho>
          <GaleriaGraficos valor={typeof valor === "string" ? valor : String(meta.defecto ?? "barras")} alCambiar={alCambiar} />
        </Fila>
      );
    case "seriesGrafico":
      return (
        <Fila {...comun} ancho>
          <EditorSeries valor={(valor as SerieGrafico[] | undefined) ?? []} tabla={tablaDeFuente(entorno.pagina, entorno.hermanas[ed.propFuente], esquema)} tipo={String(entorno.hermanas.tipoGrafico ?? "")} alCambiar={alCambiar} />
        </Fila>
      );
    case "json":
      return (
        <Fila {...comun} ancho>
          <EditorJson key={ed.propTipo ? String(entorno.hermanas[ed.propTipo]) : "json"} valor={typeof valor === "string" ? valor : ""} tipo={ed.propTipo ? String(entorno.hermanas[ed.propTipo] ?? "") : undefined} alCambiar={alCambiar} />
        </Fila>
      );
    case "lista":
      return (
        <Fila {...comun} ancho>
          <EditorLista valor={(valor as Record<string, unknown>[] | undefined) ?? []} control={ed} entorno={entorno} alCambiar={(l) => alCambiar(l.length ? l : undefined)} />
        </Fila>
      );
  }
}

// ---------------------------------------------------------------- controles básicos

function CampoTexto(p: { valor: unknown; defecto: unknown; multilinea: boolean; placeholder: string | undefined; alCambiar: (t: string) => void }) {
  const valor = typeof p.valor === "string" ? p.valor : "";
  const placeholder = p.placeholder ?? (typeof p.defecto === "string" ? p.defecto : "");
  return p.multilinea ? (
    <textarea className="entrada" rows={3} value={valor} placeholder={placeholder} onChange={(e) => p.alCambiar(e.target.value)} />
  ) : (
    <input className="entrada" value={valor} placeholder={placeholder} onChange={(e) => p.alCambiar(e.target.value)} />
  );
}

export function Interruptor(p: { activo: boolean; alCambiar: (b: boolean) => void; etiqueta?: string }) {
  return (
    <button type="button" role="switch" aria-checked={p.activo} aria-label={p.etiqueta} className={`interruptor ${p.activo ? "activo" : ""}`} onClick={() => p.alCambiar(!p.activo)}>
      <span />
    </button>
  );
}

function Segmentado(p: { opciones: readonly { valor: string; etiqueta: string }[]; valor: string | undefined; alCambiar: (v: string) => void }) {
  if (p.opciones.length > 4) return <Selector opciones={p.opciones} valor={p.valor} alCambiar={(v) => v && p.alCambiar(v)} />;
  return (
    <div className="segmentado" role="radiogroup">
      {p.opciones.map((o) => (
        <button key={o.valor} type="button" role="radio" aria-checked={p.valor === o.valor} className={p.valor === o.valor ? "activo" : ""} onClick={() => p.alCambiar(o.valor)}>
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

/**
 * Selector propio del editor (UX-EDITOR-Y-APP.md §1.3, paso U6): un botón con la opción elegida que abre una lista
 * con búsqueda (si hay más de 7 opciones). Teclado: ↑↓, Intro, Esc y escribir para filtrar. La lista va en un
 * portal con posición fija para que no la recorten los paneles con desplazamiento.
 */
export function Selector(p: { opciones: readonly { valor: string; etiqueta: string }[]; valor: string | undefined; vacio?: string; alCambiar: (v: string | undefined) => void; etiqueta?: string }) {
  const conocido = p.valor === undefined || p.opciones.some((o) => o.valor === p.valor);
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [marcado, setMarcado] = useState(0);
  const [caja, setCaja] = useState<{ x: number; y: number; w: number; arriba: boolean } | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const id = useId();
  const todas = [{ valor: "", etiqueta: p.vacio ?? "—" }, ...(conocido ? [] : [{ valor: p.valor!, etiqueta: `${p.valor} (no existe)` }]), ...p.opciones];
  const f = q.trim().toLowerCase();
  const visibles = f ? todas.filter((o) => o.valor !== "" && (o.etiqueta.toLowerCase().includes(f) || o.valor.toLowerCase().includes(f))) : todas;
  const conBusqueda = todas.length > 8;
  const elegida = todas.find((o) => o.valor === (p.valor ?? ""));

  const abrir = () => {
    const r = boton.current!.getBoundingClientRect();
    const alto = Math.min(320, todas.length * 32 + (conBusqueda ? 48 : 8));
    const arriba = r.bottom + alto + 8 > window.innerHeight && r.top > alto + 8;
    setCaja({ x: r.left, y: arriba ? r.top - 4 : r.bottom + 4, w: Math.max(r.width, 220), arriba });
    setQ("");
    setMarcado(Math.max(0, todas.findIndex((o) => o.valor === (p.valor ?? ""))));
    setAbierto(true);
  };
  const cerrar = (foco = true) => {
    setAbierto(false);
    if (foco) setTimeout(() => boton.current?.focus(), 0);
  };
  const elegir = (v: string) => {
    p.alCambiar(v || undefined);
    cerrar();
  };
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!lista.current?.contains(t) && !boton.current?.contains(t)) cerrar(false);
    };
    const mover = () => cerrar(false);
    document.addEventListener("pointerdown", fuera);
    window.addEventListener("resize", mover);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      window.removeEventListener("resize", mover);
    };
  }, [abierto]);
  useEffect(() => setMarcado(0), [f]);
  useEffect(() => {
    lista.current?.querySelector(`[data-i="${marcado}"]`)?.scrollIntoView({ block: "nearest" });
  }, [marcado, abierto]);
  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!abierto) return abrir();
      setMarcado((m) => Math.min(visibles.length - 1, m + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMarcado((m) => Math.max(0, m - 1));
    } else if (e.key === "Enter" && abierto) {
      e.preventDefault();
      const o = visibles[marcado];
      if (o) elegir(o.valor);
    } else if (e.key === "Escape" && abierto) {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
  };
  return (
    <>
      <button
        ref={boton}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={abierto ? `${id}-lista` : undefined}
        aria-label={p.etiqueta}
        className={`entrada selector ${conocido ? "" : "entrada-error"} ${p.valor === undefined ? "selector-vacio" : ""}`}
        onClick={() => (abierto ? cerrar() : abrir())}
        onKeyDown={tecla}
      >
        <span className="selector-texto">{elegida?.etiqueta ?? p.valor}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      {abierto &&
        caja &&
        createPortal(
          <div
            ref={lista}
            className={`selector-lista ${caja.arriba ? "arriba" : ""}`}
            style={{ left: caja.x, top: caja.y, width: caja.w }}
          >
            {conBusqueda && (
              <input className="entrada selector-buscar" autoFocus placeholder="Buscar…" aria-label="Buscar en la lista" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={tecla} />
            )}
            <div role="listbox" id={`${id}-lista`} aria-label={p.etiqueta ?? "Opciones"} tabIndex={-1} onKeyDown={tecla} ref={(el) => {
                if (!conBusqueda) el?.focus();
              }}>
              {visibles.length === 0 && <div className="selector-nada">Nada con «{q}»</div>}
              {visibles.map((o, i) => (
                <div
                  key={o.valor || "__vacio"}
                  data-i={i}
                  role="option"
                  aria-selected={o.valor === (p.valor ?? "")}
                  className={`selector-opcion ${i === marcado ? "marcada" : ""} ${o.valor === "" ? "vacia" : ""}`}
                  onPointerMove={() => setMarcado(i)}
                  onClick={() => elegir(o.valor)}
                >
                  {o.etiqueta}
                  {o.valor === (p.valor ?? "") && <Check size={13} aria-hidden />}
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function SelectorCampo(p: { tabla: TablaEsquema | null; valor: string | undefined; alCambiar: (c: string | undefined) => void; vacio?: string }) {
  if (!p.tabla) {
    return <input className="entrada entrada-mono" value={p.valor ?? ""} placeholder="CAMPO" onChange={(e) => p.alCambiar(e.target.value.toUpperCase() || undefined)} />;
  }
  return <Selector opciones={p.tabla.campos.map((c) => ({ valor: c.id, etiqueta: etiquetaCampo(c) }))} valor={p.valor} vacio={p.vacio ?? `Campo de ${p.tabla.id}…`} alCambiar={p.alCambiar} />;
}

export function SelectorRoles(p: { valor: string[] | undefined; alCambiar: (r: string[]) => void }) {
  const { app } = useEditor();
  const sel = new Set(p.valor ?? []);
  return (
    <div className="chips">
      {app.app.roles.map((r) => (
        <button
          key={r.id}
          type="button"
          className={`chip ${sel.has(r.id) ? "activo" : ""}`}
          aria-pressed={sel.has(r.id)}
          onClick={() => {
            const n = new Set(sel);
            if (n.has(r.id)) n.delete(r.id);
            else n.add(r.id);
            p.alCambiar(app.app.roles.map((x) => x.id).filter((x) => n.has(x)));
          }}
        >
          {sel.has(r.id) && <Check size={12} />} {r.nombre}
        </button>
      ))}
      {sel.size === 0 && <span className="prop-ayuda">Todos (o lo heredado)</span>}
    </div>
  );
}

// ---------------------------------------------------------------- listas

/** Botones de una fila de lista: subir, bajar, quitar. */
export function BotonesFila(p: { indice: number; total: number; mover: (de: number, a: number) => void; quitar: () => void }) {
  return (
    <span className="botones-fila">
      <button type="button" className="boton-icono" title="Subir" disabled={p.indice === 0} onClick={() => p.mover(p.indice, p.indice - 1)}>
        <ArrowUp size={13} />
      </button>
      <button type="button" className="boton-icono" title="Bajar" disabled={p.indice === p.total - 1} onClick={() => p.mover(p.indice, p.indice + 1)}>
        <ArrowDown size={13} />
      </button>
      <button type="button" className="boton-icono peligro" title="Quitar" onClick={p.quitar}>
        <Trash2 size={13} />
      </button>
    </span>
  );
}

export function mover<T>(lista: readonly T[], de: number, a: number): T[] {
  const l = [...lista];
  const [x] = l.splice(de, 1);
  l.splice(a, 0, x as T);
  return l;
}

type Columna = string | { campo: string; titulo?: string; ancho?: number };

function EditorColumnas(p: { valor: Columna[]; tabla: TablaEsquema | null; alCambiar: (v: Columna[]) => void }) {
  const { esquema } = useEditor();
  // Además de los campos de la tabla, el nombre de cada maestro («Familia › Nombre»): lo lee el servidor.
  const deMaestros = p.tabla && esquema ? (columnasMaestro(esquema, p.tabla.id) as CampoEsquema[]) : [];
  const tablaConMaestros: TablaEsquema | null = p.tabla ? { ...p.tabla, campos: [...p.tabla.campos, ...deMaestros] } : null;
  const norm = p.valor.map((c) => (typeof c === "string" ? { campo: c } : c));
  const usados = new Set(norm.map((c) => c.campo));
  const poner = (i: number, c: { campo: string; titulo?: string; ancho?: number }) => {
    const l = [...p.valor];
    // Se conserva la forma corta ("NAME") mientras no tenga título ni ancho.
    l[i] = c.titulo || c.ancho ? c : c.campo;
    p.alCambiar(l);
  };
  return (
    <div className="lista-editable">
      {norm.map((c, i) => (
        <div className="fila-columna" key={`${c.campo}-${i}`}>
          <SelectorCampo tabla={tablaConMaestros} valor={c.campo} alCambiar={(v) => v && poner(i, { ...c, campo: v })} />
          <input className="entrada" placeholder={tablaConMaestros?.campos.find((x) => x.id === c.campo)?.nombre ?? "Título"} value={c.titulo ?? ""} onChange={(e) => poner(i, { ...c, titulo: e.target.value || undefined } as never)} />
          <BotonesFila indice={i} total={norm.length} mover={(a, b) => p.alCambiar(mover(p.valor, a, b))} quitar={() => p.alCambiar(p.valor.filter((_, j) => j !== i))} />
        </div>
      ))}
      <SelectorCampo
        tabla={tablaConMaestros ? { ...tablaConMaestros, campos: tablaConMaestros.campos.filter((c) => !usados.has(c.id)) } : null}
        valor={undefined}
        vacio="+ Añadir columna…"
        alCambiar={(v) => v && p.alCambiar([...p.valor, v])}
      />
    </div>
  );
}

const ETIQUETAS_TOTAL: Record<string, string> = { suma: "Suma", media: "Media", cuenta: "Cuenta", minimo: "Mínimo", maximo: "Máximo", formula: "Fórmula (valor)" };

/**
 * Columnas de unas líneas: campo y título; si se escribe en la fila; su total (suma, media… o una fórmula, p. ej.
 * el total que calcula Velneo en la cabecera); y, para un puntero, en qué maestro se busca (código o nombre).
 */
function EditorColumnasLinea(p: { valor: ColumnaLinea[]; tabla: TablaEsquema | null; tablas: TablaEsquema[]; tablaFicha: TablaEsquema | null; pagina: Pagina; alCambiar: (v: ColumnaLinea[]) => void }) {
  const [abierta, setAbierta] = useState<number | null>(null);
  const usados = new Set(p.valor.map((c) => c.campo));
  const poner = (i: number, c: ColumnaLinea) => p.alCambiar(p.valor.map((x, j) => (j === i ? c : x)));
  const sin = <K extends keyof ColumnaLinea>(c: ColumnaLinea, k: K) => {
    const n = { ...c };
    delete n[k];
    return n;
  };
  return (
    <div className="lista-editable">
      {p.valor.map((c, i) => {
        const def = p.tabla?.campos.find((x) => x.id === c.campo);
        const m = c.buscarEn ? p.tablas.find((t) => t.id === c.buscarEn!.tabla) ?? null : null;
        return (
          <div className="tarjeta-lista" key={`${c.campo}-${i}`}>
            <div className="tarjeta-cabecera">
              <button type="button" className="boton-plegar" onClick={() => setAbierta(abierta === i ? null : i)} aria-expanded={abierta === i}>
                {abierta === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>{c.titulo || def?.nombre || c.campo}</span>
                <span className="chips-mini">
                  {c.editable && <span className="chip-mini">editable</span>}
                  {c.total && <span className="chip-mini">{ETIQUETAS_TOTAL[c.total]}</span>}
                  {c.buscarEn && <span className="chip-mini">busca en {c.buscarEn.tabla}</span>}
                </span>
              </button>
              <BotonesFila indice={i} total={p.valor.length} mover={(a, b) => p.alCambiar(mover(p.valor, a, b))} quitar={() => p.alCambiar(p.valor.filter((_, j) => j !== i))} />
            </div>
            {abierta === i && (
              <div className="tarjeta-cuerpo columna-linea">
                <label>
                  Campo
                  <SelectorCampo tabla={p.tabla} valor={c.campo} alCambiar={(v) => v && poner(i, { ...c, campo: v })} />
                </label>
                <label>
                  Título
                  <input className="entrada" placeholder={def?.nombre ?? ""} value={c.titulo ?? ""} onChange={(e) => poner(i, e.target.value ? { ...c, titulo: e.target.value } : sin(c, "titulo"))} />
                </label>
                <label className="en-linea">
                  <Interruptor activo={!!c.editable} alCambiar={(b) => poner(i, b ? { ...c, editable: true } : sin(c, "editable"))} etiqueta="Editable en la fila" />
                  Se escribe en la fila
                </label>
                <label>
                  Total
                  <select className="entrada" value={c.total ?? ""} onChange={(e) => poner(i, e.target.value ? { ...c, total: e.target.value as ColumnaLinea["total"] } : sin(sin(c, "total"), "totalFormula"))}>
                    <option value="">Sin total</option>
                    {Object.entries(ETIQUETAS_TOTAL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                {c.total === "formula" && (
                  <label>
                    Valor del total
                    <EntradaFormula titulo={`Total de ${c.campo}`} valor={c.totalFormula ?? ""} tabla={p.tablaFicha} pagina={p.pagina} placeholder="p. ej. #TOTAL (de la cabecera)" alCambiar={(t) => poner(i, t ? { ...c, totalFormula: t } : sin(c, "totalFormula"))} />
                  </label>
                )}
                <label>
                  Busca en (puntero)
                  <select className="entrada" value={c.buscarEn?.tabla ?? ""} onChange={(e) => poner(i, e.target.value ? { ...c, buscarEn: { tabla: e.target.value } } : sin(c, "buscarEn"))}>
                    <option value="">No es un puntero</option>
                    {p.tablas.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id} · {t.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                {c.buscarEn && (
                  <>
                    {(["campoValor", "campoCodigo", "campoTexto"] as const).map((k) => (
                      <label key={k}>
                        {{ campoValor: "Se graba", campoCodigo: "Código (se busca)", campoTexto: "Nombre (se busca y se ve)" }[k]}
                        <SelectorCampo
                          tabla={m}
                          valor={c.buscarEn![k]}
                          vacio={{ campoValor: "ID", campoCodigo: "el que se graba", campoTexto: "NAME" }[k]}
                          alCambiar={(v) => {
                            const b = { ...c.buscarEn! };
                            if (v) b[k] = v;
                            else delete b[k];
                            poner(i, { ...c, buscarEn: b });
                          }}
                        />
                      </label>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      <SelectorCampo
        tabla={p.tabla ? { ...p.tabla, campos: p.tabla.campos.filter((c) => !usados.has(c.id)) } : null}
        valor={undefined}
        vacio={p.tabla ? "+ Añadir columna…" : "Elige antes la tabla de las líneas"}
        alCambiar={(v) => v && p.alCambiar([...p.valor, { campo: v }])}
      />
    </div>
  );
}

/** Lista de campos (búsqueda rápida, orden): chips que se quitan con ✕ y un selector para añadir. */
function EditorCampos(p: { valor: string[]; tabla: TablaEsquema | null; solo: "texto" | "filtrables" | undefined; alCambiar: (v: string[]) => void }) {
  const admite = (tipo: Parameters<typeof controlPorTipo>[0]) => {
    const c = controlPorTipo(tipo);
    return p.solo === "texto" ? c === "texto" : p.solo === "filtrables" ? c !== null : true;
  };
  const nombre = (id: string) => p.tabla?.campos.find((c) => c.id === id)?.nombre || id;
  return (
    <div className="lista-editable">
      {p.valor.length > 0 && (
        <div className="chips">
          {p.valor.map((c, i) => (
            <span className="chip activo" key={c}>
              {nombre(c)}
              {i === 0 && p.solo === "texto" && p.valor.length > 1 && <small> · por defecto</small>}
              <button type="button" className="boton-icono" title="Quitar" onClick={() => p.alCambiar(p.valor.filter((x) => x !== c))}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <SelectorCampo
        tabla={p.tabla ? { ...p.tabla, campos: p.tabla.campos.filter((c) => !p.valor.includes(c.id) && admite(c.tipo)) } : null}
        valor={undefined}
        vacio="+ Añadir campo…"
        alCambiar={(v) => v && p.alCambiar([...p.valor, v])}
      />
    </div>
  );
}

function EditorValoresCampos(p: { valor: Record<string, unknown>; tabla: TablaEsquema | null; tablaCampos?: TablaEsquema | null; nuevo?: (campo: string) => string; pagina: Pagina; aviso?: string; alCambiar: (m: Record<string, unknown>) => void }) {
  const deCampos = p.tablaCampos === undefined ? p.tabla : p.tablaCampos;
  const entradas = Object.entries(p.valor);
  return (
    <div className="lista-editable">
      {p.aviso && <div className="prop-problema prop-problema-aviso">{p.aviso}</div>}
      {entradas.map(([campo, v]) => (
        <div className="fila-valor" key={campo}>
          <code className="etiqueta-mono">{campo}</code>
          <span className="igual">=</span>
          <EntradaFormula titulo={`Valor de ${campo}`} valor={typeof v === "string" ? v : String(v ?? "")} tabla={p.tabla} pagina={p.pagina} alCambiar={(t) => p.alCambiar({ ...p.valor, [campo]: t })} />
          <button type="button" className="boton-icono peligro" title="Quitar" onClick={() => p.alCambiar(Object.fromEntries(entradas.filter(([k]) => k !== campo)))}>
            <X size={13} />
          </button>
        </div>
      ))}
      <SelectorCampo
        tabla={deCampos ? { ...deCampos, campos: deCampos.campos.filter((c) => !(c.id in p.valor) && (p.tablaCampos !== undefined || !c.calculado)) } : null}
        valor={undefined}
        vacio="+ Añadir campo…"
        alCambiar={(c) => c && p.alCambiar({ ...p.valor, [c]: p.nuevo ? p.nuevo(c) : "usuario.id" })}
      />
    </div>
  );
}

function EditorLista(p: { valor: Record<string, unknown>[]; control: Extract<MetaProp["editor"], { control: "lista" }>; entorno: EntornoProp; alCambiar: (l: Record<string, unknown>[]) => void }) {
  const [abierto, setAbierto] = useState<number | null>(null);
  return (
    <div className="lista-editable">
      {p.valor.map((el, i) => (
        <div className="tarjeta-lista" key={i}>
          <div className="tarjeta-cabecera">
            <button type="button" className="boton-plegar" onClick={() => setAbierto(abierto === i ? null : i)}>
              {abierto === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span>{String(el[p.control.titulo] ?? `Elemento ${i + 1}`)}</span>
            </button>
            <BotonesFila indice={i} total={p.valor.length} mover={(a, b) => p.alCambiar(mover(p.valor, a, b))} quitar={() => p.alCambiar(p.valor.filter((_, j) => j !== i))} />
          </div>
          {abierto === i && <ElementoLista elemento={el} control={p.control} entorno={p.entorno} alCambiar={(nuevo) => p.alCambiar(p.valor.map((x, j) => (j === i ? nuevo : x)))} />}
        </div>
      ))}
      <button
        type="button"
        className="boton-secundario boton-pequeno"
        onClick={() => {
          p.alCambiar([...p.valor, p.control.nuevo()]);
          setAbierto(p.valor.length);
        }}
      >
        <Plus size={13} /> Añadir
      </button>
    </div>
  );
}

function ElementoLista(p: { elemento: Record<string, unknown>; control: Extract<MetaProp["editor"], { control: "lista" }>; entorno: EntornoProp; alCambiar: (e: Record<string, unknown>) => void }) {
  return (
    <div className="tarjeta-cuerpo">
      {Object.entries(p.control.elemento).map(([k, s]) => {
        const meta = metaDe(s);
        if (!meta) return null;
        return (
          <EditorPropiedad
            key={k}
            nombre={k}
            meta={meta}
            valor={p.elemento[k]}
            entorno={{ ...p.entorno, problemas: [] }}
            alCambiar={(v) => {
              const n = { ...p.elemento };
              if (v === undefined) delete n[k];
              else n[k] = v;
              p.alCambiar(n);
            }}
          />
        );
      })}
    </div>
  );
}


/**
 * Variable de un comando (Set, Para, listas…): se elige entre las DECLARADAS (locales del manejador y de la
 * página), como en Velneo. «Declarar nueva» la crea aquí mismo con su tipo, y una local puede pasar a la página.
 */
function ElegirVariable(p: {
  nombre: string;
  entorno: EntornoProp;
  comun: { etiqueta: string; ayuda?: string | undefined; requerida?: boolean | undefined; problemas: ProblemaUbicado[] };
  alCambiar: (v: unknown) => void;
}) {
  const { hacer, avisar } = useEditor();
  const pagina = p.entorno.pagina;
  const idM = p.entorno.manejador;
  const locales = (idM && pagina.manejadores?.[idM]?.variables) || {};
  const dePagina = pagina.variables ?? {};
  const [nueva, setNueva] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoVariable>("texto");
  const declarar = () => {
    if (!nueva || !/^[A-Z][A-Z0-9_]*$/.test(nueva) || !idM) return;
    if (nueva in locales || nueva in dePagina) return avisar({ tipo: "error", texto: `Ya existe ${nueva}` });
    hacer({ op: "cambiarPagina", pagina: pagina.id, ruta: ["manejadores", idM, "variables", nueva], valor: { tipo } }, `Declarar ${nueva}`);
    p.alCambiar(nueva);
    setNueva(null);
  };
  const decl = locales[p.nombre] ?? dePagina[p.nombre];
  const esLocal = p.nombre in locales;
  return (
    <Fila {...p.comun} ayuda={p.comun.ayuda ?? "Las variables se declaran con su tipo, como en Velneo."}>
      <select className="entrada entrada-mono" value={p.nombre} onChange={(e) => (e.target.value === "__nueva" ? setNueva("") : p.alCambiar(e.target.value))}>
        <option value="">Elige una variable…</option>
        {Object.keys(locales).length > 0 && (
          <optgroup label="Del manejador">
            {Object.entries(locales).map(([k, d]) => (
              <option key={k} value={k}>
                {k} · {describirTipo(d)}
              </option>
            ))}
          </optgroup>
        )}
        {Object.keys(dePagina).length > 0 && (
          <optgroup label="De la página">
            {Object.entries(dePagina).map(([k, d]) => (
              <option key={k} value={k}>
                {k} · {describirTipo(d)}
              </option>
            ))}
          </optgroup>
        )}
        {p.nombre && !decl && <option value={p.nombre}>{p.nombre} · sin declarar</option>}
        {idM && <option value="__nueva">＋ Declarar nueva…</option>}
      </select>
      {nueva !== null && (
        <div className="variable-nueva">
          <input
            className="entrada entrada-mono"
            autoFocus
            placeholder="NOMBRE"
            value={nueva}
            onChange={(e) => setNueva(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))}
            onKeyDown={(e) => {
              if (e.key === "Enter") declarar();
              if (e.key === "Escape") setNueva(null);
            }}
          />
          <select className="entrada" value={tipo} onChange={(e) => setTipo(e.target.value as TipoVariable)} aria-label="Tipo">
            {TIPOS_VARIABLE.map((t) => (
              <option key={t} value={t}>
                {ETIQUETAS_TIPO[t]}
              </option>
            ))}
          </select>
          <button type="button" className="boton boton-pequeno" disabled={!/^[A-Z][A-Z0-9_]*$/.test(nueva)} onClick={declarar}>
            Declarar
          </button>
        </div>
      )}
      {p.nombre && !decl && idM && /^[A-Z][A-Z0-9_]*$/.test(p.nombre) && (
        <div className="ambito-variable">
          <span className="chip chip-error">Sin declarar</span>
          <button
            type="button"
            className="enlace"
            onClick={() => hacer({ op: "cambiarPagina", pagina: pagina.id, ruta: ["manejadores", idM, "variables", p.nombre], valor: { tipo: "texto" } }, `Declarar ${p.nombre}`)}
          >
            Declararla aquí (Texto)
          </button>
        </div>
      )}
      {decl && (
        <div className="ambito-variable">
          <span className={`chip ${esLocal ? "" : "chip-pagina"}`}>
            {esLocal ? "Local de este manejador" : "Variable de la página"} · {describirTipo(decl)}
          </span>
          {esLocal && idM && (
            <button
              type="button"
              className="enlace"
              title="Como las variables locales de un objeto en vDevelop: la ven todos los manejadores de la página"
              onClick={() =>
                hacer(
                  [
                    { op: "cambiarPagina", pagina: pagina.id, ruta: ["variables", p.nombre], valor: decl },
                    { op: "cambiarPagina", pagina: pagina.id, ruta: ["manejadores", idM, "variables", p.nombre], valor: undefined },
                  ],
                  `${p.nombre} pasa a la página`,
                )
              }
            >
              Pasarla a la página
            </button>
          )}
        </div>
      )}
    </Fila>
  );
}

/** Tabla de unos «valores de campos»: la de una prop hermana o la de la fuente de una rejilla (comandos de rejilla). */
function tablaDeValores(de: "procesar" | { propTabla: string } | { propControl: string }, entorno: { pagina: Pagina; hermanas: Record<string, unknown>; procesar?: string | null }, esquema: EsquemaLock | null | undefined) {
  let id: unknown;
  if (de !== "procesar" && "propTabla" in de) id = entorno.hermanas[de.propTabla];
  else {
    const control = de === "procesar" ? (entorno.procesar ?? "") : String(entorno.hermanas[de.propControl] ?? "");
    const n = buscarNodo(entorno.pagina.raiz, control)?.nodo;
    const fuente = (n?.props as { fuente?: string } | undefined)?.fuente;
    id = fuente ? entorno.pagina.fuentes?.[fuente]?.tabla : undefined;
  }
  return esquema?.tablas.find((t: TablaEsquema) => t.id === id) ?? null;
}
