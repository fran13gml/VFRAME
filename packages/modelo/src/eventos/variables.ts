/**
 * Tipos de variable (decisión de Frankie, 2026-12-09): como en Velneo, toda variable se DECLARA con su tipo,
 * las de la página y las locales del manejador. Al asignar, el valor se convierte al tipo declarado
 * (Set de un número en una variable de texto guarda el texto, como Velneo). La vista TypeScript sale tipada.
 */
import { z } from "zod";
import { aNumero, aTexto, esLista, esObjeto, esVerdadero, type ValorFormula } from "../formulas/index.js";

export const TIPOS_VARIABLE = ["texto", "numero", "fecha", "hora", "fechaHora", "booleano", "lista", "objeto", "registro", "listaRegistros"] as const;
export type TipoVariable = (typeof TIPOS_VARIABLE)[number];
/** Tipos que puede tener cada elemento de una lista. */
export const TIPOS_ELEMENTO = ["texto", "numero", "fecha", "booleano", "objeto", "cualquiera"] as const;

export const ETIQUETAS_TIPO: Record<TipoVariable, string> = {
  texto: "Texto",
  numero: "Número",
  fecha: "Fecha",
  hora: "Hora",
  fechaHora: "Fecha y hora",
  booleano: "Sí/No",
  lista: "Lista",
  objeto: "Objeto (JSON)",
  registro: "Registro de tabla",
  listaRegistros: "Lista de registros",
};

/** Equivalencia con los tipos de variable de Velneo (para la ayuda). */
export const TIPO_VELNEO: Partial<Record<TipoVariable, string>> = {
  texto: "Alfabética",
  numero: "Numérica",
  fecha: "Fecha",
  hora: "Hora",
  fechaHora: "Tiempo",
  booleano: "Booleana",
};

export const DeclaracionVariable = z
  .object({
    /** Descripción para el desarrollador. */
    nombre: z.string().optional(),
    tipo: z.enum(TIPOS_VARIABLE),
    /** lista: tipo de sus elementos. */
    elemento: z.enum(TIPOS_ELEMENTO).optional(),
    /** registro / listaRegistros: tabla (id del esquema). */
    tabla: z.string().optional(),
    /** Fórmula del valor inicial (solo variables de página; las locales empiezan con el valor vacío de su tipo). */
    inicial: z.string().optional(),
  })
  .strict();
export type DeclaracionVariable = z.infer<typeof DeclaracionVariable>;

/** Valor de una variable recién creada: como Velneo, vacío del tipo (nunca "sin definir"). */
export function valorPorDefecto(d: Pick<DeclaracionVariable, "tipo">): ValorFormula {
  switch (d.tipo) {
    case "texto":
    case "fecha":
    case "hora":
    case "fechaHora":
      return "";
    case "numero":
      return 0;
    case "booleano":
      return false;
    case "lista":
    case "listaRegistros":
      return [];
    case "objeto":
    case "registro":
      return {};
  }
}

/** Convierte un valor al tipo de la variable al asignarlo. */
export function convertirA(d: Pick<DeclaracionVariable, "tipo">, v: ValorFormula): ValorFormula {
  switch (d.tipo) {
    case "texto":
      return aTexto(v);
    case "numero":
      return aNumero(v);
    case "booleano":
      return esVerdadero(v);
    case "fecha":
      return typeof v === "string" ? v.slice(0, 10) : aTexto(v);
    case "hora":
    case "fechaHora":
      return aTexto(v);
    case "lista":
    case "listaRegistros":
      return esLista(v) ? v : v === null || v === "" ? [] : [v];
    case "objeto":
    case "registro":
      return esObjeto(v) ? v : {};
  }
}

/** Tipo TypeScript de la declaración (para la vista TS). */
export function tipoTs(d: DeclaracionVariable): string {
  switch (d.tipo) {
    case "texto":
      return "string";
    case "numero":
      return "number";
    case "booleano":
      return "boolean";
    case "fecha":
      return "Fecha";
    case "hora":
      return "Hora";
    case "fechaHora":
      return "FechaHora";
    case "lista": {
      const e = d.elemento ?? "cualquiera";
      const t = e === "texto" ? "string" : e === "numero" ? "number" : e === "booleano" ? "boolean" : e === "fecha" ? "Fecha" : e === "objeto" ? "Objeto" : "Valor";
      return `${t}[]`;
    }
    case "objeto":
      return "Objeto";
    case "registro":
      return d.tabla ? `Ficha<${d.tabla}>` : "Ficha";
    case "listaRegistros":
      return d.tabla ? `Ficha<${d.tabla}>[]` : "Ficha[]";
  }
}

/** "Número", "Lista de Objeto", "Registro de ART_M". */
export function describirTipo(d: DeclaracionVariable): string {
  if (d.tipo === "lista") return d.elemento && d.elemento !== "cualquiera" ? `Lista de ${d.elemento === "objeto" ? "Objeto" : ETIQUETAS_TIPO[d.elemento as TipoVariable]}` : "Lista";
  if ((d.tipo === "registro" || d.tipo === "listaRegistros") && d.tabla) return `${ETIQUETAS_TIPO[d.tipo]} ${d.tabla}`;
  return ETIQUETAS_TIPO[d.tipo];
}

/** Tipo aproximado de un valor ya calculado (para la consola y las pruebas). */
export function tipoDeValor(v: ValorFormula): TipoVariable | null {
  if (v === null) return null;
  if (esLista(v)) return "lista";
  if (esObjeto(v)) return "objeto";
  return typeof v === "number" ? "numero" : typeof v === "boolean" ? "booleano" : "texto";
}
