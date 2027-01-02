/**
 * Intérprete de manejadores (CODIGO-HIBRIDO.md §3). Ejecuta las instrucciones de la definición en el navegador;
 * lo que necesita el servidor (procesos, variables de sesión) lo pide el anfitrión, que lo envía con la ruta de la
 * instrucción para que el servidor compruebe que existe en la definición (lista blanca).
 *
 * Semántica (como Velneo, con lo que aporta la web):
 *   · Las líneas desactivadas no existen.
 *   · «Si / Si no si / Si no» e «Intentar / Si falla / Al final» son líneas hermanas: la primera manda.
 *   · Un comando que falla ejecuta su «Si falla» y SIGUE con la línea siguiente, como en Velneo (para parar,
 *     «Finalizar» dentro; formato 0.4). Sin «Si falla», el error sube al «Try» más cercano o, si no hay,
 *     se muestra al usuario y el manejador termina.
 *   · Variables locales sin prefijo (MAYÚSCULAS); las declaradas en la página son de la página.
 */
import { aTexto, buscarFuncion, type ValorFormula } from "../formulas/index.js";
import { evaluarValor, type ContextoValores } from "../valores.js";
import { buscarComando, type RutaInstruccion } from "./catalogo.js";
import { convertirA, valorPorDefecto, type DeclaracionVariable } from "./variables.js";
import type { Instruccion, Manejador } from "./tipos.js";
import { objetoDe, type TipoObjeto } from "./objetos.js";
import { esComandoDatos, filtrosDe, LIMITE_PROCESAR, LOTE_PROCESAR, origenDe, type ValoresDatos } from "./datos.js";
import { GS, interpretarGs1 } from "../codigos/gs1.js";
import { decodificarEpc } from "../codigos/epc.js";
import { extraerPatron } from "./serie5.js";
import { esComandoDisco, type ComandoDisco } from "./serie8.js";

export type TipoAviso = "info" | "exito" | "aviso" | "error";
type Primitivo = string | number | boolean | null;

/** Lo que el intérprete pide fuera (la interfaz, la navegación y el servidor). */
export interface Anfitrion {
  mensaje(texto: string, tipo: TipoAviso, titulo?: string): Promise<void>;
  notificar(texto: string, tipo: TipoAviso): void;
  preguntar(texto: string, si: string, no: string): Promise<boolean>;
  cargando<T>(texto: string, f: () => Promise<T>): Promise<T>;
  control(accion: "mostrar" | "ocultar" | "habilitar" | "deshabilitar" | "foco", control: string): void;
  soloLectura(control: string, valor: boolean): void;
  /** Abre una pestaña, un elemento de una pila o una sección de un acordeón (va en la URL). */
  abrirPestana?(control: string, pestana: string): void;
  /** Formulario reutilizable: dispara su señal propia en el componente que lo usa (`control`). */
  emitirSenal?(control: string, senal: string): Promise<void>;
  refrescar(fuentes: string[]): Promise<void>;
  navegar(pagina: string, parametros: Record<string, string>, reemplazar: boolean): void;
  volver(): void;
  abrirUrl(url: string, nuevaPestana: boolean): void;
  copiar(texto: string): Promise<void>;
  esperar(ms: number): Promise<void>;
  /** Comandos de servidor: `cadena` = manejadores desde el conectado hasta el que contiene la instrucción. */
  ejecutarProceso(p: PeticionServidor, argumentos: Record<string, Primitivo>): Promise<{ valor: unknown; variables: Record<string, unknown> }>;
  setSesion(p: PeticionServidor, valor: Primitivo): Promise<void>;
  /** «Enviar correo»: el servidor escribe la fila en la bandeja de salida y devuelve su ID. */
  enviarCorreo?(p: PeticionServidor, argumentos: Record<string, Primitivo>): Promise<{ valor: unknown; variables: Record<string, unknown> }>;
  cerrarSesion(): Promise<void>;
  /** Consola de la vista previa (opcional). */
  traza?(t: Traza): void;
  /**
   * Objetos (OBJETOS-Y-VENTANAS.md). Abre una página en una ventana, un panel o una vista. `alRecibir` se llama
   * cada vez que la página emite. Opcional: sin ventanas (p. ej. en los tests), el comando da un error claro.
   */
  abrirPagina?(spec: EspecVentana, alRecibir: (salidas: Record<string, unknown>) => Promise<void>): ControlVentana;
  /** Proceso o búsqueda de Velneo como objeto (el servidor comprueba la instrucción, como «Ejecutar proceso»). */
  objetoServidor?(p: PeticionServidor, entradas: Record<string, Primitivo>): Promise<{ valor: unknown; variables: Record<string, unknown>; registros?: unknown[]; total?: number }>;
  /**
   * Comandos de datos (Cargar lista, Leer, Alta, Modificar, Eliminar, ¿Ya existe?): el servidor comprueba la
   * instrucción (lista blanca) y solo recibe los valores ya calculados.
   */
  datos?(p: PeticionServidor, valores: ValoresDatos): Promise<RespuestaDatos>;
  /** Registro de auditoría del servidor (texto ya calculado). */
  auditar?(p: PeticionServidor, texto: string): Promise<void>;
  /** Diálogo «Pedir dato»: los valores por variable, o null si cancela. */
  pedirDatos?(spec: EspecPedirDatos): Promise<Record<string, unknown> | null>;
  confirmarEscribiendo?(texto: string, palabra: string): Promise<boolean>;
  recargar?(): void;
  /** Parámetros de la dirección (null = quitarlo). */
  cambiarParametros?(parametros: Record<string, string | null>, reemplazar: boolean): void;
  abrirEnPestana?(pagina: string, parametros: Record<string, string>): void;
  desplazar?(control: string): void;
  /** Descarga un fichero generado en el navegador. */
  descargarTexto?(nombre: string, contenido: string, tipo: string): void;
  /** Descarga el contenido de un campo objeto (por la ruta del servidor, que comprueba rol y reglas). */
  descargarObjeto?(tabla: string, clave: string, campo: string): void;
  imprimir?(): void;
  sonido?(tipo: "exito" | "aviso" | "error"): void;
  pantallaEncendida?(activar: boolean): Promise<void>;
  posicion?(): Promise<{ latitud: number; longitud: number; precision: number }>;
  infoDispositivo?(): Record<string, unknown>;
  preferencias?: { leer(clave: string): unknown; guardar(clave: string, valor: unknown): void };
  /** Rejillas de la página (fila en curso y selección), por id de control; null si no está en pantalla. */
  rejilla?(control: string): ApiRejilla | null;
  /** Modificar o eliminar filas de una rejilla: el servidor saca la tabla de la rejilla de la definición. */
  filasRejilla?(p: PeticionServidor, valores: { fuente: string; claves: unknown[]; valores?: Record<string, unknown> }): Promise<{ hechas: number }>;
  /**
   * «Interfaz: Procesar»: leer fichas (por claves o, con «todas», un bloque de lo que ve el usuario a partir de
   * `offset`) y grabar los cambios. El servidor saca rejilla, tabla y campos de la definición.
   */
  procesarRejilla?(
    p: PeticionServidor,
    peticion:
      | { fase: "leer"; fuente: string; claves: unknown[] }
      | { fase: "leer"; fuente: string; offset: number }
      | { fase: "grabar"; fuente: string; cambios: { clave: unknown; valores: Record<string, Primitivo> }[]; eliminar?: unknown[] },
  ): Promise<{ fichas?: { clave: string | number; registro: Record<string, unknown> }[]; hayMas?: boolean; total?: number | null; hechas?: number }>;
  /** «Modificar campo» fuera de un Procesar: pone los valores en la ficha (formulario) abierta del evento. */
  ponerEnFicha?(valores: Record<string, Primitivo>): Promise<void> | void;
  /** «Interfaz: ejecutar acción»: ejecuta su manejador como si el usuario la lanzara. */
  dispararSenal?(control: string, senal: string): Promise<{ error: { mensaje: string; codigo?: string | number } | null; cancelado?: boolean } | null>;
  /** «Cambiar texto» / «Destacar»: null vuelve a lo de la definición. */
  aspectoControl?(id: string, cambio: { texto?: string | null; estilo?: string | null }): void;
  /** «Estado del control». */
  estadoControl?(id: string): Record<string, unknown>;
  /** Portapapeles: leer texto (permiso negado → ErrorManejador «cancelado»). */
  pegar?(): Promise<string>;
  /** ¿Hay conexión? */
  conectado?(): boolean;
  /** Cambiar de empresa o de rol (el servidor comprueba que es suyo y lleva a la página de inicio). */
  cambiarEmpresa?(empresa: string): Promise<void>;
  cambiarRol?(rol: string): Promise<void>;
  /** Lectores (LECTORES.md): escáner de cámara o pistola, inventario RFID en modo teclado. null = cancelado. */
  escanear?(spec: EspecEscaner): Promise<{ texto: string; formato: string }[] | null>;
  inventarioRfid?(spec: { con: "teclado" | "serie"; baudios: number; segundos: number; patron: string; titulo?: string }): Promise<string[] | null>;
  generarCodigo?(texto: string, o: { formato: string; salida: "png" | "svg"; escala: number; textoLegible: boolean }): Promise<Fichero>;
  /** Ficheros: diálogos para elegir o fotografiar (necesitan un clic del usuario). null = cancelado. */
  elegirFicheros?(spec: { tipos: string; varios: boolean; maxMb: number; reducir: number; titulo?: string }): Promise<Fichero[] | null>;
  hacerFoto?(spec: { maxLado: number; calidad: number; titulo?: string }): Promise<Fichero | null>;
  /** Guarda en un campo objeto: el servidor comprueba instrucción, campo, tamaño, perfil y reglas. */
  guardarFichero?(p: PeticionServidor, valores: { clave: unknown; fichero: Fichero }): Promise<void>;
  descargarDatos?(nombre: string, datos: string): void;
  /**
   * Disco del servidor (DISCO-VIRTUAL.md): el servidor de Velella comprueba la instrucción, la carpeta y el rol, y
   * habla con FWK_DISCO. `ruta` (y `nueva`) relativas a la carpeta de la instrucción. Un fichero que no existe sale
   * como ErrorManejador con código «noExiste».
   */
  disco?(p: PeticionServidor, op: { cmd: ComandoDisco; ruta: string; nueva?: string; fichero?: Fichero; sobrescribir?: boolean; maximo?: number }): Promise<{ resultado?: unknown; fichero?: Fichero }>;
  /** Enseña una imagen (visor de la app). Sin él, se descarga. */
  verImagen?(f: Fichero): Promise<void>;
  /** Imprimir informe: el servidor ejecuta el proceso de la definición y devuelve el PDF (base64) como fichero. */
  informe?(p: PeticionServidor, argumentos: Record<string, Primitivo>): Promise<Fichero>;
  /** Vista previa de un PDF (espera a que se cierre) e imprimir un PDF directamente. */
  verPdf?(f: Fichero): Promise<void>;
  imprimirPdf?(f: Fichero): Promise<void>;
  /** Localizador: diálogo que pide filas al servidor según lo escrito. null = cancelado. */
  localizar?(p: PeticionServidor, spec: { titulo?: string; inicial: string; columnas: string[] }): Promise<Record<string, unknown> | null>;
  /** NFC (Web NFC). */
  leerNfc?(spec: { titulo?: string }): Promise<Record<string, unknown> | null>;
  escribirNfc?(spec: { titulo?: string; contenido: string; tipo: string }): Promise<boolean>;
  /** OCR: el usuario ve y corrige el texto; null = cancelado. */
  leerTexto?(spec: { titulo?: string; idioma: string }): Promise<string | null>;
  /** Si esta página está abierta como objeto: devolver a quien la abrió. */
  ventana?: { aceptar(salidas: Record<string, unknown>): void; cancelar(): void; emitir(salidas: Record<string, unknown>): void } | null;
}

