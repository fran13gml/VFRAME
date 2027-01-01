/**
 * Campos que usa un informe (para pedir a Velneo solo esos) y datos de muestra para la vista previa del editor
 * (inventados a partir del tipo de cada campo: nunca datos reales, nunca a la IA).
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { compilarFormula, dependencias } from "../formulas/index.js";
import { bandasDe, expandirTabla } from "./expandir.js";
import type { Informe } from "./esquema.js";
import type { DatosInforme } from "./motor.js";

function formulasDe(inf: Informe): string[] {
  const out: string[] = [];
  for (const v of Object.values(inf.variables)) out.push("formula" in v ? v.formula : (v.de ?? ""));
  for (const g of inf.grupos) out.push(g.por);
  for (const { banda } of bandasDe(inf)) {
    if (banda.visibleSi) out.push(banda.visibleSi);
    for (const e of banda.elementos) {
      if (e.visibleSi) out.push(e.visibleSi);
      for (const s of e.estiloSi ?? []) out.push(s.si);
      if (e.tipo === "texto" && e.valor) out.push(e.valor);
    }
  }
  return out.filter(Boolean);
}

/** Campos (#CAMPO, #PUNTERO.CAMPO) de la fila que se recorre y campos de cada otra fuente (datos.X.CAMPO). */
export function camposDeInforme(entrada: Informe): { fila: string[]; fuentes: Record<string, string[]> } {
  const inf = expandirTabla(entrada);
  const fila = new Set<string>();
  const fuentes: Record<string, Set<string>> = {};
  for (const t of formulasDe(inf)) {
    const f = compilarFormula(t);
    if (!f.ok) continue;
    const d = dependencias(f.arbol);
    for (const c of d.campos) fila.add(c);
    for (const c of d.contexto) {
      const [raiz, fuente, ...campo] = c.split(".");
      if (raiz === "datos" && fuente && campo.length && campo[0] !== "total") (fuentes[fuente] ??= new Set()).add(campo.join("."));
    }
  }
  return { fila: [...fila], fuentes: Object.fromEntries(Object.entries(fuentes).map(([k, v]) => [k, [...v]])) };
}

const TEXTOS = ["Almacén central", "Tornillería", "Pintura", "Herramientas", "Electricidad", "Fontanería", "Jardín"];

/** Datos de muestra deterministas (la vista previa no cambia entre dos clics). */
export function datosDeMuestra(entrada: Informe, esquema: EsquemaLock | null, filas = 40): DatosInforme {
  const inf = expandirTabla(entrada);
  const campos = camposDeInforme(inf);
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
  const valorDe = (tabla: string | null, ruta: string, i: number): unknown => {
    const [a, b] = ruta.split(".");
    const t = tabla ? esquema?.tablas.find((x) => x.id === tabla) : undefined;
    let c = t?.campos.find((x) => x.id === a);
    if (b && c?.enlace) c = esquema?.tablas.find((x) => x.id === c!.enlace!.tabla)?.campos.find((x) => x.id === b);
    const tipo = c?.tipo ?? (/^(IMP|TOT|CAN|PRE|PVP|UDS)/.test(ruta) ? "numero" : /^(FCH|FEC|FECHA)/.test(ruta) ? "fecha" : "texto");
    switch (tipo) {
      case "numero":
        return ruta === "ID" ? i + 1 : Math.round(azar() * 100000) / 100;
      case "fecha": {
        const d = new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 3)));
        return d.toISOString().slice(0, 10);
      }
      case "fechaHora":
        return `${new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 3))).toISOString().slice(0, 10)}T09:30:00`;
      case "booleano":
        return i % 3 === 0;
      default:
        // Los campos por los que se agrupa repiten valor en bloques, como en un informe de verdad.
        return b ? TEXTOS[Math.floor(i / 6) % TEXTOS.length] : `${c?.nombre ?? ruta} ${Math.floor(i / 6) + 1}`;
    }
  };
  const out: DatosInforme = {};
  for (const [id, f] of Object.entries(inf.datos)) {
    const tabla = f.tipo === "proceso" ? null : (f.tabla ?? null);
    const lista = id === inf.recorre;
    const usados = lista ? campos.fila : (campos.fuentes[id] ?? []);
    const uno = (i: number) => Object.fromEntries(usados.map((c) => [c, valorDe(tabla, c, i)]));
    if (lista) out[id] = { filas: Array.from({ length: filas }, (_, i) => uno(i)) };
    else if (f.tipo === "registro") out[id] = { registro: uno(0) };
    else out[id] = { filas: Array.from({ length: 5 }, (_, i) => uno(i)) };
  }
  return out;
}
