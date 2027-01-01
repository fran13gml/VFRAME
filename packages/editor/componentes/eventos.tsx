"use client";
/**
 * Eventos (como vDevelop): a la izquierda los manejadores de la página con sus conexiones; en el centro el código
 * del manejador abierto, por líneas (comandos) o como texto Velneo / TypeScript; a su derecha los parámetros de
 * la línea elegida; abajo la consola de la vista previa.
 *
 * Teclas en las líneas: ↑ ↓ moverse · Insert, Ctrl+Intro o Mayús+F4 añadir comando · Supr quitar ·
 * Alt+↑ ↓ subir y bajar · Ctrl+/ desactivar · Ctrl+C / Ctrl+V copiar y pegar líneas · Intro editar parámetros.
 */
import {
  alternarDesactivada,
  buscarComando,
  buscarNodo,
  comandosRegistrados,
  conexionesDe,
  idManejadorLibre,
  insertarInstrucciones,
  cuerpoDeBloque,
  dondeAnadir,
  meterEnBloque,
  sacarDeBloque,
  lineasVelneo,
  manejadorATs,
  mismaConexion,
  moverInstruccion,
  nombreConexion,
  nuevaInstruccion,
  operacionDesconectar,
  operacionesConectar,
  operacionesRenombrarManejador,
  propiedadesDe,
  quitarInstruccion,
  rutaEnPagina,
  senalesDe,
  textoVelneo,
  describirTipo,
  ETIQUETAS_TIPO,
  TIPO_VELNEO,
  TIPOS_ELEMENTO,
  TIPOS_VARIABLE,
  type DeclaracionComando,
  type DeclaracionVariable,
  type TipoVariable,
  type Instruccion,
  type LineaTexto,
  type Pagina,
  type RutaInstruccion,
  propAplica,
  propVisible,
  operacionesRenombrarVariable,
  type TipoSubrama,
  tipoSubrama,
  ayudaSubrama,
} from "@velneo-builder/modelo";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  IndentDecrease,
  IndentIncrease,
  Ban,
  Check,
  CornerDownRight,
  Repeat,
  Code2,
  Copy,
  Eraser,
  ListTree,
  Plus,
  Search,
  Terminal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  claveRuta,
  DONDE_CORRE,
  extraDeManejador,
  problemasPorLinea,
  tablaDeManejador,
} from "@/lib/eventos";
import { tablaDeFuente } from "@/lib/contexto";
import { EditorPropiedad, EntradaFormula } from "./controles";
import { useEditor, type LineaConsola } from "./estado";
import { PedirIA, TarjetaPropuestaIA } from "./pedir-ia";
import { QuienTocoEsto } from "./diario";
import { usePropuestaEnCurso } from "@/lib/ia/en-curso";
import { claveAmbito, diferenciaLineas } from "@velneo-builder/modelo";

type Vista = "lineas" | "velneo" | "ts" | "lado";
type Sel =
  | { tipo: "linea"; ruta: RutaInstruccion }
  | { tipo: "cabecera"; dentro: RutaInstruccion; clave: string }
  | null;

// Portapapeles de líneas (también se copia como JSON al del sistema).
let portapapeles: Instruccion[] | null = null;

