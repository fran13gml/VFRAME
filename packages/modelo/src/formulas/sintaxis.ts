/**
 * Análisis sintáctico de las fórmulas → árbol.
 *
 * Regla de prioridad (FORMULAS.md F1): una cadena de operaciones SIN paréntesis solo puede mezclar operadores
 * del MISMO nivel. Si mezcla niveles (p. ej. `2 + 3 * 4` o `#A > 1 & #B < 2`) es ambigua: se rechaza y se
 * propone la versión con paréntesis según el orden de Velneo (de izquierda a derecha). Así cualquier fórmula
 * aceptada da el mismo resultado en Velneo, en Velella y en matemáticas.
 */
import { analizarLexico, ErrorFormula, type Pieza } from "./lexico.js";

export type OperadorBinario = "+" | "-" | "*" | "/" | "%" | "=" | "!=" | ">" | ">=" | "<" | "<=" | "&" | "|";

interface Posicion {
  columna: number;
  longitud: number;
}

export type NodoFormula = Posicion &
  (
    | { tipo: "literal"; valor: string | number | boolean }
    | { tipo: "campo"; ruta: string[] } // #CAMPO, #PUNTERO.CAMPO
    | { tipo: "variable"; ruta: string[] } // $VARIABLE
    | { tipo: "contexto"; ruta: string[] } // usuario.rol, estado.x, param.x…
    | { tipo: "unario"; op: "-" | "no"; arg: NodoFormula }
    | { tipo: "binario"; op: OperadorBinario; izq: NodoFormula; der: NodoFormula }
    | { tipo: "llamada"; nombre: string; args: NodoFormula[] }
  );

/** Nivel de cada operador (mayor = se aplica antes en matemáticas). */
const NIVELES: Record<OperadorBinario, number> = {
  "|": 1,
  "&": 2,
  "=": 3,
  "!=": 3,
  ">": 3,
  ">=": 3,
  "<": 3,
  "<=": 3,
  "+": 4,
  "-": 4,
  "*": 5,
  "/": 5,
  "%": 5,
};

const NORMALIZAR: Record<string, OperadorBinario> = {
  "==": "=",
  "=": "=",
  "!=": "!=",
  "!": "!=",
  "&&": "&",
  "&": "&",
  "||": "|",
  "|": "|",
  "+": "+",
  "-": "-",
  "*": "*",
  "/": "/",
  "%": "%",
  ">": ">",
  ">=": ">=",
  "<": "<",
  "<=": "<=",
};

export interface FirmaFuncion {
  minimo: number;
  maximo: number;
}

/** Comprueba nombre y número de parámetros de una función. Lo aporta el catálogo de funciones. */
export type BuscarFuncion = (nombre: string) => { nombre: string; firma: FirmaFuncion } | undefined;

