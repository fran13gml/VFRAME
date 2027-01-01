"use client";
/**
 * Fórmulas en el editor:
 *   · EntradaFormula: el campo pequeño del panel (ver de un vistazo, retocar), con autocompletado.
 *   · VentanaFormula: el asistente grande, como el de vDevelop: autocompletado, ayuda de la función en curso,
 *     paneles de campos / variables / funciones / operadores, comprobación en vivo y prueba con valores.
 * Nada se aplica hasta pulsar «Aceptar».
 */
import type { TablaEsquema } from "@velneo-builder/conector";
import { compilarFormula, evaluarFormula, funcionesRegistradas, parametrosRuta, type Pagina } from "@velneo-builder/modelo";
import { AlertCircle, AlertTriangle, Check, Maximize2, Play, Search, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  aplicarSugerencia,
  CATEGORIAS_FUNCIONES,
  firmaEnCursor,
  firmaFuncion,
  insertarEn,
  OPERADORES_AYUDA,
  sugerencias,
  type Insertables,
  type ResultadoSugerencias,
  type Sugerencia,
} from "@/lib/autocompletar";
import { useEditor } from "./estado";
import { PedirFormulaIA } from "./pedir-ia";

type Caja = HTMLInputElement | HTMLTextAreaElement;

// ---------------------------------------------------------------- qué se puede usar

/** Campos, variables, contexto y funciones disponibles donde se edita la fórmula. */
export function useInsertables(tabla: TablaEsquema | null, pagina: Pagina, extra: Insertables["contexto"] = []): Insertables {
  const { app } = useEditor();
  const extraClave = extra.map((x) => x.texto).join("|");
  return useMemo(() => {
    const vars = app.app.sesion?.variables ?? {};
    return {
      campos: (tabla?.campos ?? []).map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo })),
      variables: Object.entries(vars).map(([id, v]) => ({ id, nombre: v.nombre ?? "variable de sesión" })),
      contexto: [
        { texto: "usuario.rol", detalle: "Rol con el que ha entrado" },
        { texto: "usuario.id", detalle: "Código del usuario en Velneo" },
        { texto: "usuario.nombre", detalle: "Nombre del usuario" },
        ...parametrosRuta(pagina.ruta).map((p) => ({ texto: `param.${p}`, detalle: `Parámetro de la ruta ${pagina.ruta}` })),
        ...extra,
      ],
      funciones: funcionesRegistradas(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabla, pagina.ruta, app.app.sesion, extraClave]);
}

// ---------------------------------------------------------------- autocompletado (común a la entrada y la ventana)

function useAutocompletado(valor: string, alCambiar: (t: string) => void, ref: RefObject<Caja | null>, ins: Insertables) {
  const [res, setRes] = useState<ResultadoSugerencias | null>(null);
  const [indice, setIndice] = useState(0);
  const [cursor, setCursor] = useState(0);

  const recalcular = useCallback(
    (texto: string, pos: number, forzar = false) => {
      setCursor(pos);
      setRes(sugerencias(texto, pos, ins, forzar));
      setIndice(0);
    },
    [ins],
  );

  const ponerCursor = (pos: number) =>
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
      setCursor(pos);
    });

  const elegir = (s: Sugerencia) => {
    if (!res) return;
    const r = aplicarSugerencia(valor, res, s);
    alCambiar(r.texto);
    // "usuario." sigue proponiendo sus miembros.
    if (r.texto.endsWith(".", r.cursor) || s.insertar.endsWith(".")) setTimeout(() => recalcular(r.texto, r.cursor), 0);
    else setRes(null);
    ponerCursor(r.cursor);
  };

  const insertar = (trozo: string) => {
    const el = ref.current;
    const ini = el?.selectionStart ?? valor.length;
    const fin = el?.selectionEnd ?? valor.length;
    const r = insertarEn(valor, ini, fin, trozo);
    alCambiar(r.texto);
    setRes(null);
    ponerCursor(r.cursor);
  };

  const teclas = (e: KeyboardEvent<Caja>): boolean => {
    if (e.key === " " && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      recalcular(valor, e.currentTarget.selectionStart ?? valor.length, true);
      return true;
    }
    if (!res) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = res.lista.length;
      setIndice((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      const s = res.lista[indice];
      if (s) elegir(s);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setRes(null);
      return true;
    }
    return false;
  };

  return {
    res,
    indice,
    cursor,
    setIndice,
    elegir,
    insertar,
    teclas,
    cerrar: () => setRes(null),
    alEscribir: (texto: string, pos: number) => {
      alCambiar(texto);
      recalcular(texto, pos);
    },
    alMoverCursor: (pos: number) => {
      setCursor(pos);
      // Al moverse con el ratón o las flechas sin escribir se cierra la lista.
      if (res && (pos < res.desde || pos > res.hasta)) setRes(null);
    },
  };
}

