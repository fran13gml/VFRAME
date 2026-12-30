/**
 * Edición de manejadores y conexiones para el editor (y para conceptos e IA): todo produce operaciones normales
 * (`cambiarPagina`), así que se puede deshacer. Las listas de instrucciones no se modifican: se devuelven copias.
 */
import { declaracion } from "../componentes.js";
import type { Pagina } from "../esquemas.js";
import { idManejadorPara } from "../migracion-0.3.js";
import type { Operacion } from "../operaciones.js";
import { propiedadesDe } from "../props.js";
import { buscarComando, type RutaInstruccion } from "./catalogo.js";
import { SENALES_PAGINA, type DeclaracionSenal } from "./senales.js";
import type { Conexion, Instruccion, Manejador } from "./tipos.js";

/** Ruta de la página a una instrucción (para `cambiarPagina`). */
export const rutaEnPagina = (manejador: string, ruta: RutaInstruccion = []): (string | number)[] => ["manejadores", manejador, "instrucciones", ...ruta];

/** Instrucción nueva con sus valores por defecto y sus subramas vacías. */
export function nuevaInstruccion(cmd: string): Instruccion {
  const d = buscarComando(cmd);
  if (!d) throw new Error(`Comando desconocido: ${cmd}`);
  const i: Instruccion = { cmd };
  for (const [k, , m] of propiedadesDe(d.parametros)) {
    if (m.defecto !== undefined && typeof m.defecto !== "object") i[k] = m.defecto;
    else if (m.requerida && (m.editor.control === "formula" || m.editor.control === "proceso" || m.editor.control === "pagina")) i[k] = "";
  }
  for (const s of d.subramas ?? []) if (s.clave === "cuerpo" || s.clave === "si" || s.clave === "no") i[s.clave] = [];
  return i;
}

const copia = <T>(x: T): T => structuredClone(x);

/** Lista que contiene la instrucción de `ruta` (y su índice), dentro de una copia. */
function lugar(raiz: Instruccion[], ruta: RutaInstruccion): { lista: Instruccion[]; indice: number } {
  let lista = raiz;
  for (let k = 0; k < ruta.length - 1; k += 2) {
    const i = lista[ruta[k] as number]!;
    const clave = ruta[k + 1] as string;
    if (!Array.isArray(i[clave])) i[clave] = [];
    lista = i[clave] as Instruccion[];
  }
  return { lista, indice: ruta.at(-1) as number };
}

/**
 * Inserta instrucciones. `donde`: después de la instrucción de esa ruta; o al principio de una subrama
 * (`{ dentro: ruta de la instrucción, clave }`); o null = al final del manejador. Devuelve la ruta de la primera.
 */
export function insertarInstrucciones(
  lista: readonly Instruccion[],
  donde: RutaInstruccion | { dentro: RutaInstruccion; clave: string } | null,
  nuevas: readonly Instruccion[],
): { lista: Instruccion[]; ruta: RutaInstruccion } {
  const raiz = copia(lista) as Instruccion[];
  if (donde === null) {
    raiz.push(...copia(nuevas));
    return { lista: raiz, ruta: [raiz.length - nuevas.length] };
  }
  if (Array.isArray(donde)) {
    const { lista: l, indice } = lugar(raiz, donde);
    l.splice(indice + 1, 0, ...copia(nuevas));
    return { lista: raiz, ruta: [...donde.slice(0, -1), indice + 1] };
  }
  const d = donde as { dentro: RutaInstruccion; clave: string };
  const { lista: l, indice } = lugar(raiz, d.dentro);
  const padre = l[indice]!;
  if (!Array.isArray(padre[d.clave])) padre[d.clave] = [];
  (padre[d.clave] as Instruccion[]).unshift(...copia(nuevas));
  return { lista: raiz, ruta: [...d.dentro, d.clave, 0] };
}

/** La subrama donde «entra» lo que se mete en un bloque: su cuerpo sin rótulo o, si no tiene, la última. */
function subramaDeBloque(i: Instruccion): string | null {
  const d = buscarComando(i.cmd);
  const subs = d?.subramas ?? [];
  if (!subs.length) return null;
  return (subs.find((x) => !x.etiqueta) ?? subs.at(-1)!).clave;
}