/** Un fichero en una variable: datos en base64 con su tipo («data:image/jpeg;base64,…»). */
export interface Fichero {
  nombre: string;
  tipo: string;
  tamano: number;
  datos: string;
}

export interface EspecEscaner {
  origen: "cualquiera" | "camara" | "teclado";
  modo: "uno" | "varios" | "rafaga";
  /** Formatos de Velella (qr, ean13…); vacío = los habituales. */
  formatos: string[];
  titulo?: string;
  sinRepetidos: boolean;
  separadorGs?: string;
}

/** Lo que una rejilla en pantalla ofrece a los manejadores. */
export interface ApiRejilla {
  /** Fuente que se ve ahora (la principal o la de la vista elegida). */
  fuente: string;
  /** Fila en curso: su registro (los campos que lleva la rejilla), su posición en la página y su clave. */
  fila(): { registro: Record<string, unknown>; posicion: number; clave: string | number | null } | null;
  /** Pone la fila en curso (posición en la página; negativa = desde el final). false si no existe. */
  irA(posicion: number): boolean;
  seleccion(): (string | number)[];
  ponerSeleccion(claves: (string | number)[]): void;
  seleccionarPagina(): void;
}

export interface RespuestaDatos {
  registros?: Record<string, unknown>[];
  total?: number;
  /** Leer: el registro, o null si no existe; Alta: el registro creado. */
  registro?: Record<string, unknown> | null;
  existe?: boolean;
}

export interface EspecPedirDatos {
  titulo?: string;
  texto?: string;
  textoAceptar: string;
  campos: { variable: string; etiqueta: string; tipo: string; opciones: string[]; obligatorio: boolean; valor: unknown }[];
}

export interface EspecVentana {
  pagina: string;
  modo: "ventana" | "panel" | "vista";
  titulo?: string;
  tamano: string;
  /** Parámetros de la ruta (minúsculas) y variables de entrada (MAYÚSCULAS). */
  entradas: Record<string, unknown>;
}

export interface ControlVentana {
  /** Se resuelve al cerrarse: aceptada (con sus salidas) o cancelada. */
  fin: Promise<{ aceptado: boolean; salidas: Record<string, unknown> }>;
  /** Cambiar una entrada con la página ya abierta (vista o panel). */
  set(variable: string, valor: unknown): void;
  /** Cerrarla desde quien la abrió (como si el usuario cancelara). */
  cerrar(): void;
}

/** Un manejador de objeto vivo dentro de un manejador de evento. */
interface ObjetoVivo {
  tipo: TipoObjeto;
  id: string;
  modo: "ventana" | "panel" | "vista";
  titulo: string | undefined;
  tamano: string;
  entradas: Record<string, unknown>;
  salidas: Record<string, unknown>;
  /** Dónde se creó (para que el servidor compruebe procesos y búsquedas). */
  peticion: PeticionServidor;
  control: ControlVentana | null;
}

export interface PeticionServidor {
  cadena: string[];
  ruta: RutaInstruccion;
}

export type Traza =
  | { tipo: "inicio"; manejador: string }
  | { tipo: "linea"; manejador: string; ruta: RutaInstruccion; cmd: string }
  | { tipo: "debug"; manejador: string; ruta: RutaInstruccion; texto: string; nivel: "info" | "aviso" }
  | { tipo: "error"; manejador: string; ruta: RutaInstruccion | null; texto: string }
  | { tipo: "fin"; manejador: string; ms: number; cancelado: boolean };

export interface EntornoEjecucion {
  manejadores: Record<string, Manejador>;
  /** Variables de la página: se comparten entre manejadores y se mantienen mientras la página esté abierta. */
  variablesPagina: Record<string, unknown>;
  /** Declaraciones de las variables de la página (para convertir al tipo al asignar). */
  declaracionesPagina?: Record<string, DeclaracionVariable>;
  /** Contexto base de las fórmulas: param, usuario, sesión, zona horaria. */
  valores: ContextoValores;
  anfitrion: Anfitrion;
  /** Pasos máximos (contra bucles sin fin). */
  limitePasos?: number;
}

export interface ResultadoManejador {
  cancelado: boolean;
  /** Error que terminó el manejador (ya mostrado al usuario). */
  error: { mensaje: string; codigo: string | number } | null;
}

// Control de flujo con excepciones internas.
class Romper {}
class Continuar {}
class Fin {}
class Cancelar {}
export class ErrorManejador extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string | number = "error",
  ) {
    super(mensaje);
  }
}

const MAX_VUELTAS_MIENTRAS = 10_000;
const MAX_PROFUNDIDAD = 20;

interface Marco {
  cadena: string[];
  /** Declaraciones de las variables locales del manejador en curso. */
  decls: Record<string, DeclaracionVariable>;
  registro: Record<string, unknown> | null;
  locales: Record<string, unknown>;
  resultado: Record<string, { valor: unknown; variables: Record<string, unknown> }>;
  error: { mensaje: string; codigo: string | number } | undefined;
  /** Manejadores de objeto creados en este manejador (como en Velneo, viven lo que el manejador). */
  objetos: Map<string, ObjetoVivo>;
  /** Dentro de «Interfaz: Procesar»: la ficha que se recorre y los cambios pendientes de grabar. */
  procesar?:
    | {
        actual: { clave: string | number; registro: Record<string, unknown> } | null;
        cambios: Map<string, { clave: string | number; valores: Record<string, Primitivo> }>;
        /** Claves marcadas con «Eliminar ficha». */
        eliminar: Map<string, string | number>;
      }
    | undefined;
}

export async function ejecutarManejador(id: string, registro: Record<string, unknown> | null, e: EntornoEjecucion): Promise<ResultadoManejador> {
  const inicio = Date.now();
  const pasos = { n: 0, max: e.limitePasos ?? 1_000_000 };
  e.anfitrion.traza?.({ tipo: "inicio", manejador: id });
  let cancelado = false;
  let error: ResultadoManejador["error"] = null;
  try {
    await correrManejador(id, { cadena: [id], decls: {}, registro, locales: {}, resultado: {}, error: undefined, objetos: new Map() }, e, pasos);
  } catch (x) {
    if (x instanceof Cancelar) cancelado = true;
    else if (x instanceof Fin || x instanceof Romper || x instanceof Continuar) {
      // fin normal
    } else {
      const err = x instanceof ErrorManejador ? x : new ErrorManejador(x instanceof Error ? x.message : String(x));
      error = { mensaje: err.message, codigo: err.codigo };
      e.anfitrion.traza?.({ tipo: "error", manejador: id, ruta: null, texto: err.message });
      e.anfitrion.notificar(err.message, "error");
    }
  }
  e.anfitrion.traza?.({ tipo: "fin", manejador: id, ms: Date.now() - inicio, cancelado });
  return { cancelado, error };
}

async function correrManejador(id: string, m: Marco, e: EntornoEjecucion, pasos: { n: number; max: number }, entradas?: Record<string, unknown>) {
  const man = e.manejadores[id];
  if (!man) throw new ErrorManejador(`El manejador ${id} no existe`);
  if (man.lenguaje === "typescript") throw new ErrorManejador(`El manejador ${id} es TypeScript: aún no se puede ejecutar`);
  if (m.cadena.length > MAX_PROFUNDIDAD) throw new ErrorManejador("Demasiados manejadores llamándose unos a otros");
  // Como Velneo: las variables locales declaradas empiezan con el valor vacío de su tipo.
  m.decls = man.variables ?? {};
  for (const [k, d] of Object.entries(m.decls)) m.locales[k] = valorPorDefecto(d);
  // Comando propio: sus parámetros llegan con valor (convertido al tipo declarado).
  for (const [k, v] of Object.entries(entradas ?? {})) if (m.decls[k]) m.locales[k] = convertirA(m.decls[k]!, (v ?? null) as ValorFormula);
  await lista(man.instrucciones, [], m, e, pasos, false);
}

/** Valor de una fórmula con las variables locales y de página. */
function valor(v: unknown, m: Marco, e: EntornoEjecucion): ValorFormula {
  if (v === undefined) return null;
  const ctx: ContextoValores = { ...e.valores, resultado: m.resultado, variables: { ...e.variablesPagina, ...m.locales } };
  if (m.registro) ctx.fila = m.registro;
  if (m.error) ctx.error = m.error;
  return evaluarValor(v as string, ctx);
}
const texto = (v: unknown, m: Marco, e: EntornoEjecucion) => aTexto(valor(v, m, e));
const verdadero = (v: unknown, m: Marco, e: EntornoEjecucion) => {
  const x = valor(v, m, e);
  return x !== null && x !== false && x !== 0 && x !== "";
};
/** Asignar convierte al tipo declarado (Set de 5 en una variable de texto guarda "5", como Velneo). */
function asignar(nombre: string, v: unknown, m: Marco, e: EntornoEjecucion) {
  const local = m.decls[nombre];
  const dePagina = e.declaracionesPagina?.[nombre];
  const valor = (v ?? null) as ValorFormula;
  if (local) m.locales[nombre] = convertirA(local, valor);
  else if (nombre in e.variablesPagina) e.variablesPagina[nombre] = dePagina ? convertirA(dePagina, valor) : valor;
  else m.locales[nombre] = valor; // sin declarar (el validador ya lo señala)
}
function leerVariable(nombre: string, m: Marco, e: EntornoEjecucion): unknown {
  return nombre in m.locales ? m.locales[nombre] : e.variablesPagina[nombre];
}
function fnColeccion(nombre: string, args: ValorFormula[]): ValorFormula {
  const f = buscarFuncion(nombre);
  if (!f) throw new ErrorManejador(`Función ${nombre} no disponible`);
  return f.implementar(args, { ahora: () => new Date(), zonaHoraria: "Europe/Madrid" });
}

function primitivo(v: unknown): Primitivo {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  return JSON.stringify(v);
}

