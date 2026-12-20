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
    descripcion: "Cuando la página se abre (cada vez que se entra en ella), con sus datos ya cargados. Abierta como objeto, ya tiene sus entradas.",
    registro: "ninguno",
  },
  {
    id: "alCambiarConexion",
    nombre: "Al cambiar la conexión",
    descripcion: "Cuando el navegador pierde o recupera internet. Dentro, «Estado de la conexión» dice cómo está (p. ej. para avisar antes de grabar).",
    registro: "ninguno",
  },
  {
    id: "antesDeCerrar",
    nombre: "Antes de cerrar la ventana",
    velneo: "On close (cancelable)",
    descripcion: "Abierta como ventana o panel, cuando el usuario la va a cerrar (×, Esc, «atrás»). «Cancelar» la deja abierta: p. ej. «Hay cambios sin guardar».",
    registro: "ninguno",
    cancelable: true,
  },
  {
    id: "alEscanear",
    nombre: "Al escanear (pistola o PDA)",
    velneo: "DataCatcher: dato capturado",
    descripcion:
      "Una pistola o una PDA (también RFID en modo teclado) lee un código sin que haya un campo con el foco. #CODIGO es lo leído y #ORIGEN 'teclado'. Si hay un campo con el foco, el código va a ese campo como siempre.",
    registro: "fila",
  },
];
