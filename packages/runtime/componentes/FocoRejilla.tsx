"use client";
/**
 * Fila en curso de una rejilla (como la ficha en curso de un rejilla de Velneo): la última fila pulsada o a la que se
 * llega con las flechas, aparte de las casillas de selección. Lanza «Al cambiar de fila» y «Al hacer doble clic»
 * (también con Intro), y la ofrece a los manejadores con la selección (registro de rejillas por id de control).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { ApiRejilla } from "@velneo-builder/modelo";
import { useEventos } from "./eventos/Anfitrion";
import { busSeleccion } from "./busSeleccion";

type Registro = Record<string, unknown>;
const registro = new Map<string, ApiRejilla>();

/** Rejilla en pantalla con ese id (para el anfitrión de eventos). */
export const rejillaEnPantalla = (control: string): ApiRejilla | null => registro.get(control) ?? null;

export function FocoRejilla(p: { control: string; fuente: string; filas: Registro[]; campoClave: string | null; children: ReactNode }) {
  const ev = useEventos();
  const caja = useRef<HTMLDivElement>(null);
  const [foco, setFoco] = useState<number | null>(null);
  const focoRef = useRef(foco);
  focoRef.current = foco;
  const claveDe = useCallback((r: Registro | undefined) => (r && p.campoClave ? (r[p.campoClave] as string | number) : null), [p.campoClave]);

  // Cambia la página de datos: se conserva la fila si sigue (por clave); si no, ninguna.
  const anteriorClave = useRef<string | null>(null);
  useEffect(() => {
    if (anteriorClave.current === null) return void setFoco((f) => (f !== null && f < p.filas.length ? f : null));
    const n = p.filas.findIndex((r) => String(claveDe(r)) === anteriorClave.current);
    setFoco(n >= 0 ? n : null);
  }, [p.filas, claveDe]);

  const senal = useCallback(
    (s: string, n: number) => {
      const r = p.filas[n];
      const x = { control: p.control, senal: s };
      if (ev && r && ev.tiene(x)) void ev.disparar(x, r);
    },
    [ev, p.control, p.filas],
  );
  const ir = useCallback(
    (n: number) => {
      if (n < 0 || n >= p.filas.length) return false;
      const cambia = n !== focoRef.current;
      focoRef.current = n;
      setFoco(n);
      const c = claveDe(p.filas[n]);
      anteriorClave.current = c === null ? null : String(c);
      if (cambia) senal("alCambiarFila", n);
      return true;
    },
    [p.filas, claveDe, senal],
  );

  // Marca visual (las filas las pinta el servidor): clase y aria-selected.
  useEffect(() => {
    const filas = caja.current?.querySelectorAll<HTMLTableRowElement>("tbody tr[data-i]") ?? [];
    filas.forEach((tr) => {
      const es = Number(tr.dataset.i) === foco;
      tr.classList.toggle("fila-foco", es);
      tr.setAttribute("aria-selected", es ? "true" : "false");
      if (es && document.activeElement === caja.current) tr.scrollIntoView({ block: "nearest" });
    });
  }, [foco, p.filas]);

  const api = useMemo<ApiRejilla>(
    () => ({
      fuente: p.fuente,
      fila: () => {
        const n = focoRef.current;
        const r = n === null ? undefined : p.filas[n];
        return r ? { registro: { ...r }, posicion: n!, clave: claveDe(r) } : null;
      },
      irA: (n) => ir(n < 0 ? p.filas.length + n : n),
      seleccion: () => [...busSeleccion.leer(p.control)],
      ponerSeleccion: (claves) => busSeleccion.poner(p.control, claves),
      seleccionarPagina: () => {
        const ya = new Map(busSeleccion.leer(p.control).map((c) => [String(c), c]));
        for (const r of p.filas) {
          const c = claveDe(r);
          if (c !== null) ya.set(String(c), c);
        }
        busSeleccion.poner(p.control, [...ya.values()]);
      },
    }),
    [p.control, p.fuente, p.filas, claveDe, ir],
  );
  useEffect(() => {
    registro.set(p.control, api);
    return () => {
      if (registro.get(p.control) === api) registro.delete(p.control);
    };
  }, [p.control, api]);

  const filaDe = (t: EventTarget | null) => {
    const tr = (t as HTMLElement | null)?.closest?.("tbody tr[data-i]") as HTMLTableRowElement | null;
    return tr ? Number(tr.dataset.i) : null;
  };
  const enControl = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("a, button, input, select, textarea, label");
  const alPulsar = (e: MouseEvent) => {
    const n = filaDe(e.target);
    if (n !== null) ir(n);
    // En el móvil no hay doble clic: tocar la tarjeta la abre (UX-EDITOR-Y-APP.md §2.3).
    if (n !== null && !enControl(e.target) && window.matchMedia("(max-width: 720px)").matches) senal("alDobleClic", n);
  };
  const alDoble = (e: MouseEvent) => {
    const n = filaDe(e.target);
    if (n !== null && !enControl(e.target)) senal("alDobleClic", n);
  };
  const alTecla = (e: KeyboardEvent) => {
    if (enControl(e.target) || !p.filas.length) return;
    const f = focoRef.current;
    const mover: Record<string, number> = { ArrowDown: f === null ? 0 : f + 1, ArrowUp: f === null ? 0 : f - 1, Home: 0, End: p.filas.length - 1 };
    if (e.key in mover) {
      e.preventDefault();
      ir(Math.max(0, Math.min(p.filas.length - 1, mover[e.key]!)));
    } else if (e.key === "Enter" && f !== null) {
      e.preventDefault();
      senal("alDobleClic", f);
    }
  };
  return (
    <div ref={caja} className="rejilla-tabla" tabIndex={0} onClick={alPulsar} onDoubleClick={alDoble} onKeyDown={alTecla} aria-label="Filas (flechas para moverse, Intro para abrir)">
      {p.children}
    </div>
  );
}
