/**
 * Qué es cada subrama de un comando (editor de eventos): su TIPO, que da el color (lo mismo en todos los comandos,
 * para ver de un vistazo cuál es el camino bueno y cuál el del error), y una AYUDA corta que se lee al lado del rótulo.
 *
 *   repite  · se ejecuta una vez por vuelta (bucles, Procesar rejilla)
 *   bien    · el camino de «va bien» o «sí»
 *   mal     · el de «falla», «cancela» o «no hay»
 *   otro    · cualquier otro camino (Si no, Al recibir, bloques)
 */
import { buscarComando } from "./catalogo.js";

export type TipoSubrama = "repite" | "bien" | "mal" | "otro";

export const ETIQUETAS_TIPO_SUBRAMA: Record<TipoSubrama, string> = { repite: "se repite", bien: "va bien / sí", mal: "falla / cancela", otro: "otro camino" };

/** Ayudas propias de un comando: «cmd.clave» → texto. Las que no están, salen del tipo. */
const AYUDAS: Record<string, string> = {
  "procesarRejilla.cuerpo": "se repite por cada ficha; #CAMPO = esa ficha",
  "procesarRejilla.siOk": "una vez al acabar, después de grabar",
  "para.cuerpo": "se repite mientras se cumpla la condición; tras cada vuelta, la variable suma el incremento",
  "paraCada.cuerpo": "se repite con cada elemento de la lista",
  "mientras.cuerpo": "se repite mientras se cumpla la condición",
  "repetirSiFalla.cuerpo": "se repite si falla, hasta los intentos",
  "si.cuerpo": "si se cumple la condición",
  "sinoSi.cuerpo": "si no se cumplió lo de arriba y sí esto",
  "sino.cuerpo": "si no se cumplió nada de lo de arriba",
  "caso.cuerpo": "si el valor es igual a este",
  "otroCaso.cuerpo": "si ningún caso coincide",
  "intentar.cuerpo": "lo que puede fallar",
  "siFalla.cuerpo": "si lo de «Try» falla; error.mensaje dice qué pasó",
  "alFinal.cuerpo": "siempre, haya fallado o no",
  "cargando.cuerpo": "mientras se ve el indicador de carga",
  "enParalelo.cuerpo": "cada línea a la vez; sigue cuando acaban todas",
  "conTiempoLimite.cuerpo": "se corta si tarda más del límite",
  "medirTiempo.cuerpo": "lo que se mide",
  "pregunta.si": "si responde «Sí»",
  "pregunta.no": "si responde «No»",
  "cargarLista.siOk": "con la lista ya cargada",
  "leerRegistro.siOk": "con el registro en la variable",
  "leerRegistro.siNo": "no está (o no es de tu ámbito de datos)",
  "leerMaestro.siOk": "con la ficha del maestro en la variable",
  "subirAlDisco.siOk": "el fichero está en el disco (o en el gestor documental)",
  "bajarDelDisco.siOk": "con el fichero (en la variable, a la vista o descargado)",
  "bajarDelDisco.siNoExiste": "no hay ningún fichero con esa ruta",
  "listarDisco.siOk": "con las entradas de la carpeta en la lista",
  "listarDisco.siNoExiste": "la carpeta no existe",
  "atributosDisco.siOk": "el fichero o la carpeta existe (atributos en la variable)",
  "atributosDisco.siNoExiste": "no existe",
  "moverEnDisco.siNoExiste": "no hay ningún fichero con esa ruta",
  "eliminarDelDisco.siNoExiste": "no había ningún fichero con esa ruta",
  "leerMaestro.siNo": "el puntero está vacío o la ficha no existe",
  "cargarPlurales.siOk": "con las fichas del plural en la lista",
  "leerFilaRejilla.siOk": "con la fila en la variable",
  "leerFilaRejilla.siNo": "no hay ninguna fila en curso",
  "abrirObjeto.siAcepta": "al aceptar la página, o si el proceso va bien",
  "abrirObjeto.siCancela": "al cancelar la página, o si el proceso falla",
  "abrirObjeto.alRecibir": "cada vez que la página abierta emite",
  "inventarioRfid.siOk": "con las etiquetas leídas",
  "interpretarGs1.siNo": "el texto no es un código GS1",
  "decodificarEpc.siNo": "la etiqueta no es un EPC conocido",
  "leerTexto.siNo": "lo leído no encaja con el patrón",
  "existeRegistro.siOk": "hay al menos un registro que cumple",
  "existeRegistro.siNo": "no hay ninguno (p. ej. el código está libre)",
  "posicion.siOk": "con la posición en la variable",
  "posicion.siCancela": "el usuario no deja usar la ubicación",
  "leerPreferencia.siOk": "el usuario la guardó alguna vez",
  "leerPreferencia.siNo": "nunca se guardó: vale el valor por defecto",
  "seleccionarFila.siOk": "la fila ya está seleccionada",
  "seleccionarFila.siNo": "no hay fila en esa posición",
  "dispararObjeto.siOk": "el objeto terminó bien",
  "generarCodigo.siOk": "con la imagen del código en la variable",
  "ejecutarManejador.siError": "si el otro manejador falla; error.mensaje dice qué pasó",
  "abrirUrl.siError": "p. ej. el navegador bloquea la ventana emergente",
  "abrirEnPestana.siError": "p. ej. el navegador bloquea la ventana emergente",
  "copiar.siError": "el navegador no deja usar el portapapeles",
  "pantallaEncendida.siError": "este navegador no lo permite",
  "abrirFichaRejilla.siAcepta": "se guardó; #CAMPO = el registro guardado (la rejilla ya está refrescada)",
  "abrirFichaRejilla.siCancela": "se cerró sin guardar",
  "pegar.siOk": "con el texto en la variable",
  "pegar.siCancela": "el usuario no deja leer el portapapeles",
  "dispararSenal.siError": "si el manejador de esa señal falla",
};

