"use client";
/**
 * Controles de ficha de la tanda C (COMPONENTES-LOTE-V1.md §2 ter): combo, opciones e interruptor.
 * Lo que se graba va en `c:CAMPO`, como el campo normal; la ficha lo lee y el servidor lo comprueba.
 *
 * Combo (patrón «combobox» de WAI-ARIA): se escribe para filtrar; si las opciones no están todas en el
 * navegador (maestro grande) se busca en Velneo. Si sus opciones dependen de otros campos de la ficha (#CAMPO en
 * los filtros), al cambiar esos campos se vuelven a pedir y, si lo elegido ya no está, se vacía.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { opcionesControl } from "@/app/acciones";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

export interface OpcionCliente {
  valor: string;
  texto: string;
  detalle?: string;
  columnas?: string[];
}

interface Comun {
  pagina: string;
  nodo: string;
  camino: string;
  campo: string;
  /** Campos de la ficha de los que dependen las opciones. */
  dependencias: string[];
}

/** Valores de la ficha que contiene a `el` (lo escrito ahora, sin guardar). */
function valoresFicha(el: HTMLElement | null): Record<string, string> {
  const f = el?.closest("form");
  if (!f) return {};
  const r: Record<string, string> = {};
  for (const [k, v] of new FormData(f)) if (k.startsWith("c:") && typeof v === "string") r[k.slice(2)] = v;
  return r;
}

/** Al cambiar un campo del que dependen las opciones: avisa (para pedirlas otra vez). */
function useDependencias(raiz: React.RefObject<HTMLElement | null>, dependencias: string[], alCambiar: () => void) {
  const cb = useRef(alCambiar);
  cb.current = alCambiar;
  useEffect(() => {
    const f = raiz.current?.closest("form");
    if (!f || !dependencias.length) return;
    const nombres = new Set(dependencias.map((d) => `c:${d}`));
    const h = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (t?.name && nombres.has(t.name)) cb.current();
    };
    f.addEventListener("change", h);
    return () => f.removeEventListener("change", h);
  }, [raiz, dependencias]);
}

function useAlCambiar(nodo: string) {
  const ev = useEventos();
  const ficha = useFicha();
  return useCallback(() => {
    // Después de que el formulario tenga el valor nuevo.
    setTimeout(() => void ev?.disparar({ control: nodo, senal: "alCambiar" }, ficha?.leer() ?? null), 0);
  }, [ev, ficha, nodo]);
}

// ---------------------------------------------------------------- combo

