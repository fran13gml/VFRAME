/**
 * Fórmulas que contienen unas instrucciones (para validarlas y para pedir a Velneo solo los campos que se usan).
 * Se sacan de la declaración de cada comando: parámetros de tipo fórmula, argumentos y parámetros de ruta.
 */
import { formula } from "../valores.js";
import { propiedadesDe } from "../props.js";
import { buscarComando, recorrerInstrucciones, type RutaInstruccion } from "./catalogo.js";
import type { Instruccion } from "./tipos.js";

export interface FormulaEnInstruccion {
  ruta: RutaInstruccion;
  /** "3:ejecutarProceso › argumentos › CANTIDAD". */
  sitio: string;
  texto: string;
}

export function formulasDeInstrucciones(lista: readonly Instruccion[]): FormulaEnInstruccion[] {
  const out: FormulaEnInstruccion[] = [];
  recorrerInstrucciones(lista, (i, ruta) => {
    if (i.desactivada) return;
    const d = buscarComando(i.cmd);
    if (!d) return;
    const sitio = `${ruta.map((r) => (typeof r === "number" ? r + 1 : r)).join(".")}:${i.cmd}`;
    // El puntero de «Leer ficha de maestro» y el valor por defecto de «Cargar plurales» son #CAMPO del registro.
    if (i.cmd === "leerMaestro" && typeof i.puntero === "string" && i.puntero) out.push({ ruta, sitio: `${sitio} › puntero`, texto: `#${i.puntero}` });
    if (i.cmd === "cargarPlurales" && i.valorEnlace === undefined) out.push({ ruta, sitio: `${sitio} › valorEnlace`, texto: "#ID" });
    for (const [k, , meta] of propiedadesDe(d.parametros)) {
      const v = i[k];
      const c = meta.editor.control;
      if (c === "formula" && typeof v === "string") out.push({ ruta, sitio: `${sitio} › ${k}`, texto: v });
      else if ((c === "argumentos" || c === "parametrosRuta") && v && typeof v === "object") {
        for (const [n, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === "string") out.push({ ruta, sitio: `${sitio} › ${k} › ${n}`, texto: x });
      }
    }
  });
  return out;
}

/** Campos del registro (#CAMPO) que usan unas instrucciones. Con `rutas`, completos: «FAM.NAME» (campo de un maestro). */
export function camposDeInstrucciones(lista: readonly Instruccion[], op: { rutas?: boolean } = {}): string[] {
  const out = new Set<string>();
  for (const { texto } of formulasDeInstrucciones(lista)) {
    const f = formula(texto);
    if (f.ok) for (const c of f.dependencias.campos) out.add(op.rutas ? c : c.split(".")[0]!);
  }
  return [...out];
}