export function CentroEventos() {
  const { pagina, manejador, abrirManejador } = useEditor();
  if (!pagina)
    return (
      <div className="vista-previa vacia">
        Elige una página para ver sus eventos.
      </div>
    );
  const ids = Object.keys(pagina.manejadores ?? {});
  const abierto = manejador ?? ids[0] ?? null;
  return (
    <section className="eventos">
      <ListaManejadores
        pagina={pagina}
        abierto={abierto}
        alAbrir={abrirManejador}
      />
      {abierto ? (
        <EditorManejador
          key={`${pagina.id}/${abierto}`}
          pagina={pagina}
          id={abierto}
        />
      ) : (
        <div className="ev-vacio">
          <Zap size={28} />
          <p>
            Esta página aún no tiene manejadores. Elige un control (un botón,
            una rejilla, una ficha) y en sus propiedades, abajo, pulsa{" "}
            <strong>Conectar</strong> en la señal que quieras: se crea el
            manejador y se abre aquí.
          </p>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- lista de la izquierda

function ListaManejadores(p: {
  pagina: Pagina;
  abierto: string | null;
  alAbrir: (id: string) => void;
}) {
  const { hacer, problemas } = useEditor();
  const ids = Object.keys(p.pagina.manejadores ?? {}).sort();
  const errores = (id: string) =>
    problemas.filter(
      (x) =>
        x.pagina === p.pagina.id &&
        x.ruta[0] === "manejadores" &&
        x.ruta[1] === id &&
        x.nivel === "error",
    ).length;
  return (
    <aside className="ev-lista">
      <div className="ev-lista-titulo">
        Manejadores
        <button
          type="button"
          className="boton-icono"
          title="Nuevo manejador sin conectar (para llamarlo desde otros con «Interfaz: ejecutar manejador de evento»)"
          onClick={() => {
            const id = idManejadorLibre(p.pagina, "NUEVO_MANEJADOR");
            hacer(
              {
                op: "cambiarPagina",
                pagina: p.pagina.id,
                ruta: ["manejadores", id],
                valor: { lenguaje: "velneo", instrucciones: [] },
              },
              `Nuevo manejador ${id}`,
            );
            p.alAbrir(id);
          }}
        >
          <Plus size={14} />
        </button>
      </div>
      {ids.map((id) => {
        const cx = conexionesDe(p.pagina, id);
        const e = errores(id);
        return (
          <button
            key={id}
            type="button"
            className={`ev-item ${p.abierto === id ? "activo" : ""}`}
            onClick={() => p.alAbrir(id)}
          >
            <span className="ev-item-nombre">
              <Zap size={12} /> {id}
              {e > 0 && <span className="marca marca-error">{e}</span>}
            </span>
            <span className="ev-item-sub">
              {cx.length
                ? cx.map((c) => nombreConexion(p.pagina, c)).join(" · ")
                : "sin conectar"}
            </span>
          </button>
        );
      })}
      <div className="ev-lista-titulo ev-lista-variables">
        Variables de la página
      </div>
      <VariablesPagina pagina={p.pagina} />
    </aside>
  );
}

// ---------------------------------------------------------------- manejador abierto

function EditorManejador(p: { pagina: Pagina; id: string }) {
  const { hacer, esquema, problemas, avisar, abrirManejador, trazas, app } =
    useEditor();
  const { pagina, id } = p;
  const m = pagina.manejadores[id]!;
  const [vista, setVista] = useState<Vista>("lineas");
  const [sel, setSel] = useState<Sel>(
    m.instrucciones.length ? { tipo: "linea", ruta: [0] } : null,
  );
  const [selector, setSelector] = useState(false);
  const [renombrando, setRenombrando] = useState<string | null>(null);
  const lineasRef = useRef<HTMLDivElement>(null);

  // Propuesta de la IA para este manejador (IA-EN-CONTEXTO): sus líneas se enseñan en lugar de las actuales, las
  // nuevas en fantasma; no se edita hasta aceptar o descartar.
  const propuestaIA = usePropuestaEnCurso(
    claveAmbito({ tipo: "manejador", pagina: pagina.id, manejador: id }),
  );
  const propuestas =
    propuestaIA?.app.paginas.find((x) => x.id === pagina.id)?.manejadores[id]
      ?.instrucciones ?? null;
  const instrucciones = propuestas ?? m.instrucciones;
  const nuevasIA = useMemo(
    () =>
      propuestas
        ? new Set(diferenciaLineas(m.instrucciones, propuestas).nuevas)
        : null,
    [propuestas, m.instrucciones],
  );
  const lineas = useMemo(
    () => lineasVelneo(instrucciones),
    [instrucciones],
  );
  const porLinea = useMemo(
    () => problemasPorLinea(problemas, pagina, id),
    [problemas, pagina, id],
  );
  const tabla = useMemo(
    () => tablaDeManejador(pagina, id, esquema),
    [pagina, id, esquema],
  );
  // Dentro de «Por cada ficha» de un «Interfaz: Procesar», #CAMPO es la ficha de esa rejilla.
  const controlProcesar = sel?.tipo === "linea" ? procesarQueContiene(m.instrucciones, sel.ruta) : null;
  const tablaLinea = controlProcesar ? tablaDeFuente(pagina, buscarNodo(pagina.raiz, controlProcesar)?.nodo.props?.fuente, esquema) : tabla;
  const extra = useMemo(() => extraDeManejador(pagina, id), [pagina, id]);
  const conexiones = conexionesDe(pagina, id);
  const ejecutadas = useMemo(
    () => ultimaEjecucion(trazas, pagina.id, id),
    [trazas, pagina.id, id],
  );

  const poner = (instrucciones: Instruccion[], etiqueta: string) =>
    hacer(
      {
        op: "cambiarPagina",
        pagina: pagina.id,
        ruta: rutaEnPagina(id),
        valor: instrucciones,
      },
      `${etiqueta} (${id})`,
    );
  const seleccionada =
    sel?.tipo === "linea" ? instruccionEn(m.instrucciones, sel.ruta) : null;

  // Como en un editor de código: un If vacío recibe dentro lo siguiente; un Else se coloca tras su If aunque estés
  // dentro; al poner un bloque, queda elegido su hueco para que lo siguiente entre en él.
  const insertar = (nuevas: Instruccion[]) => {
    const donde = dondeAnadir(m.instrucciones, sel, nuevas[0]!.cmd);
    const r = insertarInstrucciones(m.instrucciones, donde, nuevas);
    poner(
      r.lista,
      nuevas.length === 1
        ? `Añadir ${buscarComando(nuevas[0]!.cmd)?.nombre ?? nuevas[0]!.cmd}`
        : `Pegar ${nuevas.length} líneas`,
    );
    const cuerpo = nuevas.length === 1 ? cuerpoDeBloque(nuevas[0]!.cmd) : null;
    const vacio =
      cuerpo && !(nuevas[0]![cuerpo] as Instruccion[] | undefined)?.length;
    setSel(
      vacio
        ? { tipo: "cabecera", dentro: r.ruta, clave: cuerpo }
        : { tipo: "linea", ruta: r.ruta },
    );
    setTimeout(() => lineasRef.current?.focus(), 0);
  };
  /** Tab / Mayús+Tab: meter la línea en el bloque de encima o sacarla de su bloque. */
  const sangrar = (dentro: boolean) => {
    if (sel?.tipo !== "linea") return;
    const r = (dentro ? meterEnBloque : sacarDeBloque)(m.instrucciones, sel.ruta);
    if (!r) {
      avisar({
        tipo: "info",
        texto: dentro
          ? "Encima no hay un bloque (If, For, While…) donde meterla"
          : "Ya está en el primer nivel",
      });
      return;
    }
    poner(r.lista, dentro ? "Meter en el bloque" : "Sacar del bloque");
    setSel({ tipo: "linea", ruta: r.ruta });
  };
  const quitar = () => {
    if (sel?.tipo !== "linea") return;
    const visibles = lineas.filter((l) => l.numero !== null);
    const i = visibles.findIndex(
      (l) => claveRuta(l.ruta) === claveRuta(sel.ruta),
    );
    poner(
      quitarInstruccion(m.instrucciones, sel.ruta),
      `Quitar línea ${i + 1}`,
    );
    const sig = visibles[i + 1] ?? visibles[i - 1];
    setSel(
      sig && i + 1 < visibles.length
        ? { tipo: "linea", ruta: sel.ruta }
        : sig
          ? { tipo: "linea", ruta: sig.ruta }
          : null,
    );
  };
  const desplazar = (d: -1 | 1) => {
    if (sel?.tipo !== "linea") return;
    const r = moverInstruccion(m.instrucciones, sel.ruta, d);
    if (!r) return;
    poner(r.lista, d < 0 ? "Subir línea" : "Bajar línea");
    setSel({ tipo: "linea", ruta: r.ruta });
  };
  const desactivar = () => {
    if (sel?.tipo !== "linea") return;
    poner(
      alternarDesactivada(m.instrucciones, sel.ruta),
      seleccionada?.desactivada ? "Activar línea" : "Desactivar línea",
    );
  };

  /** Filas navegables: instrucciones y cabeceras de subrama. */
  const filas = lineas;
  const indiceSel = filas.findIndex((l) =>
    sel?.tipo === "linea"
      ? !l.cabecera && claveRuta(l.ruta) === claveRuta(sel.ruta)
      : sel?.tipo === "cabecera"
        ? l.cabecera &&
          claveRuta(l.ruta) === claveRuta([...sel.dentro, sel.clave])
        : false,
  );
  const elegirFila = (l: LineaTexto) =>
    setSel(
      l.cabecera
        ? {
            tipo: "cabecera",
            dentro: l.ruta.slice(0, -1),
            clave: String(l.ruta.at(-1)),
          }
        : { tipo: "linea", ruta: l.ruta },
    );

  const teclas = (e: KeyboardEvent) => {
    if (nuevasIA) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "ArrowDown" && !e.altKey) {
      e.preventDefault();
      const f = filas[Math.min(filas.length - 1, indiceSel + 1)];
      if (f) elegirFila(f);
    } else if (e.key === "ArrowUp" && !e.altKey) {
      e.preventDefault();
      const f = filas[Math.max(0, indiceSel - 1)];
      if (f) elegirFila(f);
    } else if (e.key === "Tab" && sel?.tipo === "linea") {
      e.preventDefault();
      sangrar(!e.shiftKey);
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      desplazar(e.key === "ArrowUp" ? -1 : 1);
    } else if (
      e.key === "Insert" ||
      (mod && e.key === "Enter") ||
      (e.shiftKey && e.key === "F4")
    ) {
      e.preventDefault();
      setSelector(true);
    } else if (e.key === "Delete") {
      e.preventDefault();
      quitar();
    } else if (mod && e.key === "/") {
      e.preventDefault();
      desactivar();
    } else if (mod && e.key.toLowerCase() === "c" && seleccionada) {
      e.preventDefault();
      portapapeles = [structuredClone(seleccionada)];
      void navigator.clipboard?.writeText(JSON.stringify(portapapeles));
      avisar({ tipo: "info", texto: "Línea copiada" });
    } else if (mod && e.key.toLowerCase() === "v") {
      e.preventDefault();
      void pegar();
    } else if (e.key === "Enter" && seleccionada) {
      e.preventDefault();
      document
        .querySelector<HTMLElement>(
          ".ev-params input, .ev-params textarea, .ev-params select, .ev-params button",
        )
        ?.focus();
    }
  };
  const pegar = async () => {
    let l = portapapeles;
    try {
      const t = await navigator.clipboard?.readText();
      const j = t ? JSON.parse(t) : null;
      if (
        Array.isArray(j) &&
        j.every((x) => x && typeof x.cmd === "string" && buscarComando(x.cmd))
      )
        l = j;
    } catch {
      /* no era JSON de líneas */
    }
    if (l?.length) insertar(l);
  };

  const ts = useMemo(
    () =>
      manejadorATs(id, m, {
        variablesPagina: Object.keys(pagina.variables ?? {}),
        tabla: tabla?.id ?? null,
        conexiones: conexiones.map((c) => nombreConexion(pagina, c)),
      }),
    [id, m, pagina, tabla, conexiones],
  );

  return (
    <div className="ev-principal">
      <div className="ev-barra">
        {renombrando === null ? (
          <button
            type="button"
            className="ev-nombre"
            title="Doble clic para renombrar"
            onDoubleClick={() => setRenombrando(id)}
          >
            <Zap size={14} /> {id}
          </button>
        ) : (
          <input
            className="entrada entrada-mono ev-nombre-entrada"
            autoFocus
            value={renombrando}
            onChange={(e) =>
              setRenombrando(
                e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
              )
            }
            onBlur={() => setRenombrando(null)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setRenombrando(null);
              if (e.key === "Enter") {
                try {
                  const ops = operacionesRenombrarManejador(
                    pagina,
                    id,
                    renombrando,
                  );
                  if (ops.length) {
                    hacer(ops, `Renombrar ${id} a ${renombrando}`);
                    abrirManejador(renombrando);
                  }
                } catch (x) {
                  avisar({
                    tipo: "error",
                    texto: x instanceof Error ? x.message : String(x),
                  });
                }
                setRenombrando(null);
              }
            }}
          />
        )}
        <span className="ev-conexiones">
          {conexiones.length ? (
            conexiones.map((c, i) => (
              <span key={i} className="chip">
                {nombreConexion(pagina, c)}
              </span>
            ))
          ) : (
            <span className="prop-ayuda">
              sin conectar: se ejecuta si otro lo llama
            </span>
          )}
        </span>
        <div className="segmentado ev-vistas" role="tablist">
          {(
            [
              ["lineas", "Líneas", <ListTree key="l" size={13} />],
              ["velneo", "Texto Velneo", <Code2 key="v" size={13} />],
              ["ts", "TypeScript", <Code2 key="t" size={13} />],
              ["lado", "Líneas + TS", <Code2 key="d" size={13} />],
            ] as const
          ).map(([v, t, ic]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={vista === v}
              className={vista === v ? "activo" : ""}
              onClick={() => setVista(v)}
            >
              {ic} {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="boton-icono"
          title="Borrar el manejador (y sus conexiones)"
          onClick={() => {
            if (
              !confirm(
                `¿Borrar el manejador ${id}${conexiones.length ? " y sus conexiones" : ""}?`,
              )
            )
              return;
            hacer(
              [
                {
                  op: "cambiarPagina",
                  pagina: pagina.id,
                  ruta: ["conexiones"],
                  valor: pagina.conexiones.filter((c) => c.manejador !== id),
                },
                {
                  op: "cambiarPagina",
                  pagina: pagina.id,
                  ruta: ["manejadores", id],
                  valor: undefined,
                },
              ],
              `Borrar manejador ${id}`,
            );
            abrirManejador(null);
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <FranjaVariables
        pagina={pagina}
        id={id}
        errores={problemas.some(
          (x) =>
            x.pagina === pagina.id &&
            x.ruta[1] === id &&
            x.mensaje.includes("no está declarada"),
        )}
      />
      <div className="ev-ia">
        <QuienTocoEsto pagina={pagina.id} manejador={id} />
        <PedirIA
          ambito={{ tipo: "manejador", pagina: pagina.id, manejador: id }}
          etiqueta={`Evento · ${id}`}
          placeholder="¿Qué debe hacer este evento? La IA escribe los comandos"
          sugerencias={
            instrucciones.length
              ? ["Añade tratamiento de errores", "Pide confirmación antes"]
              : undefined
          }
        />
        <TarjetaPropuestaIA
          ambito={{ tipo: "manejador", pagina: pagina.id, manejador: id }}
        />
      </div>
      <div
        className={`ev-cuerpo vista-${vista} ${nuevasIA ? "con-propuesta-ia" : ""}`}
      >
        {(vista === "lineas" || vista === "lado") && (
          <div className="ev-codigo">
            <div className="ev-herramientas">
              <button
                type="button"
                className="boton boton-secundario boton-pequeno"
                onClick={() => setSelector(true)}
                disabled={!!nuevasIA}
                title="Añadir comando (Insert · Ctrl+Intro · Mayús+F4)"
              >
                <Plus size={13} /> Comando
              </button>
              <button
                type="button"
                className="boton-icono"
                disabled={sel?.tipo !== "linea" || !!nuevasIA}
                title="Subir (Alt+↑)"
                onClick={() => desplazar(-1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="boton-icono"
                disabled={sel?.tipo !== "linea" || !!nuevasIA}
                title="Bajar (Alt+↓)"
                onClick={() => desplazar(1)}
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="boton-icono"
                disabled={sel?.tipo !== "linea" || !!nuevasIA}
                title="Meter en el bloque de encima (Tab)"
                aria-label="Meter en el bloque de encima"
                onClick={() => sangrar(true)}
              >
                <IndentIncrease size={14} />
              </button>
              <button
                type="button"
                className="boton-icono"
                disabled={sel?.tipo !== "linea" || !!nuevasIA}
                title="Sacar del bloque (Mayús+Tab)"
                aria-label="Sacar del bloque"
                onClick={() => sangrar(false)}
              >
                <IndentDecrease size={14} />
              </button>
              <button
                type="button"
                className="boton-icono"
                disabled={sel?.tipo !== "linea" || !!nuevasIA}
                title="Desactivar / activar (Ctrl+/)"
                onClick={desactivar}
              >
                <Ban size={14} />
              </button>
              <button
                type="button"
                className="boton-icono"
                disabled={sel?.tipo !== "linea" || !!nuevasIA}
                title="Quitar (Supr)"
                onClick={quitar}
              >
                <Trash2 size={14} />
              </button>
              <span className="prop-ayuda ev-teclas">
                Insert añadir · Supr quitar · Alt+↑↓ mover · Ctrl+/ desactivar
              </span>
            </div>
            <div
              className="ev-lineas"
              tabIndex={0}
              ref={lineasRef}
              onKeyDown={teclas}
              role="listbox"
              aria-label={`Código de ${id}`}
            >
              {lineas.length === 0 && (
                <button
                  type="button"
                  className="ev-linea ev-linea-vacia"
                  onClick={() => setSelector(true)}
                >
                  <span className="ev-num" />
                  <span>
                    Manejador vacío: pulsa Insert o «+ Comando» para empezar.
                  </span>
                </button>
              )}
              {lineas.map((l) => {
                const k = claveRuta(l.ruta);
                const activa =
                  !!sel &&
                  (l.cabecera
                    ? sel.tipo === "cabecera" &&
                      claveRuta([...sel.dentro, sel.clave]) === k
                    : sel.tipo === "linea" && claveRuta(sel.ruta) === k);
                const pr = l.cabecera ? [] : (porLinea.get(k) ?? []);
                const nivelPr = pr.some((x) => x.nivel === "error")
                  ? "error"
                  : pr.length
                    ? "aviso"
                    : null;
                return (
                  <div
                    key={(l.cabecera ? "c:" : "l:") + k}
                    role="option"
                    aria-selected={activa}
                    className={`ev-linea ${activa && !nuevasIA ? "activa" : ""} ${l.cabecera ? "ev-cabecera" : ""} ${l.hueco ? "ev-linea-hueco" : ""} ${l.vacia ? "vacia" : ""} ${l.desactivada ? "desactivada" : ""} ${ejecutadas.has(k) && !nuevasIA ? "ejecutada" : ""} ${nuevasIA?.has(Number(l.ruta[0])) ? "ev-linea-ia" : ""}`}
                    data-linea-ia={nuevasIA?.has(Number(l.ruta[0])) ? "" : undefined}
                    onMouseDown={() => !nuevasIA && elegirFila(l)}
                    onDoubleClick={() =>
                      l.cabecera
                        ? setSelector(true)
                        : document
                            .querySelector<HTMLElement>(
                              ".ev-params input, .ev-params textarea, .ev-params select",
                            )
                            ?.focus()
                    }
                    title={pr.map((x) => x.mensaje).join("\n") || undefined}
                  >
                    <span className="ev-num">{l.numero ?? ""}</span>
                    <span className="ev-marca">
                      {nivelPr === "error" ? (
                        <AlertCircle size={12} />
                      ) : nivelPr === "aviso" ? (
                        <AlertTriangle size={12} />
                      ) : null}
                    </span>
                    <span
                      className="ev-texto"
                      style={{ paddingLeft: `${l.nivel * 18}px` }}
                    >
                      {[
                        ...(l.guias ?? []),
                        ...(l.cabecera && l.tipo
                          ? [{ nivel: l.nivel, tipo: l.tipo }]
                          : []),
                      ].map((g, n) => (
                        <i
                          key={n}
                          aria-hidden
                          className={`ev-guia t-${g.tipo}`}
                          style={{ left: `${g.nivel * 18 - 10}px` }}
                        />
                      ))}
                      {l.hueco ? (
                        <span className="ev-hueco">
                          vacío · añade aquí (Insert)
                        </span>
                      ) : l.cabecera ? (
                        <CabeceraSubrama
                          texto={l.texto}
                          tipo={l.tipo ?? "otro"}
                          ayuda={l.ayuda}
                          vacia={!!l.vacia}
                        />
                      ) : (
                        <TextoLinea
                          texto={l.texto}
                          cmd={
                            instruccionEn(instrucciones, l.ruta)?.cmd ?? ""
                          }
                        />
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {vista === "velneo" && (
          <Texto
            titulo="Texto Velneo"
            texto={textoVelneo(m.instrucciones)}
            numerado
          />
        )}
        {(vista === "ts" || vista === "lado") && (
          <Texto titulo="TypeScript (generado, solo lectura)" texto={ts} ts />
        )}
        {(vista === "lineas" || vista === "lado") && !nuevasIA && (
          <Parametros
            pagina={pagina}
            id={id}
            sel={sel}
            instruccion={seleccionada}
            problemas={
              sel?.tipo === "linea"
                ? (porLinea.get(claveRuta(sel.ruta)) ?? [])
                : []
            }
            tabla={tablaLinea}
            extra={extra}
            procesar={controlProcesar}
            instrucciones={m.instrucciones}
          />
        )}
      </div>
      <Consola pagina={pagina} />
      {selector && (
        <SelectorComando
          alCerrar={() => {
            setSelector(false);
            setTimeout(() => lineasRef.current?.focus(), 0);
          }}
          alElegir={(cmd) => {
            setSelector(false);
            let i = nuevaInstruccion(cmd);
            if (cmd === "navegar") {
              const otra = app.paginas.find((x) => x.id !== pagina.id);
              if (otra) i = { ...i, pagina: otra.id };
            }
            insertar([i]);
          }}
        />
      )}
    </div>
  );
}

/**
 * El control (rejilla) del «Interfaz: Procesar» más cercano cuya subrama «Por cada ficha» contiene esa línea:
 * de ahí sale la tabla de «Modificar campo».
 */
function procesarQueContiene(
  lista: readonly Instruccion[],
  ruta: RutaInstruccion,
): string | null {
  let l: readonly Instruccion[] = lista;
  let encontrado: string | null = null;
  for (let k = 0; k + 1 < ruta.length; k += 2) {
    const i = l[ruta[k] as number];
    if (!i) return encontrado;
    const rama = ruta[k + 1] as string;
    if (i.cmd === "procesarRejilla" && rama === "cuerpo")
      encontrado = typeof i.control === "string" ? i.control : null;
    l = (i[rama] as Instruccion[] | undefined) ?? [];
  }
  return encontrado;
}

function instruccionEn(
  lista: readonly Instruccion[],
  ruta: RutaInstruccion,
): Instruccion | null {
  let l: readonly Instruccion[] = lista;
  let i: Instruccion | null = null;
  for (let k = 0; k < ruta.length; k++) {
    i = l[ruta[k] as number] ?? null;
    if (!i) return null;
    if (k + 1 < ruta.length)
      l = (i[ruta[++k] as string] as Instruccion[] | undefined) ?? [];
  }
  return i;
}

const EXPLICACION_SUBRAMA: Record<TipoSubrama, string> = {
  repite:
    "Se ejecuta una vez por vuelta; dentro valen «Finalizar bucle» y «Continue».",
  bien: "Es el camino de «va bien» o «sí».",
  mal: "Es el camino de «falla», «cancela» o «no hay»; si es un error, error.mensaje dice qué pasó.",
  otro: "Es otro camino posible.",
};

const ICONO_SUBRAMA = {
  repite: Repeat,
  bien: Check,
  mal: AlertTriangle,
  otro: CornerDownRight,
} as const;

/** Rótulo de una subrama: chip del color de su camino y ayuda corta. Vacía: plegada en «+ Si falla». */
function CabeceraSubrama(p: {
  texto: string;
  tipo: TipoSubrama;
  ayuda?: string | undefined;
  vacia: boolean;
}) {
  const Icono = p.vacia ? Plus : ICONO_SUBRAMA[p.tipo];
  const rotulo = p.texto.replace(/:$/, "");
  return (
    <>
      <span className={`ev-sub t-${p.tipo}`}>
        <Icono size={11} aria-hidden />
        {rotulo}
      </span>
      {p.ayuda && (
        <span className="ev-sub-ayuda">
          {p.vacia ? `vacía · ${p.ayuda}` : p.ayuda}
        </span>
      )}
    </>
  );
}

/** Texto de una línea con el nombre del comando resaltado, como en vDevelop. */
function TextoLinea(p: { texto: string; cmd: string }) {
  const d = buscarComando(p.cmd);
  if (p.texto.startsWith("//"))
    return <span className="ev-comentario">{p.texto}</span>;
  const m = /^([^(]+?)(\s*\(.*)?$/.exec(p.texto);
  return (
    <>
      <span
        className={`ev-cmd ev-cmd-${d?.carpeta[0]?.toLowerCase().replace(/\s/g, "") ?? "x"}`}
      >
        {m?.[1] ?? p.texto}
      </span>
      {m?.[2] && <span className="ev-args">{m[2]}</span>}
    </>
  );
}

function Texto(p: {
  titulo: string;
  texto: string;
  numerado?: boolean;
  ts?: boolean;
}) {
  const { avisar } = useEditor();
  return (
    <div className="ev-texto-vista">
      <div className="ev-herramientas">
        <span className="prop-ayuda">{p.titulo}</span>
        <button
          type="button"
          className="boton-icono"
          title="Copiar"
          onClick={() => {
            void navigator.clipboard?.writeText(p.texto);
            avisar({ tipo: "info", texto: "Copiado" });
          }}
        >
          <Copy size={14} />
        </button>
      </div>
      <pre className="ev-pre">
        {p.texto.split("\n").map((l, i) => {
          const c = p.ts ? l.indexOf("//") : -1;
          return (
            <div key={i} className="ev-pre-linea">
              {p.numerado && <span className="ev-num">{i + 1}</span>}
              {c >= 0 ? (
                <>
                  {l.slice(0, c)}
                  <span className="ev-comentario">{l.slice(c)}</span>
                </>
              ) : (
                l || " "
              )}
            </div>
          );
        })}
      </pre>
    </div>
  );
}

/** Variables locales del manejador, encima del código (como las variables de un proceso en vDevelop). */
function FranjaVariables(p: { pagina: Pagina; id: string; errores: boolean }) {
  const vars = p.pagina.manejadores[p.id]?.variables ?? {};
  const n = Object.keys(vars).length;
  const [abierta, setAbierta] = useState(n > 0 || p.errores);
  useEffect(() => {
    if (p.errores) setAbierta(true);
  }, [p.errores]);
  return (
    <section className={`ev-variables ${abierta ? "abierta" : ""}`}>
      <button
        type="button"
        className="ev-variables-cabecera"
        onClick={() => setAbierta(!abierta)}
        aria-expanded={abierta}
      >
        <span>{abierta ? "▾" : "▸"}</span> Variables del manejador{" "}
        {n > 0 && <span className="contador">{n}</span>}
        {!abierta && n > 0 && (
          <span className="ev-variables-resumen">
            {Object.entries(vars)
              .map(([k, d]) => `${k}: ${describirTipo(d)}`)
              .join(" · ")}
          </span>
        )}
        {p.errores && <span className="marca marca-error">sin declarar</span>}
      </button>
      {abierta && (
        <div className="ev-variables-cuerpo">
          <p className="prop-ayuda">
            Como en Velneo, se declaran con su tipo y empiezan vacías (texto «»,
            número 0, lista vacía…). Las de la página las ven todos los
            manejadores.
          </p>
          <VariablesManejador pagina={p.pagina} id={p.id} />
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- parámetros de la línea elegida

function Parametros(p: {
  pagina: Pagina;
  id: string;
  sel: Sel;
  instruccion: Instruccion | null;
  problemas: { nivel: string; mensaje: string; param: string | null }[];
  tabla: ReturnType<typeof tablaDeManejador>;
  extra: { texto: string; detalle: string }[];
  /** Rejilla del «Interfaz: Procesar» que contiene la línea (para «Modificar campo»). */
  procesar: string | null;
  instrucciones: readonly Instruccion[];
}) {
  const { hacer, esquema } = useEditor();
  const i = p.instruccion;
  if (p.sel?.tipo === "cabecera") {
    const { dentro, clave } = p.sel;
    const padre = instruccionEn(p.instrucciones, dentro);
    const dp = padre ? buscarComando(padre.cmd) : undefined;
    const sub = dp?.subramas?.find((x) => x.clave === clave);
    const tipo = padre ? tipoSubrama(padre.cmd, clave) : "otro";
    const ayuda = padre ? ayudaSubrama(padre.cmd, clave) : "";
    return (
      <aside className="ev-params ev-panel-sub">
        <CabeceraSubrama
          texto={sub?.etiqueta ?? clave}
          tipo={tipo}
          vacia={false}
        />
        <p className="prop-ayuda">
          Subrama de <strong>{dp?.nombre ?? padre?.cmd ?? "…"}</strong>
          {ayuda ? `: ${ayuda}.` : "."} {EXPLICACION_SUBRAMA[tipo]}
        </p>
        <p className="prop-ayuda">
          Pulsa Insert (o doble clic) para añadir un comando dentro. Vacía,
          no hace nada: se ve plegada en una línea.
        </p>
      </aside>
    );
  }
  if (!i || p.sel?.tipo !== "linea")
    return (
      <aside className="ev-params">
        <div className="prop-ayuda">
          Elige una línea para ver sus parámetros.
        </div>
      </aside>
    );
  const d: DeclaracionComando | undefined = buscarComando(i.cmd);
  if (!d)
    return (
      <aside className="ev-params">
        <div className="prop-problema prop-problema-error">
          Comando desconocido: {i.cmd}
        </div>
      </aside>
    );
  const ruta = p.sel.ruta;
  const nombres = new Set(propiedadesDe(d.parametros).map(([k]) => k));
  const generales = p.problemas.filter(
    (x) => !x.param || !nombres.has(x.param),
  );
  return (
    <aside className="ev-params">
      <div className="ev-params-cabecera">
        <strong>{d.nombre}</strong>
        <span className={`chip chip-${d.corre}`}>{DONDE_CORRE[d.corre]}</span>
        {d.velneo === null && (
          <span
            className="chip chip-nuevo"
            title="No existe en Velneo: lo aporta la web"
          >
            nuevo web
          </span>
        )}
      </div>
      <p className="prop-ayuda">{d.descripcion}</p>
      {d.velneo && <p className="prop-ayuda">Velneo: «{d.velneo}»</p>}
      {propiedadesDe(d.parametros)
        .filter(([k, , meta]) => propAplica(i, k) && propVisible(meta, i))
        .map(([k, , meta]) => (
          <EditorPropiedad
            key={k}
            nombre={k}
            meta={meta}
            valor={i[k]}
            entorno={{
              pagina: p.pagina,
              tabla: p.tabla,
              hermanas: i,
              problemas: p.problemas.filter((x) => x.param === k) as never,
              extra: p.extra,
              manejador: p.id,
              procesar: p.procesar,
            }}
            alCambiar={(v) =>
              hacer(
                [
                  {
                    op: "cambiarPagina",
                    pagina: p.pagina.id,
                    ruta: [...rutaEnPagina(p.id, ruta), k],
                    valor: v,
                  },
                  // Lo que se rellena solo (la tabla del maestro al elegir el puntero, la del plural…).
                  ...Object.entries(d.completar?.({ ...i, [k]: v }, { esquema, tabla: p.tabla?.id ?? null }) ?? {}).map(([kc, vc]) => ({
                    op: "cambiarPagina" as const,
                    pagina: p.pagina.id,
                    ruta: [...rutaEnPagina(p.id, ruta), kc],
                    valor: vc,
                  })),
                ],
                `${d.nombre}: ${meta.etiqueta} (${p.id})`,
              )
            }
          />
        ))}
      {generales.map((x, n) => (
        <div key={n} className={`prop-problema prop-problema-${x.nivel}`}>
          <AlertCircle size={12} /> {x.mensaje}
        </div>
      ))}
      {d.ejemplo && (
        <p className="prop-ayuda">
          Ejemplo: <code>{d.ejemplo}</code>
        </p>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------- selector de comandos (Mayús+F4 en vDevelop)

/**
 * Selector de comandos como en vDevelop: carpetas a la izquierda (Básicos, Interfaz, Velneo, Sistema y sus
 * subcarpetas, con su cuenta) y los comandos de la carpeta a la derecha, con la ficha del marcado abajo.
 * «Recientes» guarda los últimos usados (en este navegador). Al escribir, busca en todas las carpetas.
 * Teclado: ↑↓ en la lista, ←→ cambia de carpeta, Intro añade, Esc cierra.
 */
const ORDEN_CARPETAS: Record<string, string[]> = {
  Básicos: ["Controles de flujo", "Variables", "Ejecución", "Listas y JSON", "Depuración"],
  Interfaz: ["Navegación", "Ventana", "Diálogos", "Controles", "Rejillas", "Objeto"],
  Velneo: ["Datos", "Procesos", "Disco del servidor"],
  Sistema: ["", "Sesión y auditoría", "Preferencias del usuario", "Ficheros", "Dispositivo", "Lectores"],
};
const RECIENTES = "vframe:comandos-recientes";
const CARPETA_ULTIMA = "vframe:comandos-carpeta";

function leerLocal(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function escribirLocal(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento */
  }
}

interface CarpetaComandos {
  clave: string;
  raiz: string;
  sub: string;
  comandos: DeclaracionComando[];
}

export function carpetasDeComandos(todos: readonly DeclaracionComando[]): CarpetaComandos[] {
  const m = new Map<string, CarpetaComandos>();
  for (const d of todos) {
    const raiz = d.carpeta[0] ?? "Otros";
    const sub = d.carpeta.slice(1).join(" › ");
    const clave = d.carpeta.join(" › ") || "Otros";
    if (!m.has(clave)) m.set(clave, { clave, raiz, sub, comandos: [] });
    m.get(clave)!.comandos.push(d);
  }
  const raices = Object.keys(ORDEN_CARPETAS);
  const pos = (c: CarpetaComandos) => {
    const r = raices.indexOf(c.raiz);
    const s = r >= 0 ? ORDEN_CARPETAS[c.raiz]!.indexOf(c.sub) : -1;
    return (r < 0 ? 99 : r) * 100 + (s < 0 ? 50 : s);
  };
  return [...m.values()].sort((a, b) => pos(a) - pos(b) || a.clave.localeCompare(b.clave));
}

function SelectorComando(p: { alElegir: (cmd: string) => void; alCerrar: () => void }) {
  const todos = useMemo(() => comandosRegistrados(), []);
  const carpetas = useMemo(() => carpetasDeComandos(todos), [todos]);
  const recientes = useMemo(() => {
    const ids = (leerLocal(RECIENTES) ?? "").split(",").filter(Boolean);
    return ids.map((id) => todos.find((d) => d.id === id)).filter((d): d is DeclaracionComando => !!d);
  }, [todos]);
  const [carpeta, setCarpeta] = useState<string>(() => {
    const c = leerLocal(CARPETA_ULTIMA);
    return c && (c === "Recientes" || carpetas.some((x) => x.clave === c)) ? c : recientes.length ? "Recientes" : carpetas[0]?.clave ?? "";
  });
  const [filtro, setFiltro] = useState("");
  const [marcado, setMarcado] = useState(0);
  const f = filtro.trim().toLowerCase();
  // Al buscar, por relevancia: nombre que empieza igual > nombre > equivalente de Velneo > id > carpeta > descripción.
  const puntos = (d: DeclaracionComando): number => {
    const n = d.nombre.toLowerCase();
    // El nombre que tuvo en Velella (antes de usar el de Velneo): «si» sigue encontrando «If».
    const alias = (d.alias ?? []).map((a) => a.toLowerCase());
    if (n === f || alias.includes(f)) return 120;
    if (n.startsWith(f)) return 100;
    if (alias.some((a) => a.startsWith(f))) return 90;
    if (n.includes(f)) return 80;
    if (alias.some((a) => a.includes(f))) return 70;
    if ((d.velneo ?? "").toLowerCase().includes(f)) return 60;
    if (d.id.toLowerCase().includes(f)) return 50;
    if (d.carpeta.join(" ").toLowerCase().includes(f)) return 30;
    if (d.descripcion.toLowerCase().includes(f)) return 10;
    return 0;
  };
  const lista: DeclaracionComando[] = f
    ? todos
        .map((d) => ({ d, p: puntos(d) }))
        .filter((x) => x.p > 0)
        .sort((a, b) => b.p - a.p)
        .map((x) => x.d)
    : carpeta === "Recientes"
      ? recientes
      : (carpetas.find((c) => c.clave === carpeta)?.comandos ?? []);
  const elegido = lista[marcado];
  const orden = ["Recientes", ...carpetas.map((c) => c.clave)].filter((c) => c !== "Recientes" || recientes.length);

  const abrirCarpeta = (c: string) => {
    setCarpeta(c);
    setFiltro("");
    setMarcado(0);
    escribirLocal(CARPETA_ULTIMA, c);
  };
  const elegir = (d: DeclaracionComando | undefined) => {
    if (!d) return;
    escribirLocal(RECIENTES, [d.id, ...recientes.map((x) => x.id).filter((x) => x !== d.id)].slice(0, 8).join(","));
    p.alElegir(d.id);
  };
  useEffect(() => setMarcado(0), [filtro]);
  useEffect(() => {
    document.querySelector(".selector-comando .marcado")?.scrollIntoView({ block: "nearest" });
  }, [marcado, carpeta]);

  let raizAnterior = "";
  return createPortal(
    <div className="ventana-fondo" onMouseDown={(e) => e.target === e.currentTarget && p.alCerrar()}>
      <div className="ventana selector-comando" role="dialog" aria-label="Añadir comando">
        <div className="ventana-cabecera">
          <Search size={15} />
          <input
            className="entrada"
            autoFocus
            aria-label="Buscar un comando"
            placeholder="Busca un comando: si, proceso, mensaje, bucle…"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setMarcado((m) => Math.min(lista.length - 1, m + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setMarcado((m) => Math.max(0, m - 1));
              } else if (!f && (e.key === "ArrowRight" || e.key === "ArrowLeft") && !filtro) {
                e.preventDefault();
                const i = orden.indexOf(carpeta);
                const j = Math.max(0, Math.min(orden.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)));
                abrirCarpeta(orden[j]!);
              } else if (e.key === "Enter") elegir(elegido);
              else if (e.key === "Escape") p.alCerrar();
            }}
          />
          <button type="button" className="boton-icono" onClick={p.alCerrar} aria-label="Cerrar">
            <X size={15} />
          </button>
        </div>
        <div className="selector-comando-cuerpo">
          <nav className="selector-comando-carpetas" aria-label="Carpetas de comandos">
            {recientes.length > 0 && (
              <button type="button" className={`selector-carpeta ${!f && carpeta === "Recientes" ? "activa" : ""}`} aria-current={!f && carpeta === "Recientes" ? "true" : undefined} onClick={() => abrirCarpeta("Recientes")}>
                <span>Recientes</span>
                <span className="selector-carpeta-cuenta">{recientes.length}</span>
              </button>
            )}
            {carpetas.map((c) => {
              const titulo = c.raiz !== raizAnterior ? (raizAnterior = c.raiz) : null;
              const activa = !f && carpeta === c.clave;
              return (
                <div key={c.clave}>
                  {titulo && <div className="selector-carpeta-raiz">{titulo}</div>}
                  <button type="button" className={`selector-carpeta ${c.sub ? "sub" : ""} ${activa ? "activa" : ""}`} aria-current={activa ? "true" : undefined} onClick={() => abrirCarpeta(c.clave)}>
                    <span>{c.sub || "General"}</span>
                    <span className="selector-carpeta-cuenta">{c.comandos.length}</span>
                  </button>
                </div>
              );
            })}
          </nav>
          <div className="selector-comando-derecha">
            <div className="selector-comando-titulo">{f ? `${lista.length} resultados para «${filtro.trim()}»` : carpeta}</div>
            <div className="selector-comando-lista" role="listbox" aria-label="Comandos">
              {lista.length === 0 && <div className="prop-ayuda">Ningún comando coincide.</div>}
              {lista.map((d, n) => (
                <button key={d.id} type="button" role="option" aria-selected={n === marcado} className={`selector-comando-item ${n === marcado ? "marcado" : ""}`} onMouseMove={() => n !== marcado && setMarcado(n)} onClick={() => elegir(d)}>
                  <span className="selector-comando-nombre">
                    {d.nombre}
                    {d.velneo === null && <span className="chip chip-nuevo">nuevo web</span>}
                    {d.corre !== "navegador" && <span className={`chip chip-${d.corre}`}>{DONDE_CORRE[d.corre]}</span>}
                  </span>
                  {f && <small className="selector-comando-carpeta">{d.carpeta.join(" › ")}</small>}
                </button>
              ))}
            </div>
            {elegido && (
              <div className="selector-comando-ficha" aria-live="polite">
                <strong>{elegido.nombre}</strong>
                <p>{elegido.descripcion}</p>
                <small>
                  {elegido.velneo === elegido.nombre ? <>Igual que en Velneo</> : elegido.velneo ? <>En Velneo: {elegido.velneo}</> : <>Nuevo de la web (no existe en Velneo)</>}
                  {elegido.alias?.length ? <> · antes «{elegido.alias.join("», «")}»</> : null} · {DONDE_CORRE[elegido.corre]}
                </small>
              </div>
            )}
          </div>
        </div>
        <div className="selector-comando-pie">
          <span>↑↓ comando</span>
          <span>←→ carpeta</span>
          <span>Intro añadir</span>
          <span>Esc cerrar</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- consola

/** Líneas que se ejecutaron en la última ejecución del manejador (para marcarlas). */
function ultimaEjecucion(
  trazas: readonly LineaConsola[],
  pagina: string,
  id: string,
): Set<string> {
  const out = new Set<string>();
  for (let k = trazas.length - 1; k >= 0; k--) {
    const t = trazas[k]!;
    if (t.pagina !== pagina) continue;
    if (t.tipo === "inicio" && t.manejador === id) break;
    if (t.tipo === "linea" && t.manejador === id && t.ruta)
      out.add(claveRuta(t.ruta));
  }
  return out;
}

function Consola(p: { pagina: Pagina }) {
  const { trazas, limpiarConsola, abrirManejador, dividir, centro } =
    useEditor();
  const [abierta, setAbierta] = useState(true);
  const fin = useRef<HTMLDivElement>(null);
  const mias = trazas.filter(
    (t) => t.pagina === p.pagina.id && t.tipo !== "linea",
  );
  useEffect(() => {
    fin.current?.scrollIntoView({ block: "nearest" });
  }, [mias.length]);
  return (
    <section className={`ev-consola ${abierta ? "abierta" : ""}`}>
      <div className="ev-consola-cabecera">
        <button
          type="button"
          className="enlace"
          onClick={() => setAbierta(!abierta)}
        >
          <Terminal size={13} /> Consola{" "}
          {mias.length > 0 && <span className="contador">{mias.length}</span>}
        </button>
        {!(dividir && centro === "eventos") && (
          <span className="prop-ayuda">
            Pulsa «Dividir» para probar en la vista previa mientras ves el
            código.
          </span>
        )}
        <button
          type="button"
          className="boton-icono"
          title="Limpiar"
          onClick={limpiarConsola}
        >
          <Eraser size={13} />
        </button>
      </div>
      {abierta && (
        <div className="ev-consola-lista">
          {mias.length === 0 && (
            <div className="prop-ayuda">
              Aquí aparece lo que hacen los manejadores al probarlos en la vista
              previa (Debug mensaje, errores, tiempos).
            </div>
          )}
          {mias.map((t) => (
            <button
              key={t.n}
              type="button"
              className={`ev-traza ev-traza-${t.tipo} ${t.nivel === "aviso" ? "ev-traza-aviso" : ""}`}
              onClick={() => abrirManejador(t.manejador)}
            >
              <span className="ev-traza-hora">
                {new Date(t.t).toLocaleTimeString("es-ES")}
              </span>
              <span className="ev-traza-man">{t.manejador}</span>
              <span>
                {t.tipo === "inicio" && "▶ empieza"}
                {t.tipo === "fin" &&
                  `■ termina en ${t.ms} ms${t.cancelado ? " (cancelado)" : ""}`}
                {(t.tipo === "debug" || t.tipo === "error") && t.texto}
              </span>
            </button>
          ))}
          <div ref={fin} />
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- en el panel de propiedades

/**
 * Señales de un control (o de la página, control ""), abajo a la derecha como en vDevelop: cada una con su
 * manejador (Abrir lleva al código, en el centro) o con «Conectar», que crea el manejador y lo abre.
 */
export function GrupoEventos(p: { pagina: Pagina; control: string }) {
  const { hacer, setCentro, abrirManejador, app } = useEditor();
  // Con las señales propias del formulario reutilizable que use el componente.
  const senales = senalesDe(p.pagina, p.control, app.paginas, app.app);
  if (!senales.length) return null;
  const abrir = (id: string) => {
    abrirManejador(id);
    setCentro("eventos");
  };
  return (
    <div className="senales">
      {senales.map(({ senal, subcontrol, etiquetaSub }) => {
        const c = {
          control: p.control,
          senal: senal.id,
          ...(subcontrol ? { subcontrol } : {}),
        };
        const cx = p.pagina.conexiones.find((x) => mismaConexion(x, c));
        const n = cx
          ? p.pagina.manejadores[cx.manejador]?.instrucciones.length
          : 0;
        return (
          <div key={`${senal.id}/${subcontrol ?? ""}`} className="senal">
            <div
              className="senal-nombre"
              title={`${senal.descripcion}${senal.velneo ? ` (Velneo: ${senal.velneo})` : ""}`}
            >
              <Zap size={12} /> {etiquetaSub ? `${etiquetaSub} · ` : ""}
              {senal.nombre}
              {senal.cancelable && <span className="chip">cancelable</span>}
            </div>
            {cx ? (
              <div className="senal-acciones">
                <button
                  type="button"
                  className="boton boton-secundario boton-pequeno senal-manejador"
                  onClick={() => abrir(cx.manejador)}
                  title="Abrir el código en el centro"
                >
                  <Code2 size={12} /> {cx.manejador}
                  <span className="prop-ayuda">
                    {n ? `${n} líneas` : "vacío"}
                  </span>
                </button>
                <button
                  type="button"
                  className="boton-icono"
                  title="Desconectar (el manejador se conserva)"
                  onClick={() =>
                    hacer(
                      operacionDesconectar(p.pagina, c),
                      `Desconectar ${nombreConexion(p.pagina, c)}`,
                    )
                  }
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <div className="senal-acciones">
                <button
                  type="button"
                  className="boton boton-pequeno"
                  onClick={() => {
                    const r = operacionesConectar(p.pagina, c);
                    hacer(r.ops, `Conectar ${nombreConexion(p.pagina, c)}`);
                    abrir(r.manejador);
                  }}
                >
                  <Plus size={12} /> Conectar
                </button>
                {Object.keys(p.pagina.manejadores ?? {}).length > 0 && (
                  <select
                    className="entrada senal-existente"
                    value=""
                    aria-label="Conectar a un manejador que ya existe"
                    onChange={(e) => {
                      const m = e.target.value;
                      if (!m) return;
                      hacer(
                        {
                          op: "cambiarPagina",
                          pagina: p.pagina.id,
                          ruta: ["conexiones"],
                          valor: [
                            ...p.pagina.conexiones,
                            { ...c, manejador: m },
                          ],
                        },
                        `Conectar ${nombreConexion(p.pagina, c)} a ${m}`,
                      );
                    }}
                  >
                    <option value="">o usar uno existente…</option>
                    {Object.keys(p.pagina.manejadores).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Variables de la página: se comparten entre manejadores mientras la página está abierta. Con tipo, como en Velneo. */
export function VariablesPagina(p: { pagina: Pagina }) {
  const { hacer } = useEditor();
  return (
    <EditorVariables
      variables={p.pagina.variables ?? {}}
      pagina={p.pagina}
      conInicial
      conInterfaz
      alCambiar={(v, etiqueta) =>
        hacer(
          {
            op: "cambiarPagina",
            pagina: p.pagina.id,
            ruta: ["variables"],
            valor: v,
          },
          etiqueta,
        )
      }
    />
  );
}

/** Variables locales de un manejador: declaradas con su tipo; empiezan vacías de su tipo. */
export function VariablesManejador(p: { pagina: Pagina; id: string }) {
  const { hacer } = useEditor();
  const vars = p.pagina.manejadores[p.id]?.variables ?? {};
  return (
    <EditorVariables
      variables={vars}
      pagina={p.pagina}
      ocupados={Object.keys(p.pagina.variables ?? {})}
      alCambiar={(v, etiqueta) =>
        hacer(
          {
            op: "cambiarPagina",
            pagina: p.pagina.id,
            ruta: ["manejadores", p.id, "variables"],
            valor: v,
          },
          `${etiqueta} (${p.id})`,
        )
      }
    />
  );
}

/** Declaración de una variable de página con su interfaz como objeto (OBJETOS-Y-VENTANAS.md). */
type ConInterfaz = DeclaracionVariable & {
  entrada?: boolean;
  salida?: boolean;
  obligatoria?: boolean;
};

/** Lista de variables con su tipo (y lo que el tipo necesita: elemento de la lista, tabla de los registros). */
function EditorVariables(p: {
  variables: Record<string, DeclaracionVariable>;
  pagina: Pagina;
  conInicial?: boolean;
  /** Variables de página: se marcan como entrada / salida / obligatoria (su interfaz como objeto) y se renombran en todas partes. */
  conInterfaz?: boolean;
  /** Nombres que no se pueden usar (p. ej. las de la página, para una local). */
  ocupados?: string[];
  alCambiar: (v: Record<string, DeclaracionVariable>, etiqueta: string) => void;
}) {
  const { avisar, app, hacer } = useEditor();
  const [nueva, setNueva] = useState("");
  const [tipo, setTipo] = useState<TipoVariable>("texto");
  const [renombrando, setRenombrando] = useState<{
    de: string;
    a: string;
  } | null>(null);
  const poner = (k: string, d: DeclaracionVariable, etiqueta: string) =>
    p.alCambiar({ ...p.variables, [k]: d }, etiqueta);
  const marcar = (
    k: string,
    d: ConInterfaz,
    que: "entrada" | "salida" | "obligatoria",
  ) => {
    const n: ConInterfaz = { ...d };
    if (n[que]) delete n[que];
    else n[que] = true;
    if (!n.entrada) delete n.obligatoria;
    poner(k, n, `${k}: ${que}`);
  };
  const renombrar = () => {
    if (!renombrando) return;
    const { de, a } = renombrando;
    if (de === a) return setRenombrando(null);
    if (!/^[A-Z][A-Z0-9_]*$/.test(a))
      return avisar({
        tipo: "error",
        texto: "Nombre en MAYÚSCULAS, sin espacios",
      });
    if (a in p.variables)
      return avisar({ tipo: "error", texto: `Ya existe ${a}` });
    const ops = operacionesRenombrarVariable(app, p.pagina.id, de, a);
    if (!ops.length) return;
    hacer(ops, `Renombrar ${de} → ${a}`);
    avisar({
      tipo: "ok",
      texto: `${de} → ${a}: cambiado en fórmulas, manejadores y en las páginas que la abren`,
    });
    setRenombrando(null);
  };
  const crear = () => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(nueva)) return;
    if (nueva in p.variables || p.ocupados?.includes(nueva))
      return avisar({ tipo: "error", texto: `Ya existe ${nueva}` });
    poner(nueva, { tipo }, `Variable ${nueva}`);
    setNueva("");
  };
  return (
    <div className="variables-pagina">
      {Object.entries(p.variables).map(([k, dv]) => {
        const d = dv;
        return (
          <div key={k} className="variable-decl">
            <div className="variable-fila">
              {renombrando?.de === k ? (
                <input
                  className="entrada entrada-mono argumento-nombre"
                  autoFocus
                  aria-label={`Nuevo nombre de ${k}`}
                  value={renombrando.a}
                  onChange={(e) =>
                    setRenombrando({
                      de: k,
                      a: e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9_]/g, "_"),
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") renombrar();
                    if (e.key === "Escape") setRenombrando(null);
                  }}
                  onBlur={renombrar}
                />
              ) : (
                <span
                  className="argumento-nombre"
                  title={
                    p.conInterfaz
                      ? "Doble clic para renombrar (en todas partes)"
                      : d.nombre
                  }
                  onDoubleClick={() =>
                    p.conInterfaz && setRenombrando({ de: k, a: k })
                  }
                >
                  {k}
                </span>
              )}
              <SelectorTipo
                declaracion={d}
                alCambiar={(n) => poner(k, n, `Tipo de ${k}`)}
              />
              <button
                type="button"
                className="boton-icono"
                title="Quitar"
                onClick={() => {
                  const n = { ...p.variables };
                  delete n[k];
                  p.alCambiar(n, `Quitar variable ${k}`);
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
            {p.conInterfaz &&
              (() => {
                const d: ConInterfaz = dv;
                return (
                  <div
                    className="variable-interfaz"
                    role="group"
                    aria-label={`Interfaz de ${k}`}
                  >
                    <button
                      type="button"
                      className={`chip ${d.entrada ? "activo" : ""}`}
                      aria-pressed={!!d.entrada}
                      title="Quien abra la página como objeto puede dársela"
                      onClick={() => marcar(k, d, "entrada")}
                    >
                      Entrada
                    </button>
                    {d.entrada && (
                      <button
                        type="button"
                        className={`chip ${d.obligatoria ? "activo" : ""}`}
                        aria-pressed={!!d.obligatoria}
                        title="Quien la abra tiene que dársela"
                        onClick={() => marcar(k, d, "obligatoria")}
                      >
                        Obligatoria
                      </button>
                    )}
                    <button
                      type="button"
                      className={`chip ${d.salida ? "activo" : ""}`}
                      aria-pressed={!!d.salida}
                      title="Se devuelve al aceptar o emitir"
                      onClick={() => marcar(k, d, "salida")}
                    >
                      Salida
                    </button>
                  </div>
                );
              })()}
            {p.conInicial && (
              <EntradaFormula
                valor={d.inicial ?? ""}
                tabla={null}
                pagina={p.pagina}
                placeholder="valor inicial (fórmula, opcional)"
                alCambiar={(t) => {
                  const n: DeclaracionVariable = { ...d };
                  if (t) n.inicial = t;
                  else delete n.inicial;
                  poner(k, n, `Valor inicial de ${k}`);
                }}
              />
            )}
          </div>
        );
      })}
      <div className="variable-nueva">
        <input
          className="entrada entrada-mono"
          placeholder="NUEVA_VARIABLE"
          value={nueva}
          onChange={(e) =>
            setNueva(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))
          }
          onKeyDown={(e) => e.key === "Enter" && crear()}
        />
        <select
          className="entrada"
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoVariable)}
          aria-label="Tipo"
        >
          {TIPOS_VARIABLE.map((t) => (
            <option key={t} value={t}>
              {ETIQUETAS_TIPO[t]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="boton boton-secundario boton-pequeno"
          disabled={!/^[A-Z][A-Z0-9_]*$/.test(nueva)}
          onClick={crear}
        >
          <Plus size={12} /> Declarar
        </button>
      </div>
    </div>
  );
}

/** Tipo de una variable y lo que necesita: tipo de elemento (lista) o tabla (registros). */
export function SelectorTipo(p: {
  declaracion: DeclaracionVariable;
  alCambiar: (d: DeclaracionVariable) => void;
}) {
  const { esquema } = useEditor();
  const d = p.declaracion;
  return (
    <span className="selector-tipo">
      <select
        className="entrada"
        value={d.tipo}
        aria-label="Tipo"
        title={
          TIPO_VELNEO[d.tipo] ? `En Velneo: ${TIPO_VELNEO[d.tipo]}` : undefined
        }
        onChange={(e) => {
          const n: DeclaracionVariable = {
            ...d,
            tipo: e.target.value as TipoVariable,
          };
          if (n.tipo !== "lista") delete n.elemento;
          if (n.tipo !== "registro" && n.tipo !== "listaRegistros")
            delete n.tabla;
          p.alCambiar(n);
        }}
      >
        {TIPOS_VARIABLE.map((t) => (
          <option key={t} value={t}>
            {ETIQUETAS_TIPO[t]}
          </option>
        ))}
      </select>
      {d.tipo === "lista" && (
        <select
          className="entrada"
          value={d.elemento ?? "cualquiera"}
          aria-label="Tipo de los elementos"
          onChange={(e) =>
            p.alCambiar({
              ...d,
              elemento: e.target.value as DeclaracionVariable["elemento"],
            })
          }
        >
          {TIPOS_ELEMENTO.map((t) => (
            <option key={t} value={t}>
              de{" "}
              {t === "cualquiera"
                ? "cualquier cosa"
                : t === "objeto"
                  ? "Objeto"
                  : ETIQUETAS_TIPO[t as TipoVariable]}
            </option>
          ))}
        </select>
      )}
      {(d.tipo === "registro" || d.tipo === "listaRegistros") && (
        <select
          className="entrada"
          value={d.tabla ?? ""}
          aria-label="Tabla"
          onChange={(e) =>
            p.alCambiar({
              ...d,
              ...(e.target.value ? { tabla: e.target.value } : {}),
            })
          }
        >
          <option value="">tabla…</option>
          {(esquema?.tablas ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.id}
            </option>
          ))}
        </select>
      )}
    </span>
  );
}
