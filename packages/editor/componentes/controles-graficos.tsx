"use client";
/**
 * Controles del panel para gráficos: galería de tipos (con su forma de datos), series de una fuente y editor de
 * JSON que comprueba la forma del tipo (y deja copiar el ejemplo).
 */
import type { TablaEsquema } from "@velneo-builder/conector";
import { AGREGACIONES, FAMILIAS, TIPOS_GRAFICO, tipoGrafico, validarDatosGrafico, type SerieGrafico } from "@velneo-builder/modelo";
import { AlertCircle, Check, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { BotonesFila, mover, SelectorCampo } from "./controles";

const ETQ_AGREGACION: Record<string, string> = { suma: "Suma", media: "Media", cuenta: "Cuenta", minimo: "Mínimo", maximo: "Máximo", distintos: "Distintos" };

/** Galería de tipos de gráfico, por grupos, con un buscador. */
export function GaleriaGraficos(p: { valor: string; alCambiar: (v: string) => void }) {
  const [abierta, setAbierta] = useState(false);
  const [q, setQ] = useState("");
  const actual = tipoGrafico(p.valor);
  const grupos = useMemo(() => {
    const f = q.trim().toLowerCase();
    const m = new Map<string, typeof TIPOS_GRAFICO[number][]>();
    for (const t of TIPOS_GRAFICO) {
      if (f && !`${t.nombre} ${t.descripcion} ${t.grupo}`.toLowerCase().includes(f)) continue;
      (m.get(t.grupo) ?? m.set(t.grupo, []).get(t.grupo)!).push(t);
    }
    return [...m];
  }, [q]);
  return (
    <div className="galeria-graficos">
      <button type="button" className="entrada galeria-actual" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
        <strong>{actual?.nombre ?? p.valor}</strong>
        <small>{actual?.descripcion}</small>
      </button>
      {abierta && (
        <div className="galeria-panel">
          <input className="entrada" autoFocus placeholder="Buscar tipo (barras, gantt, pareto…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar tipo de gráfico" />
          {grupos.map(([g, ts]) => (
            <div key={g}>
              <div className="galeria-grupo">{g}</div>
              <div className="galeria-tipos">
                {ts.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`galeria-tipo ${t.id === p.valor ? "activo" : ""}`}
                    title={t.descripcion}
                    onClick={() => {
                      p.alCambiar(t.id);
                      setAbierta(false);
                    }}
                  >
                    {t.nombre}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Series de un gráfico desde una fuente: campo + agregación (+ nombre, tipo y eje en los combinados). */
export function EditorSeries(p: { valor: SerieGrafico[]; tabla: TablaEsquema | null; tipo: string; alCambiar: (v: SerieGrafico[] | undefined) => void }) {
  const combinado = p.tipo === "combinado";
  const poner = (i: number, s: SerieGrafico) => p.alCambiar(p.valor.map((x, j) => (j === i ? s : x)));
  return (
    <div className="lista-editable">
      {p.valor.length === 0 && <div className="prop-ayuda">Sin series: se cuentan los registros de cada categoría.</div>}
      {p.valor.map((s, i) => (
        <div className="serie-grafico" key={i}>
          <select className="entrada" aria-label="Cómo se agrega" value={s.agregacion ?? (s.campo ? "suma" : "cuenta")} onChange={(e) => poner(i, { ...s, agregacion: e.target.value as SerieGrafico["agregacion"] })}>
            {AGREGACIONES.map((a) => (
              <option key={a} value={a}>
                {ETQ_AGREGACION[a]}
              </option>
            ))}
          </select>
          <SelectorCampo
            tabla={p.tabla}
            valor={s.campo}
            vacio={s.agregacion === "cuenta" ? "(registros)" : "Campo…"}
            alCambiar={(c) => {
              const n = { ...s };
              if (c) n.campo = c;
              else delete n.campo;
              poner(i, n);
            }}
          />
          <input className="entrada" placeholder={s.campo ?? "Nombre"} value={s.nombre ?? ""} aria-label="Nombre de la serie" onChange={(e) => poner(i, e.target.value ? { ...s, nombre: e.target.value } : (({ nombre: _n, ...r }) => r)(s))} />
          {combinado && (
            <>
              <select className="entrada" aria-label="Dibujo" value={s.tipo ?? ""} onChange={(e) => poner(i, e.target.value ? { ...s, tipo: e.target.value as SerieGrafico["tipo"] } : (({ tipo: _t, ...r }) => r)(s))}>
                <option value="">Auto</option>
                <option value="barras">Barras</option>
                <option value="lineas">Líneas</option>
                <option value="area">Área</option>
              </select>
              <select className="entrada" aria-label="Eje" value={String(s.eje ?? "")} onChange={(e) => poner(i, e.target.value ? { ...s, eje: Number(e.target.value) as 0 | 1 } : (({ eje: _e, ...r }) => r)(s))}>
                <option value="">Eje auto</option>
                <option value="0">Eje izquierdo</option>
                <option value="1">Eje derecho</option>
              </select>
            </>
          )}
          <BotonesFila indice={i} total={p.valor.length} mover={(a, b) => p.alCambiar(mover(p.valor, a, b))} quitar={() => p.alCambiar(p.valor.length > 1 ? p.valor.filter((_, j) => j !== i) : undefined)} />
        </div>
      ))}
      <button type="button" className="boton boton-secundario boton-pequeno" onClick={() => p.alCambiar([...p.valor, { agregacion: "suma" }])}>
        <Plus size={12} /> Añadir serie
      </button>
    </div>
  );
}

/** Editor de JSON: dice si se lee y, con un tipo de gráfico, si tiene su forma; ofrece el ejemplo. */
export function EditorJson(p: { valor: string; tipo?: string | undefined; alCambiar: (v: string | undefined) => void }) {
  const [texto, setTexto] = useState(p.valor);
  const estado = useMemo(() => {
    if (!texto.trim()) return null;
    if (p.tipo) {
      const r = validarDatosGrafico(p.tipo, texto);
      return r.ok ? { ok: true, mensaje: "Tiene la forma del tipo" } : { ok: false, mensaje: r.mensaje };
    }
    try {
      JSON.parse(texto);
      return { ok: true, mensaje: "JSON válido" };
    } catch (e) {
      return { ok: false, mensaje: e instanceof Error ? e.message : "No es un JSON válido" };
    }
  }, [texto, p.tipo]);
  const t = p.tipo ? tipoGrafico(p.tipo) : undefined;
  return (
    <div className="editor-json">
      <textarea
        className="entrada entrada-mono"
        rows={8}
        spellCheck={false}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => texto !== p.valor && p.alCambiar(texto.trim() ? texto : undefined)}
      />
      <div className="editor-json-pie">
        {estado && (
          <span className={estado.ok ? "ok" : "mal"}>
            {estado.ok ? <Check size={12} /> : <AlertCircle size={12} />} {estado.mensaje}
          </span>
        )}
        {t && (
          <button
            type="button"
            className="boton boton-secundario boton-pequeno"
            title="Poner el ejemplo de la forma de este tipo"
            onClick={() => {
              const v = JSON.stringify(FAMILIAS[t.familia].ejemplo, null, 2);
              setTexto(v);
              p.alCambiar(v);
            }}
          >
            Ejemplo de «{t.nombre}»
          </button>
        )}
      </div>
    </div>
  );
}
