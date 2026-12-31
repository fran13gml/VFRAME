/**
 * Quién pide un fichero y qué puede hacer con él (DISCO-VIRTUAL.md). Dos orígenes, los dos decididos por la
 * definición:
 *   · un COMANDO de disco de un manejador (autorizarComando: la instrucción tiene que existir y el rol ver el control);
 *     destino y carpeta salen de la instrucción;
 *   · un COMPONENTE (explorador de disco, documentos) que el rol puede ver; destino, carpeta y base, de sus props.
 * Además, el rol tiene que poder leer, escribir o borrar en esa carpeta (app.json › documentos). Del navegador solo
 * llega la ruta dentro de la base, que no puede salir de ella.
 */
import "server-only";
import {
  autorizarComando,
  caminoA,
  destinoFicheros,
  encajarRuta,
  estadoNodo,
  evaluarValor,
  OPERACIONES_DISCO,
  COMANDOS_DISCO,
  puedeFicheros,
  RAIZ,
  aTexto,
  normalizarRuta,
  type AccionFicheros,
  type ContextoValores,
  type EstadoPadre,
  type Nodo,
  type Pagina,
  type PeticionComando, contextosDePagina } from "@velneo-builder/modelo";
import type { ClienteVelneo } from "@velneo-builder/conector";
import { type AppEnEjecucion } from "@/lib/app";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { sesionActual, type SesionActual } from "@/lib/sesion";
import { clienteVelneo } from "@/lib/velneo";
import type { SitioFicheros } from "@/lib/disco";

export type OperacionFicheros = "subir" | "bajar" | "listar" | "atributos" | "mover" | "borrar" | "crearDirectorio";
export const PERMISO_OPERACION: Record<OperacionFicheros, AccionFicheros> = {
  subir: "escribir",
  bajar: "leer",
  listar: "leer",
  atributos: "leer",
  mover: "escribir",
  borrar: "borrar",
  crearDirectorio: "escribir",
};

/** Lo que manda el navegador para identificar el origen (además de los datos del fichero). */
export interface OrigenFicheros {
  pagina?: unknown;
  conexion?: { control?: unknown; senal?: unknown; subcontrol?: unknown };
  cadena?: unknown;
  ruta?: unknown;
  nodo?: unknown;
  /** Dirección de la página en el navegador (para los parámetros de la ruta). */
  camino?: unknown;
}

export interface FalloFicheros {
  ok: false;
  mensaje: string;
  codigo: string;
  status: number;
}
const fallo = (mensaje: string, codigo: string, status = 403): FalloFicheros => ({ ok: false, mensaje, codigo, status });

export interface Base {
  app: AppEnEjecucion;
  pagina: Pagina;
  sesion: SesionActual;
  rol: string;
  valores: ContextoValores & { usuario: { rol: string; id: string; nombre: string } };
  velneo: ClienteVelneo;
}

/** App, página, sesión y cliente de Velneo con el rol de la sesión. */
export async function base(origen: OrigenFicheros): Promise<Base | FalloFicheros> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return fallo("La app tiene errores de definición", "definicion", 503);
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === origen.pagina);
  if (!pagina) return fallo("La acción no existe en la página", "permiso");
  const sesion = await sesionActual(app);
  if (!sesion) return fallo("Tu sesión ha caducado. Vuelve a entrar", "sesion", 401);
  const rol = sesion.usuario.rol;
  const param = typeof origen.camino === "string" ? (encajarRuta(pagina.ruta, origen.camino) ?? {}) : {};
  const valores = { param, usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria, contextosDatos: contextosDePagina(app.app, pagina) };
  return { app, pagina, sesion, rol, valores, velneo: clienteVelneo(app, rol, valores) };
}

/** Estado heredado por el nodo (null si el rol no puede verlo). */
export function estadoDe(b: Base, camino: Nodo[]): EstadoPadre | null {
  let padre: EstadoPadre = { ...RAIZ, roles: b.pagina.roles };
  for (const n of camino) {
    const e = estadoNodo(n, padre, b.valores);
    if (!e.permitido || !e.visible) return null;
    padre = { roles: e.roles, activo: e.activo, soloLectura: e.soloLectura };
  }
  return padre;
}

export interface Autorizado extends Base {
  sitio: SitioFicheros;
  /** Ruta base dentro de la carpeta (la subcarpeta de un explorador). */
  base: string;
  /** Operaciones que permite el origen (las de la carpeta y el rol se miran aparte). */
  operaciones: ReadonlySet<OperacionFicheros>;
  /** Instrucción del comando (si el origen es un comando). */
  instruccion?: Record<string, unknown>;
  nodo?: Nodo;
}

