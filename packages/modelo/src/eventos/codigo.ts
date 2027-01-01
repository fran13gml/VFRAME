/**
 * Vistas de un manejador (CODIGO-HIBRIDO.md §2):
 *   · texto Velneo: como «copiar código como texto plano» de vDevelop, con su número de línea;
 *   · TypeScript: el mismo manejador escrito con la API `vf`. Es fiel: las fórmulas se traducen desde su árbol
 *     compilado (mismos paréntesis) y los operadores usan las funciones de `vf.op`, que se comportan igual que
 *     en Velneo (p. ej. `+` concatena si el primero es texto; `=` compara número con número y texto con texto).
 * Lo que se ejecuta es la definición; esto es para leer, copiar y aprender.
 */
import { ayudaSubrama, tipoSubrama, type TipoSubrama } from "./subramas.js";
import { compilarFormula, type NodoFormula } from "../formulas/index.js";
import { esComandoDatos } from "./datos.js";
import { buscarComando, subramasDe, type EntornoTs } from "./catalogo.js";
import type { Instruccion, Manejador } from "./tipos.js";
import { describirTipo, tipoTs, valorPorDefecto } from "./variables.js";

export interface LineaTexto {
  /** Número de línea (1, 2, 3…), el mismo en las tres vistas. Las cabeceras de subrama no llevan número. */
  numero: number | null;
  nivel: number;
  texto: string;
  /** Ruta de la instrucción (para enlazar las vistas con el editor de líneas). */
  ruta: (number | string)[];
  cabecera?: boolean;
  desactivada?: boolean;
  /** Cabecera: qué camino es y su ayuda corta; si la subrama está vacía. */
  tipo?: TipoSubrama;
  ayuda?: string;
  vacia?: boolean;
  /**
   * Hueco de un bloque sin rótulo (el cuerpo de un If, un For, un While…) que está vacío: una fila sin número
   * («vacío: añade aquí») para poder meterle la primera línea. Solo en el editor; el texto Velneo no la lleva.
   */
  hueco?: boolean;
  /** Subramas que contienen la línea, de fuera adentro: su nivel (para dibujar la guía) y su tipo. */
  guias?: { nivel: number; tipo: TipoSubrama }[];
}

const formulaComoTexto = (v: unknown): string => (v === undefined || v === null ? "" : typeof v === "string" ? v : String(v));

/** Líneas del texto Velneo, numeradas en orden de lectura. */
export function lineasVelneo(instrucciones: readonly Instruccion[]): LineaTexto[] {
  const out: LineaTexto[] = [];
  let n = 0;
  type Guia = { nivel: number; tipo: TipoSubrama };
  const recorrer = (lista: readonly Instruccion[], nivel: number, base: (number | string)[], desactivadaArriba: boolean, guias: Guia[]) => {
    lista.forEach((i, k) => {
      const ruta = [...base, k];
      const d = buscarComando(i.cmd);
      const desactivada = desactivadaArriba || i.desactivada === true;
      n++;
      out.push({ numero: n, nivel, texto: d ? d.texto(i, { f: formulaComoTexto }) : `¿${i.cmd}?`, ruta, ...(desactivada ? { desactivada } : {}), ...(guias.length ? { guias } : {}) });
      for (const s of subramasDe(i)) {
        const tipo = tipoSubrama(i.cmd, s.clave);
        // La guía de la subrama va a la altura de su rótulo (o de los hijos, si no lleva rótulo).
        const dentro = [...guias, { nivel: nivel + 1, tipo }];
        if (s.etiqueta) {
          const ayuda = ayudaSubrama(i.cmd, s.clave);
          const vacia = !s.lista.some((x) => !x.desactivada);
          out.push({ numero: null, nivel: nivel + 1, texto: `${s.etiqueta}:`, ruta: [...ruta, s.clave], cabecera: true, tipo, ...(ayuda ? { ayuda } : {}), ...(vacia ? { vacia } : {}), ...(desactivada ? { desactivada } : {}), ...(guias.length ? { guias } : {}) });
        }
        else if (!s.lista.length) {
          out.push({ numero: null, nivel: nivel + 1, texto: "", ruta: [...ruta, s.clave], cabecera: true, hueco: true, vacia: true, tipo, ...(desactivada ? { desactivada } : {}), guias: dentro });
        }
        recorrer(s.lista, nivel + (s.etiqueta ? 2 : 1), [...ruta, s.clave], desactivada, dentro);
      }
    });
  };
  recorrer(instrucciones, 0, [], false, []);
  return out;
}

export function textoVelneo(instrucciones: readonly Instruccion[]): string {
  return lineasVelneo(instrucciones)
    .filter((l) => !l.hueco)
    .map((l) => `${"    ".repeat(l.nivel)}${l.desactivada ? "// [desactivada] " : ""}${l.texto}`)
    .join("\n");
}