async function lista(instrucciones: readonly Instruccion[], base: RutaInstruccion, m: Marco, e: EntornoEjecucion, pasos: { n: number; max: number }, enBucle: boolean): Promise<void> {
  // Las líneas desactivadas no existen (se conserva su índice para la ruta).
  const activas = instrucciones.map((i, k) => ({ i, ruta: [...base, k] })).filter((x) => !x.i.desactivada);
  for (let k = 0; k < activas.length; k++) {
    const { i, ruta } = activas[k]!;
    if (++pasos.n > pasos.max) throw new ErrorManejador("El manejador ha dado demasiados pasos (¿un bucle sin fin?)");
    e.anfitrion.traza?.({ tipo: "linea", manejador: m.cadena.at(-1)!, ruta, cmd: i.cmd });
    const sub = (clave: string, bucle = enBucle) => lista(Array.isArray(i[clave]) ? (i[clave] as Instruccion[]) : [], [...ruta, clave], m, e, pasos, bucle);

    // Cadenas de líneas hermanas: se consume la cola aquí.
    if (i.cmd === "si") {
      const cadena = [{ i, ruta }];
      while (activas[k + 1] && ["sinoSi", "sino"].includes(activas[k + 1]!.i.cmd)) cadena.push(activas[++k]!);
      for (const c of cadena) {
        if (c.i.cmd === "sino" || verdadero(c.i.condicion, m, e)) {
          await lista(Array.isArray(c.i.cuerpo) ? (c.i.cuerpo as Instruccion[]) : [], [...c.ruta, "cuerpo"], m, e, pasos, enBucle);
          break;
        }
      }
      continue;
    }
    if (i.cmd === "segun") {
      const v = valor(i.valor, m, e);
      const casos: (typeof activas)[number][] = [];
      while (activas[k + 1] && ["caso", "otroCaso"].includes(activas[k + 1]!.i.cmd)) casos.push(activas[++k]!);
      for (const c of casos) {
        if (c.i.cmd === "otroCaso" || coincide(v, valor(c.i.valores, m, e))) {
          await lista(Array.isArray(c.i.cuerpo) ? (c.i.cuerpo as Instruccion[]) : [], [...c.ruta, "cuerpo"], m, e, pasos, enBucle);
          break;
        }
      }
      continue;
    }
    if (i.cmd === "intentar") {
      let siFalla: (typeof activas)[number] | undefined;
      let alFinal: (typeof activas)[number] | undefined;
      if (activas[k + 1]?.i.cmd === "siFalla") siFalla = activas[++k];
      if (activas[k + 1]?.i.cmd === "alFinal") alFinal = activas[++k];
      try {
        await sub("cuerpo");
      } catch (x) {
        if (!siFalla || x instanceof Fin || x instanceof Cancelar || x instanceof Romper || x instanceof Continuar) throw x;
        const err = x instanceof ErrorManejador ? x : new ErrorManejador(x instanceof Error ? x.message : String(x));
        const anterior = m.error;
        m.error = { mensaje: err.message, codigo: err.codigo };
        try {
          await lista(Array.isArray(siFalla.i.cuerpo) ? (siFalla.i.cuerpo as Instruccion[]) : [], [...siFalla.ruta, "cuerpo"], m, e, pasos, enBucle);
        } finally {
          m.error = anterior;
        }
      } finally {
        if (alFinal) await lista(Array.isArray(alFinal.i.cuerpo) ? (alFinal.i.cuerpo as Instruccion[]) : [], [...alFinal.ruta, "cuerpo"], m, e, pasos, enBucle);
      }
      continue;
    }
    if (["sinoSi", "sino", "siFalla", "alFinal"].includes(i.cmd)) continue; // huérfanas (el validador ya avisa)

    const d = buscarComando(i.cmd);
    if (!d) throw new ErrorManejador(`Comando desconocido: ${i.cmd}`);
    // Los errores que salen de las ramas del comando («Si va bien»…) no son suyos: no van a su «Si falla».
    const deRamas = new WeakSet<object>();
    const subPropia = async (clave: string, b?: boolean) => {
      try {
        await sub(clave, b);
      } catch (x) {
        if (x !== null && typeof x === "object") deRamas.add(x);
        throw x;
      }
    };
    try {
      await uno(i, ruta, m, e, pasos, enBucle, subPropia);
    } catch (x) {
      if (x instanceof Fin || x instanceof Cancelar || x instanceof Romper || x instanceof Continuar) throw x;
      if (x !== null && typeof x === "object" && deRamas.has(x)) throw x;
      // Todo comando que declara «Si falla» (o «Si cancela» para un permiso negado) lo usa, también para
      // los fallos que no trata él mismo; sin esas ramas, el error sigue su camino (Intentar o fin del manejador).
      if (!d.subramas?.some((x2) => x2.clave === "siError" || x2.clave === "siCancela")) throw x;
      await conSiError(x, i, m, e, subPropia);
    }
  }
}

