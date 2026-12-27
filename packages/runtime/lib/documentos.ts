/**
 * Documentos de una ficha (DISCO-VIRTUAL.md §7): registros de una tabla de documentos (DOC_W en vERP) con la tabla y
 * la clave del registro, y la ruta del fichero en el disco del servidor o en el gestor documental.
 * Todo se decide aquí con la definición: qué documentos son de esta ficha (se lee la ficha en Velneo), qué campos se
 * graban y dónde va el fichero. Del navegador solo llegan la clave de un documento, el fichero y su nombre.
 */
import "server-only";
import type { CampoEsquema, Registro, TablaEsquema } from "@velneo-builder/conector";
import {
  aTexto,
  caminoA,
  evaluarValor,
  partirRutaDisco,
  PLANTILLA_RUTA_DEFECTO,
  puedeFicheros,
  rutaDePlantilla,
  sanearNombreFichero,
  valorTablaDocumento,
  type AccionFicheros,
  type ContextoValores,
  type EstadoPadre,
  type Nodo,
  type ValorExpresion,
} from "@velneo-builder/modelo";
import * as disco from "@/lib/disco";
import { ErrorFicheros, type SitioFicheros } from "@/lib/disco";
import { base, estadoDe, esFallo, sitioDeNodo, type Base, type FalloFicheros, type OrigenFicheros } from "@/lib/ficheros-peticion";
import { campoClave, tablaEsquema } from "@/lib/velneo";

export interface PropsDocumentos {
  titulo: string;
  tabla: string;
  campoTabla: string;
  valorTabla: string;
  campoClave: string;
  valorClave: ValorExpresion;
  campoRuta: string;
  campoNombre: string;
  campoTamano: string;
  campoFecha: string;
  campoTitulo: string;
  campoOrigen: string;
  valoresAlta: Record<string, ValorExpresion>;
  plantillaRuta: string;
  permitirSubir: boolean;
  permitirReemplazar: boolean;
  permitirEliminar: boolean;
  borrarFichero: boolean;
  confirmarEliminar: string;
  tipos: string;
  maximo: number;
}

export function propsDocumentos(n: Nodo): PropsDocumentos {
  const p = (n.props ?? {}) as Record<string, unknown>;
  const t = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  return {
    titulo: t("titulo"),
    tabla: t("tabla"),
    campoTabla: t("campoTabla"),
    valorTabla: t("valorTabla"),
    campoClave: t("campoClave"),
    valorClave: (p.valorClave as ValorExpresion) || "#ID",
    campoRuta: t("campoRuta"),
    campoNombre: t("campoNombre"),
    campoTamano: t("campoTamano"),
    campoFecha: t("campoFecha"),
    campoTitulo: t("campoTitulo"),
    campoOrigen: t("campoOrigen"),
    valoresAlta: (p.valoresAlta as Record<string, ValorExpresion>) ?? {},
    plantillaRuta: t("plantillaRuta") || PLANTILLA_RUTA_DEFECTO,
    permitirSubir: p.permitirSubir !== false,
    permitirReemplazar: p.permitirReemplazar !== false,
    permitirEliminar: p.permitirEliminar !== false,
    borrarFichero: p.borrarFichero !== false,
    confirmarEliminar: t("confirmarEliminar") || "¿Quitar este documento?",
    tipos: t("tipos"),
    maximo: typeof p.maximo === "number" ? p.maximo : 100,
  };
}

/** Un documento, listo para enseñar (sin la ruta: el navegador no la necesita). */
export interface DocumentoVista {
  clave: string;
  titulo: string;
  nombre: string;
  bytes: number | null;
  fecha: string | null;
}

export interface ContextoDocumentos extends Base {
  nodo: Nodo;
  pr: PropsDocumentos;
  estado: EstadoPadre;
  sitio: SitioFicheros;
  tabla: TablaEsquema | undefined;
  claveDoc: string;
  /** Tabla de la ficha (su id). */
  tablaFicha: string;
  /** Valores del enlace para ESTA ficha. */
  valorTabla: string;
  valorClave: string | number;
  ctx: ContextoValores;
}

const fallo = (mensaje: string, codigo: string, status = 403): FalloFicheros => ({ ok: false, mensaje, codigo, status });

