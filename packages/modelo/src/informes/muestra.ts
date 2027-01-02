/**
 * Campos que usa un informe (para pedir a Velneo solo esos) y datos de muestra para la vista previa del editor
 * (inventados a partir del tipo de cada campo: nunca datos reales, nunca a la IA).
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import { compilarFormula, dependencias, evaluarFormula } from "../formulas/index.js";
import { bandasDe, expandirTabla, listasDe } from "./expandir.js";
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
      if ((e.tipo === "texto" || e.tipo === "codigo" || e.tipo === "imagen") && e.valor) out.push(e.valor);
      if (e.tipo === "grafico" && !e.fuente) out.push(e.categoria, ...e.series.map((x) => x.valor ?? ""));
    }
    for (const cz of banda.cruzadas ?? []) if (!cz.fuente) out.push(cz.filas, cz.columnas, cz.valor ?? "");
    for (const si of banda.subinformes ?? []) out.push(...Object.values(si.parametros));
  }
  if (inf.pagina.etiquetas?.copias) out.push(inf.pagina.etiquetas.copias);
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
  // Listas dentro de bandas: #CAMPO es de su fuente; padre.CAMPO y lo que usa el vínculo, de la fila que se recorre.
  for (const { lista } of listasDe(inf)) {
    const propia = (fuentes[lista.fuente] ??= new Set());
    if (lista.vinculo) {
      propia.add(lista.vinculo.campo);
      const f = compilarFormula(lista.vinculo.valor);
      if (f.ok) for (const c of dependencias(f.arbol).campos) fila.add(c);
    }
    for (const col of lista.tabla.columnas) {
      const f = compilarFormula(col.valor);
      if (!f.ok) continue;
      const d = dependencias(f.arbol);
      for (const c of d.campos) propia.add(c);
      for (const c of d.contexto) if (c.startsWith("padre.") && c.length > 6) fila.add(c.slice(6));
    }
  }
  // Gráficos y tablas cruzadas de otra fuente: sus campos son de esa fuente.
  const deFuente = (fuente: string, textos: (string | undefined)[]) => {
    const propia = (fuentes[fuente] ??= new Set());
    for (const t of textos) {
      if (!t) continue;
      const f = compilarFormula(t);
      if (f.ok) for (const c of dependencias(f.arbol).campos) propia.add(c);
    }
  };
  for (const { banda } of bandasDe(inf)) {
    for (const e of banda.elementos) if (e.tipo === "grafico" && e.fuente) deFuente(e.fuente, [e.categoria, ...e.series.map((x) => x.valor)]);
    for (const cz of banda.cruzadas ?? []) if (cz.fuente) deFuente(cz.fuente, [cz.filas, cz.columnas, cz.valor]);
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
  const vinculadas = new Map(listasDe(inf).filter((x) => x.lista.vinculo).map((x) => [x.lista.fuente, x.lista.vinculo!]));
  for (const [id, f] of Object.entries(inf.datos)) {
    const tabla = f.tipo === "proceso" ? null : (f.tabla ?? null);
    const lista = id === inf.recorre;
    const usados = lista ? campos.fila : (campos.fuentes[id] ?? []);
    const uno = (i: number) => Object.fromEntries(usados.map((c) => [c, valorDe(tabla, c, i)]));
    if (lista) out[id] = { filas: Array.from({ length: filas }, (_, i) => uno(i)) };
    else if (f.tipo === "registro") out[id] = { registro: uno(0) };
    else out[id] = { filas: Array.from({ length: 5 }, (_, i) => uno(i)) };
  }
  // Las vinculadas: dos o tres filas por cada fila que se recorre, con el valor del vínculo de esa fila.
  const padres = inf.recorre ? (out[inf.recorre]?.filas ?? []) : [];
  for (const [fuente, v] of vinculadas) {
    const f = inf.datos[fuente];
    if (!f || !out[fuente]) continue;
    const tabla = f.tipo === "proceso" ? null : (f.tabla ?? null);
    const usados = campos.fuentes[fuente] ?? [];
    const filasHijas: Record<string, unknown>[] = [];
    padres.forEach((p, i) => {
      let valor: unknown = null;
      try {
        valor = evaluarFormula(v.valor, { registro: p });
      } catch {
        valor = null;
      }
      for (let k = 0; k < 2 + (i % 2); k++) filasHijas.push({ ...Object.fromEntries(usados.map((c) => [c, valorDe(tabla, c, i * 3 + k)])), [v.campo]: valor });
    });
    out[fuente] = { filas: filasHijas };
  }
  return out;
}