async function uno(
  i: Instruccion,
  ruta: RutaInstruccion,
  m: Marco,
  e: EntornoEjecucion,
  pasos: { n: number; max: number },
  enBucle: boolean,
  sub: (clave: string, bucle?: boolean) => Promise<void>,
): Promise<void> {
  const a = e.anfitrion;
  const s = (k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
  const bucle = async (cuerpo: () => Promise<void>): Promise<boolean> => {
    try {
      await cuerpo();
    } catch (x) {
      if (x instanceof Romper) return false;
      if (!(x instanceof Continuar)) throw x;
    }
    return true;
  };
  switch (i.cmd) {
    case "para": {
      // Como el For de Velneo: valor inicial; mientras se cumpla la condición, el cuerpo y luego VARIABLE += incremento.
      // La condición se evalúa con la variable ya puesta, y si el cuerpo cambia la variable, cuenta.
      const paso = i.paso === undefined || i.paso === "" ? 1 : Number(valor(i.paso, m, e));
      if (!paso || Number.isNaN(paso)) throw new ErrorManejador("«For» con un incremento de 0");
      asignar(s("variable"), Number(valor(i.desde, m, e)), m, e);
      while (verdadero(i.condicion, m, e)) {
        if (!(await bucle(() => sub("cuerpo", true)))) break;
        asignar(s("variable"), Number(valor(s("variable"), m, e)) + paso, m, e);
      }
      return;
    }
    case "paraCada": {
      const l = valor(i.lista, m, e) as unknown;
      const elementos = Array.isArray(l) ? l : l === null ? [] : typeof l === "string" ? (l ? l.split("\n") : []) : [l];
      for (const x of elementos) {
        asignar(s("variable"), x, m, e);
        if (!(await bucle(() => sub("cuerpo", true)))) break;
      }
      return;
    }
    case "mientras": {
      let vueltas = 0;
      while (verdadero(i.condicion, m, e)) {
        if (++vueltas > MAX_VUELTAS_MIENTRAS) throw new ErrorManejador(`«While» cortado tras ${MAX_VUELTAS_MIENTRAS} vueltas`);
        if (!(await bucle(() => sub("cuerpo", true)))) break;
      }
      return;
    }
    case "salirBucle":
      if (enBucle) throw new Romper();
      return;
    case "siguienteVuelta":
      if (enBucle) throw new Continuar();
      return;
    case "lanzarError":
      throw new ErrorManejador(texto(i.mensaje, m, e));
    case "finalizar":
      throw new Fin();
    case "cancelar":
      throw new Cancelar();
    case "esperar":
      await a.esperar(Math.max(0, Number(valor(i.milisegundos, m, e)) || 0));
      return;
    case "rem":
      return;
    case "ejecutarManejador": {
      const id = s("manejador");
      await correrManejador(id, { ...m, cadena: [...m.cadena, id], decls: {}, locales: {}, resultado: {}, objetos: new Map() }, e, pasos).catch((x) => {
        if (x instanceof Fin) return; // «Finalizar» termina solo el llamado
        throw x;
      });
      return;
    }
    case "set":
      asignar(s("variable"), valor(i.valor, m, e), m, e);
      return;
    case "comandoPropio": {
      // Expandido en cada página como el manejador CMD_<ID> (propios.ts): mismo registro, variables propias.
      const id = `CMD_${s("comando")}`;
      if (!e.manejadores[id]) throw new ErrorManejador(`El comando propio ${s("comando")} no existe en app.json › comandos`);
      const entradas = Object.fromEntries(Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => [k, valor(v, m, e)]));
      const hijo: Marco = { ...m, cadena: [...m.cadena, id], decls: {}, locales: {}, resultado: {}, objetos: new Map() };
      try {
        await correrManejador(id, hijo, e, pasos, entradas);
      } catch (x) {
        if (!(x instanceof Fin)) throw x;
      }
      const salida = (e.manejadores[id] as { salida?: string }).salida;
      if (s("variable") && salida) asignar(s("variable"), hijo.locales[salida] ?? null, m, e);
      return;
    }

    // ---------------------------------------------------------------- objetos (OBJETOS-Y-VENTANAS.md)
    case "abrirObjeto": {
      const o = objetoDe(i);
      const entradas = Object.fromEntries(Object.entries((i.entradas as Record<string, unknown>) ?? {}).map(([k, v]) => [k, valor(v, m, e)]));
      const salidas = (i.salidas as Record<string, string> | undefined) ?? {};
      const aplicar = (sal: Record<string, unknown>) => {
        for (const [k, destino] of Object.entries(salidas)) if (k in sal) asignar(destino, sal[k], m, e);
      };
      const obj: ObjetoVivo = { ...o, modo: modoDe(s("modo")), titulo: i.titulo ? texto(i.titulo, m, e) : undefined, tamano: s("tamano") || "mediana", entradas, salidas: {}, peticion: { cadena: m.cadena, ruta }, control: null };
      if (s("manejador")) m.objetos.set(s("manejador"), obj);
      const r = await dispararVivo(obj, m, e, async (sal) => {
        aplicar(sal);
        await sub("alRecibir");
      });
      if (r === "vista") {
        // La vista no espera: sus ramas se ejecutan cuando se cierre (con las variables de ese momento).
        obj.control!.fin.then(
          async (fin) => {
            aplicar(fin.salidas);
            await sub(fin.aceptado ? "siAcepta" : "siCancela");
          },
          (x) => a.notificar(x instanceof Error ? x.message : String(x), "error"),
        );
        return;
      }
      if (r.ok) {
        aplicar(r.salidas);
        await sub("siAcepta");
        return;
      }
      if (r.error) {
        // Un proceso o búsqueda que falla: «Si cancela» si existe; si no, el error sigue su camino.
        if (!Array.isArray(i.siCancela) || !(i.siCancela as unknown[]).length) throw r.error;
        const anterior = m.error;
        m.error = { mensaje: r.error.message, codigo: r.error.codigo };
        try {
          await sub("siCancela");
        } finally {
          m.error = anterior;
        }
        return;
      }
      aplicar(r.salidas);
      await sub("siCancela");
      return;
    }
    case "crearManejadorObjeto": {
      const o = objetoDe(i);
      m.objetos.set(s("manejador"), { ...o, modo: modoDe(s("modo")), titulo: i.titulo ? texto(i.titulo, m, e) : undefined, tamano: s("tamano") || "mediana", entradas: {}, salidas: {}, peticion: { cadena: m.cadena, ruta }, control: null });
      return;
    }
    case "setVariableObjeto": {
      const obj = objetoVivo(s("manejador"), m);
      const v = valor(i.valor, m, e);
      obj.entradas[s("variable")] = v;
      obj.control?.set(s("variable"), v);
      return;
    }
    case "anadirFichaObjeto":
    case "anadirListaObjeto": {
      const obj = objetoVivo(s("manejador"), m);
      if (obj.tipo !== "pagina") throw new ErrorManejador("A un proceso o una búsqueda no se le pueden añadir fichas: pásale sus claves como entradas");
      obj.entradas[i.cmd === "anadirFichaObjeto" ? "$ficha" : "$lista"] = valor(i.valor, m, e);
      return;
    }
    case "dispararObjeto": {
      const obj = objetoVivo(s("manejador"), m);
      const r = await dispararVivo(obj, m, e, async (sal) => {
        obj.salidas = { ...obj.salidas, ...sal };
      });
      let ok = false;
      if (r === "vista") ok = true;
      else {
        obj.salidas = { ...obj.salidas, ...r.salidas };
        if (r.error && !s("ok")) throw r.error;
        ok = r.ok;
      }
      if (s("ok")) asignar(s("ok"), ok ? 1 : 0, m, e);
      if (ok) await sub("siOk");
      return;
    }
    case "getVariableObjeto": {
      const obj = objetoVivo(s("manejador"), m);
      asignar(s("destino"), obj.salidas[s("variable")] ?? null, m, e);
      return;
    }
    case "cerrarObjeto":
      objetoVivo(s("manejador"), m).control?.cerrar();
      return;
    case "aceptarVentana":
    case "cancelarVentana":
    case "emitir": {
      if (!a.ventana) throw new ErrorManejador("Esta página no está abierta como objeto: no hay nadie que reciba el resultado");
      if (i.cmd === "cancelarVentana") a.ventana.cancelar();
      else {
        const salidas = Object.fromEntries(Object.entries(e.declaracionesPagina ?? {}).filter(([, d]) => (d as { salida?: boolean }).salida).map(([k]) => [k, e.variablesPagina[k] ?? null]));
        if (i.cmd === "emitir") a.ventana.emitir(salidas);
        else a.ventana.aceptar(salidas);
      }
      if (i.cmd !== "emitir") throw new Fin(); // la página se cierra: el manejador termina
      return;
    }
    case "anadirALista": {
      const actual = leerVariable(s("variable"), m, e);
      const l = Array.isArray(actual) ? [...actual] : [];
      const x = valor(i.valor, m, e);
      if (i.posicion === undefined || i.posicion === "") l.push(x);
      else l.splice(Math.max(0, Math.trunc(Number(valor(i.posicion, m, e)) || 0)), 0, x);
      asignar(s("variable"), l, m, e);
      return;
    }
    case "quitarDeLista": {
      const actual = leerVariable(s("variable"), m, e);
      const l = Array.isArray(actual) ? [...actual] : [];
      const n = Math.trunc(Number(valor(i.posicion, m, e)) || 0);
      l.splice(n < 0 ? l.length + n : n, 1);
      asignar(s("variable"), l, m, e);
      return;
    }
    case "ponerPropiedad":
      asignar(s("variable"), fnColeccion("jsonSet", [(leerVariable(s("variable"), m, e) ?? null) as ValorFormula, valor(i.ruta, m, e), valor(i.valor, m, e)]), m, e);
      return;
    case "ordenarLista":
      asignar(
        s("variable"),
        fnColeccion("listSort", [(leerVariable(s("variable"), m, e) ?? []) as ValorFormula, i.ruta ? valor(i.ruta, m, e) : null, i.descendente === true]),
        m,
        e,
      );
      return;
    case "filtrarLista": {
      const actual = leerVariable(s("variable"), m, e);
      const l = Array.isArray(actual) ? actual : [];
      const quedan = l.filter((x) => {
        if (++pasos.n > pasos.max) throw new ErrorManejador("El manejador ha dado demasiados pasos (¿un bucle sin fin?)");
        asignar(s("elemento"), x, m, e);
        return verdadero(i.condicion, m, e);
      });
      asignar(s("variable"), quedan, m, e);
      return;
    }
    case "setSesion":
      await a.setSesion({ cadena: m.cadena, ruta }, primitivo(valor(i.valor, m, e)));
      e.valores.sesion = { ...(e.valores.sesion ?? {}), [s("variable")]: valor(i.valor, m, e) };
      return;
    case "enviarCorreo":
    case "ejecutarProceso": {
      let args: Record<string, Primitivo>;
      if (i.cmd === "enviarCorreo") {
        const datos = Object.fromEntries(Object.entries((i.datos as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))]));
        args = { PARA: texto(i.para, m, e), CC: i.cc ? texto(i.cc, m, e) : "", CCO: i.cco ? texto(i.cco, m, e) : "", CLAVE: i.clave ? texto(i.clave, m, e) : "", DATOS: JSON.stringify(datos) };
      } else args = Object.fromEntries(Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))]));
      let r: { valor: unknown; variables: Record<string, unknown> };
      try {
        if (i.cmd === "enviarCorreo" && !a.enviarCorreo) throw new ErrorManejador("Aquí no se pueden enviar correos");
        r = i.cmd === "enviarCorreo" ? await a.enviarCorreo!({ cadena: m.cadena, ruta }, args) : await a.ejecutarProceso({ cadena: m.cadena, ruta }, args);
      } catch (x) {
        const err = x instanceof ErrorManejador ? x : new ErrorManejador(x instanceof Error ? x.message : String(x));
        const siError = Array.isArray(i.siError) ? (i.siError as Instruccion[]) : [];
        if (!siError.some((y) => !y.desactivada)) throw err;
        const anterior = m.error;
        m.error = { mensaje: err.message, codigo: err.codigo };
        try {
          await sub("siError");
        } finally {
          m.error = anterior;
        }
        return; // como en Velneo: sigue con la línea siguiente
      }
      if (s("resultado")) m.resultado[s("resultado")] = r;
      await sub("siOk");
      return;
    }
    case "mostrar":
    case "ocultar":
    case "habilitar":
    case "deshabilitar":
    case "foco":
      a.control(i.cmd, s("control"));
      return;
    case "soloLectura":
      a.soloLectura(s("control"), i.valor === undefined ? true : verdadero(i.valor, m, e));
      return;
    case "emitirSenal":
      // `control` lo pone la expansión de formularios (el componente que lo usa); sin él, no se está usando.
      if (!s("control")) throw new ErrorManejador(`El formulario no está dentro de ninguna página: la señal ${s("senal")} no llega a nadie`);
      if (!a.emitirSenal) throw new ErrorManejador("Aquí no se pueden emitir señales");
      await a.emitirSenal(s("control"), s("senal"));
      return;
    case "abrirPestana":
      if (!a.abrirPestana) throw new ErrorManejador("Aquí no hay pestañas que abrir");
      a.abrirPestana(s("control"), s("pestana"));
      return;
    case "refrescar":
      await a.refrescar(Array.isArray(i.fuentes) ? (i.fuentes as string[]) : []);
      return;
    case "mensaje":
      await a.mensaje(texto(i.texto, m, e), (s("tipo") || "info") as TipoAviso, i.titulo ? texto(i.titulo, m, e) : undefined);
      return;
    case "notificar":
      a.notificar(texto(i.texto, m, e), (s("tipo") || "exito") as TipoAviso);
      return;
    case "pregunta": {
      const si = await a.preguntar(texto(i.texto, m, e), s("textoSi") || "Sí", s("textoNo") || "No");
      await sub(si ? "si" : "no");
      return;
    }
    case "cargando":
      await a.cargando(i.texto === undefined ? "Procesando…" : texto(i.texto, m, e), () => sub("cuerpo"));
      return;
    case "navegar":
      a.navegar(
        s("pagina"),
        Object.fromEntries(Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => [k, texto(v, m, e)])),
        i.reemplazar === true,
      );
      return;
    case "volver":
      a.volver();
      return;
    case "abrirUrl":
      a.abrirUrl(texto(i.url, m, e), i.nuevaPestana !== false);
      return;
    case "informeApp": {
      // Un parámetro que da una lista (la selección de una rejilla, p. ej.) es un LOTE: un documento por valor.
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries((i.parametros as Record<string, unknown>) ?? {})) {
        const x = valor(v, m, e);
        if (Array.isArray(x)) for (const y of x) q.append(k, aTexto(y));
        else q.append(k, aTexto(x));
      }
      const destino = s("destino") || "ver";
      if (destino === "imprimir") q.set("_imprimir", "1");
      const formato = { pdf: "pdf", excel: "xlsx", csv: "csv" }[destino as "pdf"];
      if (formato) {
        q.set("formato", formato);
        q.set("descargar", "1");
      }
      const qs = q.toString();
      a.abrirUrl(`${formato ? "/api/vf-informe/" : "/vf-informe/"}${encodeURIComponent(s("informe"))}${qs ? `?${qs}` : ""}`, true);
      return;
    }
    case "copiar":
      await a.copiar(texto(i.texto, m, e));
      return;
    case "cerrarSesion":
      await a.cerrarSesion();
      throw new Fin();
    case "debugMensaje":
      a.traza?.({ tipo: "debug", manejador: m.cadena.at(-1)!, ruta, texto: texto(i.texto, m, e), nivel: "info" });
      return;
    case "debugComprobar":
      if (!verdadero(i.condicion, m, e)) {
        a.traza?.({ tipo: "debug", manejador: m.cadena.at(-1)!, ruta, texto: i.mensaje ? texto(i.mensaje, m, e) : `No se cumple: ${String(i.condicion)}`, nivel: "aviso" });
      }
      return;
    // ---------------------------------------------------------------- rejillas (tanda 2, segunda parte)
    case "leerFilaRejilla": {
      const f = rejillaDe(a, s("control")).fila();
      if (!f) {
        await sub("siNo");
        return;
      }
      asignar(s("variable"), f.registro, m, e);
      if (s("posicion")) asignar(s("posicion"), f.posicion, m, e);
      await sub("siOk");
      return;
    }
    case "seleccionarFila": {
      const n = Math.trunc(Number(valor(i.posicion, m, e)));
      const hay = Number.isFinite(n) && rejillaDe(a, s("control")).irA(n);
      // Sin «Si no hay fila», no haberla es un error (como antes).
      if (!hay && !(Array.isArray(i.siNo) && (i.siNo as Instruccion[]).some((y) => !y.desactivada)))
        throw new ErrorManejador(`La rejilla ${s("control")} no tiene fila en la posición ${String(n)}`, "posicion");
      await sub(hay ? "siOk" : "siNo");
      return;
    }
    case "seleccionRejilla": {
      const r = rejillaDe(a, s("control"));
      const op = s("operacion") || "leer";
      const claves = () => listaDe(valor(i.claves, m, e)).filter((x): x is string | number => typeof x === "string" || typeof x === "number");
      if (op === "leer") asignar(s("variable"), r.seleccion(), m, e);
      else if (op === "limpiar") r.ponerSeleccion([]);
      else if (op === "pagina") r.seleccionarPagina();
      else if (op === "poner") r.ponerSeleccion(claves());
      else {
        const actual = new Map(r.seleccion().map((c) => [String(c), c]));
        for (const c of claves()) op === "anadir" ? actual.set(String(c), c) : actual.delete(String(c));
        r.ponerSeleccion([...actual.values()]);
      }
      return;
    }
    case "modificarFilasRejilla":
    case "eliminarFilasRejilla": {
      if (!a.filasRejilla) throw new ErrorManejador("Aquí no se puede hablar con Velneo");
      const r = rejillaDe(a, s("control"));
      let claves: (string | number)[];
      if (i.filas === "seleccionadas") claves = r.seleccion();
      else {
        const f = r.fila();
        claves = f && f.clave !== null ? [f.clave] : [];
      }
      // Sin filas: es un fallo del comando, así que va por su «Si falla» (si lo tiene).
      if (!claves.length) return conSiError(new ErrorManejador(i.filas === "seleccionadas" ? "No hay filas seleccionadas" : "No hay fila en curso", "sinFilas"), i, m, e, sub);
      const valores = i.cmd === "modificarFilasRejilla" ? Object.fromEntries(Object.entries((i.valores as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))])) : undefined;
      try {
        await a.filasRejilla({ cadena: m.cadena, ruta }, { fuente: r.fuente, claves, ...(valores ? { valores } : {}) });
      } catch (x) {
        // Lo que se llegó a grabar se ve: se refresca también si falla.
        await a.refrescar([r.fuente]);
        return conSiError(x, i, m, e, sub);
      }
      if (i.cmd === "eliminarFilasRejilla") {
        const fuera = new Set(claves.map(String));
        r.ponerSeleccion(r.seleccion().filter((c) => !fuera.has(String(c))));
      }
      await a.refrescar([r.fuente]);
      await sub("siOk");
      return;
    }
    case "procesarRejilla": {
      const procesar = a.procesarRejilla;
      if (!procesar) throw new ErrorManejador("Aquí no se puede hablar con Velneo");
      const r = rejillaDe(a, s("control"));
      const modo = s("fichas") || "seleccionadas";
      const q = { cadena: m.cadena, ruta };
      let claves: (string | number)[] | null = null;
      if (modo === "seleccionadas") claves = r.seleccion();
      else if (modo === "enCurso") {
        const f = r.fila();
        claves = f && f.clave !== null ? [f.clave] : [];
      }
      if (claves && !claves.length) return conSiError(new ErrorManejador(modo === "seleccionadas" ? "No hay filas seleccionadas" : "No hay fila en curso", "sinFilas"), i, m, e, sub);
      if (claves && claves.length > LIMITE_PROCESAR) return conSiError(new ErrorManejador(`Hay ${claves.length} fichas seleccionadas; «Procesar» llega a ${LIMITE_PROCESAR}`, "demasiadas"), i, m, e, sub);
      const lista = claves;
      // 1. Leer las fichas (enteras: los campos que usa la subrama), de 500 en 500.
      const fichas: { clave: string | number; registro: Record<string, unknown> }[] = [];
      try {
        await a.cargando("Leyendo las fichas…", async () => {
          if (lista) {
            for (let k = 0; k < lista.length; k += LOTE_PROCESAR) {
              const res = await procesar(q, { fase: "leer", fuente: r.fuente, claves: lista.slice(k, k + LOTE_PROCESAR) });
              fichas.push(...(res.fichas ?? []));
            }
            return;
          }
          for (let offset = 0; offset < LIMITE_PROCESAR; offset += LOTE_PROCESAR) {
            const res = await procesar(q, { fase: "leer", fuente: r.fuente, offset });
            if (offset === 0 && typeof res.total === "number" && res.total > LIMITE_PROCESAR)
              throw new ErrorManejador(`La rejilla tiene ${res.total} fichas; «Procesar» llega a ${LIMITE_PROCESAR}. Filtra más o usa un proceso de Velneo`, "demasiadas");
            fichas.push(...(res.fichas ?? []));
            if (!res.hayMas) break;
            if (offset + LOTE_PROCESAR >= LIMITE_PROCESAR) throw new ErrorManejador(`La rejilla tiene más de ${LIMITE_PROCESAR} fichas: filtra más o usa un proceso de Velneo`, "demasiadas");
          }
        });
      } catch (x) {
        if (x instanceof Cancelar || x instanceof Fin) throw x;
        return conSiError(x, i, m, e, sub);
      }
      // 2. Recorrerlas: #CAMPO = cada ficha. Cancelar o un error aquí: no se graba nada.
      const anterior = { registro: m.registro, procesar: m.procesar };
      const ctx: NonNullable<Marco["procesar"]> = { actual: null, cambios: new Map(), eliminar: new Map() };
      m.procesar = ctx;
      try {
        for (const f of fichas) {
          m.registro = { ...f.registro };
          ctx.actual = { clave: f.clave, registro: m.registro };
          if (!(await bucle(() => sub("cuerpo", true)))) break;
        }
      } finally {
        m.registro = anterior.registro;
        m.procesar = anterior.procesar;
      }
      // 3. Grabar todo al terminar, de 500 en 500 (lo que se borra no se modifica).
      for (const k of ctx.eliminar.keys()) ctx.cambios.delete(k);
      if (ctx.cambios.size || ctx.eliminar.size) {
        const cambios = [...ctx.cambios.values()];
        const borrar = [...ctx.eliminar.values()];
        try {
          const total = cambios.length + borrar.length;
          await a.cargando(total === 1 ? "Grabando…" : `Grabando ${total} fichas…`, async () => {
            for (let k = 0; k < cambios.length; k += LOTE_PROCESAR) await procesar(q, { fase: "grabar", fuente: r.fuente, cambios: cambios.slice(k, k + LOTE_PROCESAR) });
            for (let k = 0; k < borrar.length; k += LOTE_PROCESAR) await procesar(q, { fase: "grabar", fuente: r.fuente, cambios: [], eliminar: borrar.slice(k, k + LOTE_PROCESAR) });
          });
        } catch (x) {
          // Lo que se llegó a grabar se ve: se refresca también si falla.
          await a.refrescar([r.fuente]);
          return conSiError(x, i, m, e, sub);
        }
        await a.refrescar([r.fuente]);
      }
      await sub("siOk");
      return;
    }
    case "eliminarFicha": {
      const p = m.procesar;
      if (!p?.actual) throw new ErrorManejador("«Eliminar ficha» solo vale dentro de «Interfaz: Procesar»");
      p.eliminar.set(String(p.actual.clave), p.actual.clave);
      return;
    }
    case "abrirFichaRejilla": {
      const rj = rejillaDe(a, s("control"));
      const alta = s("operacion") === "alta";
      const f = alta ? null : rj.fila();
      if (!alta && (!f || f.clave === null)) throw new ErrorManejador("No hay fila en curso que modificar", "sinFilas");
      const entradas: Record<string, unknown> = alta ? {} : { [s("parametro") || "clave"]: f!.clave };
      const obj: ObjetoVivo = { tipo: "pagina", id: s("pagina"), modo: s("modo") === "panel" ? "panel" : "ventana", titulo: undefined, tamano: "grande", entradas, salidas: {}, peticion: { cadena: m.cadena, ruta }, control: null };
      const r = await dispararVivo(obj, m, e, async () => {});
      if (r === "vista") return;
      if (!r.ok) {
        if (r.error) throw r.error;
        await sub("siCancela");
        return;
      }
      await a.refrescar([rj.fuente]);
      // En «Si guarda», #CAMPO es el registro guardado (lo que devuelve la ficha al aceptarse).
      const anterior = m.registro;
      m.registro = { ...(m.registro ?? {}), ...r.salidas };
      try {
        await sub("siAcepta");
      } finally {
        m.registro = anterior;
      }
      return;
    }
    case "dispararSenal": {
      if (!a.dispararSenal) throw new ErrorManejador("Aquí no se pueden disparar señales");
      const r = await a.dispararSenal(s("control"), s("senal") || "alPulsar");
      if (r?.error) throw new ErrorManejador(r.error.mensaje, r.error.codigo);
      if (r?.cancelado) throw new Cancelar();
      return;
    }
    case "cambiarTexto":
      a.aspectoControl?.(s("control"), { texto: i.texto === undefined || i.texto === "" ? null : texto(i.texto, m, e) || null });
      return;
    case "destacarControl":
      a.aspectoControl?.(s("control"), { estilo: !s("estilo") || s("estilo") === "normal" ? null : s("estilo") });
      return;
    case "estadoControl":
      asignar(s("variable"), a.estadoControl?.(s("control")) ?? {}, m, e);
      return;
    case "pegar":
      if (!a.pegar) throw new ErrorManejador("Este navegador no deja leer el portapapeles");
      asignar(s("variable"), await a.pegar(), m, e);
      await sub("siOk");
      return;
    case "estadoConexion":
      asignar(s("variable"), a.conectado ? (a.conectado() ? 1 : 0) : 1, m, e);
      return;
    case "cambiarEmpresa":
    case "cambiarRol": {
      const f = i.cmd === "cambiarEmpresa" ? a.cambiarEmpresa : a.cambiarRol;
      if (!f) throw new ErrorManejador("Aquí no hay sesión que cambiar");
      const v = texto(i.cmd === "cambiarEmpresa" ? i.empresa : i.rol, m, e);
      if (!v) throw new ErrorManejador(i.cmd === "cambiarEmpresa" ? "Falta la empresa" : "Falta el rol", "valor");
      await f(v);
      throw new Fin(); // la página cambia: el manejador termina
    }
    case "modificarCampo": {
      const p = m.procesar;
      // Se calculan todos con la ficha de antes y luego se ponen (como una asignación múltiple).
      const nuevos = Object.entries((i.valores as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))] as const);
      if (!p?.actual) {
        // Fuera de un Procesar: en la ficha abierta (se ve al momento; se graba con Guardar).
        if (!a.ponerEnFicha) throw new ErrorManejador("«Modificar campo» va dentro de «Interfaz: Procesar» o en un evento de una ficha");
        await a.ponerEnFicha(Object.fromEntries(nuevos));
        if (m.registro) for (const [k, v] of nuevos) m.registro[k] = v;
        return;
      }
      const c = p.cambios.get(String(p.actual.clave)) ?? { clave: p.actual.clave, valores: {} };
      for (const [k, v] of nuevos) {
        p.actual.registro[k] = v;
        c.valores[k] = v;
      }
      p.cambios.set(String(p.actual.clave), c);
      return;
    }
    case "ponerEnLista": {
      const l = [...listaDe(leerVariable(s("variable"), m, e))];
      const n0 = Math.trunc(Number(valor(i.posicion, m, e)));
      const n = n0 < 0 ? l.length + n0 : n0;
      if (!Number.isFinite(n) || n < 0 || n >= l.length) throw new ErrorManejador(`La lista ${s("variable")} no tiene la posición ${String(n0)}`, "posicion");
      l[n] = valor(i.valor, m, e);
      asignar(s("variable"), l, m, e);
      return;
    }
    case "listaDesdeTexto": {
      const sep = typeof i.separador === "string" && i.separador !== "" ? i.separador : ",";
      const trozos = texto(i.texto, m, e)
        .split(sep)
        .map((x) => x.trim());
      asignar(s("variable"), i.sinVacios === false ? trozos : trozos.filter((x) => x !== ""), m, e);
      return;
    }
    case "listaATexto": {
      const sep = typeof i.separador === "string" ? i.separador : ", ";
      const campo = s("campo");
      asignar(
        s("variable"),
        listaDe(valor(i.lista, m, e))
          .map((x) => propiedad(x, campo))
          .map((x) => (x === null || x === undefined ? "" : typeof x === "object" ? JSON.stringify(x) : String(x)))
          .join(sep),
        m,
        e,
      );
      return;
    }
    // ---------------------------------------------------------------- lectores y ficheros (tanda 2, tercera parte)
    case "escanear": {
      if (!a.escanear) throw new ErrorManejador("Aquí no hay escáner");
      const modo = (["uno", "varios", "rafaga"].includes(s("modo")) ? s("modo") : "uno") as EspecEscaner["modo"];
      let r: { texto: string; formato: string }[] | null;
      try {
        r = await a.escanear({
          origen: (["camara", "teclado"].includes(s("origen")) ? s("origen") : "cualquiera") as EspecEscaner["origen"],
          modo,
          formatos: ((i.formatos as { formato?: string }[] | undefined) ?? []).map((f) => f.formato ?? "").filter(Boolean),
          ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}),
          sinRepetidos: i.sinRepetidos !== false,
          ...(s("separadorGs") ? { separadorGs: s("separadorGs") } : {}),
        });
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      if (!r || !r.length) {
        await sub("siCancela");
        return;
      }
      // El separador propio de la pistola vuelve a ser GS (para «Interpretar GS1»).
      const sep = s("separadorGs");
      const textos = r.map((x) => (sep ? x.texto.split(sep).join(GS) : x.texto));
      asignar(s("variable"), modo === "uno" ? textos[0]! : textos, m, e);
      if (s("tipo")) asignar(s("tipo"), r[0]!.formato, m, e);
      await sub("siOk");
      return;
    }
    case "inventarioRfid": {
      if (!a.inventarioRfid) throw new ErrorManejador("Aquí no se puede leer RFID");
      const r = await a.inventarioRfid({
        con: s("con") === "serie" ? "serie" : "teclado",
        baudios: Math.max(1200, Math.min(921600, Math.trunc(Number(i.baudios ?? 115200)) || 115200)),
        segundos: Math.max(0, Math.min(600, Math.trunc(Number(i.segundos ?? 0)) || 0)),
        patron: s("patron") || "epc96",
        ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}),
      });
      if (!r) {
        await sub("siCancela");
        return;
      }
      asignar(s("variable"), r, m, e);
      await sub("siOk");
      return;
    }
    case "interpretarGs1": {
      const r = interpretarGs1(texto(i.texto, m, e), s("separador") ? { separador: s("separador") } : {});
      if (!r) {
        await sub("siNo");
        return;
      }
      asignar(s("variable"), r, m, e);
      await sub("siOk");
      return;
    }
    case "decodificarEpc": {
      const r = decodificarEpc(texto(i.epc, m, e));
      if (!r) {
        await sub("siNo");
        return;
      }
      asignar(s("variable"), r, m, e);
      await sub("siOk");
      return;
    }
    case "generarCodigo": {
      if (!a.generarCodigo) throw new ErrorManejador("Aquí no se pueden generar códigos");
      const t = texto(i.texto, m, e);
      if (!t) return conSiError(new ErrorManejador("El contenido del código está vacío", "valor"), i, m, e, sub);
      try {
        asignar(
          s("variable"),
          await a.generarCodigo(t, {
            formato: s("formato") || "qr",
            salida: s("salida") === "svg" ? "svg" : "png",
            escala: Math.max(1, Math.min(20, Math.trunc(Number(i.escala ?? 4)) || 4)),
            textoLegible: i.textoLegible === true,
          }),
          m,
          e,
        );
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      await sub("siOk");
      return;
    }
    case "elegirFicheros": {
      if (!a.elegirFicheros) throw new ErrorManejador("Aquí no se pueden elegir ficheros");
      const r = await a.elegirFicheros({
        tipos: s("tipos"),
        varios: i.varios === true,
        maxMb: Math.max(0.1, Math.min(10, Number(i.maxMb ?? 10) || 10)),
        reducir: Math.max(0, Math.trunc(Number(i.reducir ?? 0)) || 0),
        ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}),
      });
      if (!r || !r.length) {
        await sub("siCancela");
        return;
      }
      asignar(s("variable"), i.varios === true ? r : r[0]!, m, e);
      await sub("siOk");
      return;
    }
    case "hacerFoto": {
      if (!a.hacerFoto) throw new ErrorManejador("Aquí no se pueden hacer fotos");
      const r = await a.hacerFoto({
        maxLado: Math.max(320, Math.min(4000, Math.trunc(Number(i.maxLado ?? 1600)) || 1600)),
        calidad: Math.max(0.3, Math.min(1, Number(i.calidad ?? 0.8) || 0.8)),
        ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}),
      });
      if (!r) {
        await sub("siCancela");
        return;
      }
      asignar(s("variable"), r, m, e);
      await sub("siOk");
      return;
    }
    case "guardarFichero": {
      if (!a.guardarFichero) throw new ErrorManejador("Aquí no se puede hablar con Velneo");
      const f = comoFichero(valor(i.fichero, m, e));
      const clave = primitivo(valor(i.clave, m, e));
      try {
        if (!f) throw new ErrorManejador("Eso no es un fichero (usa la variable de «Ventana de selección de fichero», «Hacer foto» o «Generar código»)", "valor");
        if (clave === null || clave === "") throw new ErrorManejador("La clave del registro está vacía", "valor");
        await a.guardarFichero({ cadena: m.cadena, ruta }, { clave, fichero: f });
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      await sub("siOk");
      return;
    }
    case "descargarFichero": {
      const f = comoFichero(valor(i.fichero, m, e));
      if (!f) throw new ErrorManejador("Eso no es un fichero", "valor");
      if (!a.descargarDatos) throw new ErrorManejador("Aquí no se pueden descargar ficheros");
      a.descargarDatos((i.nombre ? texto(i.nombre, m, e) : "") || f.nombre || "fichero", f.datos);
      return;
    }
    // ---------------------------------------------------------------- informe, localizador, NFC y OCR (cuarta parte)
    case "imprimirInforme": {
      if (!a.informe) throw new ErrorManejador("Aquí no se pueden imprimir informes");
      const args = Object.fromEntries(Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))]));
      const accion = s("accion") || "vista";
      try {
        const f = await a.informe({ cadena: m.cadena, ruta }, args);
        const nombre = (i.nombre ? texto(i.nombre, m, e) : "") || f.nombre.replace(/\.pdf$/i, "");
        const fichero = { ...f, nombre: `${nombre.replace(/[\\/:*?"<>|]+/g, "-")}.pdf` };
        if (s("variable")) asignar(s("variable"), fichero, m, e);
        if (accion === "vista") {
          if (!a.verPdf) throw new ErrorManejador("Aquí no hay vista previa");
          await a.verPdf(fichero);
        } else if (accion === "imprimir") {
          if (!a.imprimirPdf) throw new ErrorManejador("Aquí no se puede imprimir");
          await a.imprimirPdf(fichero);
        } else if (accion === "descargar") {
          if (!a.descargarDatos) throw new ErrorManejador("Aquí no se pueden descargar ficheros");
          a.descargarDatos(fichero.nombre, fichero.datos);
        }
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      await sub("siOk");
      return;
    }
    case "localizar": {
      if (!a.localizar) throw new ErrorManejador("Aquí no hay localizador");
      const columnas = Array.isArray(i.columnas) && i.columnas.length ? (i.columnas as string[]) : [s("campoBusqueda")].filter(Boolean);
      const r = await a.localizar(
        { cadena: m.cadena, ruta },
        { ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}), inicial: i.inicial ? texto(i.inicial, m, e) : "", columnas },
      );
      if (!r) {
        await sub("siCancela");
        return;
      }
      asignar(s("variable"), r, m, e);
      await sub("siOk");
      return;
    }
    case "leerNfc": {
      if (!a.leerNfc) return conSiError(new ErrorManejador("Este navegador no lee NFC (hace falta Chrome en Android)", "nfc"), i, m, e, sub);
      let r: Record<string, unknown> | null;
      try {
        r = await a.leerNfc(i.titulo ? { titulo: texto(i.titulo, m, e) } : {});
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      if (!r) {
        await sub("siCancela");
        return;
      }
      asignar(s("variable"), r, m, e);
      await sub("siOk");
      return;
    }
    case "escribirNfc": {
      if (!a.escribirNfc) return conSiError(new ErrorManejador("Este navegador no escribe NFC (hace falta Chrome en Android)", "nfc"), i, m, e, sub);
      const v = valor(i.contenido, m, e);
      const contenido = typeof v === "string" ? v : JSON.stringify(v);
      let ok: boolean;
      try {
        ok = await a.escribirNfc({ ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}), contenido, tipo: s("tipo") || "texto" });
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      await sub(ok ? "siOk" : "siCancela");
      return;
    }
    case "leerTexto": {
      if (!a.leerTexto) throw new ErrorManejador("Aquí no se puede leer texto");
      let t: string | null;
      try {
        t = await a.leerTexto({ ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}), idioma: (["spa", "eng", "spa+eng"].includes(s("idioma")) ? s("idioma") : "spa") });
      } catch (x) {
        return conSiError(x, i, m, e, sub);
      }
      if (t === null) {
        await sub("siCancela");
        return;
      }
      const parte = extraerPatron(t, s("patron"));
      if (s("textoCompleto")) asignar(s("textoCompleto"), t, m, e);
      if (parte === null) {
        await sub("siNo");
        return;
      }
      asignar(s("variable"), parte, m, e);
      await sub("siOk");
      return;
    }
    // ---------------------------------------------------------------- tanda 2 (CATALOGO-COMANDOS.md §6)
    case "cortarLista": {
      const l = listaDe(leerVariable(s("variable"), m, e));
      const desde = i.desde === undefined || i.desde === "" ? 0 : Math.trunc(Number(valor(i.desde, m, e)) || 0);
      const cuantos = i.cuantos === undefined || i.cuantos === "" ? undefined : Math.max(0, Math.trunc(Number(valor(i.cuantos, m, e)) || 0));
      const ini = desde < 0 ? Math.max(0, l.length + desde) : desde;
      asignar(s("variable"), cuantos === undefined ? l.slice(ini) : l.slice(ini, ini + cuantos), m, e);
      return;
    }
    case "invertirLista":
      asignar(s("variable"), [...listaDe(leerVariable(s("variable"), m, e))].reverse(), m, e);
      return;
    case "partirLista": {
      const l = listaDe(leerVariable(s("variable"), m, e));
      const n = Math.trunc(Number(valor(i.tamano, m, e)) || 0);
      if (n < 1) throw new ErrorManejador("«Multipartir lista»: el tamaño de cada trozo tiene que ser 1 o más");
      const trozos: unknown[][] = [];
      for (let k = 0; k < l.length; k += n) trozos.push(l.slice(k, k + n));
      asignar(s("destino"), trozos, m, e);
      return;
    }
    case "calcularLista":
      asignar(s("destino"), calcularSobreLista(listaDe(leerVariable(s("variable"), m, e)), s("operacion") || "suma", s("campo")), m, e);
      return;
    case "crearFichaMemoria": {
      const base = i.copiaDe ? valor(i.copiaDe, m, e) : null;
      const ficha: Record<string, unknown> = base && typeof base === "object" && !Array.isArray(base) ? structuredClone(base as Record<string, unknown>) : {};
      // Una copia no es el mismo registro: sin su posición en la tabla.
      delete ficha._dir;
      for (const [k, v] of Object.entries((i.valores as Record<string, unknown>) ?? {})) ficha[k] = valor(v, m, e);
      asignar(s("variable"), ficha, m, e);
      return;
    }
    case "generarJson":
      asignar(s("variable"), JSON.stringify(valor(i.valor, m, e), null, i.legible === true ? 2 : undefined), m, e);
      return;
    case "leerJson": {
      const t = texto(i.texto, m, e);
      try {
        asignar(s("variable"), JSON.parse(t), m, e);
      } catch {
        throw new ErrorManejador(`El texto no es JSON válido: ${t.length > 60 ? `${t.slice(0, 60)}…` : t}`, "json");
      }
      return;
    }
    case "enParalelo": {
      // Cada línea de la subrama, a la vez. «Else» o «Si falla» sueltos no tienen sentido aquí (el validador avisa).
      const cuerpo = Array.isArray(i.cuerpo) ? (i.cuerpo as Instruccion[]) : [];
      // Cada línea, sola (las demás como desactivadas, para conservar su número y su ruta).
      const solas = cuerpo.flatMap((x, k) => (x.desactivada ? [] : [cuerpo.map((y, j) => (j === k ? y : { ...y, desactivada: true }))]));
      const r = await Promise.allSettled(solas.map((l) => lista(l, [...ruta, "cuerpo"], m, e, pasos, enBucle)));
      const fallo = r.find((x) => x.status === "rejected") as PromiseRejectedResult | undefined;
      if (fallo) throw fallo.reason;
      return;
    }
    case "repetirSiFalla": {
      const veces = Math.max(1, Math.min(10, Math.trunc(Number(i.veces ?? 3)) || 3));
      const espera = Math.max(0, Math.min(60_000, Math.trunc(Number(i.espera ?? 1000)) || 0));
      for (let n = 1; ; n++) {
        try {
          await sub("cuerpo");
          return;
        } catch (x) {
          if (x instanceof Fin || x instanceof Cancelar || x instanceof Romper || x instanceof Continuar || n >= veces) throw x;
          a.traza?.({ tipo: "debug", manejador: m.cadena.at(-1)!, ruta, texto: `Intento ${n} fallido: ${x instanceof Error ? x.message : String(x)}`, nivel: "aviso" });
          if (espera) await a.esperar(espera);
        }
      }
    }
    case "conTiempoLimite": {
      const ms = Math.max(100, Math.min(600_000, Math.trunc(Number(i.milisegundos ?? 10_000)) || 10_000));
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const limite = new Promise<never>((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new ErrorManejador(`Se ha pasado el tiempo (${ms} ms)`, "tiempo")), ms);
      });
      try {
        await Promise.race([sub("cuerpo"), limite]);
      } finally {
        clearTimeout(reloj);
      }
      return;
    }
    case "pedirDatos": {
      if (!a.pedirDatos) throw new ErrorManejador("Aquí no se pueden pedir datos");
      const campos = ((i.campos as Record<string, unknown>[] | undefined) ?? []).filter((c) => typeof c.variable === "string" && c.variable);
      const r = await a.pedirDatos({
        ...(i.titulo ? { titulo: texto(i.titulo, m, e) } : {}),
        ...(i.texto ? { texto: texto(i.texto, m, e) } : {}),
        textoAceptar: s("textoAceptar") || "Aceptar",
        campos: campos.map((c) => ({
          variable: String(c.variable),
          etiqueta: String(c.etiqueta ?? c.variable),
          tipo: String(c.tipo ?? "texto"),
          opciones: String(c.opciones ?? "")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          obligatorio: c.obligatorio === true,
          // Empieza con lo que ya tenga la variable.
          valor: leerVariable(String(c.variable), m, e) ?? null,
        })),
      });
      if (r) for (const c of campos) asignar(String(c.variable), r[String(c.variable)] ?? null, m, e);
      await sub(r ? "siAcepta" : "siCancela");
      return;
    }
    case "confirmarEscribiendo": {
      if (!a.confirmarEscribiendo) throw new ErrorManejador("Aquí no se puede pedir confirmación");
      const ok = await a.confirmarEscribiendo(texto(i.texto, m, e), texto(i.palabra, m, e));
      await sub(ok ? "siAcepta" : "siCancela");
      return;
    }
    case "recargarPagina":
      if (!a.recargar) throw new ErrorManejador("Aquí no se puede recargar la página");
      a.recargar();
      throw new Fin();
    case "cambiarParametros": {
      if (!a.cambiarParametros) throw new ErrorManejador("Aquí no hay dirección que cambiar");
      const ps: Record<string, string | null> = {};
      for (const p of (i.parametros as { nombre?: string; valor?: unknown }[] | undefined) ?? []) {
        if (!p.nombre) continue;
        const v = p.valor === undefined || p.valor === "" ? null : texto(p.valor, m, e);
        ps[p.nombre] = v === "" ? null : v;
      }
      a.cambiarParametros(ps, i.reemplazar !== false);
      return;
    }
    case "abrirEnPestana":
      if (!a.abrirEnPestana) throw new ErrorManejador("Aquí no se pueden abrir pestañas");
      a.abrirEnPestana(s("pagina"), Object.fromEntries(Object.entries((i.parametros as Record<string, unknown>) ?? {}).map(([k, v]) => [k, texto(v, m, e)])));
      return;
    case "desplazarA":
      a.desplazar?.(s("control"));
      return;
    case "exportarLista": {
      if (!a.descargarTexto) throw new ErrorManejador("Aquí no se pueden descargar ficheros");
      const l = listaDe(valor(i.lista, m, e));
      const columnas = ((i.columnas as { campo?: string; titulo?: string }[] | undefined) ?? []).filter((c) => c.campo);
      const nombre = (i.fichero ? texto(i.fichero, m, e) : "") || "lista";
      a.descargarTexto(`${nombre.replace(/[\\/:*?"<>|]+/g, "-")}.csv`, aCsv(l, columnas), "text/csv;charset=utf-8");
      return;
    }
    case "imprimirPagina":
      a.imprimir?.();
      return;
    case "descargarObjeto": {
      if (!a.descargarObjeto) throw new ErrorManejador("Aquí no se pueden descargar ficheros");
      const clave = texto(i.clave, m, e);
      if (!clave) throw new ErrorManejador("La clave del registro está vacía");
      a.descargarObjeto(s("tabla"), clave, s("campo"));
      return;
    }
    case "sonido":
      a.sonido?.((["exito", "aviso", "error"].includes(s("tipo")) ? s("tipo") : "exito") as "exito" | "aviso" | "error");
      return;
    case "pantallaEncendida":
      if (!a.pantallaEncendida) throw new ErrorManejador("Este navegador no puede mantener la pantalla encendida");
      await a.pantallaEncendida(i.activar !== false);
      return;
    case "posicion": {
      if (!a.posicion) throw new ErrorManejador("Este navegador no da la posición");
      asignar(s("variable"), await a.posicion(), m, e);
      await sub("siOk");
      return;
    }
    case "infoDispositivo":
      asignar(s("variable"), a.infoDispositivo?.() ?? {}, m, e);
      return;
    case "guardarPreferencia":
      if (!a.preferencias) throw new ErrorManejador("Aquí no se pueden guardar preferencias");
      a.preferencias.guardar(s("clave"), valor(i.valor, m, e));
      return;
    case "leerPreferencia": {
      const v = a.preferencias?.leer(s("clave"));
      const hay = v !== undefined && v !== null;
      asignar(s("variable"), hay ? v : i.defecto ? valor(i.defecto, m, e) : null, m, e);
      await sub(hay ? "siOk" : "siNo");
      return;
    }
    case "registrarAuditoria":
      if (!a.auditar) throw new ErrorManejador("Aquí no hay registro de auditoría");
      await a.auditar({ cadena: m.cadena, ruta }, texto(i.texto, m, e).slice(0, 500));
      return;
    case "medirTiempo": {
      const t0 = Date.now();
      try {
        await sub("cuerpo");
      } finally {
        a.traza?.({ tipo: "debug", manejador: m.cadena.at(-1)!, ruta, texto: `${s("etiqueta") || "Tiempo"}: ${Date.now() - t0} ms`, nivel: "info" });
      }
      return;
    }
    default:
      if (esComandoDatos(i.cmd)) return comandoDatos(i, ruta, m, e, sub);
      if (esComandoDisco(i.cmd)) return comandoDisco(i.cmd, i, ruta, m, e, sub);
      throw new ErrorManejador(`El comando ${i.cmd} aún no se puede ejecutar aquí`);
  }
}