/** Resuelve destino y carpeta de una definición y comprueba que la app los declara. */
function sitio(b: Base, destino: unknown, carpeta: unknown): SitioFicheros | FalloFicheros {
  const doc = b.app.app.documentos;
  if (!doc) return fallo("La app no declara dónde van los ficheros (app.json › documentos)", "definicion", 503);
  const d = destinoFicheros(doc, typeof destino === "string" ? destino : null);
  if (!d) return fallo("El destino de los ficheros no existe en app.json › documentos", "definicion", 503);
  const c = d.destino.tipo === "disco" ? (typeof carpeta === "string" ? carpeta : "") : null;
  if (d.destino.tipo === "disco" && (!c || !Object.prototype.hasOwnProperty.call(d.destino.carpetas, c))) return fallo(`La carpeta ${String(carpeta ?? "")} no está declarada en app.json › documentos`, "definicion", 503);
  return { documentos: doc, destino: d.destino, carpeta: c };
}

/** Comando de disco de un manejador. */
export async function autorizarPorComando(origen: OrigenFicheros, op: OperacionFicheros): Promise<Autorizado | FalloFicheros> {
  const b = await base(origen);
  if ("ok" in b) return b;
  const peticion: PeticionComando = {
    conexion: { control: String(origen.conexion?.control ?? ""), senal: String(origen.conexion?.senal ?? ""), ...(origen.conexion?.subcontrol ? { subcontrol: String(origen.conexion.subcontrol) } : {}) },
    cadena: Array.isArray(origen.cadena) ? origen.cadena.map(String) : [],
    ruta: Array.isArray(origen.ruta) ? origen.ruta.map((x) => (typeof x === "number" ? x : String(x))) : [],
  };
  const a = autorizarComando(b.pagina, b.rol, peticion, COMANDOS_DISCO);
  if (!a.ok) return fallo(a.motivo, "permiso");
  const i = a.instruccion as Record<string, unknown> & { cmd: keyof typeof OPERACIONES_DISCO };
  if (OPERACIONES_DISCO[i.cmd].op !== op) return fallo("La acción no existe en la página", "permiso");
  const s = sitio(b, i.destino, i.carpeta);
  if ("ok" in s) return s;
  if (!puedeFicheros(s.destino, s.carpeta, b.rol, PERMISO_OPERACION[op])) return fallo(`No tienes permiso para ${PERMISO_OPERACION[op]} en ${s.carpeta ?? "el gestor documental"}`, "permiso");
  return { ...b, sitio: s, base: "", operaciones: new Set([op]), instruccion: i };
}

/** Explorador de disco que el rol puede ver. */
export async function autorizarPorExplorador(origen: OrigenFicheros, op: OperacionFicheros): Promise<Autorizado | FalloFicheros> {
  const b = await base(origen);
  if ("ok" in b) return b;
  const camino = caminoA(b.pagina.raiz, String(origen.nodo ?? ""));
  const nodo = camino?.at(-1);
  if (!camino || !nodo || nodo.tipo !== "exploradorDisco") return fallo("El explorador no existe en la página", "permiso");
  const estado = estadoDe(b, camino);
  if (!estado) return fallo("No tienes permiso para este explorador", "permiso");
  const pr = (nodo.props ?? {}) as Record<string, unknown>;
  const s = sitio(b, pr.destino, pr.carpeta);
  if ("ok" in s) return s;
  if (s.destino.tipo !== "disco") return fallo("El explorador solo funciona con carpetas del disco del servidor", "definicion", 503);
  // Base: la subcarpeta (fórmula de la página, evaluada aquí con los parámetros de la URL).
  const sub = pr.subcarpeta ? aTexto(evaluarValor(pr.subcarpeta as string, b.valores)) : "";
  const n = normalizarRuta(sub, { permitirVacia: true });
  if (!n.ok) return fallo(`Subcarpeta no válida: ${n.motivo}`, "valor", 400);
  const escribe = estado.activo && !estado.soloLectura;
  const ops = new Set<OperacionFicheros>(["listar", "atributos", "bajar"]);
  if (escribe && pr.permitirSubir !== false) ops.add("subir");
  if (escribe && pr.permitirCrearCarpetas !== false) ops.add("crearDirectorio");
  if (escribe && pr.permitirRenombrar !== false) ops.add("mover");
  if (escribe && pr.permitirEliminar === true) ops.add("borrar");
  if (!ops.has(op)) return fallo("Este explorador no permite eso", "permiso");
  if (!puedeFicheros(s.destino, s.carpeta, b.rol, PERMISO_OPERACION[op])) return fallo(`No tienes permiso para ${PERMISO_OPERACION[op]} en ${s.carpeta}`, "permiso");
  return { ...b, sitio: s, base: n.texto, operaciones: ops, nodo };
}

/** Resuelve un componente con sitio de ficheros (para documentos): estado y sitio, sin mirar la operación. */
export function sitioDeNodo(b: Base, nodo: Nodo): SitioFicheros | FalloFicheros {
  const pr = (nodo.props ?? {}) as Record<string, unknown>;
  return sitio(b, pr.destino, pr.carpeta);
}

export function esFallo(x: unknown): x is FalloFicheros {
  return !!x && typeof x === "object" && (x as { ok?: unknown }).ok === false;
}