const ICONO_TIPO: Record<Sugerencia["tipo"], string> = { campo: "#", variable: "$", funcion: "ƒ", contexto: "·", valor: "◦" };

function ListaSugerencias(p: { res: ResultadoSugerencias; indice: number; alElegir: (s: Sugerencia) => void; alMarcar: (i: number) => void; estilo?: React.CSSProperties }) {
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    lista.current?.querySelector(`[data-i="${p.indice}"]`)?.scrollIntoView({ block: "nearest" });
  }, [p.indice]);
  const marcada = p.res.lista[p.indice];
  return (
    <div className="sugerencias" style={p.estilo} role="listbox" onMouseDown={(e) => e.preventDefault()}>
      <div className="sugerencias-lista" ref={lista}>
        {p.res.lista.map((s, i) => (
          <button key={`${s.tipo}-${s.insertar}-${i}`} type="button" data-i={i} role="option" aria-selected={i === p.indice} className={`sugerencia ${i === p.indice ? "marcada" : ""}`} onMouseEnter={() => p.alMarcar(i)} onClick={() => p.alElegir(s)}>
            <span className={`sugerencia-tipo tipo-${s.tipo}`}>{ICONO_TIPO[s.tipo]}</span>
            <code>{s.etiqueta}</code>
            <span className="sugerencia-detalle">{s.tipo === "funcion" ? "" : s.detalle}</span>
          </button>
        ))}
      </div>
      {marcada?.tipo === "funcion" && (
        <div className="sugerencias-ayuda">
          <div>{marcada.descripcion}</div>
          {marcada.ejemplo && <code>{marcada.ejemplo}</code>}
        </div>
      )}
      <div className="sugerencias-pie">↑↓ elegir · Intro o Tab aceptar · Esc cerrar</div>
    </div>
  );
}

// ---------------------------------------------------------------- comprobación (común)

function Estado(p: { valor: string; ins: Insertables; alCorregir: (t: string) => void; alIrA?: (columna: number) => void; compacto?: boolean }) {
  const r = useMemo(() => (p.valor.trim() ? compilarFormula(p.valor) : null), [p.valor]);
  if (!r) return null;
  if (!r.ok) {
    return (
      <div className="formula-error">
        <AlertCircle size={13} />
        <span>
          {p.alIrA ? (
            <button type="button" className="enlace" onClick={() => p.alIrA!(r.error.columna)}>
              Columna {r.error.columna}
            </button>
          ) : (
            `Columna ${r.error.columna}`
          )}
          : {r.error.mensaje}
        </span>
        {r.error.sugerencia && (
          <div className="correcciones">
            {r.error.alternativa && (
              <button type="button" className="correccion" onClick={() => p.alCorregir(r.error.alternativa!)} title="Primero cálculos, luego comparaciones, luego & y |">
                <Wand2 size={12} />
                <span>
                  <strong>Lo habitual</strong>
                  {!p.compacto && <code>{r.error.alternativa}</code>}
                </span>
              </button>
            )}
            <button type="button" className="correccion" onClick={() => p.alCorregir(r.error.sugerencia!)} title="Así la calcularía Velneo sin paréntesis: de izquierda a derecha">
              <Wand2 size={12} />
              <span>
                <strong>{r.error.alternativa ? "Como Velneo (izquierda a derecha)" : "Poner paréntesis"}</strong>
                {!p.compacto && <code>{r.error.sugerencia}</code>}
              </span>
            </button>
          </div>
        )}
      </div>
    );
  }
  // Correcta, pero quizá usa cosas que aquí no existen.
  const campos = new Set(p.ins.campos.map((c) => c.id));
  const vars = new Set(p.ins.variables.map((v) => v.id));
  const ctx = new Set(p.ins.contexto.map((c) => c.texto));
  const raros = [
    ...r.dependencias.campos.filter((c) => !campos.has(c.split(".")[0]!)).map((c) => (campos.size ? `#${c} no es un campo de esta tabla` : `#${c}: aquí no hay ficha ni fila, no se pueden usar campos`)),
    ...r.dependencias.variables.filter((v) => !vars.has(v.split(".")[0]!)).map((v) => `$${v} no es una variable de sesión de la app`),
    // resultado.x, error.x, estado.x… dependen de dónde se use: solo se comprueban usuario y param.
    ...r.dependencias.contexto.filter((c) => ["usuario", "param"].includes(c.split(".")[0]!) && !ctx.has(c)).map((c) => `${c} no está disponible aquí`),
  ];
  if (raros.length) {
    return (
      <div className="formula-aviso">
        <AlertTriangle size={13} /> {raros.join(" · ")}
      </div>
    );
  }
  return p.compacto ? null : (
    <div className="formula-ok">
      <Check size={13} /> Fórmula correcta
    </div>
  );
}

