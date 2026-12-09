/**
 * Señales (conexiones de evento de Velneo → VFRAME, EVENTOS-Y-CODIGO.md §2). Cada componente declara las suyas
 * en su declaración (`senales`); las de la página están aquí.
 */
export interface DeclaracionSenal {
  id: string;
  /** Como se lee en el editor: "Al pulsar". */
  nombre: string;
  /** Equivalente en Velneo. */
  velneo?: string;
  descripcion: string;
  /** Qué es `#CAMPO` en el manejador: el registro de la ficha, el de la fila, o ninguno. */
  registro: "ficha" | "fila" | "ninguno";
  /** Se puede cancelar con «Cancelar (Set retorno = NO)». */
  cancelable?: boolean;
  /** La señal es de un subobjeto del control (p. ej. "accionesFila": una acción de fila de la rejilla). */
  subcontrol?: string;
}

/** Señales de la página (control ""). */
export const SENALES_PAGINA: readonly DeclaracionSenal[] = [
  {
    id: "alCargar",
    nombre: "Al cargar",
    velneo: "Post-Inicializado",
    descripcion: "Cuando la página se abre (cada vez que se entra en ella), con sus datos ya cargados.",
    registro: "ninguno",
  },
];
