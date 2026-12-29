"use client";
/**
 * Pestaña «Listas» (LISTAS-OBJETO.md): las listas reutilizables de la app, como objeto propio.
 * - Una lista dice qué tabla muestra, sus columnas, QUÉ TRAE AL ABRIRSE (la carga), por qué se busca y se filtra,
 *   sus vistas (pestañas) y qué página abre una fila. Las páginas la usan con un nodo «lista» y sus entradas.
 * - «Medir» llama a Velneo con la clave de diseño (límite 5): cuántos registros trae la carga y cuánto tarda. La
 *   muestra solo se ve aquí; nunca se envía a la IA.
 * Todo es app.json › listas (cambiarApp): se deshace con Ctrl+Z.
 */
import { ArrowDown, ArrowUp, Gauge, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { explicacionCarga, Lista, listaDeTabla, NOMBRES_CARGA, usosDeLista, UMBRAL_TODO, type CargaLista } from "@velneo-builder/modelo";
import { accionMedirLista } from "@/app/acciones";
import { useEditor } from "./estado";
import { SelectorRoles } from "./controles";

type MedidaUI = Awaited<ReturnType<typeof accionMedirLista>>;
type Columna = Lista["columnas"][number];
type FiltroCarga = Extract<CargaLista, { modo: "filtro" }>["filtros"][number];

const OPERADORES: [FiltroCarga["op"], string][] = [
  ["eq", "es igual a"],
  ["ne", "no es"],
  ["gt", "mayor que"],
  ["gte", "desde"],
  ["lt", "menor que"],
  ["lte", "hasta"],
  ["contains", "contiene"],
  ["notContains", "no contiene"],
  ["empty", "está vacío"],
  ["notEmpty", "no está vacío"],
];

const idLibre = (base: string, usados: Set<string>) => {
  let id = base.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "") || "lista";
  const b = id;
  for (let i = 2; usados.has(id); i++) id = `${b}_${i}`;
  return id;
};

/** Carga por defecto al cambiar de modo (lo que se pueda conservar, se conserva). */
function cargaDeModo(modo: CargaLista["modo"], antes: CargaLista): CargaLista {
  const orden = "orden" in antes ? antes.orden : [];
  switch (modo) {
    case "filtro":
      return { modo, filtros: antes.modo === "filtro" ? antes.filtros : [], orden };
    case "busqueda":
      return { modo, busqueda: "", variables: {}, buscarAlAbrir: true };
    case "indice":
      return { modo, indice: "", campos: [], invertir: false };
    case "buscarPrimero":
      return { modo, orden };
    case "todo":
      return { modo, orden };
  }
}