/** Localiza el componente, comprueba que el rol lo ve, lee la ficha en Velneo y calcula qué documentos son suyos. */
export async function contextoDocumentos(origen: OrigenFicheros): Promise<ContextoDocumentos | FalloFicheros> {
  const b = await base(origen);
  if (esFallo(b)) return b;
  const camino = caminoA(b.pagina.raiz, String(origen.nodo ?? ""));
  const nodo = camino?.at(-1);
  if (!camino || !nodo || nodo.tipo !== "documentos") return fallo("Los documentos no existen en la página", "permiso");
  const estado = estadoDe(b, camino);
  if (!estado) return fallo("No tienes permiso para estos documentos", "permiso");
  const form = [...camino].reverse().find((n) => n.tipo === "formulario");
  if (!form) return fallo("Los documentos no están dentro de una ficha", "definicion", 503);
  const fuente = b.pagina.fuentes[String(form.props?.fuente ?? "")];
  if (!fuente || fuente.tipo !== "registro") return fallo("La ficha no tiene una fuente de registro", "definicion", 503);
  const valor = evaluarValor(fuente.clave, b.valores);
  if (valor === null || valor === "" || valor === undefined) return fallo("Guarda la ficha antes de añadir documentos", "alta", 409);
  const campo = fuente.campoClave ?? campoClave(tablaEsquema(b.app, fuente.tabla));
  // Leer la ficha: que exista y que el rol (y las reglas de datos) la dejen ver. Sus campos dan valor a las fórmulas.
  const cabecera = await b.velneo.tablas.leer(fuente.tabla, campo ? { partes: { [campo]: valor as string | number } } : { dir: Number(valor) });
  const pr = propsDocumentos(nodo);
  const s = sitioDeNodo(b, nodo);
  if (esFallo(s)) return s;
  const ctx = { ...b.valores, fila: cabecera };
  const tFicha = tablaEsquema(b.app, fuente.tabla);
  const valorTabla = pr.valorTabla ? aTexto(evaluarValor(pr.valorTabla, ctx)) : valorTablaDocumento(tFicha, fuente.tabla);
  const vc = evaluarValor(pr.valorClave, ctx);
  if (vc === null || vc === undefined || vc === "") return fallo("La ficha no tiene clave", "alta", 409);
  const tabla = tablaEsquema(b.app, pr.tabla);
  return {
    ...b,
    nodo,
    pr,
    estado,
    sitio: s,
    tabla,
    claveDoc: campoClave(tabla) ?? "ID",
    tablaFicha: fuente.tabla,
    valorTabla,
    valorClave: typeof vc === "number" ? vc : aTexto(vc),
    ctx,
  };
}

/** ¿Puede el usuario hacer `que` con estos documentos? (componente + estado + carpeta + rol). */
export function puede(x: ContextoDocumentos, que: "ver" | "subir" | "reemplazar" | "eliminar"): boolean {
  const escribe = x.estado.activo && !x.estado.soloLectura;
  const accion: AccionFicheros = que === "ver" ? "leer" : que === "eliminar" ? "borrar" : "escribir";
  if (que === "subir" && !(escribe && x.pr.permitirSubir)) return false;
  if (que === "reemplazar" && !(escribe && x.pr.permitirReemplazar)) return false;
  if (que === "eliminar") return escribe && x.pr.permitirEliminar;
  return puedeFicheros(x.sitio.destino, x.sitio.carpeta, x.rol, accion);
}

/** Valor para un campo de Velneo según su tipo (la clave del registro va como texto en CLV de vERP). */
function paraCampo(def: CampoEsquema | undefined, v: string | number): string | number {
  return def?.tipo === "numero" ? Number(v) || 0 : String(v);
}

/** «AAAA-MM-DDTHH:mm:ss» en la zona de la instancia (Velneo guarda fechas sin zona). */
function ahoraVelneo(zona: string, tipo: string | undefined): string {
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date());
  const iso = f.replace(" ", "T");
  return tipo === "fecha" ? iso.slice(0, 10) : iso.slice(0, 19);
}

const campos = (pr: PropsDocumentos, clave: string) =>
  [...new Set([clave, pr.campoTabla, pr.campoClave, pr.campoRuta, pr.campoNombre, pr.campoTamano, pr.campoFecha, pr.campoTitulo].filter(Boolean))];

