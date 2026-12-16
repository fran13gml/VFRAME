"use client";
/**
 * Selección de filas de una rejilla (FILTROS-REJILLA §3): casillas (varias) o botones de opción (una),
 * Mayús+clic para un tramo, «seleccionar la página» en la cabecera.
 *
 * - Se guardan CLAVES de registro, nunca el _dir. La selección se conserva al cambiar de página, de filtro o de
 *   vista (como una cesta pequeña); «Quitar selección» la vacía.
 * - Si la rejilla declara una variable de selección (Lista de la página), recibe las claves; después se dispara la
 *   señal «Al cambiar la selección».
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useEventos } from "./eventos/Anfitrion";
import { busSeleccion } from "./busSeleccion";

type Clave = string | number;
interface Api {
  modo: "una" | "varias";
  marcada(c: Clave): boolean;
  alternar(c: Clave, indice: number, tramo: boolean): void;
  todasMarcadas: boolean;
  algunaMarcada: boolean;
  alternarPagina(): void;
}
const Ctx = createContext<Api | null>(null);

export function SeleccionRejilla(p: { control: string; modo: "ninguna" | "una" | "varias"; variable: string | null; claves: Clave[]; children: ReactNode; /** Una barra de acciones enseña la cuenta. */ sinAviso?: boolean }) {
  const ev = useEventos();
  const [sel, setSel] = useState<Map<string, Clave>>(new Map());
  const ultimo = useRef<number | null>(null);

  const aplicar = useCallback(
    (nueva: Map<string, Clave>) => {
      setSel(nueva);
      busSeleccion.publicar(p.control, [...nueva.values()]);
      if (!ev) return;
      if (p.variable) ev.ponerVariable(p.variable, [...nueva.values()]);
      const senal = { control: p.control, senal: "alCambiarSeleccion" };
      if (ev.tiene(senal)) void ev.disparar(senal, null);
    },
    [ev, p.control, p.variable],
  );

  // La barra de acciones enlazada puede pedir «Quitar selección».
  const aplicarRef = useRef(aplicar);
  aplicarRef.current = aplicar;
  useEffect(() => busSeleccion.alQuitar(p.control, () => aplicarRef.current(new Map())), [p.control]);
  // Un manejador pone la selección: con «una», solo la última clave.
  const modoRef = useRef(p.modo);
  modoRef.current = p.modo;
  useEffect(
    () =>
      busSeleccion.alPoner(p.control, (claves) => {
        if (modoRef.current === "ninguna") return;
        const lista = modoRef.current === "una" ? claves.slice(-1) : claves;
        aplicarRef.current(new Map(lista.map((c) => [String(c), c])));
      }),
    [p.control],
  );

  if (p.modo === "ninguna") return <>{p.children}</>;
  const modo = p.modo;
  const enPagina = p.claves.filter((c) => sel.has(String(c))).length;
  const api: Api = {
    modo,
    marcada: (c) => sel.has(String(c)),
    alternar(c, indice, tramo) {
      if (modo === "una") {
        aplicar(sel.has(String(c)) ? new Map() : new Map([[String(c), c]]));
        return;
      }
      const nueva = new Map(sel);
      const marcar = !sel.has(String(c));
      const desde = tramo && ultimo.current !== null ? Math.min(ultimo.current, indice) : indice;
      const hasta = tramo && ultimo.current !== null ? Math.max(ultimo.current, indice) : indice;
      for (const k of p.claves.slice(desde, hasta + 1)) {
        if (marcar) nueva.set(String(k), k);
        else nueva.delete(String(k));
      }
      ultimo.current = indice;
      aplicar(nueva);
    },
    todasMarcadas: p.claves.length > 0 && enPagina === p.claves.length,
    algunaMarcada: enPagina > 0,
    alternarPagina() {
      const nueva = new Map(sel);
      if (enPagina === p.claves.length) for (const k of p.claves) nueva.delete(String(k));
      else for (const k of p.claves) nueva.set(String(k), k);
      aplicar(nueva);
    },
  };
  return (
    <Ctx.Provider value={api}>
      {sel.size > 0 && !p.sinAviso && (
        <div className="barra-seleccion" role="status">
          <strong>{sel.size === 1 ? "1 seleccionada" : `${sel.size} seleccionadas`}</strong>
          {sel.size > enPagina && <span> ({sel.size - enPagina} en otras páginas o vistas)</span>}
          <button type="button" className="enlace" onClick={() => aplicar(new Map())}>
            Quitar selección
          </button>
        </div>
      )}
      {p.children}
    </Ctx.Provider>
  );
}

export function CasillaFila({ clave, indice }: { clave: Clave; indice: number }) {
  const api = useContext(Ctx);
  if (!api) return null;
  return (
    <input
      type={api.modo === "una" ? "radio" : "checkbox"}
      className="casilla-fila"
      checked={api.marcada(clave)}
      aria-label="Seleccionar fila"
      onChange={() => {}}
      onClick={(e) => api.alternar(clave, indice, e.shiftKey)}
    />
  );
}

export function CasillaTodas() {
  const api = useContext(Ctx);
  if (!api || api.modo === "una") return null;
  return (
    <input
      type="checkbox"
      aria-label="Seleccionar las filas de esta página"
      checked={api.todasMarcadas}
      ref={(el) => {
        if (el) el.indeterminate = api.algunaMarcada && !api.todasMarcadas;
      }}
      onChange={() => api.alternarPagina()}
    />
  );
}