// ---------------------------------------------------------------- tanda 2: ayudas

/** Un fichero de una variable, o un texto «data:…;base64,…». */
export function comoFichero(v: unknown): Fichero | null {
  if (typeof v === "string") {
    const m = /^data:([^;,]+)(;[^,]*)?;base64,/.exec(v);
    return m ? { nombre: "fichero", tipo: m[1]!, tamano: Math.floor(((v.length - m[0].length) * 3) / 4), datos: v } : null;
  }
  if (!v || typeof v !== "object") return null;
  const f = v as Partial<Fichero>;
  if (typeof f.datos !== "string" || !/^data:[^,]*;base64,/.test(f.datos)) return null;
  const tipo = typeof f.tipo === "string" && f.tipo ? f.tipo : /^data:([^;,]+)/.exec(f.datos)?.[1] ?? "application/octet-stream";
  return { nombre: typeof f.nombre === "string" ? f.nombre : "fichero", tipo, tamano: typeof f.tamano === "number" ? f.tamano : Math.floor((f.datos.length * 3) / 4), datos: f.datos };
}

function rejillaDe(a: Anfitrion, control: string): ApiRejilla {
  const r = a.rejilla?.(control) ?? null;
  if (!r) throw new ErrorManejador(`La rejilla ${control} no está en pantalla`, "rejilla");
  return r;
}