/** Si la instrucción es un bloque con cuerpo sin rótulo (If, For, While, Intentar…): la clave de ese cuerpo. */
export function cuerpoDeBloque(cmd: string): string | null {
  return buscarComando(cmd)?.subramas?.find((x) => !x.etiqueta)?.clave ?? null;
}

/**
 * Dónde añadir un comando nuevo, como en un editor de código (decisión de Frankie, 2026-12-30):
 * - en un hueco o una cabecera de subrama: al principio de esa subrama;
 * - con un bloque seleccionado cuyo cuerpo está vacío (un If recién puesto): dentro de él;
 * - un comando que solo puede seguir a otros (Else, Else if) y la selección está DENTRO de uno de ellos: detrás de
 *   ese bloque (y detrás de sus Else if, si es un Else), al nivel del If;
 * - si no, detrás de la línea seleccionada (o al final, sin selección).
 */
export function dondeAnadir(
  lista: readonly Instruccion[],
  sel: { tipo: "linea"; ruta: RutaInstruccion } | { tipo: "cabecera"; dentro: RutaInstruccion; clave: string } | null,
  cmd: string,
): RutaInstruccion | { dentro: RutaInstruccion; clave: string } | null {
  if (!sel) return null;
  if (sel.tipo === "cabecera") return { dentro: sel.dentro, clave: sel.clave };
  const d = buscarComando(cmd);
  const aqui = instruccionEnRuta(lista, sel.ruta);
  if (d?.sigueA?.length) {
    if (aqui && d.sigueA.includes(aqui.cmd)) return trasCadena(lista, sel.ruta, cmd);
    // Subir desde la línea hasta un antepasado al que pueda seguir.
    for (let k = sel.ruta.length - 2; k > 0; k -= 2) {
      const r = sel.ruta.slice(0, k);
      const a = instruccionEnRuta(lista, r);
      if (a && d.sigueA.includes(a.cmd)) return trasCadena(lista, r, cmd);
    }
  }
  if (aqui) {
    const c = cuerpoDeBloque(aqui.cmd);
    if (c && !(aqui[c] as Instruccion[] | undefined)?.length) return { dentro: sel.ruta, clave: c };
  }
  return sel.ruta;
}

/** Detrás del bloque de `ruta` y de los Else if que le siguen (un Else o un Else if van al final de la cadena). */
function trasCadena(lista: readonly Instruccion[], ruta: RutaInstruccion, cmd: string): RutaInstruccion {
  let r = ruta;
  if (cmd !== "sino" && cmd !== "sinoSi") return r;
  for (;;) {
    const sig = [...r.slice(0, -1), (r.at(-1) as number) + 1];
    const x = instruccionEnRuta(lista, sig);
    if (!x || x.cmd !== "sinoSi") break;
    r = sig;
  }
  return r;
}

function instruccionEnRuta(lista: readonly Instruccion[], ruta: RutaInstruccion): Instruccion | undefined {
  let l: readonly Instruccion[] | undefined = lista;
  let i: Instruccion | undefined;
  for (let k = 0; k < ruta.length; k += 2) {
    i = l?.[ruta[k] as number];
    if (!i) return undefined;
    if (k + 1 < ruta.length) l = i[ruta[k + 1] as string] as Instruccion[] | undefined;
  }
  return i;
}

/**
 * Tab: mete la instrucción al final del bloque que tiene justo encima (su cuerpo, o su última subrama si todas
 * tienen rótulo). null si encima no hay un bloque.
 */
export function meterEnBloque(lista: readonly Instruccion[], ruta: RutaInstruccion): { lista: Instruccion[]; ruta: RutaInstruccion } | null {
  const k = ruta.at(-1) as number;
  if (k === 0) return null;
  const raiz = copia(lista) as Instruccion[];
  const { lista: l, indice } = lugar(raiz, ruta);
  const arriba = l[indice - 1]!;
  const clave = subramaDeBloque(arriba);
  if (!clave) return null;
  const [mover] = l.splice(indice, 1);
  if (!Array.isArray(arriba[clave])) arriba[clave] = [];
  const destino = arriba[clave] as Instruccion[];
  destino.push(mover!);
  return { lista: raiz, ruta: [...ruta.slice(0, -1), indice - 1, clave, destino.length - 1] };
}