// ---------------------------------------------------------------- fórmulas → TypeScript

const OPS: Record<string, string> = {
  "+": "sumar",
  "-": "restar",
  "*": "multiplicar",
  "/": "dividir",
  "%": "resto",
  "=": "igual",
  "!=": "distinto",
  ">": "mayor",
  ">=": "mayorIgual",
  "<": "menor",
  "<=": "menorIgual",
  "&": "y",
  "|": "o",
};

const ID_TS = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const acceso = (base: string, ruta: string[]) => ruta.reduce((a, p) => (ID_TS.test(p) ? `${a}.${p}` : `${a}[${JSON.stringify(p)}]`), base);

/** Fórmula de Velneo → expresión TypeScript fiel. */
export function formulaATs(texto: unknown, dePagina: ReadonlySet<string> = new Set()): string {
  if (texto === undefined || texto === null || texto === "") return "null";
  if (typeof texto !== "string") return JSON.stringify(texto);
  const c = compilarFormula(texto);
  if (!c.ok) return `/* fórmula con error: ${texto.replace(/\*\//g, "* /")} */ null`;
  const ts = (n: NodoFormula): string => {
    switch (n.tipo) {
      case "literal":
        return JSON.stringify(n.valor);
      case "campo":
        return acceso("ficha", n.ruta);
      case "variable":
        return acceso("sesion", n.ruta);
      case "contexto": {
        const [raiz, ...resto] = n.ruta;
        // Variables de página: pagina.vars.X; locales (MAYÚSCULAS) y usuario/param/resultado/error: tal cual.
        return dePagina.has(raiz!) ? acceso("pagina.vars", n.ruta) : acceso(raiz!, resto);
      }
      case "unario":
        return n.op === "-" ? `op.negativo(${ts(n.arg)})` : `op.no(${ts(n.arg)})`;
      case "binario":
        return `op.${OPS[n.op]}(${ts(n.izq)}, ${ts(n.der)})`;
      case "llamada":
        return `fn.${n.nombre}(${n.args.map(ts).join(", ")})`;
    }
  };
  return ts(c.arbol);
}

// ---------------------------------------------------------------- manejador → TypeScript

/** Variables locales que crea el manejador (Set, Para, Para cada). */
export function variablesLocales(instrucciones: readonly Instruccion[]): string[] {
  const out = new Set<string>();
  const ver = (lista: readonly Instruccion[]) => {
    for (const i of lista) {
      for (const p of buscarComando(i.cmd)?.creaVariables ?? []) if (typeof i[p] === "string" && i[p]) out.add(i[p] as string);
      for (const p of ["variable", "elemento"]) if (!["setSesion", "setVariableObjeto", "getVariableObjeto"].includes(i.cmd) && typeof i[p] === "string" && i[p]) out.add(i[p] as string);
      // Salidas de un objeto: crean las variables locales donde se guardan.
      if (i.cmd === "abrirObjeto" && i.salidas && typeof i.salidas === "object") for (const v of Object.values(i.salidas as Record<string, unknown>)) if (typeof v === "string" && v) out.add(v);
      for (const s of subramasDe(i)) ver(s.lista);
    }
  };
  ver(instrucciones);
  return [...out].sort();
}

export interface OpcionesTs {
  /** Variables de página (viven en `pagina.vars`). */
  variablesPagina?: readonly string[];
  /** Tabla del registro de la señal, para tipar `ficha` (Ficha<ART_M>). */
  tabla?: string | null;
  /** Conexiones que lo disparan, para el comentario de cabecera. */
  conexiones?: readonly string[];
}