/** Tipos propios (cuando «no hay» no es un fallo: a menudo es justo lo que se busca). */
const TIPOS: Record<string, TipoSubrama> = {
  "existeRegistro.siNo": "otro",
  "leerPreferencia.siNo": "otro",
  "pregunta.no": "otro",
  "abrirFichaRejilla.siCancela": "otro",
};

/** Tipo de una subrama: el que declare el comando o el que sale de su clave. */
export function tipoSubrama(cmd: string, clave: string): TipoSubrama {
  const d = buscarComando(cmd);
  const declarado = d?.subramas?.find((s) => s.clave === clave)?.tipo;
  if (declarado) return declarado;
  if (TIPOS[`${cmd}.${clave}`]) return TIPOS[`${cmd}.${clave}`]!;
  if ((d?.bucle && clave === "cuerpo") || cmd === "repetirSiFalla") return "repite";
  if (cmd === "siFalla" || clave === "siError" || clave === "siCancela" || clave === "siNo") return "mal";
  if (["siOk", "siAcepta", "si"].includes(clave) || (clave === "cuerpo" && ["si", "sinoSi", "caso"].includes(cmd))) return "bien";
  return "otro";
}

/** Ayuda corta de una subrama (para leer al lado del rótulo). */
export function ayudaSubrama(cmd: string, clave: string): string {
  const d = buscarComando(cmd);
  const propia = d?.subramas?.find((s) => s.clave === clave)?.ayuda ?? AYUDAS[`${cmd}.${clave}`];
  if (propia) return propia;
  if (clave === "siError") return "si algo falla; error.mensaje dice qué pasó";
  if (clave === "siCancela") return "si el usuario cancela";
  if (clave === "siOk" || clave === "siAcepta") return "si todo va bien";
  if (clave === "siNo") return "si no hay resultado";
  return "";
}
