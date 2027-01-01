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
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  construirDocumento,
  cssInforme,
  cssTexto,
  datosDeMuestra,
  evaluarFormula,
  formatoDeCampo,
  htmlPaginas,
  Informe,
  informeDeTabla,
  paginar,
  type ColumnaTabla,
  type FormatoInforme,
  type MedirTexto,
} from "@velneo-builder/modelo";
import { useEditor } from "./estado";
import { SelectorRoles } from "./controles";

const idLibre = (base: string, usados: Set<string>) => {
  let id = base.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "") || "informe";
  const b = id;
  for (let i = 2; usados.has(id); i++) id = `${b}_${i}`;
  return id;
};

const FORMATOS: [FormatoInforme["tipo"] | "", string][] = [
  ["", "Tal cual"],
  ["texto", "Texto"],
  ["numero", "Número"],
  ["moneda", "Moneda"],
  ["porcentaje", "Porcentaje"],
  ["fecha", "Fecha"],
  ["fechaHora", "Fecha y hora"],
  ["hora", "Hora"],
  ["sino", "Sí / No"],
];
const TOTALES: [NonNullable<ColumnaTabla["total"]> | "", string][] = [
  ["", "Sin total"],
  ["suma", "Suma"],
  ["media", "Media"],
  ["cuenta", "Cuenta"],
  ["minimo", "Mínimo"],
  ["maximo", "Máximo"],
];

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
  const t = esquema?.tablas.find((x) => x.id === tabla);

  const cambiarTodos = (n: Record<string, unknown>, que: string) => hacer({ op: "cambiarApp", ruta: ["informes"], valor: n }, `Informe: ${que}`);
  const crear = (enBlanco: boolean) => {
    let inf: unknown;
    if (enBlanco || !t) inf = { nombre: nombre.trim() || "Informe nuevo", origen: { tipo: "manual" } };
    else inf = informeDeTabla(t, esquema, { ...(nombre.trim() ? { nombre: nombre.trim() } : {}), ...(agrupar ? { agruparPor: agrupar } : {}) });
    const id = idLibre(nombre.trim() || (t?.nombre ?? t?.id ?? "informe"), new Set(ids));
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
          <select className="entrada" aria-label="Tabla del nuevo informe" value={tabla} onChange={(e) => (setTabla(e.target.value), setAgrupar(""))}>
            <option value="">Elige la tabla…</option>
            {(esquema?.tablas ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre ? `${x.nombre} (${x.id})` : x.id}
              </option>
            ))}
          </select>
          {t && (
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
          <button type="button" className="boton" disabled={!t} onClick={() => crear(false)} title="Listado con columnas, totales y «Página X de Y»; luego lo ajustas">
            <Plus size={13} /> Crear con el asistente
          </button>
          <button type="button" className="boton-texto" onClick={() => crear(true)}>
            En blanco
          </button>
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

type Pestana = "general" | "definicion" | "vista";

function EditorInforme(p: { id: string; crudo: unknown; alCambiar: (x: unknown, que: string) => void; alBorrar: () => void }) {
  const ed = useEditor();
  const [pestana, setPestana] = useState<Pestana>("general");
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
      <div className="pestanas-editor" role="tablist">
        {(
          [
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
  const col = (i: number, c: Partial<ColumnaTabla>, que: string) =>
    setColumnas(
      columnas.map((x, j) => {
        if (j !== i) return x;
        const n = { ...x, ...c } as Record<string, unknown>;
        for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
        return n as ColumnaTabla;
      }),
      que,
    );
  const mover = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= columnas.length) return;
    const cs = [...columnas];
    [cs[i], cs[j]] = [cs[j]!, cs[i]!];
    setColumnas(cs, "orden de columnas");
  };
  const [nuevoCampo, setNuevoCampo] = useState("");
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
          <table className="tabla-columnas informe-columnas">
            <thead>
              <tr>
                <th>Título</th>
                <th>Valor (fórmula)</th>
                <th>Ancho mm</th>
                <th>Formato</th>
                <th>Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {columnas.map((c, i) => (
                <tr key={i}>
                  <td>
                    <input className="entrada" aria-label={`Título de la columna ${i + 1}`} value={c.titulo} onChange={(e) => col(i, { titulo: e.target.value }, "título de columna")} />
                  </td>
                  <td>
                    <input className="entrada mono" aria-label={`Valor de la columna ${i + 1}`} value={c.valor} onChange={(e) => e.target.value && col(i, { valor: e.target.value }, "valor de columna")} />
                  </td>
                  <td>
                    <input className="entrada" type="number" min={3} aria-label={`Ancho de la columna ${i + 1}`} value={c.ancho ?? ""} placeholder="auto" onChange={(e) => col(i, { ancho: e.target.value ? Number(e.target.value) : undefined }, "ancho de columna")} />
                  </td>
                  <td>
                    <select className="entrada" aria-label={`Formato de la columna ${i + 1}`} value={c.formato?.tipo ?? ""} onChange={(e) => col(i, { formato: e.target.value ? { ...c.formato, tipo: e.target.value as FormatoInforme["tipo"] } : undefined }, "formato")}>
                      {FORMATOS.map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select className="entrada" aria-label={`Total de la columna ${i + 1}`} value={c.total ?? ""} onChange={(e) => col(i, { total: (e.target.value || undefined) as ColumnaTabla["total"] }, "total")}>
                      {TOTALES.map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="acciones-fila">
                    <button type="button" className="boton-icono" aria-label="Subir" onClick={() => mover(i, -1)}>
                      <ArrowUp size={12} />
                    </button>
                    <button type="button" className="boton-icono" aria-label="Bajar" onClick={() => mover(i, 1)}>
                      <ArrowDown size={12} />
                    </button>
                    <button type="button" className="boton-icono" aria-label={`Quitar la columna ${c.titulo}`} disabled={columnas.length <= 1} onClick={() => setColumnas(columnas.filter((_, j) => j !== i), "quitar columna")}>
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {campos.length > 0 && (
            <div className="fila-controles">
              <select className="entrada" aria-label="Campo para una columna nueva" value={nuevoCampo} onChange={(e) => setNuevoCampo(e.target.value)}>
                <option value="">Añadir columna de…</option>
                {campos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre || c.id} ({c.id})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="boton"
                disabled={!nuevoCampo}
                onClick={() => {
                  const c = campos.find((x) => x.id === nuevoCampo)!;
                  const f = formatoDeCampo(c);
                  setColumnas([...columnas, { titulo: c.nombre || c.id, valor: `#${c.id}`, ...(f ? { formato: f } : {}) }], `columna ${c.id}`);
                  setNuevoCampo("");
                }}
              >
                <Plus size={13} /> Añadir
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="prop-ayuda">Este informe no usa la tabla rápida: sus bandas se editan en «Definición» (el diseñador visual llega en la siguiente entrega).</p>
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

const PX_A_MM = 25.4 / 96;

/** Vista previa con datos de muestra: el mismo motor y paginador que la app. */
function VistaPreviaInforme(p: { inf: Informe }) {
  const { esquema } = useEditor();
  const [res, setRes] = useState<{ html: string; paginas: number; avisos: string[]; medidas: { ancho: number; alto: number } } | null>(null);
  useEffect(() => {
    const caja = document.createElement("div");
    caja.setAttribute("aria-hidden", "true");
    caja.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden";
    document.body.appendChild(caja);
    const medir: MedirTexto = (t, ancho, estilo) => {
      const d = document.createElement("div");
      d.style.cssText = `${cssTexto(estilo)};width:${ancho}mm;height:auto;display:block`;
      d.textContent = t;
      caja.appendChild(d);
      const mm = d.getBoundingClientRect().height * PX_A_MM;
      caja.removeChild(d);
      return mm;
    };
    try {
      const parametros: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(p.inf.parametros)) {
        try {
          parametros[k] = x.inicial ? evaluarFormula(x.inicial) : x.tipo === "numero" ? 1 : x.tipo === "booleano" ? true : x.tipo === "fecha" ? "2026-01-01" : "muestra";
        } catch {
          parametros[k] = null;
        }
      }
      const doc = construirDocumento(p.inf, datosDeMuestra(p.inf, esquema), { parametros, usuario: { rol: "muestra", nombre: "Usuario de muestra" }, logo: null });
      const r = paginar(doc, medir);
      setRes({ html: htmlPaginas(r.paginas, doc.pagina), paginas: r.paginas.length, avisos: [...doc.avisos, ...r.avisos], medidas: doc.pagina });
    } finally {
      caja.remove();
    }
  }, [p.inf, esquema]);
  if (!res) return <p className="prop-ayuda">Preparando la vista previa…</p>;
  return (
    <div className="informe-vista" data-paginas={res.paginas}>
      <style>{`${cssInforme(res.medidas.ancho, res.medidas.alto)}
.informe-vista-paginas{display:flex;flex-direction:column;align-items:center;gap:12px;background:#e8ebef;padding:12px;max-height:70vh;overflow:auto}
.informe-vista-paginas .vf-inf-pagina{box-shadow:0 1px 4px rgba(0,0,0,.18);flex:none}`}</style>
      <p className="prop-ayuda">
        Con datos de muestra inventados (no se leen datos de Velneo). {res.paginas === 1 ? "1 página" : `${res.paginas} páginas`}.
      </p>
      {res.avisos.length > 0 && (
        <ul className="lista-problemas">
          {res.avisos.map((a) => (
            <li key={a} className="aviso">
              {a}
            </li>
          ))}
        </ul>
      )}
      <div className="informe-vista-paginas" dangerouslySetInnerHTML={{ __html: res.html }} />
    </div>
  );
}