/** Mayús+Tab: saca la instrucción de su bloque y la pone justo detrás de él. null si ya está en el primer nivel. */
export function sacarDeBloque(lista: readonly Instruccion[], ruta: RutaInstruccion): { lista: Instruccion[]; ruta: RutaInstruccion } | null {
  if (ruta.length < 3) return null;
  const raiz = copia(lista) as Instruccion[];
  const { lista: l, indice } = lugar(raiz, ruta);
  const [mover] = l.splice(indice, 1);
  const padre = ruta.slice(0, -2);
  const { lista: lp, indice: ip } = lugar(raiz, padre);
  lp.splice(ip + 1, 0, mover!);
  return { lista: raiz, ruta: [...padre.slice(0, -1), ip + 1] };
}

export function quitarInstruccion(lista: readonly Instruccion[], ruta: RutaInstruccion): Instruccion[] {
  const raiz = copia(lista) as Instruccion[];
  const { lista: l, indice } = lugar(raiz, ruta);
  l.splice(indice, 1);
  return raiz;
}

/** Sube o baja una instrucción entre sus hermanas. null si no se puede. */
export function moverInstruccion(lista: readonly Instruccion[], ruta: RutaInstruccion, delta: -1 | 1): { lista: Instruccion[]; ruta: RutaInstruccion } | null {
  const raiz = copia(lista) as Instruccion[];
  const { lista: l, indice } = lugar(raiz, ruta);
  const destino = indice + delta;
  if (destino < 0 || destino >= l.length) return null;
  [l[indice], l[destino]] = [l[destino]!, l[indice]!];
  return { lista: raiz, ruta: [...ruta.slice(0, -1), destino] };
}

export function alternarDesactivada(lista: readonly Instruccion[], ruta: RutaInstruccion): Instruccion[] {
  const raiz = copia(lista) as Instruccion[];
  const { lista: l, indice } = lugar(raiz, ruta);
  const i = l[indice]!;
  if (i.desactivada) delete i.desactivada;
  else i.desactivada = true;
  return raiz;
}

// ---------------------------------------------------------------- señales y conexiones

/** Señales que puede emitir un control de la página ("" = la página), con su subcontrol si lo tienen. */
export function senalesDe(pagina: Pagina, control: string, paginas: readonly Pagina[] = [], app?: { componentes?: Record<string, { senales: { id: string; nombre: string; descripcion: string; variables?: string[] }[] }> }): { senal: DeclaracionSenal; subcontrol?: string; etiquetaSub?: string }[] {
  if (control === "") return SENALES_PAGINA.map((senal) => ({ senal }));
  const nodo = buscar(pagina.raiz, control);
  if (!nodo) return [];
  const decl = declaracion(nodo.tipo);
  // Un componente que usa un formulario reutilizable también emite las señales propias del formulario.
  const fid = nodo.props?.formulario;
  const propias: DeclaracionSenal[] =
    typeof fid === "string" && fid
      ? (paginas.find((x) => x.id === fid && x.tipo === "formulario")?.senales ?? []).map((s) => ({ id: s.id, nombre: s.nombre, descripcion: s.descripcion ?? `Señal del formulario ${fid}`, registro: "ninguno" }) as DeclaracionSenal)
      : [];
  // Un componente propio de la app: las señales que declara (app.json › componentes).
  if (nodo.tipo === "propio") {
    const def = app?.componentes?.[String(nodo.props?.componente ?? "")];
    for (const s of def?.senales ?? []) propias.push({ id: s.id, nombre: s.nombre, descripcion: `${s.descripcion}${s.variables?.length ? ` Trae ${s.variables.map((v) => `#${v}`).join(", ")}.` : ""}`, registro: "ninguno" });
  }
  return [...(decl?.senales ?? []), ...propias].flatMap((senal) => {
    if (!senal.subcontrol) return [{ senal }];
    const subs = (nodo.props?.[senal.subcontrol] as { id: string; texto?: string }[] | undefined) ?? [];
    return subs.map((s) => ({ senal, subcontrol: s.id, etiquetaSub: s.texto ?? s.id }));
  });
}

function buscar(n: Pagina["raiz"], id: string): Pagina["raiz"] | null {
  if (n.id === id) return n;
  for (const h of n.hijos ?? []) {
    const r = buscar(h, id);
    if (r) return r;
  }
  return null;
}