export function analizarSintaxis(formula: string, buscarFuncion: BuscarFuncion): NodoFormula {
  const piezas = analizarLexico(formula);
  let pos = 0;
  const actual = () => piezas[pos]!;
  const avanzar = () => piezas[pos++]!;

  const fin = (n: Posicion) => n.columna + n.longitud;
  const abarca = (a: Posicion, b: Posicion): Posicion => ({ columna: a.columna, longitud: fin(b) - a.columna });
  const texto = (n: Posicion) => formula.slice(n.columna - 1, fin(n) - 1);

  function cadena(): NodoFormula {
    const operandos: NodoFormula[] = [unario()];
    const operadores: { op: OperadorBinario; pieza: Pieza }[] = [];
    while (actual().tipo === "operador") {
      const p = avanzar();
      const op = NORMALIZAR[p.valor as string];
      if (!op) throw new ErrorFormula(`Operador no válido aquí: ${p.texto}`, p.columna, p.longitud);
      operadores.push({ op, pieza: p });
      operandos.push(unario());
    }
    if (operadores.length === 0) return operandos[0]!;

    const niveles = new Set(operadores.map((o) => NIVELES[o.op]));
    if (niveles.size > 1) {
      // Propuesta: paréntesis de izquierda a derecha (orden de Velneo).
      let acumulado = texto(operandos[0]!);
      operadores.forEach((o, i) => {
        const siguiente = texto(operandos[i + 1]!);
        acumulado = i < operadores.length - 1 ? `(${acumulado} ${o.pieza.texto} ${siguiente})` : `${acumulado} ${o.pieza.texto} ${siguiente}`;
      });
      const ambito = abarca(operandos[0]!, operandos[operandos.length - 1]!);
      const sugerencia = formula.slice(0, ambito.columna - 1) + acumulado + formula.slice(fin(ambito) - 1);
      // Segunda propuesta: agrupar por prioridad (cálculos, luego comparaciones, luego & y |). Suele ser lo que
      // se quería decir: `#A > 1 & #B = 2` → `(#A > 1) & (#B = 2)`. Velneo NO lo calcula así sin paréntesis,
      // por eso las dos se ofrecen y el desarrollador elige.
      const agrupar = (i: number, j: number): string => {
        if (i === j) return texto(operandos[i]!);
        let corte = i;
        for (let k = i; k < j; k++) if (NIVELES[operadores[k]!.op] <= NIVELES[operadores[corte]!.op]) corte = k;
        const lado = (a: number, b: number) => (a === b ? agrupar(a, b) : `(${agrupar(a, b)})`);
        return `${lado(i, corte)} ${operadores[corte]!.pieza.texto} ${lado(corte + 1, j)}`;
      };
      const porPrioridad = formula.slice(0, ambito.columna - 1) + agrupar(0, operandos.length - 1) + formula.slice(fin(ambito) - 1);
      throw new ErrorFormula(
        "Mezcla operadores de distinta prioridad sin paréntesis; pon paréntesis para indicar el orden",
        ambito.columna,
        ambito.longitud,
        sugerencia,
        porPrioridad !== sugerencia ? porPrioridad : undefined,
      );
    }

    // Mismo nivel: de izquierda a derecha.
    let nodo = operandos[0]!;
    operadores.forEach((o, i) => {
      const der = operandos[i + 1]!;
      nodo = { tipo: "binario", op: o.op, izq: nodo, der, ...abarca(nodo, der) };
    });
    return nodo;
  }

  function unario(): NodoFormula {
    const p = actual();
    if (p.tipo === "operador" && (p.valor === "-" || p.valor === "!")) {
      avanzar();
      const arg = unario();
      return { tipo: "unario", op: p.valor === "-" ? "-" : "no", arg, ...abarca(p, arg) };
    }
    return primario();
  }

  function primario(): NodoFormula {
    const p = avanzar();
    const pos0 = { columna: p.columna, longitud: p.longitud };
    switch (p.tipo) {
      case "numero":
        return { tipo: "literal", valor: p.valor as number, ...pos0 };
      case "texto":
        return { tipo: "literal", valor: p.valor as string, ...pos0 };
      case "campo":
        return { tipo: "campo", ruta: p.valor as string[], ...pos0 };
      case "variable":
        return { tipo: "variable", ruta: p.valor as string[], ...pos0 };
      case "nombre": {
        const ruta = p.valor as string[];
        if (actual().tipo === "abre") return llamada(p, ruta);
        if (ruta.length === 1) {
          const n = ruta[0]!.toLowerCase();
          if (n === "true" || n === "verdadero") return { tipo: "literal", valor: true, ...pos0 };
          if (n === "false" || n === "falso") return { tipo: "literal", valor: false, ...pos0 };
        }
        return { tipo: "contexto", ruta, ...pos0 };
      }
      case "abre": {
        const dentro = cadena();
        const c = avanzar();
        if (c.tipo !== "cierra") throw new ErrorFormula("Falta cerrar el paréntesis", p.columna, 1);
        // El nodo conserva su contenido; la posición abarca los paréntesis.
        return { ...dentro, columna: p.columna, longitud: c.columna + 1 - p.columna };
      }
      case "fin":
        throw new ErrorFormula(pos === 1 ? "La fórmula está vacía" : "La fórmula está incompleta", p.columna);
      case "cierra":
        throw new ErrorFormula("Sobra un paréntesis de cierre", p.columna);
      default:
        throw new ErrorFormula(`No se esperaba "${p.texto}" aquí`, p.columna, p.longitud);
    }
  }

  function llamada(p: Pieza, ruta: string[]): NodoFormula {
    const nombre = ruta.join(".");
    const f = buscarFuncion(nombre);
    if (!f) throw new ErrorFormula(`Función desconocida: ${nombre}`, p.columna, p.longitud);
    avanzar(); // (
    const args: NodoFormula[] = [];
    if (actual().tipo !== "cierra") {
      for (;;) {
        args.push(cadena());
        if (actual().tipo === "coma") {
          avanzar();
          continue;
        }
        break;
      }
    }
    const c = avanzar();
    if (c.tipo !== "cierra") throw new ErrorFormula(`Falta cerrar el paréntesis de ${f.nombre}(`, p.columna, p.longitud + 1);
    const { minimo, maximo } = f.firma;
    if (args.length < minimo || args.length > maximo) {
      const esperado = minimo === maximo ? `${minimo}` : maximo === Infinity ? `al menos ${minimo}` : `entre ${minimo} y ${maximo}`;
      throw new ErrorFormula(`${f.nombre} necesita ${esperado} parámetros y tiene ${args.length}`, p.columna, c.columna + 1 - p.columna);
    }
    return { tipo: "llamada", nombre: f.nombre, args, columna: p.columna, longitud: c.columna + 1 - p.columna };
  }

  const arbol = cadena();
  const resto = actual();
  if (resto.tipo !== "fin") {
    if (resto.tipo === "cierra") throw new ErrorFormula("Sobra un paréntesis de cierre", resto.columna);
    throw new ErrorFormula(`Falta un operador antes de "${resto.texto}"`, resto.columna, resto.longitud);
  }
  return arbol;
}