/** Igualdad de «Switch», como el = de Velneo ('7' = 7; distingue mayúsculas). Con una lista, vale cualquiera de ella. */
export function coincide(v: unknown, casos: unknown): boolean {
  const lista = Array.isArray(casos) ? casos : [casos];
  return lista.some((c) => {
    if (v === c) return true;
    if (v === null || v === undefined || c === null || c === undefined) return (v ?? null) === (c ?? null);
    const nv = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    const nc = typeof c === "number" ? c : typeof c === "string" && c.trim() !== "" ? Number(c) : NaN;
    if (Number.isFinite(nv) && Number.isFinite(nc) && (typeof v === "number" || typeof c === "number")) return nv === nc;
    return typeof v !== "object" && typeof c !== "object" && String(v) === String(c);
  });
}

const listaDe = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === null || v === undefined || v === "" ? [] : [v]);

/** Propiedad de un elemento por ruta ('IMPORTE', 'cliente.saldo'). */
function propiedad(x: unknown, ruta: string): unknown {
  if (!ruta) return x;
  let a: unknown = x;
  for (const k of ruta.split(".")) {
    if (a === null || typeof a !== "object") return undefined;
    a = (a as Record<string, unknown>)[k];
  }
  return a;
}

export function calcularSobreLista(l: readonly unknown[], operacion: string, campo: string): number | null {
  const valores = l.map((x) => propiedad(x, campo)).filter((v) => v !== null && v !== undefined && v !== "");
  if (operacion === "cuenta") return valores.length;
  const nums = valores.map((v) => (typeof v === "number" ? v : Number(String(v).replace(",", ".")))).filter((n) => Number.isFinite(n));
  if (!nums.length) return operacion === "suma" ? 0 : null;
  if (operacion === "media") return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (operacion === "maximo") return Math.max(...nums);
  if (operacion === "minimo") return Math.min(...nums);
  return nums.reduce((a, b) => a + b, 0);
}

