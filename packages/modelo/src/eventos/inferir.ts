/**
 * Tipo aproximado del resultado de una fórmula, para que el validador avise de asignaciones que no encajan
 * (meter una lista en una variable de texto, un número en una variable lista…). Si no se puede saber,
 * "cualquiera": nunca se da un error por algo que no se sabe.
 */
import type { TablaEsquema } from "@velneo-builder/conector";
import { buscarFuncion, compilarFormula, type NodoFormula } from "../formulas/index.js";
import type { DeclaracionVariable, TipoVariable } from "./variables.js";

export type TipoInferido = TipoVariable | "cualquiera";

export function inferirTipo(texto: unknown, variables: Record<string, DeclaracionVariable>, tabla: TablaEsquema | null): TipoInferido {
  if (typeof texto === "number") return "numero";
  if (typeof texto === "boolean") return "booleano";
  if (typeof texto !== "string" || texto.trim() === "") return "cualquiera";
  const c = compilarFormula(texto);
  if (!c.ok) return "cualquiera";
  const t = (n: NodoFormula): TipoInferido => {
    switch (n.tipo) {
      case "literal":
        return typeof n.valor === "number" ? "numero" : typeof n.valor === "boolean" ? "booleano" : "texto";
      case "campo": {
        if (n.ruta.length !== 1) return "cualquiera";
        const campo = tabla?.campos.find((x) => x.id === n.ruta[0]);
        const s = campo?.tipo;
        if (s === "texto" || s === "numero" || s === "fecha" || s === "hora" || s === "fechaHora" || s === "booleano") return s;
        return "cualquiera";
      }
      case "variable":
        return "cualquiera";
      case "contexto": {
        const d = variables[n.ruta[0]!];
        return d && n.ruta.length === 1 ? d.tipo : "cualquiera";
      }
      case "unario":
        return n.op === "-" ? "numero" : "booleano";
      case "binario": {
        if (n.op === "+") {
          const i = t(n.izq);
          return i === "texto" ? "texto" : i === "cualquiera" ? "cualquiera" : "numero";
        }
        return ["-", "*", "/", "%"].includes(n.op) ? "numero" : "booleano";
      }
      case "llamada": {
        const r = buscarFuncion(n.nombre)?.resultado;
        if (!r || r === "cualquiera") return n.nombre === "choose" && n.args.length === 3 ? igualOCualquiera(t(n.args[1]!), t(n.args[2]!)) : "cualquiera";
        return r;
      }
    }
  };
  return t(c.arbol);
}

const igualOCualquiera = (a: TipoInferido, b: TipoInferido): TipoInferido => (a === b ? a : "cualquiera");

const ESCALARES: readonly TipoInferido[] = ["texto", "numero", "fecha", "hora", "fechaHora", "booleano"];
const familia = (t: TipoInferido) => (t === "cualquiera" ? "cualquiera" : ESCALARES.includes(t) ? "simple" : t === "lista" || t === "listaRegistros" ? "lista" : "objeto");

/**
 * ¿Se puede asignar un valor de tipo `origen` a una variable `destino`? Entre tipos simples, sí (Velneo convierte);
 * entre simple, lista y objeto, no.
 */
export function compatibles(destino: TipoVariable, origen: TipoInferido): boolean {
  const a = familia(destino);
  const b = familia(origen);
  return a === "cualquiera" || b === "cualquiera" || a === b;
}