export function VistaListas() {
  const ed = useEditor();
  const { app, esquema, hacer } = ed;
  // El editor trabaja con la definición tal cual (sin valores por defecto): se completan para editarla.
  const listas = useMemo(() => Object.fromEntries(Object.entries((app.app.listas ?? {}) as Record<string, unknown>).map(([k, v]) => {
    const r = Lista.safeParse(v);
    return [k, r.success ? r.data : (v as Lista)];
  })), [app.app.listas]);
  const ids = Object.keys(listas);
  const sel = ed.listaAbierta && listas[ed.listaAbierta] ? ed.listaAbierta : (ids[0] ?? null);
  const [tablaNueva, setTablaNueva] = useState("");
  const [nombreNueva, setNombreNueva] = useState("");

  const cambiarTodas = (n: Record<string, Lista>, que: string) => hacer({ op: "cambiarApp", ruta: ["listas"], valor: n }, `Lista: ${que}`);
  const crear = () => {
    const t = esquema?.tablas.find((x) => x.id === tablaNueva);
    if (!t) return;
    const l = listaDeTabla(t, esquema, nombreNueva.trim() ? { nombre: nombreNueva.trim() } : {});
    const id = idLibre(nombreNueva.trim() || t.nombre || t.id, new Set(ids));
    cambiarTodas({ ...listas, [id]: { ...l, origen: { tipo: "manual" } } }, `nueva ${l.nombre}`);
    ed.abrirLista(id);
    setNombreNueva("");
  };

  return (
    <section className="vista-propios vista-listas" aria-label="Listas reutilizables">
      <aside className="propios-lista">
        <div className="propios-cabecera">
          <strong>Listas</strong>
        </div>
        {ids.map((id) => {
          const l = listas[id]!;
          const usos = usosDeLista(app.paginas, id).length;
          const conError = ed.problemas.some((p) => p.nivel === "error" && p.donde.startsWith(`app.json › listas › ${id}`));
          return (
            <button key={id} type="button" className={`propios-item ${sel === id ? "activo" : ""}`} onClick={() => ed.abrirLista(id)} title={explicacionCarga(l.carga)}>
              <span>{l.nombre}</span>
              <small className="prop-ayuda">
                {l.tabla} · {usos === 1 ? "1 uso" : `${usos} usos`}
                {conError ? " · con errores" : ""}
              </small>
            </button>
          );
        })}
        {!ids.length && <p className="prop-ayuda">Aún no hay listas. Las crean las plantillas de página, la IA o tú aquí abajo.</p>}
        <div className="propios-cabecera">
          <strong>Nueva lista</strong>
        </div>
        <div className="listas-nueva">
          <select className="entrada" aria-label="Tabla de la nueva lista" value={tablaNueva} onChange={(e) => setTablaNueva(e.target.value)}>
            <option value="">Elige la tabla…</option>
            {(esquema?.tablas ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre ? `${t.nombre} (${t.id})` : t.id}
              </option>
            ))}
          </select>
          <input className="entrada" aria-label="Nombre de la nueva lista" placeholder="Nombre (opcional)" value={nombreNueva} onChange={(e) => setNombreNueva(e.target.value)} />
          <button type="button" className="boton" disabled={!tablaNueva} onClick={crear} title="Con columnas y carga inicial con sentido de negocio; luego las ajustas">
            <Plus size={13} /> Crear lista
          </button>
        </div>
      </aside>
      <div className="propios-detalle">
        {sel ? (
          <EditorLista
            key={sel}
            id={sel}
            lista={listas[sel]!}
            alCambiar={(l, que) => cambiarTodas({ ...listas, [sel]: l }, que)}
            alBorrar={() => {
              const n = { ...listas };
              delete n[sel];
              cambiarTodas(n, `borrar ${listas[sel]!.nombre}`);
              ed.abrirLista(null);
            }}
          />
        ) : (
          <p className="prop-ayuda">Elige una lista a la izquierda o crea una nueva.</p>
        )}
      </div>
    </section>
  );
}