export function manejadorATs(id: string, m: Manejador, o: OpcionesTs = {}): string {
  const dePagina = new Set(o.variablesPagina ?? []);
  const declaradas = Object.entries(m.variables ?? {});
  // Las que se usan sin declarar (el validador las señala) salen como `any` para que el código se lea igual.
  const sinDeclarar = variablesLocales(m.instrucciones).filter((v) => !dePagina.has(v) && !(m.variables ?? {})[v]);
  const e: EntornoTs = { f: (v) => formulaATs(v, dePagina), cadena: (s) => JSON.stringify(s), v: (x) => (dePagina.has(x) ? `pagina.vars.${x}` : x) };
  // Mismos números que la vista de líneas, por ruta (el try/catch escribe «Si falla» antes que «Si va bien»).
  const numeros = new Map(lineasVelneo(m.instrucciones).filter((l) => l.numero !== null).map((l) => [l.ruta.join("/"), l.numero!]));

  const bloque = (lista: readonly Instruccion[], sangria: string, base: (number | string)[] = []): string =>
    lista
      .map((i, k) => {
        const ruta = [...base, k];
        const nLinea = numeros.get(ruta.join("/")) ?? 0;
        const d = buscarComando(i.cmd);
        if (!d) return `${sangria}// ${nLinea}: comando desconocido «${i.cmd}»`;
        let codigo: string;
        if (i.cmd === "ejecutarProceso" || esComandoDatos(i.cmd)) {
          // Lo que hace de verdad: si falla, «Si falla» y SIGUE con la línea siguiente (como Velneo);
          // si va bien, «Si va bien» (o «Si existe / Si no existe»).
          const [ok, error] = ["siOk", "siError"].map((c) => subramasDe(i).find((x) => x.clave === c)?.lista ?? []);
          const llamada = d.ts(i, e).replace(/\{\{\w+\}\}/g, "");
          const no = subramasDe(i).find((x) => x.clave === "siNo")?.lista ?? [];
          let despues = "";
          if (no.length) {
            // Leer registro: «Si no existe» cuando no se encuentra.
            despues = `if (!${e.v(String(i.variable ?? "registro"))}) { // si no existe\n${bloque(no, `${sangria}  `, [...ruta, "siNo"])}\n${sangria}}`;
            if (ok!.length) despues += ` else { // si existe\n${bloque(ok!, `${sangria}  `, [...ruta, "siOk"])}\n${sangria}}`;
          } else if (ok!.length) despues = `{ // ${i.cmd === "cargarLista" ? "con la lista" : "si va bien"}\n${bloque(ok!, `${sangria}  `, [...ruta, "siOk"])}\n${sangria}}`;
          if (error!.length) {
            const f = `fallo${nLinea}`;
            codigo = `let ${f} = false;\n${sangria}try {\n${sangria}  ${llamada}\n${sangria}} catch (error) { // si falla\n${sangria}  ${f} = true;\n${bloque(error!, `${sangria}  `, [...ruta, "siError"])}\n${sangria}}`;
            if (despues) codigo += `\n${sangria}if (!${f}) ${despues}`;
          } else codigo = despues ? `${llamada}\n${sangria}${despues}` : llamada;
        } else {
          codigo = d.ts(i, e);
          for (const s of subramasDe(i)) {
            const dentro = bloque(s.lista, `${sangria}  `, [...ruta, s.clave]);
            codigo = codigo.replace(`{{${s.clave}}}`, `{\n${dentro}${dentro ? "\n" : ""}${sangria}}`);
          }
          codigo = codigo.replace(/\{\{\w+\}\}/g, "{}");
          const error = (subramasDe(i).find((x) => x.clave === "siError")?.lista ?? []).filter((x) => !x.desactivada);
          if (error.length && !codigo.includes("{{siError}}") && !d.ts(i, e).includes("{{siError}}"))
            codigo = `try {\n${sangria}  ${codigo.replace(/\n/g, `\n  `)}\n${sangria}} catch (error) { // si falla (y sigue)\n${bloque(error, `${sangria}  `, [...ruta, "siError"])}\n${sangria}}`;
        }
        // El número de línea (el mismo que en la vista de líneas) va al final de la primera línea.
        const salto = codigo.indexOf("\n");
        const texto = salto < 0 ? `${codigo} // ${nLinea}` : `${codigo.slice(0, salto)} // ${nLinea}${codigo.slice(salto)}`;
        return i.desactivada ? texto.split("\n").map((l) => `${sangria}// ${l}`).join("\n") : `${sangria}${texto}`;
      })
      .join("\n")
      .replace(/\}\n\s*(else|catch|finally)\b/g, "} $1");

  const tipoFicha = o.tabla ? `Ficha<${o.tabla}>` : "Ficha";
  const cabecera = [
    `// Manejador ${id}${m.nombre ? ` · ${m.nombre}` : ""}`,
    ...(o.conexiones?.length ? [`// Conectado a: ${o.conexiones.join(", ")}`] : ["// (sin conectar)"]),
    "// Generado por Velella a partir de los comandos: es de solo lectura. Lo que se ejecuta son los comandos.",
  ];
  const cuerpo = bloque(m.instrucciones, "  ");
  return [
    ...cabecera,
    `export default async function ${id}(vf: Vf, ficha: ${tipoFicha}) {`,
    "  const { op, fn, sesion, usuario, param, resultado, pagina } = vf;",
    ...declaradas.map(([v, d]) => `  let ${v}: ${tipoTs(d)} = ${JSON.stringify(valorPorDefecto(d))}; // ${describirTipo(d)}${d.nombre ? ` · ${d.nombre}` : ""}`),
    ...(sinDeclarar.length ? [`  let ${sinDeclarar.map((v) => `${v}: any`).join(", ")}; // sin declarar`] : []),
    ...(dePagina.size ? [`  // Variables de página: ${[...dePagina].join(", ")} (pagina.vars)`] : []),
    cuerpo,
    "}",
    "",
  ].join("\n");
}