export function ComboCliente(
  p: Comun & {
    id: string;
    valor: string;
    textoValor: string;
    opciones: OpcionCliente[];
    hayMas: boolean;
    /** Las opciones salen de Velneo (maestro o búsqueda): buscar y depender se piden al servidor. */
    deDatos: boolean;
    obligatorio: boolean;
    permitirVacio: boolean;
    marcador: string;
    describedBy?: string;
    /** Buscador de maestro: cabeceras de las columnas de los resultados. */
    columnas?: string[];
    /** Unas líneas: columna del buscador (las opciones se piden con ella). */
    columna?: number;
    /** Sin etiqueta ni campo propio (dentro de unas líneas): avisa del valor elegido. */
    alElegir?: (valor: string, texto: string) => void;
    sinNombre?: boolean;
    autoFocus?: boolean;
  },
) {
  const lista = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [valor, setValor] = useState(p.valor);
  const [textoValor, setTextoValor] = useState(p.textoValor);
  const [texto, setTexto] = useState(p.textoValor);
  const [abierto, setAbierto] = useState(false);
  const [opciones, setOpciones] = useState(p.opciones);
  const [hayMas, setHayMas] = useState(p.hayMas);
  const [marcada, setMarcada] = useState(-1);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [arriba, setArriba] = useState(false);
  const escrito = useRef(false);
  const pedido = useRef(0);
  const alCambiar = useAlCambiar(p.nodo);

  // El servidor manda (al guardar o refrescar la ficha).
  useEffect(() => {
    setValor(p.valor);
    setTextoValor(p.textoValor);
    setTexto(p.textoValor);
    setOpciones(p.opciones);
    setHayMas(p.hayMas);
  }, [p.valor, p.textoValor, p.opciones, p.hayMas]);

  const pedir = useCallback(
    async (q: string) => {
      const n = ++pedido.current;
      setCargando(true);
      const r = await opcionesControl({ pagina: p.pagina, nodo: p.nodo, camino: p.camino, texto: q, ficha: valoresFicha(raiz.current), ...(p.columna !== undefined ? { columna: p.columna } : {}) }).catch(() => ({ ok: false as const, mensaje: "No se pudieron cargar las opciones" }));
      if (n !== pedido.current) return null;
      setCargando(false);
      if (!r.ok) {
        setError(r.mensaje);
        return null;
      }
      setError(null);
      setOpciones(r.opciones);
      setHayMas(r.hayMas);
      return r.opciones;
    },
    [p.pagina, p.nodo, p.camino, p.columna],
  );

  const elegir = (o: OpcionCliente | null) => {
    const v = o?.valor ?? "";
    setValor(v);
    setTextoValor(o?.texto ?? "");
    setTexto(o?.texto ?? "");
    setAbierto(false);
    escrito.current = false;
    p.alElegir?.(v, o?.texto ?? "");
    if (v !== valor) {
      // Que la ficha (y quien dependa de este campo) se entere, como con cualquier control.
      queueMicrotask(() => raiz.current?.querySelector<HTMLInputElement>('input[type="hidden"]')?.dispatchEvent(new Event("change", { bubbles: true })));
      alCambiar();
    }
  };

  // Al cambiar un campo del que depende: nuevas opciones; si lo elegido ya no está, se vacía.
  useDependencias(raiz, p.dependencias, () => {
    void pedir("").then((l) => {
      if (l && valor && !l.some((o) => o.valor === valor) && !hayMas) elegir(null);
      else if (l && valor && !l.some((o) => o.valor === valor)) {
        void opcionesControl({ pagina: p.pagina, nodo: p.nodo, camino: p.camino, valor, ficha: valoresFicha(raiz.current) }).then((r) => {
          if (r.ok && !r.opciones.length) elegir(null);
        });
      }
    });
  });

  // Lo escrito: en el navegador si están todas; si no, a Velneo (esperando a que se deje de escribir).
  useEffect(() => {
    if (!abierto || !escrito.current) return;
    if (!p.deDatos || (!hayMas && !p.dependencias.length && opciones.length === p.opciones.length)) return;
    const t = setTimeout(() => void pedir(texto), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, abierto]);

  const filtrar = !escrito.current || !p.deDatos || (!hayMas && !cargando);
  const q = texto.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const visibles = escrito.current && filtrar && q ? opciones.filter((o) => `${o.texto} ${o.detalle ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)) : opciones;
  const conVacio = p.permitirVacio && !p.obligatorio;
  const elementos: (OpcionCliente | null)[] = conVacio && !(escrito.current && q) ? [null, ...visibles] : visibles;

  // Obligatorio: el navegador no deja guardar sin elegir (y así la pestaña que lo contiene se abre y se marca).
  useEffect(() => {
    entrada.current?.setCustomValidity(p.obligatorio && !valor ? "Elige una opción de la lista" : "");
  }, [valor, p.obligatorio]);

  // Hacia arriba si no cabe debajo.
  useLayoutEffect(() => {
    if (!abierto || !raiz.current) return;
    const r = raiz.current.getBoundingClientRect();
    setArriba(innerHeight - r.bottom < 260 && r.top > innerHeight - r.bottom);
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) cerrar();
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  });
  useEffect(() => {
    document.getElementById(`${lista}-${marcada}`)?.scrollIntoView({ block: "nearest" });
  }, [marcada, lista]);

  const abrir = () => {
    if (abierto) return;
    setAbierto(true);
    setMarcada(Math.max(0, elementos.findIndex((o) => (o?.valor ?? "") === valor)));
  };
  const cerrar = () => {
    setAbierto(false);
    // Lo escrito sin elegir no cuenta: vuelve el texto de lo elegido.
    setTexto(textoValor);
    escrito.current = false;
  };

  return (
    <div ref={raiz} className={`vf-combo ${abierto ? "abierto" : ""} ${arriba ? "arriba" : ""}`}>
      {!p.sinNombre && <input type="hidden" name={`c:${p.campo}`} value={valor} />}
      <input
        ref={entrada}
        autoFocus={p.autoFocus}
        id={p.id}
        role="combobox"
        aria-expanded={abierto}
        aria-controls={lista}
        aria-autocomplete="list"
        aria-activedescendant={abierto && marcada >= 0 ? `${lista}-${marcada}` : undefined}
        aria-describedby={p.describedBy}
        aria-required={p.obligatorio || undefined}
        aria-busy={cargando || undefined}
        className="vf-combo-entrada"
        autoComplete="off"
        placeholder={p.marcador}
        value={texto}
        onChange={(e) => {
          escrito.current = true;
          setTexto(e.target.value);
          setMarcada(0);
          abrir();
        }}
        onFocus={(e) => e.currentTarget.select()}
        onClick={abrir}
        onBlur={(e) => {
          if (!raiz.current?.contains(e.relatedTarget as Node)) cerrar();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!abierto) return abrir();
            setMarcada((m) => Math.min(m + 1, elementos.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setMarcada((m) => Math.max(m - 1, 0));
          } else if (e.key === "Enter" && abierto) {
            e.preventDefault();
            if (marcada >= 0 && marcada < elementos.length) elegir(elementos[marcada]!);
          } else if (e.key === "Escape" && abierto) {
            e.preventDefault();
            e.stopPropagation();
            cerrar();
          } else if (e.key === "Tab" && abierto && escrito.current && elementos[marcada] !== undefined) elegir(elementos[marcada]!);
        }}
      />
      <button type="button" tabIndex={-1} className="vf-combo-flecha" aria-label="Ver opciones" onClick={() => (abierto ? cerrar() : (entrada.current?.focus(), abrir()))}>
        ▾
      </button>
      {abierto && (
        <ul id={lista} role="listbox" className={`vf-combo-lista ${p.columnas ? "con-columnas" : ""}`} aria-label="Opciones" style={p.columnas ? { ["--cols" as string]: p.columnas.length } : undefined}>
          {p.columnas && (
            <li role="presentation" className="vf-combo-cabecera">
              {p.columnas.map((c, i) => (
                <span key={i}>{c}</span>
              ))}
            </li>
          )}
          {elementos.map((o, i) => (
            <li
              key={o?.valor ?? "\u0000vacio"}
              id={`${lista}-${i}`}
              role="option"
              aria-selected={(o?.valor ?? "") === valor}
              className={`${i === marcada ? "marcada" : ""} ${o ? "" : "vacio"}`}
              onPointerDown={(e) => e.preventDefault()}
              onMouseEnter={() => setMarcada(i)}
              onClick={() => elegir(o)}
            >
              {o && p.columnas && o.columnas ? (
                o.columnas.map((v, k) => <span key={k}>{v}</span>)
              ) : (
                <>
                  <span>{o ? o.texto || o.valor : "(ninguno)"}</span>
                  {o?.detalle && <small>{o.detalle}</small>}
                </>
              )}
            </li>
          ))}
          {cargando && <li className="vf-combo-nota">Buscando…</li>}
          {!cargando && error && <li className="vf-combo-nota error">{error}</li>}
          {!cargando && !error && visibles.length === 0 && <li className="vf-combo-nota">{escrito.current && q ? `Nada con «${texto}»` : "No hay opciones"}</li>}
          {!cargando && hayMas && <li className="vf-combo-nota">Hay más: escribe para buscar</li>}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- opciones (radio / segmentos)

export function OpcionesCliente(p: Comun & { valor: string; opciones: OpcionCliente[]; obligatorio: boolean; estilo: string; disposicion: string; etiqueta: string; describedBy?: string }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [valor, setValor] = useState(p.valor);
  const [opciones, setOpciones] = useState(p.opciones);
  const alCambiar = useAlCambiar(p.nodo);
  useEffect(() => {
    setValor(p.valor);
    setOpciones(p.opciones);
  }, [p.valor, p.opciones]);
  useDependencias(raiz, p.dependencias, () => {
    void opcionesControl({ pagina: p.pagina, nodo: p.nodo, camino: p.camino, ficha: valoresFicha(raiz.current) }).then((r) => {
      if (!r.ok) return;
      setOpciones(r.opciones);
      if (valor && !r.opciones.some((o) => o.valor === valor)) setValor("");
    });
  });
  return (
    <div ref={raiz} role="radiogroup" aria-label={p.etiqueta} aria-describedby={p.describedBy} aria-required={p.obligatorio || undefined} className={`vf-opciones vf-opciones-${p.estilo} vf-opciones-${p.disposicion}`}>
      {/* Sin ninguna marcada, «vacío» también se envía (para poder quitar un valor). */}
      {!valor && <input type="hidden" name={`c:${p.campo}`} value="" />}
      {opciones.map((o) => (
        <label key={o.valor} className={`vf-opcion ${o.valor === valor ? "elegida" : ""}`}>
          <input
            type="radio"
            name={`c:${p.campo}`}
            value={o.valor}
            checked={o.valor === valor}
            required={p.obligatorio}
            onChange={() => {
              setValor(o.valor);
              alCambiar();
            }}
          />
          <span>{o.texto}</span>
          {o.detalle && <small>{o.detalle}</small>}
        </label>
      ))}
      {opciones.length === 0 && <span className="vf-opciones-vacio">No hay opciones</span>}
    </div>
  );
}

// ---------------------------------------------------------------- interruptor

export function InterruptorCliente(p: { id: string; nodo: string; campo: string; valor: boolean; estilo: string; textoSi?: string; textoNo?: string; obligatorio: boolean; describedBy?: string }) {
  const [activo, setActivo] = useState(p.valor);
  const alCambiar = useAlCambiar(p.nodo);
  useEffect(() => setActivo(p.valor), [p.valor]);
  const texto = activo ? p.textoSi : p.textoNo;
  return (
    <span className={`vf-interruptor vf-interruptor-${p.estilo} ${activo ? "activo" : ""}`}>
      <input type="hidden" name={`p:${p.campo}`} value="1" />
      <input
        id={p.id}
        type="checkbox"
        role={p.estilo === "interruptor" ? "switch" : undefined}
        name={`c:${p.campo}`}
        value="1"
        checked={activo}
        required={p.obligatorio}
        aria-describedby={p.describedBy}
        onChange={(e) => {
          setActivo(e.target.checked);
          alCambiar();
        }}
      />
      {texto && <span className="vf-interruptor-texto">{texto}</span>}
    </span>
  );
}
