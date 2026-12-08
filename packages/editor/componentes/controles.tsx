"use client";
/**
 * Controles del panel de propiedades. Cada propiedad se pinta según su `MetaProp` (prop.* en el modelo):
 * el editor no conoce ningún componente concreto.
 */
import type { TablaEsquema } from "@velneo-builder/conector";
import { compilarFormula, funcionesRegistradas, metaDe, parametrosRuta, type MetaProp, type Pagina } from "@velneo-builder/modelo";
import { AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Plus, Trash2, Wand2, X } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { etiquetaCampo, tablaDeFuente, type ProblemaUbicado } from "@/lib/contexto";
import { EditorAcciones } from "./acciones";
import { useEditor } from "./estado";

export interface EntornoProp {
  pagina: Pagina;
  /** Tabla de los #CAMPO disponibles en esta propiedad (ficha o fila), si la hay. */
  tabla: TablaEsquema | null;
  /** Valores de las propiedades hermanas (para `propFuente`). */
  hermanas: Record<string, unknown>;
  problemas: ProblemaUbicado[];
}

// ---------------------------------------------------------------- envoltorio de una propiedad

export function Fila(props: { etiqueta: string; ayuda?: string | undefined; requerida?: boolean; problemas?: ProblemaUbicado[]; children: ReactNode; ancho?: boolean }) {
  const id = useId();
  return (
    <div className={`prop ${props.ancho ? "prop-ancha" : ""}`}>
      <label className="prop-etiqueta" htmlFor={id} title={props.ayuda}>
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
  const { app, esquema } = useEditor();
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
          <EntradaFormula valor={typeof valor === "string" ? valor : valor === undefined || valor === null ? "" : String(valor)} tabla={entorno.tabla} pagina={entorno.pagina} alCambiar={(t) => alCambiar(t === "" ? undefined : t)} />
        </Fila>
      );
    case "campo": {
      const tabla = ed.de === "ficha" ? entorno.tabla : tablaDeFuente(entorno.pagina, entorno.hermanas[ed.de.propFuente], esquema);
      return (
        <Fila {...comun}>
          <SelectorCampo tabla={tabla} valor={valor as string | undefined} alCambiar={(c) => alCambiar(c)} />
        </Fila>
      );
    }
    case "fuente": {
      const nombres = Object.entries(entorno.pagina.fuentes)
        .filter(([, f]) => !ed.tipos || ed.tipos.includes(f.tipo))
        .map(([k, f]) => ({ valor: k, etiqueta: `${k} · ${f.tipo === "busqueda" ? `búsqueda ${f.busqueda}` : `${f.tipo} de ${f.tabla}`}` }));
      return (
        <Fila {...comun}>
          <Selector opciones={nombres} valor={valor as string | undefined} vacio="Elige una fuente…" alCambiar={alCambiar} />
          {nombres.length === 0 && <div className="prop-ayuda">La página no tiene fuentes de este tipo: créalas en las propiedades de la página.</div>}
        </Fila>
      );
    }
    case "pagina": {
      return (
        <Fila {...comun}>
          <Selector opciones={app.paginas.map((p) => ({ valor: p.id, etiqueta: `${p.titulo ?? p.id} · ${p.ruta}` }))} valor={valor as string | undefined} vacio="Elige una página…" alCambiar={alCambiar} />
        </Fila>
      );
    }
    case "roles":
      return (
        <Fila {...comun}>
          <SelectorRoles valor={valor as string[] | undefined} alCambiar={(r) => alCambiar(r.length ? r : undefined)} />
        </Fila>
      );
    case "acciones":
      return (
        <Fila {...comun} ancho>
          <EditorAcciones acciones={(valor as never[] | undefined) ?? []} contexto={ed.contexto} tabla={entorno.tabla} pagina={entorno.pagina} alCambiar={(l) => alCambiar(l.length || meta.requerida ? l : undefined)} />
        </Fila>
      );
    case "columnas":
      return (
        <Fila {...comun} ancho>
          <EditorColumnas valor={(valor as Columna[] | undefined) ?? []} tabla={tablaDeFuente(entorno.pagina, entorno.hermanas[ed.propFuente], esquema)} alCambiar={alCambiar} />
        </Fila>
      );
    case "valoresCampos":
      return (
        <Fila {...comun} ancho>
          <EditorValoresCampos valor={(valor as Record<string, unknown> | undefined) ?? {}} tabla={entorno.tabla} pagina={entorno.pagina} alCambiar={(m) => alCambiar(Object.keys(m).length ? m : undefined)} />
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

export function Selector(p: { opciones: readonly { valor: string; etiqueta: string }[]; valor: string | undefined; vacio?: string; alCambiar: (v: string | undefined) => void }) {
  const conocido = p.valor === undefined || p.opciones.some((o) => o.valor === p.valor);
  return (
    <select className={`entrada ${conocido ? "" : "entrada-error"}`} value={p.valor ?? ""} onChange={(e) => p.alCambiar(e.target.value || undefined)}>
      <option value="">{p.vacio ?? "—"}</option>
      {!conocido && <option value={p.valor}>{p.valor} (no existe)</option>}
      {p.opciones.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.etiqueta}
        </option>
      ))}
    </select>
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

// ---------------------------------------------------------------- fórmulas

/** Lo que se puede insertar en una fórmula: campos de la tabla, sesión, usuario, parámetros y funciones. */
function useInsertables(tabla: TablaEsquema | null, pagina: Pagina) {
  const { app } = useEditor();
  return useMemo(() => {
    const grupos: { titulo: string; elementos: { texto: string; detalle: string }[] }[] = [];
    if (tabla) grupos.push({ titulo: `Campos de ${tabla.id}`, elementos: tabla.campos.map((c) => ({ texto: `#${c.id}`, detalle: `${c.nombre} · ${c.tipo}` })) });
    const sesion = Object.keys(app.app.sesion?.variables ?? {});
    if (sesion.length) grupos.push({ titulo: "Sesión", elementos: sesion.map((v) => ({ texto: `$${v}`, detalle: app.app.sesion!.variables[v]!.nombre ?? "variable de sesión" })) });
    grupos.push({
      titulo: "Usuario",
      elementos: [
        { texto: "usuario.rol", detalle: "rol activo" },
        { texto: "usuario.id", detalle: "código del usuario" },
        { texto: "usuario.nombre", detalle: "nombre" },
      ],
    });
    const params = parametrosRuta(pagina.ruta);
    if (params.length) grupos.push({ titulo: "Parámetros de la página", elementos: params.map((p) => ({ texto: `param.${p}`, detalle: pagina.ruta })) });
    grupos.push({ titulo: "Funciones de Velneo", elementos: funcionesRegistradas().map((f) => ({ texto: `${f.nombre}(${f.parametros.map((x) => x.nombre).join(", ")})`, detalle: f.descripcion })) });
    return grupos;
  }, [tabla, pagina, app.app.sesion]);
}

export function EntradaFormula(p: { valor: string; tabla: TablaEsquema | null; pagina: Pagina; alCambiar: (t: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [filtro, setFiltro] = useState("");
  const grupos = useInsertables(p.tabla, p.pagina);
  const r = useMemo(() => (p.valor.trim() ? compilarFormula(p.valor) : null), [p.valor]);

  const insertar = (t: string) => {
    const el = ref.current;
    const ini = el?.selectionStart ?? p.valor.length;
    const fin = el?.selectionEnd ?? p.valor.length;
    const nuevo = p.valor.slice(0, ini) + t + p.valor.slice(fin);
    p.alCambiar(nuevo);
    setMenu(false);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = ini + (t.includes("(") ? t.indexOf("(") + 1 : t.length);
      el?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="formula">
      <div className={`formula-caja ${r && !r.ok ? "con-error" : r?.ok ? "ok" : ""}`}>
        <input ref={ref} className="entrada entrada-mono" spellCheck={false} value={p.valor} placeholder={p.placeholder ?? "Fórmula de Velneo: #CAMPO, $VARIABLE, choose(…)"} onChange={(e) => p.alCambiar(e.target.value)} />
        <span className="formula-estado" title={r ? (r.ok ? "Fórmula correcta" : r.error.mensaje) : ""}>
          {r && (r.ok ? <Check size={14} /> : <AlertCircle size={14} />)}
        </span>
        <button type="button" className="boton-icono" title="Insertar campo, variable o función" onClick={() => setMenu((m) => !m)}>
          <Plus size={14} />
        </button>
      </div>
      {r && !r.ok && (
        <div className="formula-error">
          Columna {r.error.columna}: {r.error.mensaje}
          {r.error.sugerencia && (
            <button type="button" className="enlace" onClick={() => p.alCambiar(r.error.sugerencia!)}>
              <Wand2 size={12} /> Poner paréntesis: <code>{r.error.sugerencia}</code>
            </button>
          )}
        </div>
      )}
      {menu && (
        <div className="insertar" role="dialog">
          <input className="entrada" autoFocus placeholder="Buscar…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          <div className="insertar-lista">
            {grupos.map((g) => {
              const el = g.elementos.filter((x) => !filtro || `${x.texto} ${x.detalle}`.toLowerCase().includes(filtro.toLowerCase()));
              if (!el.length) return null;
              return (
                <div key={g.titulo}>
                  <div className="insertar-grupo">{g.titulo}</div>
                  {el.map((x) => (
                    <button key={x.texto} type="button" className="insertar-elemento" onClick={() => insertar(x.texto)}>
                      <code>{x.texto}</code>
                      <span>{x.detalle}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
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
          <SelectorCampo tabla={p.tabla} valor={c.campo} alCambiar={(v) => v && poner(i, { ...c, campo: v })} />
          <input className="entrada" placeholder={p.tabla?.campos.find((x) => x.id === c.campo)?.nombre ?? "Título"} value={c.titulo ?? ""} onChange={(e) => poner(i, { ...c, titulo: e.target.value || undefined } as never)} />
          <BotonesFila indice={i} total={norm.length} mover={(a, b) => p.alCambiar(mover(p.valor, a, b))} quitar={() => p.alCambiar(p.valor.filter((_, j) => j !== i))} />
        </div>
      ))}
      <SelectorCampo
        tabla={p.tabla ? { ...p.tabla, campos: p.tabla.campos.filter((c) => !usados.has(c.id)) } : null}
        valor={undefined}
        vacio="+ Añadir columna…"
        alCambiar={(v) => v && p.alCambiar([...p.valor, v])}
      />
    </div>
  );
}

function EditorValoresCampos(p: { valor: Record<string, unknown>; tabla: TablaEsquema | null; pagina: Pagina; alCambiar: (m: Record<string, unknown>) => void }) {
  const entradas = Object.entries(p.valor);
  return (
    <div className="lista-editable">
      {entradas.map(([campo, v]) => (
        <div className="fila-valor" key={campo}>
          <code className="etiqueta-mono">{campo}</code>
          <span className="igual">=</span>
          <EntradaFormula valor={typeof v === "string" ? v : String(v ?? "")} tabla={p.tabla} pagina={p.pagina} alCambiar={(t) => p.alCambiar({ ...p.valor, [campo]: t })} />
          <button type="button" className="boton-icono peligro" title="Quitar" onClick={() => p.alCambiar(Object.fromEntries(entradas.filter(([k]) => k !== campo)))}>
            <X size={13} />
          </button>
        </div>
      ))}
      <SelectorCampo
        tabla={p.tabla ? { ...p.tabla, campos: p.tabla.campos.filter((c) => !(c.id in p.valor) && !c.calculado) } : null}
        valor={undefined}
        vacio="+ Añadir campo…"
        alCambiar={(c) => c && p.alCambiar({ ...p.valor, [c]: "usuario.id" })}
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