export const mismaConexion = (a: { control: string; subcontrol?: string | undefined; senal: string }, b: { control: string; subcontrol?: string | undefined; senal: string }) =>
  a.control === b.control && (a.subcontrol ?? "") === (b.subcontrol ?? "") && a.senal === b.senal;

/** "nuevo › Al pulsar", "rejilla › Editar › Al pulsar la acción de fila", "Página › Al cargar". */
export function nombreConexion(pagina: Pagina, c: { control: string; subcontrol?: string | undefined; senal: string }): string {
  const s = senalesDe(pagina, c.control).find((x) => x.senal.id === c.senal && (x.subcontrol ?? "") === (c.subcontrol ?? ""));
  const nombre = s?.senal.nombre ?? c.senal;
  if (c.control === "") return `Página › ${nombre}`;
  return [c.control, c.subcontrol ? (s?.etiquetaSub ?? c.subcontrol) : null, nombre].filter(Boolean).join(" › ");
}

export function conexionesDe(pagina: Pagina, manejador: string): Conexion[] {
  return pagina.conexiones.filter((c) => c.manejador === manejador);
}

/** Id libre para un manejador: NUEVO_AL_PULSAR, NUEVO_AL_PULSAR_2… */
export function idManejadorLibre(pagina: Pagina, base: string): string {
  let id = base;
  for (let n = 2; id in pagina.manejadores; n++) id = `${base}_${n}`;
  return id;
}

/** Crear un manejador vacío y conectarlo a la señal (Velneo: «Conexión de evento» + «Manejador de evento»). */
export function operacionesConectar(pagina: Pagina, c: { control: string; subcontrol?: string; senal: string }): { ops: Operacion[]; manejador: string } {
  const base = c.control === "" ? idManejadorPara("pagina", c.senal) : idManejadorPara(c.control, c.subcontrol ?? c.senal);
  const id = idManejadorLibre(pagina, base);
  const m: Manejador = { lenguaje: "velneo", variables: {}, instrucciones: [] };
  const conexion: Conexion = { control: c.control, senal: c.senal, manejador: id, ...(c.subcontrol ? { subcontrol: c.subcontrol } : {}) };
  return {
    manejador: id,
    ops: [
      { op: "cambiarPagina", pagina: pagina.id, ruta: ["manejadores", id], valor: m },
      { op: "cambiarPagina", pagina: pagina.id, ruta: ["conexiones"], valor: [...pagina.conexiones.filter((x) => !mismaConexion(x, c)), conexion] },
    ],
  };
}

/** Quitar la conexión (el manejador se queda: se puede volver a conectar o llamar desde otro). */
export function operacionDesconectar(pagina: Pagina, c: { control: string; subcontrol?: string; senal: string }): Operacion {
  return { op: "cambiarPagina", pagina: pagina.id, ruta: ["conexiones"], valor: pagina.conexiones.filter((x) => !mismaConexion(x, c)) };
}

/** Renombrar un manejador: también sus conexiones y las llamadas desde otros manejadores. */
export function operacionesRenombrarManejador(pagina: Pagina, de: string, a: string): Operacion[] {
  if (de === a) return [];
  if (!/^[A-Z][A-Z0-9_]*$/.test(a)) throw new Error("El nombre va en MAYÚSCULAS (letras, números y _)");
  if (a in pagina.manejadores) throw new Error(`Ya hay un manejador ${a}`);
  const renombrar = (l: readonly Instruccion[]): Instruccion[] =>
    l.map((i) => {
      const n: Instruccion = { ...i };
      if (n.cmd === "ejecutarManejador" && n.manejador === de) n.manejador = a;
      for (const s of buscarComando(i.cmd)?.subramas ?? []) if (Array.isArray(n[s.clave])) n[s.clave] = renombrar(n[s.clave] as Instruccion[]);
      return n;
    });
  const manejadores = Object.fromEntries(Object.entries(pagina.manejadores).map(([k, m]) => [k === de ? a : k, { ...m, instrucciones: renombrar(m.instrucciones) }]));
  return [
    { op: "cambiarPagina", pagina: pagina.id, ruta: ["manejadores"], valor: manejadores },
    { op: "cambiarPagina", pagina: pagina.id, ruta: ["conexiones"], valor: pagina.conexiones.map((c) => (c.manejador === de ? { ...c, manejador: a } : c)) },
  ];
}