/** CSV con «;» (el que abre bien Excel en español), comillas cuando hace falta y BOM para los acentos. */
export function aCsv(l: readonly unknown[], columnas: readonly { campo?: string; titulo?: string }[]): string {
  const filas = l.map((x) => (x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : { valor: x }));
  const cols = columnas.length
    ? columnas.map((c) => ({ campo: c.campo!, titulo: c.titulo || c.campo! }))
    : [...new Set(filas.flatMap((f) => Object.keys(f)))].filter((k) => k !== "_dir").map((k) => ({ campo: k, titulo: k }));
  const celda = (v: unknown) => {
    let t = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    // Contra la inyección de fórmulas al abrirlo en Excel (=, +, -, @ al principio).
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lineas = [cols.map((c) => celda(c.titulo)).join(";"), ...filas.map((f) => cols.map((c) => celda(propiedad(f, c.campo))).join(";"))];
  return `\uFEFF${lineas.join("\r\n")}`;
}

/**
 * Un comando ha fallado: si tiene «Si falla» con algo dentro, se ejecuta (con error.mensaje y error.codigo) y
 * el manejador SIGUE con la línea siguiente, como en Velneo (para parar, «Finalizar» dentro). Un permiso negado
 * («cancelado») va a «Si cancela» si el comando la declara. Sin rama, el error sigue (Intentar o fin del manejador).
 */
async function conSiError(x: unknown, i: Instruccion, m: Marco, _e: EntornoEjecucion, sub: (clave: string, bucle?: boolean) => Promise<void>): Promise<void> {
  if (x instanceof Fin || x instanceof Cancelar || x instanceof Romper || x instanceof Continuar) throw x;
  const err = x instanceof ErrorManejador ? x : new ErrorManejador(x instanceof Error ? x.message : String(x));
  const d = buscarComando(i.cmd);
  const rama = (k: string) => (Array.isArray(i[k]) ? (i[k] as Instruccion[]) : []).some((y) => !y.desactivada);
  if (err.codigo === "cancelado" && d?.subramas?.some((y) => y.clave === "siCancela")) {
    await sub("siCancela");
    return;
  }
  if (!rama("siError") || !d?.subramas?.some((y) => y.clave === "siError")) throw err;
  const anterior = m.error;
  m.error = { mensaje: err.message, codigo: err.codigo };
  try {
    await sub("siError");
  } finally {
    m.error = anterior;
  }
}

/** Disco del servidor: la ruta se calcula aquí; carpeta, destino y permisos los decide el servidor (serie8.ts). */
async function comandoDisco(cmd: ComandoDisco, i: Instruccion, ruta: RutaInstruccion, m: Marco, e: EntornoEjecucion, sub: (clave: string, bucle?: boolean) => Promise<void>): Promise<void> {
  const a = e.anfitrion;
  const s = (k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
  try {
    if (!a.disco) throw new ErrorManejador("Aquí no se puede hablar con el disco del servidor");
    const op: Parameters<NonNullable<Anfitrion["disco"]>>[1] = { cmd, ruta: i.ruta === undefined || i.ruta === "" ? "" : texto(i.ruta, m, e) };
    if (cmd === "moverEnDisco") op.nueva = texto(i.nueva, m, e);
    if (cmd === "listarDisco") op.maximo = Math.max(1, Math.min(5000, Math.trunc(Number(i.maximo ?? 500)) || 500));
    if (cmd === "subirAlDisco") {
      const f = comoFichero(valor(i.fichero, m, e));
      if (!f) throw new ErrorManejador("Eso no es un fichero (usa la variable de «Ventana de selección de fichero», «Hacer foto» o «Generar código»)", "valor");
      op.fichero = f;
      op.sobrescribir = i.sobrescribir === true;
    }
    const r = await a.disco({ cadena: m.cadena, ruta }, op);
    if (cmd === "bajarDelDisco") {
      const f = r.fichero;
      if (!f) throw new ErrorManejador("No ha llegado el fichero");
      const nombre = (i.nombre ? texto(i.nombre, m, e) : "") || f.nombre;
      const fichero = { ...f, nombre };
      if (s("variable")) asignar(s("variable"), fichero, m, e);
      const accion = s("accion") || "ver";
      if (accion === "ver" && fichero.tipo === "application/pdf" && a.verPdf) await a.verPdf(fichero);
      else if (accion === "ver" && /^image\//.test(fichero.tipo) && a.verImagen) await a.verImagen(fichero);
      else if (accion !== "variable") {
        if (!a.descargarDatos) throw new ErrorManejador("Aquí no se pueden descargar ficheros");
        a.descargarDatos(fichero.nombre, fichero.datos);
      }
    } else if (s("variable")) asignar(s("variable"), r.resultado ?? null, m, e);
  } catch (x) {
    if (x instanceof ErrorManejador && x.codigo === "noExiste" && buscarComando(cmd)?.subramas?.some((y) => y.clave === "siNoExiste")) {
      await sub("siNoExiste");
      return;
    }
    return conSiError(x, i, m, e, sub);
  }
  await sub("siOk");
}

/** Cargar lista, Leer, Alta, Modificar, Eliminar y ¿Ya existe?: valores aquí, el resto lo pone el servidor. */
async function comandoDatos(i: Instruccion, ruta: RutaInstruccion, m: Marco, e: EntornoEjecucion, sub: (clave: string, bucle?: boolean) => Promise<void>): Promise<void> {
  const a = e.anfitrion;
  const s = (k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
  if (!a.datos) throw new ErrorManejador("Aquí no se puede hablar con Velneo");
  const enviado: ValoresDatos = {};
  if (i.cmd === "cargarLista" && origenDe(i) === "busqueda") {
    enviado.variables = Object.fromEntries(Object.entries((i.variables as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))]));
  }
  if ((i.cmd === "cargarLista" && origenDe(i) === "tabla") || i.cmd === "existeRegistro") {
    const calc = (x: unknown) => (x === undefined || x === "" ? null : primitivo(valor(x, m, e)));
    // «Entre»: [desde, hasta]; cada lado vacío lo resuelve el servidor (desde o hasta solo).
    enviado.filtros = filtrosDe(i).map((f) => (f.op === "between" ? [calc(f.valor), calc(f.hasta)] : calc(f.valor)));
  }
  if (["leerRegistro", "modificarRegistro", "eliminarRegistro"].includes(i.cmd)) enviado.clave = primitivo(valor(i.clave, m, e));
  if (i.cmd === "leerMaestro") enviado.clave = primitivo(valor(`#${s("puntero")}`, m, e));
  if (i.cmd === "cargarPlurales") enviado.filtros = [primitivo(valor(i.valorEnlace ?? "#ID", m, e))];
  if (i.cmd === "crearRegistro" || i.cmd === "modificarRegistro") {
    enviado.valores = Object.fromEntries(Object.entries((i.valores as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))]));
  }
  let r: RespuestaDatos;
  try {
    r = await a.datos({ cadena: m.cadena, ruta }, enviado);
  } catch (x) {
    return conSiError(x, i, m, e, sub);
  }
  switch (i.cmd) {
    case "cargarLista":
    case "cargarPlurales":
      asignar(s("variable"), r.registros ?? [], m, e);
      if (s("total")) asignar(s("total"), r.total ?? (r.registros ?? []).length, m, e);
      break;
    case "leerRegistro":
    case "leerMaestro":
      if (!r.registro) {
        await sub("siNo");
        return;
      }
      asignar(s("variable"), r.registro, m, e);
      break;
    case "crearRegistro":
      if (s("variable")) asignar(s("variable"), r.registro ?? null, m, e);
      break;
    case "existeRegistro":
      if (s("variable")) asignar(s("variable"), r.existe === true, m, e);
      await sub(r.existe === true ? "siOk" : "siNo");
      return;
  }
  await sub("siOk");
}