// ---------------------------------------------------------------- entrada pequeña del panel

export function EntradaFormula(p: {
  valor: string;
  tabla: TablaEsquema | null;
  pagina: Pagina;
  alCambiar: (t: string) => void;
  placeholder?: string;
  /** Título de la ventana grande: el nombre de la propiedad. */
  titulo?: string;
  /** Más cosas del contexto: resultado.x en las acciones tras un proceso… */
  extra?: Insertables["contexto"];
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [ventana, setVentana] = useState(false);
  const ins = useInsertables(p.tabla, p.pagina, p.extra);
  const ac = useAutocompletado(p.valor, p.alCambiar, ref, ins);
  const r = useMemo(() => (p.valor.trim() ? compilarFormula(p.valor) : null), [p.valor]);

  return (
    <div className="formula">
      <div className={`formula-caja ${r && !r.ok ? "con-error" : r?.ok ? "ok" : ""}`}>
        <input
          ref={ref}
          className="entrada entrada-mono"
          spellCheck={false}
          autoComplete="off"
          value={p.valor}
          placeholder={p.placeholder ?? "#CAMPO, $VARIABLE, choose(…)"}
          onChange={(e) => ac.alEscribir(e.target.value, e.target.selectionStart ?? e.target.value.length)}
          onKeyDown={(e) => {
            if (ac.teclas(e)) return;
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) setVentana(true);
          }}
          onSelect={(e) => ac.alMoverCursor(e.currentTarget.selectionStart ?? 0)}
          onBlur={() => setTimeout(ac.cerrar, 120)}
          onDoubleClick={() => setVentana(true)}
        />
        <span className="formula-estado" title={r ? (r.ok ? "Fórmula correcta" : r.error.mensaje) : ""}>
          {r && (r.ok ? <Check size={14} /> : <AlertCircle size={14} />)}
        </span>
        <button type="button" className="boton-icono" title="Abrir el editor de fórmulas (doble clic o Ctrl+Intro)" onClick={() => setVentana(true)}>
          <Maximize2 size={13} />
        </button>
        {ac.res && <ListaSugerencias res={ac.res} indice={ac.indice} alElegir={ac.elegir} alMarcar={ac.setIndice} />}
      </div>
      <Estado valor={p.valor} ins={ins} alCorregir={p.alCambiar} compacto />
      {ventana && (
        <VentanaFormula
          titulo={p.titulo ?? "Fórmula"}
          valor={p.valor}
          ins={ins}
          tabla={p.tabla}
          alAceptar={(t) => {
            p.alCambiar(t);
            setVentana(false);
          }}
          alCerrar={() => setVentana(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- ventana grande

/** Posición (en píxeles, relativa al textarea) del carácter `pos`: se calca el textarea en un div invisible. */
function coordenadas(el: HTMLTextAreaElement, pos: number): { x: number; y: number; alto: number } {
  const espejo = document.createElement("div");
  const cs = getComputedStyle(el);
  for (const k of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingLeft", "paddingRight", "paddingBottom", "borderTopWidth", "borderLeftWidth", "boxSizing", "tabSize"] as const) {
    espejo.style[k] = cs[k];
  }
  Object.assign(espejo.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre-wrap", wordWrap: "break-word", width: `${el.clientWidth}px`, top: "0", left: "-9999px" });
  espejo.textContent = el.value.slice(0, pos);
  const marca = document.createElement("span");
  marca.textContent = "​";
  espejo.appendChild(marca);
  document.body.appendChild(espejo);
  const alto = parseFloat(cs.lineHeight) || 20;
  const r = { x: marca.offsetLeft, y: marca.offsetTop - el.scrollTop, alto };
  espejo.remove();
  return r;
}

type Pestana = "campos" | "variables" | "funciones" | "operadores";

export function VentanaFormula(p: { titulo: string; valor: string; ins: Insertables; tabla: TablaEsquema | null; alAceptar: (t: string) => void; alCerrar: () => void }) {
  const [texto, setTexto] = useState(p.valor);
  const ref = useRef<HTMLTextAreaElement>(null);
  const ac = useAutocompletado(texto, setTexto, ref, p.ins);
  const [pestana, setPestana] = useState<Pestana>(p.ins.campos.length ? "campos" : "funciones");
  const [filtro, setFiltro] = useState("");
  const [pos, setPos] = useState<{ x: number; y: number; alto: number } | null>(null);
  const cambiado = texto !== p.valor;
  const firma = useMemo(() => firmaEnCursor(texto, ac.cursor, p.ins.funciones), [texto, ac.cursor, p.ins.funciones]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => {
    if (ac.res && ref.current) setPos(coordenadas(ref.current, ac.res.desde));
  }, [ac.res]);

  const cancelar = () => {
    if (!cambiado || confirm("¿Descartar los cambios de la fórmula?")) p.alCerrar();
  };
  const irA = (columna: number) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(columna - 1, columna);
  };

  return createPortal(
    <div className="ventana-fondo" onMouseDown={(e) => e.target === e.currentTarget && cancelar()}>
      <div
        className="ventana ventana-formula"
        role="dialog"
        aria-modal="true"
        aria-label={`Fórmula: ${p.titulo}`}
        onKeyDown={(e) => {
          if (e.key === "Escape") cancelar();
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            p.alAceptar(texto.trim());
          }
        }}
      >
        <header className="ventana-cabecera">
          <div>
            <div className="ventana-titulo">{p.titulo}</div>
            <div className="ventana-sub">{p.tabla ? `Ficha o fila de ${p.tabla.id} · ${p.tabla.nombre}` : "Sin registro: aquí no se pueden usar campos (#)"}</div>
          </div>
          <button type="button" className="boton-icono" title="Cerrar (Esc)" onClick={cancelar}>
            <X size={16} />
          </button>
        </header>

        <div className="ventana-cuerpo">
          <div className="ventana-principal">
            <PedirFormulaIA para={p.titulo} actual={texto} tabla={p.tabla?.id ?? null} campos={p.ins.campos.map((c) => c.id)} variables={p.ins.variables.map((v) => v.id)} alUsar={setTexto} />
            <div className="editor-formula">
              <textarea
                ref={ref}
                className="entrada entrada-mono area-formula"
                spellCheck={false}
                value={texto}
                rows={6}
                placeholder="Escribe la fórmula. # para campos, $ para variables, o empieza el nombre de una función (choose, round…). Ctrl+Espacio muestra todo."
                onChange={(e) => ac.alEscribir(e.target.value, e.target.selectionStart)}
                onKeyDown={(e) => {
                  if (ac.teclas(e)) return;
                  // Intro sin lista no escribe un salto (las fórmulas son de una línea).
                  if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) e.preventDefault();
                }}
                onSelect={(e) => ac.alMoverCursor(e.currentTarget.selectionStart)}
                onScroll={() => ac.res && ref.current && setPos(coordenadas(ref.current, ac.res.desde))}
              />
              {ac.res && pos && <ListaSugerencias res={ac.res} indice={ac.indice} alElegir={ac.elegir} alMarcar={ac.setIndice} estilo={{ position: "absolute", left: Math.min(pos.x, 360), top: pos.y + pos.alto + 4 }} />}
            </div>
            <div className="ayuda-firma">
              {firma ? (
                <>
                  <code>
                    {firma.funcion.nombre}(
                    {firma.funcion.parametros.map((x, i) => (
                      <span key={x.nombre}>
                        {i > 0 && ", "}
                        <span className={i === firma.indice ? "parametro-activo" : ""}>{x.opcional ? `[${x.nombre}]` : x.nombre}</span>
                      </span>
                    ))}
                    )
                  </code>
                  <span>{firma.funcion.descripcion}</span>
                </>
              ) : (
                <span className="prop-ayuda">Ctrl+Espacio: ver lo que se puede escribir · Ctrl+Intro: aceptar · Esc: cancelar</span>
              )}
            </div>
            <Estado valor={texto} ins={p.ins} alCorregir={setTexto} alIrA={irA} />
            <Probar texto={texto} ins={p.ins} />
          </div>

          <aside className="ventana-lateral">
            <div className="pestanas" role="tablist">
              {(["campos", "variables", "funciones", "operadores"] as const).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={pestana === t} className={pestana === t ? "activa" : ""} onClick={() => setPestana(t)}>
                  {{ campos: "Campos", variables: "Variables", funciones: "Funciones", operadores: "Operadores" }[t]}
                </button>
              ))}
            </div>
            {pestana !== "operadores" && (
              <label className="buscador">
                <Search size={13} />
                <input placeholder="Buscar…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              </label>
            )}
            <div className="lateral-lista">
              <PanelInsertables pestana={pestana} filtro={filtro} ins={p.ins} tabla={p.tabla} alInsertar={ac.insertar} />
            </div>
          </aside>
        </div>

        <footer className="ventana-pie">
          <span className="prop-ayuda">{cambiado ? "Sin aplicar todavía" : ""}</span>
          <button type="button" className="boton-secundario" onClick={cancelar}>
            Cancelar
          </button>
          <button type="button" className="boton" onClick={() => p.alAceptar(texto.trim())}>
            <Check size={15} /> Aceptar
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function PanelInsertables(p: { pestana: Pestana; filtro: string; ins: Insertables; tabla: TablaEsquema | null; alInsertar: (t: string) => void }) {
  const f = p.filtro.toLowerCase();
  const pasa = (...s: string[]) => !f || s.some((x) => x.toLowerCase().includes(f));
  const [marcada, setMarcada] = useState<string | null>(null);

  if (p.pestana === "campos") {
    if (!p.tabla) return <div className="lateral-vacio">Esta propiedad no está dentro de una ficha ni de una fila: no hay campos que usar.</div>;
    const l = p.ins.campos.filter((c) => pasa(c.id, c.nombre));
    return (
      <>
        <div className="lateral-grupo">
          {p.tabla.id} · {p.tabla.nombre}
        </div>
        {l.map((c) => (
          <button key={c.id} type="button" className="lateral-elemento" title="Clic para insertar" onClick={() => p.alInsertar(`#${c.id}`)}>
            <code>#{c.id}</code>
            <span>{c.nombre}</span>
            <span className="tipo">{c.tipo}</span>
          </button>
        ))}
      </>
    );
  }

  if (p.pestana === "variables") {
    const vs = p.ins.variables.filter((v) => pasa(v.id, v.nombre));
    const grupos = new Map<string, Insertables["contexto"]>();
    for (const c of p.ins.contexto.filter((c) => pasa(c.texto, c.detalle))) {
      const raiz = c.texto.split(".")[0]!;
      grupos.set(raiz, [...(grupos.get(raiz) ?? []), c]);
    }
    const NOMBRES: Record<string, string> = { usuario: "Usuario que ha entrado", param: "Parámetros de la página", resultado: "Resultado del proceso", error: "Error del proceso" };
    return (
      <>
        <div className="lateral-grupo">Variables de sesión</div>
        {vs.length ? (
          vs.map((v) => (
            <button key={v.id} type="button" className="lateral-elemento" onClick={() => p.alInsertar(`$${v.id}`)}>
              <code>${v.id}</code>
              <span>{v.nombre}</span>
            </button>
          ))
        ) : (
          <div className="lateral-vacio">La app no tiene variables de sesión. Se declaran en las propiedades de la app.</div>
        )}
        {[...grupos.entries()].map(([raiz, l]) => (
          <div key={raiz}>
            <div className="lateral-grupo">{NOMBRES[raiz] ?? raiz}</div>
            {l.map((c) => (
              <button key={c.texto} type="button" className="lateral-elemento" onClick={() => p.alInsertar(c.texto)}>
                <code>{c.texto}</code>
                <span>{c.detalle}</span>
              </button>
            ))}
          </div>
        ))}
      </>
    );
  }

  if (p.pestana === "funciones") {
    const cats = Object.keys(CATEGORIAS_FUNCIONES) as (keyof typeof CATEGORIAS_FUNCIONES)[];
    return (
      <>
        {cats.map((cat) => {
          const l = p.ins.funciones.filter((x) => x.categoria === cat && pasa(x.nombre, x.descripcion));
          if (!l.length) return null;
          return (
            <div key={cat}>
              <div className="lateral-grupo">{CATEGORIAS_FUNCIONES[cat]}</div>
              {l.map((x) => (
                <div key={x.nombre} className={`lateral-funcion ${marcada === x.nombre ? "abierta" : ""}`}>
                  <button type="button" className="lateral-elemento" onClick={() => p.alInsertar(`${x.nombre}()`)} onMouseEnter={() => setMarcada(x.nombre)}>
                    <code>{firmaFuncion(x)}</code>
                  </button>
                  {marcada === x.nombre && (
                    <div className="lateral-detalle">
                      <div>{x.descripcion}</div>
                      {x.ejemplo && <code>{x.ejemplo}</code>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </>
    );
  }

  return (
    <>
      {OPERADORES_AYUDA.map((o) => (
        <button key={o.simbolo} type="button" className="lateral-elemento lateral-operador" onClick={() => p.alInsertar(o.simbolo === "( )" ? "()" : ` ${o.simbolo} `)}>
          <code className="simbolo">{o.simbolo}</code>
          <span>
            {o.detalle}
            <code className="ejemplo">{o.ejemplo}</code>
          </span>
        </button>
      ))}
      <div className="lateral-vacio">
        Como en Velneo: si mezclas operadores de distinto nivel (por ejemplo <code>&</code> con <code>=</code>) pon paréntesis. Si se te olvidan, Velella te propone dónde.
      </div>
    </>
  );
}

// ---------------------------------------------------------------- probar con valores

function Probar(p: { texto: string; ins: Insertables }) {
  const r = useMemo(() => (p.texto.trim() ? compilarFormula(p.texto) : null), [p.texto]);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [abierto, setAbierto] = useState(false);
  if (!r?.ok) return null;
  const d = r.dependencias;
  const entradas = [...d.campos.map((c) => `#${c}`), ...d.variables.map((v) => `$${v}`), ...d.contexto.filter((c) => !["true", "false"].includes(c))];

  const leer = (s: string | undefined): unknown => {
    if (s === undefined || s === "") return null;
    if (/^-?\d+([.,]\d+)?$/.test(s.trim())) return Number(s.replace(",", "."));
    if (s === "true" || s === "false") return s === "true";
    return s;
  };
  let resultado: { ok: true; valor: unknown } | { ok: false; mensaje: string };
  try {
    const registro: Record<string, unknown> = {};
    const sesion: Record<string, unknown> = {};
    const contexto: Record<string, Record<string, unknown>> = {};
    for (const c of d.campos) registro[c] = leer(valores[`#${c}`]);
    for (const v of d.variables) sesion[v] = leer(valores[`$${v}`]);
    for (const c of d.contexto) {
      const [raiz, ...resto] = c.split(".");
      (contexto[raiz!] ??= {})[resto.join(".")] = leer(valores[c]);
    }
    resultado = { ok: true, valor: evaluarFormula(r, { registro, sesion, contexto }) };
  } catch (e) {
    resultado = { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }

  return (
    <div className="probar">
      <button type="button" className="probar-titulo" onClick={() => setAbierto(!abierto)}>
        <Play size={12} /> Probar con valores de ejemplo
        {!abierto && resultado.ok && entradas.length === 0 && <span className="probar-resultado-mini">= {mostrar(resultado.valor)}</span>}
      </button>
      {abierto && (
        <div className="probar-cuerpo">
          {entradas.map((k) => (
            <label key={k} className="probar-fila">
              <code>{k}</code>
              <input className="entrada" placeholder={k.startsWith("#") ? (p.ins.campos.find((c) => `#${c.id}` === k)?.nombre ?? "valor") : "valor"} value={valores[k] ?? ""} onChange={(e) => setValores({ ...valores, [k]: e.target.value })} />
            </label>
          ))}
          <div className={`probar-resultado ${resultado.ok ? "" : "con-error"}`}>
            Resultado: <strong>{resultado.ok ? mostrar(resultado.valor) : resultado.mensaje}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

function mostrar(v: unknown): string {
  if (v === null || v === undefined) return "(vacío)";
  if (typeof v === "string") return `'${v}'`;
  return String(v);
}