function vista(x: ContextoDocumentos, r: Registro): DocumentoVista {
  const { pr } = x;
  const nombre = String((pr.campoNombre && r[pr.campoNombre]) || String(r[pr.campoRuta] ?? "").split("/").pop() || "");
  const bytes = pr.campoTamano ? Number(r[pr.campoTamano]) : NaN;
  return {
    clave: String(r[x.claveDoc] ?? ""),
    titulo: String((pr.campoTitulo && r[pr.campoTitulo]) || nombre || "Documento"),
    nombre,
    bytes: Number.isFinite(bytes) ? bytes : null,
    fecha: pr.campoFecha && r[pr.campoFecha] ? String(r[pr.campoFecha]) : null,
  };
}

export async function listarDocumentos(x: ContextoDocumentos): Promise<{ documentos: DocumentoVista[]; hayMas: boolean }> {
  const p = await x.velneo.tablas.listar(x.pr.tabla, {
    campos: campos(x.pr, x.claveDoc),
    filtros: [
      { campo: x.pr.campoTabla, op: "eq", valor: x.valorTabla },
      { campo: x.pr.campoClave, op: "eq", valor: x.valorClave },
    ],
    orden: [x.claveDoc],
    limite: x.pr.maximo,
  });
  return { documentos: p.registros.map((r) => vista(x, r)), hayMas: p.hayMas };
}

/** Lee un documento por su clave y comprueba que es de ESTA ficha (seguridad: no se tocan documentos ajenos). */
export async function documentoPropio(x: ContextoDocumentos, clave: unknown): Promise<Registro> {
  if ((typeof clave !== "string" && typeof clave !== "number") || clave === "") throw new ErrorFicheros("Falta el documento", "valor");
  const def = x.tabla?.campos.find((c) => c.id === x.claveDoc);
  const r = await x.velneo.tablas.leer(x.pr.tabla, { partes: { [x.claveDoc]: def?.tipo === "numero" ? Number(clave) : String(clave) } });
  if (String(r[x.pr.campoTabla] ?? "") !== String(x.valorTabla) || String(r[x.pr.campoClave] ?? "") !== String(x.valorClave)) throw new ErrorFicheros("Ese documento no es de esta ficha", "permiso");
  return r;
}

/** Ruta del fichero de un documento, relativa a la carpeta del componente. Un documento guardado en otro sitio, no. */
export function rutaDeDocumento(x: ContextoDocumentos, r: Registro): string {
  const guardada = String(r[x.pr.campoRuta] ?? "");
  if (!guardada) throw new ErrorFicheros("El documento no tiene fichero", "noExiste");
  if (x.sitio.destino.tipo === "proceso") return guardada;
  const p = partirRutaDisco(guardada);
  if (!p || p.carpeta !== x.sitio.carpeta) throw new ErrorFicheros(`Este documento está guardado en otro sitio («${guardada}»): no está en la carpeta ${x.sitio.carpeta}`, "noExiste");
  return p.relativa;
}

/** Ruta libre para un fichero nuevo: si ya existe, «nombre (2).pdf», «nombre (3).pdf»… */
async function rutaLibre(x: ContextoDocumentos, deseada: string): Promise<string> {
  if (x.sitio.destino.tipo !== "disco" || !(await disco.existe(x.velneo, x.sitio, deseada))) return deseada;
  const barra = deseada.lastIndexOf("/");
  const dir = barra >= 0 ? deseada.slice(0, barra + 1) : "";
  const nombre = deseada.slice(barra + 1);
  const punto = nombre.lastIndexOf(".");
  const [b, e] = punto > 0 ? [nombre.slice(0, punto), nombre.slice(punto)] : [nombre, ""];
  for (let n = 2; n <= 50; n++) {
    const r = `${dir}${b} (${n})${e}`;
    if (!(await disco.existe(x.velneo, x.sitio, r))) return r;
  }
  throw new ErrorFicheros("Ya hay demasiados ficheros con ese nombre en la carpeta", "existe");
}

