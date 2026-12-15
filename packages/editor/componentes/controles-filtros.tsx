"use client";
/**
 * Editor de los filtros de un panel (componente `filtros`): por cada filtro, su título, su id (para la URL y las
 * fórmulas), a qué fuentes afecta y con qué campo, el control, el defecto, la comparación (fechas) y, si es una
 * lista para elegir, de dónde salen las opciones.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { ATAJOS_PANEL, controlDeFiltro, ETIQUETAS_ATAJO_PANEL, type FiltroPanel, type Pagina } from "@velneo-builder/modelo";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { BotonesFila, mover, SelectorCampo } from "./controles";

const CONTROLES = { auto: "Según el campo", texto: "Texto (contiene)", rango: "Rango (desde–hasta)", fechas: "Fechas con atajos", sino: "Sí / no", opciones: "Lista para elegir" } as const;
const ORIGENES = { lista: "Escritas aquí", estatica: "Tabla estática", maestro: "Maestro (tabla)", busqueda: "Búsqueda de Velneo" } as const;
const COMPARA = { anterior: "El periodo anterior", anioAnterior: "El mismo del año pasado", ninguna: "Sin comparación" } as const;

const idDe = (titulo: string, usados: Set<string>) => {
  const base =
    titulo
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ""))
      .replace(/^[^a-zA-Z]+/, "")
      .replace(/^./, (c) => c.toLowerCase()) || "filtro";
  let id = base;
  for (let i = 2; usados.has(id); i++) id = `${base}${i}`;
  return id;
};

export function EditorFiltrosPanel(p: { valor: FiltroPanel[]; pagina: Pagina; esquema: EsquemaLock | null; alCambiar: (v: FiltroPanel[]) => void }) {
  const [abierto, setAbierto] = useState<number | null>(null);
  const listas = Object.entries(p.pagina.fuentes ?? {}).filter(([, f]) => f.tipo === "lista") as [string, { tabla: string }][];
  const tablaDe = (fu: string): TablaEsquema | null => {
    const f = p.pagina.fuentes?.[fu];
    return f && f.tipo === "lista" ? (p.esquema?.tablas.find((t) => t.id === f.tabla) ?? null) : null;
  };
  const poner = (i: number, f: FiltroPanel) => p.alCambiar(p.valor.map((x, j) => (j === i ? f : x)));
  const sin = <K extends keyof FiltroPanel>(f: FiltroPanel, ...ks: K[]) => {
    const n = { ...f };
    for (const k of ks) delete n[k];
    return n;
  };
  const anadir = () => {
    const usados = new Set(p.valor.map((f) => f.id));
    const primera = listas[0];
    const fecha = primera ? tablaDe(primera[0])?.campos.find((c) => c.tipo === "fecha" || c.tipo === "fechaHora") : undefined;
    const titulo = fecha ? "Fecha" : "Filtro";
    const nuevo: FiltroPanel = { id: idDe(titulo, usados), titulo, aplicaA: primera && fecha ? { [primera[0]]: fecha.id } : {}, ...(fecha ? { defecto: "mes" } : {}) };
    p.alCambiar([...p.valor, nuevo]);
    setAbierto(p.valor.length);
  };

  return (
    <div className="lista-editable">
      {p.valor.map((f, i) => {
        const control = controlDeFiltro(f, (fu, c) => tablaDe(fu)?.campos.find((x) => x.id === c)?.tipo);
        const usados = new Set(p.valor.filter((_, j) => j !== i).map((x) => x.id));
        return (
          <div className="tarjeta-lista" key={i}>
            <div className="tarjeta-cabecera">
              <button type="button" className="boton-plegar" onClick={() => setAbierto(abierto === i ? null : i)} aria-expanded={abierto === i}>
                {abierto === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span title={`${control ? CONTROLES[control] : ""} · ${Object.keys(f.aplicaA).join(", ")}`}>{f.titulo}</span>
              </button>
              <BotonesFila indice={i} total={p.valor.length} mover={(a, b) => p.alCambiar(mover(p.valor, a, b))} quitar={() => p.alCambiar(p.valor.filter((_, j) => j !== i))} />
            </div>
            {abierto === i && (
              <div className="tarjeta-cuerpo columna-linea">
                <label>
                  Título
                  <input className="entrada" value={f.titulo} onChange={(e) => poner(i, { ...f, titulo: e.target.value })} onBlur={() => !f.id && poner(i, { ...f, id: idDe(f.titulo, usados) })} />
                </label>
                <label>
                  Id (URL y fórmulas: filtros.{f.id}.desde)
                  <input className="entrada" value={f.id} onChange={(e) => poner(i, { ...f, id: e.target.value.replace(/[^A-Za-z0-9]/g, "") })} />
                  {usados.has(f.id) && <small className="prop-error">Ya hay otro filtro «{f.id}»</small>}
                </label>
                <fieldset className="filtro-aplica">
                  <legend>Afecta a</legend>
                  {listas.length === 0 && <small className="prop-ayuda">La página no tiene fuentes de lista.</small>}
                  {listas.map(([fu]) => {
                    const activo = fu in f.aplicaA;
                    return (
                      <div className="filtro-aplica-fila" key={fu}>
                        <label className="en-linea">
                          <input
                            type="checkbox"
                            checked={activo}
                            onChange={(e) => {
                              const a = { ...f.aplicaA };
                              if (e.target.checked) {
                                // Propone el campo de otra fuente con el mismo id, si lo hay.
                                const otro = Object.values(a).find((c) => tablaDe(fu)?.campos.some((x) => x.id === c));
                                a[fu] = otro ?? "";
                              } else delete a[fu];
                              poner(i, { ...f, aplicaA: a });
                            }}
                          />
                          {fu}
                        </label>
                        {activo && <SelectorCampo tabla={tablaDe(fu)} valor={f.aplicaA[fu] || undefined} vacio="Campo…" alCambiar={(c) => poner(i, { ...f, aplicaA: { ...f.aplicaA, [fu]: c ?? "" } })} />}
                      </div>
                    );
                  })}
                </fieldset>
                <label>
                  Control
                  <select className="entrada" value={f.control ?? (f.origen ? "opciones" : "auto")} onChange={(e) => poner(i, e.target.value === "auto" ? sin(f, "control") : { ...f, control: e.target.value as FiltroPanel["control"] })}>
                    {Object.entries(CONTROLES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                {control === "fechas" && (
                  <>
                    <label>
                      Al abrir la página
                      <select className="entrada" value={f.defecto ?? ""} onChange={(e) => poner(i, e.target.value ? { ...f, defecto: e.target.value } : sin(f, "defecto"))}>
                        <option value="">Todas las fechas</option>
                        {ATAJOS_PANEL.map((a) => (
                          <option key={a} value={a}>
                            {ETIQUETAS_ATAJO_PANEL[a]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Los indicadores comparan con
                      <select className="entrada" value={f.comparacion ?? "anterior"} onChange={(e) => poner(i, e.target.value === "anterior" ? sin(f, "comparacion") : { ...f, comparacion: e.target.value as FiltroPanel["comparacion"] })}>
                        {Object.entries(COMPARA).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {(control === "texto" || control === "sino") && (
                  <label>
                    Valor al abrir la página
                    {control === "sino" ? (
                      <select className="entrada" value={f.defecto ?? ""} onChange={(e) => poner(i, e.target.value ? { ...f, defecto: e.target.value } : sin(f, "defecto"))}>
                        <option value="">Todos</option>
                        <option value="si">Sí</option>
                        <option value="no">No</option>
                      </select>
                    ) : (
                      <input className="entrada" value={f.defecto ?? ""} onChange={(e) => poner(i, e.target.value ? { ...f, defecto: e.target.value } : sin(f, "defecto"))} />
                    )}
                  </label>
                )}
                {control === "opciones" && (
                  <>
                    <label>
                      Opciones
                      <select className="entrada" value={f.origen ?? "lista"} onChange={(e) => poner(i, { ...sin(f, "estatica", "tabla", "busqueda", "campoValor", "campoTexto"), origen: e.target.value as FiltroPanel["origen"] })}>
                        {Object.entries(ORIGENES).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(f.origen ?? "lista") === "lista" && (
                      <label>
                        Una por línea: valor = texto
                        <textarea
                          className="entrada"
                          rows={4}
                          defaultValue={(f.opciones ?? []).map((o) => (o.valor === o.texto ? o.valor : `${o.valor} = ${o.texto}`)).join("\n")}
                          onBlur={(e) =>
                            poner(i, {
                              ...f,
                              origen: "lista",
                              opciones: e.target.value
                                .split("\n")
                                .map((l) => l.trim())
                                .filter(Boolean)
                                .map((l) => {
                                  const [v, ...t] = l.split("=");
                                  return { valor: v!.trim(), texto: (t.join("=").trim() || v!.trim()) };
                                }),
                            })
                          }
                        />
                      </label>
                    )}
                    {f.origen === "estatica" && (
                      <label>
                        Tabla estática
                        <select className="entrada" value={f.estatica ?? ""} onChange={(e) => poner(i, { ...f, estatica: e.target.value })}>
                          <option value="">Elige…</option>
                          {(p.esquema?.tablasEstaticas ?? []).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.id} · {t.nombre}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {f.origen === "maestro" && (
                      <>
                        <label>
                          Tabla del maestro
                          <select className="entrada" value={f.tabla ?? ""} onChange={(e) => poner(i, { ...f, tabla: e.target.value })}>
                            <option value="">Elige…</option>
                            {(p.esquema?.tablas ?? []).map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.id} · {t.nombre}
                              </option>
                            ))}
                          </select>
                        </label>
                        {(["campoValor", "campoTexto"] as const).map((k) => (
                          <label key={k}>
                            {k === "campoValor" ? "Se filtra por" : "Se ve"}
                            <SelectorCampo tabla={p.esquema?.tablas.find((t) => t.id === f.tabla) ?? null} valor={f[k]} vacio={k === "campoValor" ? "ID" : "NAME"} alCambiar={(c) => poner(i, c ? { ...f, [k]: c } : sin(f, k))} />
                          </label>
                        ))}
                      </>
                    )}
                    {f.origen === "busqueda" && (
                      <label>
                        Búsqueda
                        <select className="entrada" value={f.busqueda ?? ""} onChange={(e) => poner(i, { ...f, busqueda: e.target.value })}>
                          <option value="">Elige…</option>
                          {(p.esquema?.busquedas ?? []).map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.id}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="boton-secundario" onClick={anadir}>
        <Plus size={14} /> Añadir filtro
      </button>
    </div>
  );
}
