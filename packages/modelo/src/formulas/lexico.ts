/**
 * Análisis léxico de las fórmulas (claude/FORMULAS.md §3).
 * Convierte el texto en piezas con su posición (columna, desde 1) para poder señalar errores.
 */

export type TipoPieza =
  | "numero"
  | "texto"
  | "campo" // #CAMPO o #PUNTERO.CAMPO
  | "variable" // $VARIABLE (sesión)
  | "nombre" // usuario.rol, estado.x, true, false, nombre de función…
  | "operador"
  | "abre"
  | "cierra"
  | "coma"
  | "fin";

export interface Pieza {
  tipo: TipoPieza;
  /** Texto tal como está en la fórmula. */
  texto: string;
  /** Valor interpretado: número, texto sin comillas, partes de la ruta… */
  valor: string | number | string[];
  /** Columna (desde 1) donde empieza. */
  columna: number;
  /** Longitud en caracteres en la fórmula original. */
  longitud: number;
}

export class ErrorFormula extends Error {
  override readonly name = "ErrorFormula";
  constructor(
    readonly mensaje: string,
    /** Columna (desde 1). */
    readonly columna: number,
    readonly longitud = 1,
    /** Fórmula corregida propuesta: con los paréntesis en el orden en que la calcula Velneo (de izquierda a derecha). */
    readonly sugerencia?: string,
    /** Otra corrección: paréntesis por prioridad (cálculos → comparaciones → & → |), lo que suele querer decirse. */
    readonly alternativa?: string,
  ) {
    super(`Columna ${columna}: ${mensaje}`);
  }
}

/** Operadores admitidos. Los de dos caracteres van primero. */
const OPERADORES = ["==", "!=", ">=", "<=", "&&", "||", "+", "-", "*", "/", "%", "=", "!", ">", "<", "&", "|"] as const;

const ES_LETRA = /[A-Za-z_ÁÉÍÓÚÜÑáéíóúüñ]/;
const ES_ID = /[A-Za-z0-9_ÁÉÍÓÚÜÑáéíóúüñ]/;

function leerIdentificador(t: string, i: number): number {
  while (i < t.length && ES_ID.test(t[i]!)) i++;
  return i;
}

/** Lee una ruta con puntos: A.B.C (cada parte un identificador). */
function leerRuta(t: string, inicio: number): { fin: number; partes: string[] } {
  const partes: string[] = [];
  let i = inicio;
  for (;;) {
    if (i >= t.length || !ES_LETRA.test(t[i]!)) break;
    const f = leerIdentificador(t, i);
    partes.push(t.slice(i, f));
    i = f;
    if (t[i] === "." && i + 1 < t.length && ES_LETRA.test(t[i + 1]!)) {
      i++;
      continue;
    }
    break;
  }
  return { fin: i, partes };
}

export function analizarLexico(formula: string): Pieza[] {
  const t = formula;
  const piezas: Pieza[] = [];
  let i = 0;
  const pieza = (tipo: TipoPieza, inicio: number, fin: number, valor: Pieza["valor"]) =>
    piezas.push({ tipo, texto: t.slice(inicio, fin), valor, columna: inicio + 1, longitud: fin - inicio });

  while (i < t.length) {
    const c = t[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const inicio = i;

    // Números: 12, 12.5, .5
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(t[i + 1] ?? ""))) {
      while (i < t.length && /[0-9]/.test(t[i]!)) i++;
      if (t[i] === ".") {
        i++;
        while (i < t.length && /[0-9]/.test(t[i]!)) i++;
      }
      if (i < t.length && ES_LETRA.test(t[i]!)) throw new ErrorFormula("Número mal escrito", inicio + 1, i - inicio + 1);
      pieza("numero", inicio, i, Number(t.slice(inicio, i)));
      continue;
    }

    // Textos entre comillas simples o dobles, con \ para escapar
    if (c === '"' || c === "'") {
      i++;
      let valor = "";
      for (;;) {
        if (i >= t.length) throw new ErrorFormula(`Falta cerrar el texto con ${c}`, inicio + 1, t.length - inicio);
        const d = t[i]!;
        if (d === "\\" && i + 1 < t.length) {
          const e = t[i + 1]!;
          valor += e === "n" ? "\n" : e === "t" ? "\t" : e;
          i += 2;
          continue;
        }
        if (d === c) {
          i++;
          break;
        }
        valor += d;
        i++;
      }
      pieza("texto", inicio, i, valor);
      continue;
    }

    // #CAMPO y #PUNTERO.CAMPO
    if (c === "#") {
      const { fin, partes } = leerRuta(t, i + 1);
      if (partes.length === 0) throw new ErrorFormula("Después de # va el identificador de un campo", inicio + 1);
      i = fin;
      pieza("campo", inicio, i, partes);
      continue;
    }

    // $VARIABLE (sesión)
    if (c === "$") {
      const { fin, partes } = leerRuta(t, i + 1);
      if (partes.length === 0) throw new ErrorFormula("Después de $ va el nombre de una variable", inicio + 1);
      i = fin;
      pieza("variable", inicio, i, partes);
      continue;
    }

    // Nombres: funciones, true/false, usuario.rol, estado.x…
    if (ES_LETRA.test(c)) {
      const { fin, partes } = leerRuta(t, i);
      i = fin;
      pieza("nombre", inicio, i, partes);
      continue;
    }

    if (c === "(") {
      i++;
      pieza("abre", inicio, i, "(");
      continue;
    }
    if (c === ")") {
      i++;
      pieza("cierra", inicio, i, ")");
      continue;
    }
    if (c === ",") {
      i++;
      pieza("coma", inicio, i, ",");
      continue;
    }

    const op = OPERADORES.find((o) => t.startsWith(o, i));
    if (op) {
      i += op.length;
      pieza("operador", inicio, i, op);
      continue;
    }

    throw new ErrorFormula(`Carácter no válido: "${c}"`, inicio + 1);
  }
  piezas.push({ tipo: "fin", texto: "", valor: "", columna: t.length + 1, longitud: 0 });
  return piezas;
}
