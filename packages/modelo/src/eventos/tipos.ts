/**
 * Eventos al estilo Velneo (EVENTOS-Y-CODIGO.md, CODIGO-HIBRIDO.md):
 *   · manejador de evento: código con nombre (MAYÚSCULAS, como en Velneo) hecho de instrucciones (comandos);
 *   · conexión de evento: control (+ subcontrol) + señal → manejador. Una por control y señal;
 *   · variables de página: viven mientras la página está abierta (las "variables locales del formulario").
 *
 * Una instrucción es `{ cmd, …parámetros }`. Sus subramas (cuerpo, siOk, siError, si, no…) son listas de
 * instrucciones dentro de la propia instrucción. Si / Si no si / Si no son líneas hermanas, como en Velneo.
 */
import { z } from "zod";
import { DeclaracionVariable, TIPOS_VARIABLE } from "./variables.js";

/** Identificador de manejador o de variable local: MAYÚSCULAS, números y _ (como en Velneo). */
export const idMayusculas = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "identificador en MAYÚSCULAS (letras, números y _), como en Velneo");

export interface Instruccion {
  cmd: string;
  /** Línea desactivada (Shift+F6): no se ejecuta. */
  desactivada?: boolean;
  [parametro: string]: unknown;
}

export const Instruccion: z.ZodType<Instruccion> = z.lazy(() =>
  z
    .object({
      cmd: z.string().regex(/^[a-z][a-zA-Z0-9]*$/, "comando: identificador de comando"),
      desactivada: z.boolean().optional(),
    })
    .catchall(z.unknown()),
) as z.ZodType<Instruccion>;

export const Manejador = z.object({
  /** Descripción para el desarrollador (el identificador es la clave). */
  nombre: z.string().optional(),
  /** Lenguaje: comandos de Velneo o TypeScript (este último en la tanda 2). */
  lenguaje: z.enum(["velneo", "typescript"]).default("velneo"),
  /** Variables locales declaradas con su tipo (como las de un proceso de Velneo). Empiezan vacías de su tipo. */
  variables: z.record(idMayusculas, DeclaracionVariable).default({}),
  instrucciones: z.array(Instruccion).default([]),
  /** Fuente TypeScript (lenguaje typescript). */
  codigo: z.string().optional(),
});
export type Manejador = z.infer<typeof Manejador>;

export const Conexion = z.object({
  /** Id del nodo que emite la señal; "" = la página. */
  control: z.string().regex(/^([a-z][a-zA-Z0-9_]*)?$/),
  /** Subobjeto del control: p. ej. la acción de fila de una rejilla. */
  subcontrol: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/).optional(),
  senal: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  manejador: idMayusculas,
});
export type Conexion = z.infer<typeof Conexion>;

/**
 * Variable de la página: declarada con su tipo y, opcional, una fórmula de valor inicial. Sin tipo = texto.
 * Interfaz de la página como objeto (OBJETOS-Y-VENTANAS.md): `entrada` = se le puede dar valor al abrirla
 * (Set variable local del objeto de Velneo); `salida` = la lee quien la abrió al cerrarse o al emitir (Get).
 */
export const VariablePagina = DeclaracionVariable.extend({
  tipo: z.enum(TIPOS_VARIABLE).default("texto"),
  entrada: z.boolean().optional(),
  salida: z.boolean().optional(),
  /** Solo entradas: quien abre la página tiene que darle valor (el validador lo comprueba). */
  obligatoria: z.boolean().optional(),
});
export type VariablePagina = z.infer<typeof VariablePagina>;
