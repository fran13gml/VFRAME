"use client";
/**
 * Controles pequeños del diseñador de informes. Guardan al salir del campo o con Intro (no a cada tecla, para que
 * Ctrl+Z deshaga un cambio entero y no letra a letra). La fórmula se comprueba al escribir.
 */
import { useEffect, useState, type ReactNode } from "react";
import { compilarFormula } from "@velneo-builder/modelo";

function useBorrador<T>(valor: T) {
  const [b, setB] = useState(valor);
  useEffect(() => setB(valor), [valor]);
  return [b, setB] as const;
}

export function Etiqueta(p: { texto: string; children: ReactNode; ancho?: boolean }) {
  return (
    <label className={`inf-prop${p.ancho ? " inf-prop-ancha" : ""}`}>
      <span>{p.texto}</span>
      {p.children}
    </label>
  );
}

export function CampoNumero(p: { etiqueta: string; valor: number | undefined; alCambiar: (n: number | undefined) => void; min?: number; max?: number; paso?: number; vacio?: boolean }) {
  const [b, setB] = useBorrador(p.valor === undefined ? "" : String(Math.round(p.valor * 100) / 100));
  const guardar = () => {
    if (b.trim() === "") return p.vacio ? p.alCambiar(undefined) : setB(p.valor === undefined ? "" : String(p.valor));
    let n = Number(b.replace(",", "."));
    if (!Number.isFinite(n)) return setB(String(p.valor ?? ""));
    if (p.min !== undefined) n = Math.max(p.min, n);
    if (p.max !== undefined) n = Math.min(p.max, n);
    if (n !== p.valor) p.alCambiar(n);
    setB(String(n));
  };
  return (
    <Etiqueta texto={p.etiqueta}>
      <input className="entrada" inputMode="decimal" aria-label={p.etiqueta} value={b} onChange={(e) => setB(e.target.value)} onBlur={guardar} onKeyDown={(e) => e.key === "Enter" && guardar()} />
    </Etiqueta>
  );
}

export function CampoTexto(p: { etiqueta: string; valor: string | undefined; alCambiar: (t: string | undefined) => void; ancho?: boolean; placeholder?: string }) {
  const [b, setB] = useBorrador(p.valor ?? "");
  const guardar = () => b !== (p.valor ?? "") && p.alCambiar(b === "" ? undefined : b);
  return (
    <Etiqueta texto={p.etiqueta} ancho={p.ancho ?? true}>
      <input className="entrada" aria-label={p.etiqueta} placeholder={p.placeholder} value={b} onChange={(e) => setB(e.target.value)} onBlur={guardar} onKeyDown={(e) => e.key === "Enter" && guardar()} />
    </Etiqueta>
  );
}

/** Fórmula de Velneo (#CAMPO, param.X, var.X…): avisa del error de sintaxis; no guarda una fórmula rota. */
export function CampoFormula(p: { etiqueta: string; valor: string | undefined; alCambiar: (t: string | undefined) => void; placeholder?: string; obligatoria?: boolean }) {
  const [b, setB] = useBorrador(p.valor ?? "");
  const c = b.trim() ? compilarFormula(b) : null;
  const error = c && !c.ok ? c.error.message : null;
  const guardar = () => {
    if (b === (p.valor ?? "")) return;
    if (!b.trim()) return p.obligatoria ? setB(p.valor ?? "") : p.alCambiar(undefined);
    if (!error) p.alCambiar(b);
  };
  return (
    <Etiqueta texto={p.etiqueta} ancho>
      <input className={`entrada mono${error ? " con-error" : ""}`} aria-label={p.etiqueta} aria-invalid={!!error} placeholder={p.placeholder} value={b} onChange={(e) => setB(e.target.value)} onBlur={guardar} onKeyDown={(e) => e.key === "Enter" && guardar()} />
      {error && <small className="inf-error">{error}</small>}
    </Etiqueta>
  );
}

export function CampoColor(p: { etiqueta: string; valor: string | undefined; alCambiar: (c: string | undefined) => void; quitable?: boolean }) {
  return (
    <Etiqueta texto={p.etiqueta}>
      <span className="inf-color">
        <input type="color" aria-label={p.etiqueta} value={p.valor ?? "#1f2937"} onChange={(e) => p.alCambiar(e.target.value)} />
        {p.quitable && p.valor && (
          <button type="button" className="boton-texto" onClick={() => p.alCambiar(undefined)} aria-label={`Quitar ${p.etiqueta.toLowerCase()}`}>
            sin
          </button>
        )}
      </span>
    </Etiqueta>
  );
}

export function Casilla(p: { etiqueta: string; valor: boolean | undefined; alCambiar: (v: boolean) => void; ayuda?: string }) {
  return (
    <label className="inf-casilla" title={p.ayuda}>
      <input type="checkbox" checked={!!p.valor} onChange={(e) => p.alCambiar(e.target.checked)} /> {p.etiqueta}
    </label>
  );
}

export function Seleccion<T extends string>(p: { etiqueta: string; valor: T | undefined; opciones: readonly (readonly [T, string])[]; alCambiar: (v: T) => void }) {
  return (
    <Etiqueta texto={p.etiqueta}>
      <select className="entrada" aria-label={p.etiqueta} value={p.valor ?? ""} onChange={(e) => p.alCambiar(e.target.value as T)}>
        {p.opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </Etiqueta>
  );
}