// ---------------------------------------------------------------- objetos

const modoDe = (m: string): ObjetoVivo["modo"] => (m === "panel" || m === "vista" ? m : "ventana");

function objetoVivo(nombre: string, m: Marco): ObjetoVivo {
  const o = m.objetos.get(nombre);
  if (!o) throw new ErrorManejador(`No hay ningún manejador de objeto «${nombre}»: créalo antes con «Crear manejador de objeto»`);
  return o;
}

/**
 * Abre o ejecuta un objeto. Página: en ventana o panel espera a que se cierre; en vista devuelve "vista" (no espera).
 * Proceso o búsqueda: en el servidor; un fallo vuelve en `error` (quien llama decide si hay «Si cancela»).
 */
async function dispararVivo(
  obj: ObjetoVivo,
  m: Marco,
  e: EntornoEjecucion,
  alRecibir: (salidas: Record<string, unknown>) => Promise<void>,
): Promise<"vista" | { ok: boolean; salidas: Record<string, unknown>; error?: ErrorManejador }> {
  const a = e.anfitrion;
  if (!obj.id) throw new ErrorManejador("El objeto no tiene página, proceso o búsqueda");
  if (obj.tipo === "pagina") {
    if (!a.abrirPagina) throw new ErrorManejador("Aquí no se pueden abrir ventanas");
    const control = a.abrirPagina({ pagina: obj.id, modo: obj.modo, ...(obj.titulo ? { titulo: obj.titulo } : {}), tamano: obj.tamano, entradas: obj.entradas }, alRecibir);
    obj.control = control;
    if (obj.modo === "vista") {
      control.fin.then((r) => (obj.salidas = { ...obj.salidas, ...r.salidas })).catch(() => {});
      return "vista";
    }
    const r = await control.fin;
    obj.control = null;
    return { ok: r.aceptado, salidas: r.salidas };
  }
  if (!a.objetoServidor) throw new ErrorManejador("Aquí no se pueden ejecutar procesos");
  const entradas = Object.fromEntries(Object.entries(obj.entradas).map(([k, v]) => [k, primitivo(v)]));
  try {
    const r = await a.objetoServidor(obj.peticion, entradas);
    const salidas: Record<string, unknown> =
      obj.tipo === "proceso" ? { ...r.variables, RETORNO: r.valor ?? null } : { REGISTROS: r.registros ?? [], TOTAL: r.total ?? (r.registros ?? []).length };
    return { ok: true, salidas };
  } catch (x) {
    const err = x instanceof ErrorManejador ? x : new ErrorManejador(x instanceof Error ? x.message : String(x));
    return { ok: false, salidas: {}, error: err };
  }
}