function EditorLista(p: { id: string; lista: Lista; alCambiar: (l: Lista, que: string) => void; alBorrar: () => void }) {
  const ed = useEditor();
  const { app, esquema } = ed;
  const l = p.lista;
  const tabla = esquema?.tablas.find((t) => t.id === l.tabla);
  const campos = tabla?.campos ?? [];
  const usos = useMemo(() => usosDeLista(app.paginas, p.id), [app.paginas, p.id]);
  const problemas = ed.problemas.filter((x) => x.donde.startsWith(`app.json › listas › ${p.id}`));
  const [medida, setMedida] = useState<MedidaUI | null>(null);
  const [midiendo, setMidiendo] = useState(false);
  const cambiar = (c: Partial<Lista>, que: string) => {
    const n = { ...l, ...c } as Record<string, unknown>;
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    p.alCambiar(n as Lista, que);
  };
  // Columnas con puntos (CLT.NAME): el campo maestro y el nombre de su tabla.
  const opcionesColumna = useMemo(() => {
    const r: string[] = campos.map((c) => c.id);
    for (const c of campos) {
      if (!c.enlace || c.enlace.tipo === "estatica") continue;
      const destino = esquema?.tablas.find((t) => t.id === c.enlace!.tabla);
      for (const d of destino?.campos ?? []) if (d.tipo === "texto") r.push(`${c.id}.${d.id}`);
    }
    return r;
  }, [campos, esquema]);
  const paginasFicha = app.paginas.filter((x) => x.tipo !== "formulario" && /:clave/.test(x.ruta));

  const medir = async () => {
    setMidiendo(true);
    try {
      const r = await accionMedirLista(ed.appId, l, null);
      setMedida(r);
      if (r.ok) cambiar({ medida: { registros: r.registros, exacto: r.exacto, ms: r.ms, fecha: new Date().toISOString() } }, "medida");
    } finally {
      setMidiendo(false);
    }
  };

  const columnas = l.columnas.map((c) => (typeof c === "string" ? { campo: c } : c));
  const setColumnas = (cs: { campo: string; titulo?: string; ancho?: number }[], que: string) =>
    cambiar({ columnas: cs.map((c) => (c.titulo || c.ancho ? c : c.campo)) as Columna[] }, que);
  const mover = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= columnas.length) return;
    const cs = [...columnas];
    [cs[i], cs[j]] = [cs[j]!, cs[i]!];
    setColumnas(cs, "orden de columnas");
  };

  return (
    <div className="lista-detalle">
      <div className="propios-editor-cabecera">
        <input className="entrada lista-nombre" aria-label="Nombre de la lista" value={l.nombre} onChange={(e) => e.target.value && cambiar({ nombre: e.target.value }, "nombre")} />
        <span className="prop-ayuda">Tabla {tabla?.nombre ? `${tabla.nombre} (${l.tabla})` : l.tabla}</span>
        <button
          type="button"
          className="boton-icono"
          aria-label="Borrar la lista"
          disabled={usos.length > 0}
          title={usos.length ? "Se usa en alguna página: quita esos usos antes de borrarla" : "Borrar la lista"}
          onClick={p.alBorrar}
        >
          <Trash2 size={14} />
        </button>
      </div>
      {problemas.length > 0 && (
        <ul className="lista-problemas">
          {problemas.map((x, i) => (
            <li key={i} className={x.nivel}>
              {x.mensaje}
            </li>
          ))}
        </ul>
      )}
      <label className="plan-campo">
        <span>Descripción (para qué sirve; la lee también la IA)</span>
        <input className="entrada" aria-label="Descripción de la lista" value={l.descripcion ?? ""} onChange={(e) => cambiar({ descripcion: e.target.value || undefined }, "descripción")} />
      </label>

      <h3 className="lista-seccion">Qué trae al abrirse</h3>
      <EditorCarga carga={l.carga} lista={l} alCambiar={(c) => cambiar({ carga: c }, "carga")} etiqueta="Carga inicial" />
      <div className="lista-medida">
        <button type="button" className="boton" onClick={medir} disabled={midiendo} title="Una llamada a Velneo con la clave de diseño: cuántos registros trae la carga y cuánto tarda">
          <Gauge size={13} /> {midiendo ? "Midiendo…" : "Medir"}
        </button>
        {l.medida && (
          <span className={`prop-ayuda ${l.carga.modo === "todo" && l.medida.registros > UMBRAL_TODO ? "aviso" : ""}`}>
            {l.medida.exacto ? "" : "≈ "}
            {l.medida.registros.toLocaleString("es-ES")} registros · {l.medida.ms} ms
          </span>
        )}
        {medida && !medida.ok && <span className="prop-ayuda error">{medida.mensaje}</span>}
        {medida?.ok && medida.nota && <span className="prop-ayuda">{medida.nota}</span>}
      </div>
      {medida?.ok && medida.muestra.length > 0 && (
        <div className="lista-muestra">
          <table>
            <thead>
              <tr>
                {medida.campos.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {medida.muestra.map((r, i) => (
                <tr key={i}>
                  {medida.campos.map((c) => (
                    <td key={c}>{String(r[c] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="lista-seccion">Columnas</h3>
      <datalist id={`lista-columnas-${p.id}`}>
        {opcionesColumna.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {columnas.map((c, i) => (
        <div key={i} className="lista-fila">
          <input className="entrada" aria-label={`Campo de la columna ${i + 1}`} list={`lista-columnas-${p.id}`} defaultValue={c.campo} onBlur={(e) => e.target.value && e.target.value !== c.campo && setColumnas(columnas.map((x, j) => (j === i ? { ...x, campo: e.target.value.trim() } : x)), "columna")} />
          <input className="entrada" aria-label={`Título de la columna ${i + 1}`} placeholder="Título" defaultValue={c.titulo ?? ""} onBlur={(e) => (e.target.value || undefined) !== c.titulo && setColumnas(columnas.map((x, j) => (j === i ? { ...x, titulo: e.target.value || undefined } : x)), "título de columna")} />
          <input className="entrada lista-ancho" type="number" aria-label={`Ancho de la columna ${i + 1}`} placeholder="Ancho" defaultValue={c.ancho ?? ""} onBlur={(e) => setColumnas(columnas.map((x, j) => (j === i ? { ...x, ancho: e.target.value ? Number(e.target.value) : undefined } : x)), "ancho de columna")} />
          <button type="button" className="boton-icono" aria-label={`Subir la columna ${i + 1}`} onClick={() => mover(i, -1)}>
            <ArrowUp size={13} />
          </button>
          <button type="button" className="boton-icono" aria-label={`Bajar la columna ${i + 1}`} onClick={() => mover(i, 1)}>
            <ArrowDown size={13} />
          </button>
          <button type="button" className="boton-icono" aria-label={`Quitar la columna ${i + 1}`} disabled={columnas.length === 1} onClick={() => setColumnas(columnas.filter((_, j) => j !== i), "quitar columna")}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button type="button" className="boton-texto" onClick={() => setColumnas([...columnas, { campo: opcionesColumna.find((o) => !columnas.some((c) => c.campo === o)) ?? "ID" }], "añadir columna")}>
        <Plus size={13} /> Añadir columna
      </button>

      <h3 className="lista-seccion">Buscar y filtrar</h3>
      <Marcables
        titulo="Búsqueda rápida en (campos de texto)"
        opciones={campos.filter((c) => c.tipo === "texto").map((c) => ({ id: c.id, texto: c.nombre || c.id }))}
        valor={l.buscar}
        alCambiar={(v) => cambiar({ buscar: v }, "búsqueda rápida")}
      />
      <Marcables titulo="Filtros a mano del usuario" opciones={campos.filter((c) => c.tipo !== "binario" && c.tipo !== "objeto").map((c) => ({ id: c.id, texto: c.nombre || c.id }))} valor={l.filtros} alCambiar={(v) => cambiar({ filtros: v }, "filtros del usuario")} />

      <h3 className="lista-seccion">Vistas (pestañas sobre la lista)</h3>
      {l.vistas.map((v, i) => (
        <fieldset key={v.id} className="lista-vista">
          <legend>
            <input className="entrada" aria-label={`Nombre de la vista ${v.id}`} value={v.nombre} onChange={(e) => e.target.value && cambiar({ vistas: l.vistas.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)) }, "nombre de vista")} />
            <button type="button" className="boton-icono" aria-label={`Quitar la vista ${v.id}`} onClick={() => cambiar({ vistas: l.vistas.filter((_, j) => j !== i) }, "quitar vista")}>
              <Trash2 size={13} />
            </button>
          </legend>
          <EditorCarga carga={v.carga} lista={l} etiqueta={`Carga de ${v.nombre}`} alCambiar={(c) => cambiar({ vistas: l.vistas.map((x, j) => (j === i ? { ...x, carga: c } : x)) }, "carga de vista")} />
          <div className="plan-campo">
            <span>Roles que la ven (ninguno = todos)</span>
            <SelectorRoles valor={v.roles} alCambiar={(r) => cambiar({ vistas: l.vistas.map((x, j) => (j === i ? { id: x.id, nombre: x.nombre, carga: x.carga, ...(r.length ? { roles: r } : {}) } : x)) }, "roles de vista")} />
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="boton-texto"
        onClick={() => {
          const id = idLibre("vista", new Set(["principal", ...l.vistas.map((v) => v.id)]));
          cambiar({ vistas: [...l.vistas, { id, nombre: "Todas", carga: { modo: "buscarPrimero", orden: "orden" in l.carga ? l.carga.orden : [] } }] }, "añadir vista");
        }}
      >
        <Plus size={13} /> Añadir vista
      </button>

      <h3 className="lista-seccion">Filas</h3>
      <label className="plan-campo">
        <span>Al abrir una fila (botón «Abrir» y doble clic)</span>
        <select className="entrada" aria-label="Página que abre una fila" value={l.fila.abrir ?? ""} onChange={(e) => cambiar({ fila: { ...l.fila, abrir: e.target.value || undefined } }, "abrir fila")}>
          <option value="">No abre nada</option>
          {paginasFicha.map((x) => (
            <option key={x.id} value={x.id}>
              {x.titulo ?? x.id}
            </option>
          ))}
        </select>
      </label>
      <label className="plan-campo">
        <span>Selección de filas</span>
        <select className="entrada" aria-label="Selección de filas" value={l.fila.seleccion ?? "ninguna"} onChange={(e) => cambiar({ fila: { ...l.fila, seleccion: e.target.value === "ninguna" ? undefined : (e.target.value as "una" | "varias") } }, "selección")}>
          <option value="ninguna">Ninguna</option>
          <option value="una">Una</option>
          <option value="varias">Varias</option>
        </select>
      </label>
      <label className="plan-check">
        <input type="checkbox" checked={l.fila.exportar ?? false} onChange={(e) => cambiar({ fila: { ...l.fila, exportar: e.target.checked || undefined } }, "exportar")} /> Se puede exportar
      </label>
      <label className="plan-campo">
        <span>Registros por página</span>
        <input className="entrada lista-ancho" type="number" min={5} max={500} aria-label="Registros por página" value={l.pagina} onChange={(e) => Number(e.target.value) >= 5 && Number(e.target.value) <= 500 && cambiar({ pagina: Number(e.target.value) }, "registros por página")} />
      </label>

      <h3 className="lista-seccion">Entradas (lo que le pasa cada página)</h3>
      <p className="prop-ayuda">En las fórmulas de la carga se usan como entradas.NOMBRE, p. ej. un filtro CLT = entradas.CLIENTE.</p>
      {Object.entries(l.entradas).map(([k, e]) => (
        <div key={k} className="lista-fila">
          <code>{k}</code>
          <select className="entrada" aria-label={`Tipo de la entrada ${k}`} value={e.tipo} onChange={(ev) => cambiar({ entradas: { ...l.entradas, [k]: { ...e, tipo: ev.target.value as typeof e.tipo } } }, "entrada")}>
            <option value="texto">Texto</option>
            <option value="numero">Número</option>
            <option value="fecha">Fecha</option>
            <option value="booleano">Sí/No</option>
          </select>
          <label className="plan-check">
            <input type="checkbox" checked={e.obligatoria} onChange={(ev) => cambiar({ entradas: { ...l.entradas, [k]: { ...e, obligatoria: ev.target.checked } } }, "entrada")} /> Obligatoria
          </label>
          <button
            type="button"
            className="boton-icono"
            aria-label={`Quitar la entrada ${k}`}
            onClick={() => {
              const n = { ...l.entradas };
              delete n[k];
              cambiar({ entradas: n }, "quitar entrada");
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <NuevaEntrada usadas={Object.keys(l.entradas)} alCrear={(k) => cambiar({ entradas: { ...l.entradas, [k]: { tipo: "texto", obligatoria: false } } }, "añadir entrada")} />

      <h3 className="lista-seccion">Dónde se usa</h3>
      {usos.length ? (
        <ul className="lista-usos">
          {usos.map((u) => (
            <li key={`${u.pagina}-${u.nodo}`}>
              <button
                type="button"
                className="boton-texto"
                onClick={() => {
                  ed.seleccionar({ tipo: "nodo", pagina: u.pagina, nodo: u.nodo });
                  ed.setCentro("diseno");
                }}
              >
                {app.paginas.find((x) => x.id === u.pagina)?.titulo ?? u.pagina} › {u.nodo}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="prop-ayuda">Ninguna página la usa todavía: añade el componente «Lista» y elígela.</p>
      )}
    </div>
  );
}

function Marcables(p: { titulo: string; opciones: { id: string; texto: string }[]; valor: string[]; alCambiar: (v: string[]) => void }) {
  const sel = new Set(p.valor);
  return (
    <div className="plan-campo">
      <span>{p.titulo}</span>
      <div className="lista-marcables">
        {p.opciones.map((o) => (
          <label key={o.id} className="plan-check">
            <input type="checkbox" checked={sel.has(o.id)} onChange={(e) => p.alCambiar(e.target.checked ? [...p.valor, o.id] : p.valor.filter((x) => x !== o.id))} /> {o.texto}
          </label>
        ))}
        {!p.opciones.length && <span className="prop-ayuda">Ningún campo apto (actualiza el esquema)</span>}
      </div>
    </div>
  );
}

function NuevaEntrada(p: { usadas: string[]; alCrear: (k: string) => void }) {
  const [v, setV] = useState("");
  const k = v.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const valida = /^[A-Z][A-Z0-9_]*$/.test(k) && !p.usadas.includes(k);
  return (
    <div className="lista-fila">
      <input className="entrada" aria-label="Nombre de la nueva entrada" placeholder="CLIENTE" value={v} onChange={(e) => setV(e.target.value)} />
      <button
        type="button"
        className="boton-texto"
        disabled={!valida}
        onClick={() => {
          p.alCrear(k);
          setV("");
        }}
      >
        <Plus size={13} /> Añadir entrada
      </button>
    </div>
  );
}

/** La carga: qué trae la lista al abrirse. Cada modo con lo suyo; las fórmulas pueden usar entradas.X. */
function EditorCarga(p: { carga: CargaLista; lista: Lista; etiqueta: string; alCambiar: (c: CargaLista) => void }) {
  const { esquema } = useEditor();
  const c = p.carga;
  const tabla = esquema?.tablas.find((t) => t.id === p.lista.tabla);
  const campos = tabla?.campos ?? [];
  const busquedas = esquema?.busquedas ?? [];
  const conOrden = c.modo === "filtro" || c.modo === "buscarPrimero" || c.modo === "todo";
  const set = (cambio: Partial<CargaLista>) => {
    const n = { ...c, ...cambio } as Record<string, unknown>;
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    p.alCambiar(n as CargaLista);
  };
  return (
    <div className="lista-carga">
      <label className="plan-campo">
        <span>{p.etiqueta}</span>
        <select className="entrada" aria-label={`Modo de ${p.etiqueta}`} value={c.modo} onChange={(e) => p.alCambiar(cargaDeModo(e.target.value as CargaLista["modo"], c))}>
          {(Object.keys(NOMBRES_CARGA) as CargaLista["modo"][]).map((m) => (
            <option key={m} value={m}>
              {NOMBRES_CARGA[m]}
            </option>
          ))}
        </select>
      </label>
      {c.modo === "filtro" && (
        <>
          {c.filtros.map((f, i) => (
            <div key={i} className="lista-fila">
              <select className="entrada" aria-label={`Campo del filtro ${i + 1}`} value={f.campo} onChange={(e) => set({ filtros: c.filtros.map((x, j) => (j === i ? { ...x, campo: e.target.value } : x)) })}>
                {campos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre || x.id}
                  </option>
                ))}
              </select>
              <select className="entrada" aria-label={`Operador del filtro ${i + 1}`} value={f.op} onChange={(e) => set({ filtros: c.filtros.map((x, j) => (j === i ? { campo: x.campo, op: e.target.value as FiltroCarga["op"], ...(e.target.value === "empty" || e.target.value === "notEmpty" ? {} : { valor: typeof x.valor === "string" ? x.valor : "" }) } : x)) })}>
                {OPERADORES.map(([o, t]) => (
                  <option key={o} value={o}>
                    {t}
                  </option>
                ))}
              </select>
              {f.op !== "empty" && f.op !== "notEmpty" && (
                <input
                  className="entrada"
                  aria-label={`Valor del filtro ${i + 1}`}
                  placeholder="Fórmula: addDays(currentDate(), -30) · entradas.CLIENTE"
                  defaultValue={typeof f.valor === "string" ? f.valor : JSON.stringify(f.valor ?? "")}
                  onBlur={(e) => set({ filtros: c.filtros.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)) })}
                />
              )}
              <button type="button" className="boton-icono" aria-label={`Quitar el filtro ${i + 1}`} onClick={() => set({ filtros: c.filtros.filter((_, j) => j !== i) })}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <button type="button" className="boton-texto" onClick={() => set({ filtros: [...c.filtros, { campo: campos[0]?.id ?? "ID", op: "eq", valor: "" }] })}>
            <Plus size={13} /> Añadir condición
          </button>
        </>
      )}
      {c.modo === "busqueda" && (
        <>
          <label className="plan-campo">
            <span>Búsqueda de Velneo</span>
            <select className="entrada" aria-label={`Búsqueda de ${p.etiqueta}`} value={c.busqueda} onChange={(e) => set({ busqueda: e.target.value, variables: {} })}>
              <option value="">Elige…</option>
              {busquedas.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id}
                </option>
              ))}
            </select>
          </label>
          {busquedas
            .find((b) => b.id === c.busqueda)
            ?.variables.map((v) => (
              <label key={v.id} className="plan-campo">
                <span>{v.id} (vacío = se pregunta al usuario)</span>
                <input
                  className="entrada"
                  aria-label={`Variable ${v.id}`}
                  defaultValue={typeof c.variables[v.id] === "string" ? (c.variables[v.id] as string) : ""}
                  onBlur={(e) => {
                    const n = { ...c.variables };
                    if (e.target.value) n[v.id] = e.target.value;
                    else delete n[v.id];
                    set({ variables: n });
                  }}
                />
              </label>
            ))}
          <label className="plan-check">
            <input type="checkbox" checked={c.buscarAlAbrir} onChange={(e) => set({ buscarAlAbrir: e.target.checked })} /> Buscar al abrir
          </label>
        </>
      )}
      {c.modo === "indice" && (
        <>
          <label className="plan-campo">
            <span>Índice</span>
            <select
              className="entrada"
              aria-label={`Índice de ${p.etiqueta}`}
              value={c.indice}
              onChange={(e) => {
                const ix = tabla?.indices.find((x) => x.id === e.target.value);
                set({ indice: e.target.value, campos: ix?.partes ?? [] });
              }}
            >
              <option value="">Elige…</option>
              {(tabla?.indices ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre || x.id}
                  {x.partes?.length ? ` (${x.partes.join(", ")})` : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="lista-fila">
            <input className="entrada" aria-label={`Desde de ${p.etiqueta}`} placeholder="Desde (fórmula)" defaultValue={typeof c.desde === "string" ? c.desde : ""} onBlur={(e) => set({ desde: e.target.value || undefined })} />
            <input className="entrada" aria-label={`Hasta de ${p.etiqueta}`} placeholder="Hasta (fórmula)" defaultValue={typeof c.hasta === "string" ? c.hasta : ""} onBlur={(e) => set({ hasta: e.target.value || undefined })} />
          </div>
          <label className="plan-check">
            <input type="checkbox" checked={c.invertir} onChange={(e) => set({ invertir: e.target.checked })} /> Del último al primero
          </label>
        </>
      )}
      {conOrden && (
        <label className="plan-campo">
          <span>Orden (campos separados por comas; «-» delante, de mayor a menor)</span>
          <input
            className="entrada"
            aria-label={`Orden de ${p.etiqueta}`}
            defaultValue={c.orden.join(", ")}
            key={c.orden.join(",")}
            onBlur={(e) =>
              set({
                orden: e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter((x) => /^-?[A-Za-z0-9_]+$/.test(x)),
              })
            }
          />
        </label>
      )}
      <label className="plan-campo">
        <span>Qué ve el usuario sobre la lista («Mostrando: …»)</span>
        <input className="entrada" aria-label={`Explicación de ${p.etiqueta}`} placeholder={explicacionCarga({ ...c, explicacion: undefined } as CargaLista)} defaultValue={c.explicacion ?? ""} onBlur={(e) => set({ explicacion: e.target.value || undefined })} />
      </label>
    </div>
  );
}