/** Sube un fichero nuevo y da de alta su documento. Si el alta falla, se borra el fichero (no quedan huérfanos). */
export async function subirDocumento(x: ContextoDocumentos, bytes: Uint8Array, nombreOriginal: string): Promise<DocumentoVista> {
  const nombre = sanearNombreFichero(nombreOriginal);
  const plantilla = rutaDePlantilla(x.pr.plantillaRuta, { tabla: x.tablaFicha, clave: x.valorClave, nombre });
  if (!plantilla.ok) throw new ErrorFicheros(plantilla.motivo, "definicion");
  const relativa = await rutaLibre(x, plantilla.texto);
  const final = await disco.subir(x.velneo, x.sitio, relativa, bytes, { nombre, sobrescribir: false, zona: x.app.app.zonaHoraria });
  const def = (k: string) => x.tabla?.campos.find((c) => c.id === k);
  const valores: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(x.pr.valoresAlta)) {
    const r = evaluarValor(v, x.ctx);
    valores[k] = r === undefined ? null : (r as string | number | boolean | null);
  }
  const punto = nombre.lastIndexOf(".");
  Object.assign(valores, {
    [x.pr.campoTabla]: x.valorTabla,
    [x.pr.campoClave]: paraCampo(def(x.pr.campoClave), x.valorClave),
    [x.pr.campoRuta]: disco.rutaCompleta(x.sitio, final),
    ...(x.pr.campoNombre ? { [x.pr.campoNombre]: nombre } : {}),
    ...(x.pr.campoTamano ? { [x.pr.campoTamano]: bytes.length } : {}),
    ...(x.pr.campoFecha ? { [x.pr.campoFecha]: ahoraVelneo(x.app.app.zonaHoraria, def(x.pr.campoFecha)?.tipo) } : {}),
    ...(x.pr.campoTitulo ? { [x.pr.campoTitulo]: punto > 0 ? nombre.slice(0, punto) : nombre } : {}),
    ...(x.pr.campoOrigen ? { [x.pr.campoOrigen]: nombre } : {}),
  });
  try {
    const alta = await x.velneo.tablas.crear(x.pr.tabla, valores);
    return vista(x, { ...valores, ...alta.registro } as Registro);
  } catch (e) {
    await disco.borrar(x.velneo, x.sitio, final).catch(() => undefined);
    throw e;
  }
}

/** Sube una versión nueva sobre el mismo fichero y actualiza nombre, tamaño y fecha del documento. */
export async function reemplazarDocumento(x: ContextoDocumentos, clave: unknown, bytes: Uint8Array, nombreOriginal: string): Promise<void> {
  const r = await documentoPropio(x, clave);
  const relativa = rutaDeDocumento(x, r);
  const nombre = sanearNombreFichero(nombreOriginal);
  await disco.subir(x.velneo, x.sitio, relativa, bytes, { nombre, sobrescribir: true, zona: x.app.app.zonaHoraria });
  const def = (k: string) => x.tabla?.campos.find((c) => c.id === k);
  const cambios: Record<string, string | number> = {
    ...(x.pr.campoNombre ? { [x.pr.campoNombre]: nombre } : {}),
    ...(x.pr.campoTamano ? { [x.pr.campoTamano]: bytes.length } : {}),
    ...(x.pr.campoFecha ? { [x.pr.campoFecha]: ahoraVelneo(x.app.app.zonaHoraria, def(x.pr.campoFecha)?.tipo) } : {}),
    ...(x.pr.campoOrigen ? { [x.pr.campoOrigen]: nombre } : {}),
  };
  if (Object.keys(cambios).length) await x.velneo.tablas.modificar(x.pr.tabla, { partes: { [x.claveDoc]: r[x.claveDoc] as string | number } }, cambios);
}

/** Quita el documento y, si se pide y se puede, su fichero (si el fichero ya no estaba, da igual). */
export async function eliminarDocumento(x: ContextoDocumentos, clave: unknown): Promise<{ ficheroBorrado: boolean }> {
  const r = await documentoPropio(x, clave);
  let ruta: string | null = null;
  try {
    ruta = rutaDeDocumento(x, r);
  } catch {
    ruta = null; // guardado en otro sitio: se quita el documento, el fichero no es de este componente
  }
  await x.velneo.tablas.eliminar(x.pr.tabla, { partes: { [x.claveDoc]: r[x.claveDoc] as string | number } });
  if (!ruta || !x.pr.borrarFichero || !puedeFicheros(x.sitio.destino, x.sitio.carpeta, x.rol, "borrar")) return { ficheroBorrado: false };
  try {
    return { ficheroBorrado: await disco.borrar(x.velneo, x.sitio, ruta) };
  } catch (e) {
    if (e instanceof ErrorFicheros && e.codigo === "noExiste") return { ficheroBorrado: false };
    throw e;
  }
}
