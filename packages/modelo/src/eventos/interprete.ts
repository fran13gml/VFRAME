/**
 * Intérprete de manejadores (CODIGO-HIBRIDO.md §3). Ejecuta las instrucciones de la definición en el navegador;
 * lo que necesita el servidor (procesos, variables de sesión) lo pide el anfitrión, que lo envía con la ruta de la
 * instrucción para que el servidor compruebe que existe en la definición (lista blanca).
 *
 * Semántica (como Velneo, con lo que aporta la web):
 *   · Las líneas desactivadas no existen.
 *   · «Si / Si no si / Si no» e «Intentar / Si falla / Al final» son líneas hermanas: la primera manda.
 *   · Un proceso que falla ejecuta su «Si falla» y termina el manejador. Sin «Si falla», el error sube al
 *     «Intentar» más cercano o, si no hay, se muestra al usuario y el manejador termina.
 *   · Variables locales sin prefijo (MAYÚSCULAS); las declaradas en la página son de la página.
 */
import { aTexto, buscarFuncion, type ValorFormula } from "../formulas/index.js";
import { evaluarValor, type ContextoValores } from "../valores.js";
import { buscarComando, type RutaInstruccion } from "./catalogo.js";
import { convertirA, valorPorDefecto, type DeclaracionVariable } from "./variables.js";
import type { Instruccion, Manejador } from "./tipos.js";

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
  refrescar(fuentes: string[]): Promise<void>;
  navegar(pagina: string, parametros: Record<string, string>, reemplazar: boolean): void;
  volver(): void;
  abrirUrl(url: string, nuevaPestana: boolean): void;
  copiar(texto: string): Promise<void>;
  esperar(ms: number): Promise<void>;
  /** Comandos de servidor: `cadena` = manejadores desde el conectado hasta el que contiene la instrucción. */
  ejecutarProceso(p: PeticionServidor, argumentos: Record<string, Primitivo>): Promise<{ valor: unknown; variables: Record<string, unknown> }>;
  setSesion(p: PeticionServidor, valor: Primitivo): Promise<void>;
  cerrarSesion(): Promise<void>;
  /** Consola de la vista previa (opcional). */
  traza?(t: Traza): void;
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
}

export async function ejecutarManejador(id: string, registro: Record<string, unknown> | null, e: EntornoEjecucion): Promise<ResultadoManejador> {
  const inicio = Date.now();
  const pasos = { n: 0, max: e.limitePasos ?? 1_000_000 };
  e.anfitrion.traza?.({ tipo: "inicio", manejador: id });
  let cancelado = false;
  let error: ResultadoManejador["error"] = null;
  try {
    await correrManejador(id, { cadena: [id], decls: {}, registro, locales: {}, resultado: {}, error: undefined }, e, pasos);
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

async function correrManejador(id: string, m: Marco, e: EntornoEjecucion, pasos: { n: number; max: number }) {
  const man = e.manejadores[id];
  if (!man) throw new ErrorManejador(`El manejador ${id} no existe`);
  if (man.lenguaje === "typescript") throw new ErrorManejador(`El manejador ${id} es TypeScript: aún no se puede ejecutar`);
  if (m.cadena.length > MAX_PROFUNDIDAD) throw new ErrorManejador("Demasiados manejadores llamándose unos a otros");
  // Como Velneo: las variables locales declaradas empiezan con el valor vacío de su tipo.
  m.decls = man.variables ?? {};
  for (const [k, d] of Object.entries(m.decls)) m.locales[k] = valorPorDefecto(d);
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

    if (!buscarComando(i.cmd)) throw new ErrorManejador(`Comando desconocido: ${i.cmd}`);
    await uno(i, ruta, m, e, pasos, enBucle, sub);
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
      const desde = Number(valor(i.desde, m, e));
      const hasta = Number(valor(i.hasta, m, e));
      const paso = i.paso === undefined ? 1 : Number(valor(i.paso, m, e));
      if (!paso || Number.isNaN(paso)) throw new ErrorManejador("«Para» con un paso de 0");
      for (let v = desde; paso > 0 ? v <= hasta : v >= hasta; v += paso) {
        asignar(s("variable"), v, m, e);
        if (!(await bucle(() => sub("cuerpo", true)))) break;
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
        if (++vueltas > MAX_VUELTAS_MIENTRAS) throw new ErrorManejador(`«Mientras» cortado tras ${MAX_VUELTAS_MIENTRAS} vueltas`);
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
      await correrManejador(id, { ...m, cadena: [...m.cadena, id], decls: {}, locales: {}, resultado: {} }, e, pasos).catch((x) => {
        if (x instanceof Fin) return; // «Finalizar» termina solo el llamado
        throw x;
      });
      return;
    }
    case "set":
      asignar(s("variable"), valor(i.valor, m, e), m, e);
      return;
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
    case "ejecutarProceso": {
      const args = Object.fromEntries(Object.entries((i.argumentos as Record<string, unknown>) ?? {}).map(([k, v]) => [k, primitivo(valor(v, m, e))]));
      let r: { valor: unknown; variables: Record<string, unknown> };
      try {
        r = await a.ejecutarProceso({ cadena: m.cadena, ruta }, args);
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
        throw new Fin();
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
    default:
      throw new ErrorManejador(`El comando ${i.cmd} aún no se puede ejecutar aquí`);
  }
}
