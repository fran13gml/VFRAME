/**
 * Ficheros en el servidor de Velella (DISCO-VIRTUAL.md): habla con FWK_DISCO (disco del servidor) o con los procesos
 * del gestor documental, y mueve los ficheros por la tabla temporal (FWK_DISCO_TMP):
 *   · subir:  bytes → alta en la tabla temporal (base64) → proceso «subir» con su TOKEN → el proceso borra la ficha;
 *   · bajar:  proceso «bajar» con un TOKEN nuevo → ficha en la tabla temporal → su campo FICHERO en streaming al
 *             navegador → se borra la ficha al terminar (o al cortarse).
 * Quién puede qué (destino, carpeta, rol) lo decide quien llama con la definición: aquí llega ya resuelto.
 * Las fichas que se queden a medias (un corte, un proceso que falla) las purga `purgarTemporal`.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { VelneoError, type ClienteVelneo } from "@velneo-builder/conector";
import { sanearNombreFichero, tipoPorNombre, type DestinoFicheros, type Documentos } from "@velneo-builder/modelo";

export type CodigoFicheros = "noExiste" | "existe" | "permiso" | "valor" | "tamano" | "definicion" | "error";

export class ErrorFicheros extends Error {
  constructor(
    mensaje: string,
    readonly codigo: CodigoFicheros = "error",
  ) {
    super(mensaje);
  }
}

/** Un sitio de ficheros ya autorizado: destino (de la definición) y carpeta (solo disco). */
export interface SitioFicheros {
  documentos: Documentos;
  destino: DestinoFicheros;
  carpeta: string | null;
}

export interface EntradaDisco {
  ruta: string;
  nombre: string;
  directorio: boolean;
  soloLectura: boolean;
  bytes: number;
  modificado: string | null;
}

export interface FicheroBajado {
  nombre: string;
  tipo: string;
  longitud: number | undefined;
  cuerpo: ReadableStream<Uint8Array>;
}

const nuevoToken = () => randomBytes(16).toString("hex");

/**
 * Transferencias en curso en este proceso. La purga de la tabla de paso solo corre cuando no hay ninguna: un borrado
 * por la API a la vez que FWK_DISCO trabaja con la misma tabla dejó colgado el vServer (prueba real, 2026-12-27).
 */
let enCurso = 0;
/** La purga que esté corriendo: una transferencia nueva espera a que acabe (como mucho unos segundos). */
let purga: Promise<void> | null = null;
async function empezar() {
  enCurso++;
  if (purga) await purga.catch(() => undefined);
}
function terminar(velneo: ClienteVelneo, documentos: Documentos, zona: string) {
  enCurso = Math.max(0, enCurso - 1);
  if (enCurso === 0) purgarTemporal(velneo, documentos, zona);
}

/** Ruta completa del disco virtual («CARPETA/ART_M/4/plano.pdf») o la del gestor (tal cual). */
export function rutaCompleta(sitio: SitioFicheros, relativa: string): string {
  return sitio.destino.tipo === "disco" ? `${sitio.carpeta}/${relativa}`.replace(/\/+$/, "") : relativa;
}

/** De una ruta completa del disco a relativa a la carpeta del sitio. */
function aRelativa(sitio: SitioFicheros, completa: string): string {
  const pre = `${sitio.carpeta}/`;
  return sitio.destino.tipo === "disco" && completa.startsWith(pre) ? completa.slice(pre.length) : completa === sitio.carpeta ? "" : completa;
}

/** Texto de error de FWK_DISCO → código (el script dice «No existe: …», «Ya existe: …»). */
function errorDeProceso(texto: string): ErrorFicheros {
  if (/^No existe/i.test(texto) || /No hay fichero con ese TOKEN/i.test(texto)) return new ErrorFicheros(texto, "noExiste");
  if (/^Ya existe/i.test(texto)) return new ErrorFicheros(texto, "existe");
  if (/no permitida|no válida|Ruta no válida|instancias/i.test(texto)) return new ErrorFicheros(texto, "permiso");
  if (/pesa .* MB|el máximo es/i.test(texto)) return new ErrorFicheros(texto, "tamano");
  return new ErrorFicheros(texto, "error");
}

/** Llama a FWK_DISCO. Devuelve RESULTADO ya interpretado (JSON). */
async function fwkDisco(velneo: ClienteVelneo, sitio: SitioFicheros, operacion: string, vars: Record<string, string | number> = {}): Promise<unknown> {
  if (sitio.destino.tipo !== "disco") throw new ErrorFicheros("Esa operación solo existe en las carpetas del disco del servidor", "definicion");
  const r = await velneo.procesos.ejecutar(sitio.destino.proceso, { OPERACION: operacion, RUTA: "", DESTINO: "", TOKEN: "", MAXIMO: 0, ...vars }, { timeoutMs: 120_000 });
  const v = r.variables ?? {};
  const error = typeof v.ERROR === "string" ? v.ERROR : "";
  if (error) throw errorDeProceso(error);
  const texto = typeof v.RESULTADO === "string" ? v.RESULTADO : "";
  if (!texto) return null;
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    throw new ErrorFicheros(`${sitio.destino.proceso} ha devuelto un resultado que no se entiende (¿versión antigua de FWK_DISCO.js?)`);
  }
}

/** Proceso del gestor documental: ERROR no vacío = fallo. */
async function procesoGestor(velneo: ClienteVelneo, proceso: string, vars: Record<string, string>): Promise<Record<string, unknown>> {
  const r = await velneo.procesos.ejecutar(proceso, vars, { timeoutMs: 120_000 });
  const v = r.variables ?? {};
  const error = typeof v.ERROR === "string" ? v.ERROR : "";
  if (error) throw errorDeProceso(error);
  return v;
}

function entrada(sitio: SitioFicheros, x: Record<string, unknown>): EntradaDisco {
  return {
    ruta: aRelativa(sitio, String(x.ruta ?? "")),
    nombre: String(x.nombre ?? ""),
    directorio: x.directorio === true,
    soloLectura: x.soloLectura === true,
    bytes: Number(x.bytes) || 0,
    modificado: typeof x.modificado === "string" ? x.modificado : null,
  };
}

// ---------------------------------------------------------------- operaciones sin fichero

export async function listar(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string, maximo = 500): Promise<{ entradas: EntradaDisco[]; cortado: boolean }> {
  const r = (await fwkDisco(velneo, sitio, "listar", { RUTA: rutaCompleta(sitio, relativa), MAXIMO: maximo })) as { entradas?: unknown[]; cortado?: boolean } | null;
  const entradas = Array.isArray(r?.entradas) ? r.entradas.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").map((x) => entrada(sitio, x)) : [];
  return { entradas, cortado: r?.cortado === true };
}

export async function atributos(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string): Promise<EntradaDisco> {
  const r = await fwkDisco(velneo, sitio, "atributos", { RUTA: rutaCompleta(sitio, relativa) });
  return entrada(sitio, (r ?? {}) as Record<string, unknown>);
}

/** ¿Existe? (sin lanzar si no existe). */
export async function existe(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string): Promise<boolean> {
  try {
    await atributos(velneo, sitio, relativa);
    return true;
  } catch (e) {
    if (e instanceof ErrorFicheros && e.codigo === "noExiste") return false;
    throw e;
  }
}

export async function mover(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string, nueva: string): Promise<string> {
  const r = (await fwkDisco(velneo, sitio, "mover", { RUTA: rutaCompleta(sitio, relativa), DESTINO: rutaCompleta(sitio, nueva) })) as { ruta?: string } | null;
  return aRelativa(sitio, String(r?.ruta ?? rutaCompleta(sitio, nueva)));
}

export async function crearDirectorio(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string): Promise<string> {
  await fwkDisco(velneo, sitio, "crearDirectorio", { RUTA: rutaCompleta(sitio, relativa) });
  return relativa;
}

/** Borra un fichero. Con el gestor sin proceso de borrar, no hace nada (y lo dice). */
export async function borrar(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string): Promise<boolean> {
  if (sitio.destino.tipo === "disco") {
    await fwkDisco(velneo, sitio, "borrar", { RUTA: rutaCompleta(sitio, relativa) });
    return true;
  }
  if (!sitio.destino.borrar) return false;
  await procesoGestor(velneo, sitio.destino.borrar, { RUTA: relativa });
  return true;
}

// ---------------------------------------------------------------- subir y bajar

/**
 * Sube un fichero a la ruta (relativa a la carpeta del sitio, o la del gestor). Devuelve la ruta final relativa
 * (la del gestor puede cambiar: RUTA_FINAL).
 */
export async function subir(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string, bytes: Uint8Array, o: { nombre: string; sobrescribir?: boolean; zona?: string }): Promise<string> {
  const max = sitio.documentos.maximoMB * 1024 * 1024;
  if (bytes.length > max) throw new ErrorFicheros(`El fichero pesa ${(bytes.length / 1048576).toFixed(1)} MB; el máximo es ${sitio.documentos.maximoMB} MB`, "tamano");
  if (sitio.destino.tipo === "disco" && !o.sobrescribir && (await existe(velneo, sitio, relativa))) throw new ErrorFicheros(`Ya existe: ${relativa}`, "existe");
  await empezar();
  try {
    return await subirYa(velneo, sitio, relativa, bytes, o.nombre);
  } finally {
    terminar(velneo, sitio.documentos, o.zona ?? "Europe/Madrid");
  }
}

async function subirYa(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string, bytes: Uint8Array, nombreFichero: string): Promise<string> {
  const o = { nombre: nombreFichero };
  const token = nuevoToken();
  const tabla = sitio.documentos.tablaTemporal;
  let alta: { clave: Record<string, string | number>; dir: number } | null = null;
  try {
    // Plain base64, como en el sondeo 9 (la API lo guarda tal cual en el campo objeto binario).
    alta = await velneo.tablas.crear(tabla, { TOKEN: token, NAME: sanearNombreFichero(o.nombre), FICHERO: Buffer.from(bytes).toString("base64") });
  } catch (e) {
    if (e instanceof VelneoError && e.status === 413) throw new ErrorFicheros(`El fichero no cabe en una petición a Velneo: sube el límite del cuerpo en el perfil de la ruta (vAdmin) o baja maximoMB`, "tamano");
    throw e;
  }
  try {
    if (sitio.destino.tipo === "disco") {
      const r = (await fwkDisco(velneo, sitio, "subir", { RUTA: rutaCompleta(sitio, relativa), TOKEN: token })) as { ruta?: string } | null;
      return aRelativa(sitio, String(r?.ruta ?? rutaCompleta(sitio, relativa)));
    }
    const v = await procesoGestor(velneo, sitio.destino.subir, { TOKEN: token, RUTA: relativa });
    return typeof v.RUTA_FINAL === "string" && v.RUTA_FINAL ? v.RUTA_FINAL : relativa;
  } catch (e) {
    // Si el proceso falló, la ficha sigue ahí: se quita ya (no se espera a la purga).
    if (alta) await borrarFicha(velneo, tabla, alta);
    throw e;
  }
}

/** Trae un fichero. El cuerpo es un stream: al terminar (o al cancelarse) se borra la ficha de paso. */
export async function bajar(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string, zona = "Europe/Madrid"): Promise<FicheroBajado> {
  await empezar();
  let entregado = false;
  try {
    const f = await bajarYa(velneo, sitio, relativa, () => terminar(velneo, sitio.documentos, zona));
    entregado = true;
    return f;
  } finally {
    if (!entregado) terminar(velneo, sitio.documentos, zona);
  }
}

async function bajarYa(velneo: ClienteVelneo, sitio: SitioFicheros, relativa: string, alTerminar: () => void): Promise<FicheroBajado> {
  const token = nuevoToken();
  const tabla = sitio.documentos.tablaTemporal;
  if (sitio.destino.tipo === "disco") await fwkDisco(velneo, sitio, "bajar", { RUTA: rutaCompleta(sitio, relativa), TOKEN: token });
  else await procesoGestor(velneo, sitio.destino.bajar, { RUTA: relativa, TOKEN: token });
  const p = await velneo.tablas.listar(tabla, { campos: ["ID", "NAME", "FICHERO"], filtros: [{ campo: "TOKEN", op: "eq", valor: token }], limite: 1 });
  const r = p.registros[0];
  if (!r) throw new ErrorFicheros(`El proceso no ha dejado el fichero en ${tabla}`, "error");
  const clave = { clave: { ID: r.ID as string | number }, dir: Number(r._dir) };
  const url = r.FICHERO;
  const nombre = sanearNombreFichero(r.NAME || relativa.split("/").pop());
  if (typeof url !== "string" || !url) {
    await borrarFicha(velneo, tabla, clave);
    throw new ErrorFicheros("El fichero está vacío", "error");
  }
  const obj = await velneo.objetos.descargarUrl(url);
  // Velneo entrega application/octet-stream: el tipo real sale de la extensión.
  const tipo = obj.contentType && !/octet-stream/.test(obj.contentType) ? obj.contentType : tipoPorNombre(nombre);
  const lector = obj.cuerpo?.getReader();
  let hecho = false;
  const limpiar = () => {
    if (hecho) return;
    hecho = true;
    void borrarFicha(velneo, tabla, clave).finally(alTerminar);
  };
  const cuerpo = new ReadableStream<Uint8Array>({
    async pull(c) {
      if (!lector) {
        limpiar();
        return c.close();
      }
      try {
        const { done, value } = await lector.read();
        if (done) {
          limpiar();
          c.close();
        } else c.enqueue(value);
      } catch (e) {
        limpiar();
        c.error(e);
      }
    },
    cancel(motivo) {
      limpiar();
      return lector?.cancel(motivo);
    },
  });
  return { nombre, tipo, longitud: obj.longitud, cuerpo };
}

async function borrarFicha(velneo: ClienteVelneo, tabla: string, alta: { clave: Record<string, string | number>; dir: number }) {
  try {
    await velneo.tablas.eliminar(tabla, alta.clave.ID !== undefined ? { partes: { ID: alta.clave.ID } } : { dir: alta.dir });
  } catch {
    /* ya no está (el proceso la borró) o la purga la recogerá */
  }
}

// ---------------------------------------------------------------- purga de la tabla temporal

const ultimaPurga = new Map<string, number>();
const CADA_MS = 10 * 60_000;
const VIEJA_MS = 60 * 60_000;

/**
 * Borra las fichas de paso de más de una hora (transferencias cortadas). Como mucho una vez cada 10 minutos por
 * tabla y proceso del servidor, sin hacer esperar a nadie (se lanza y no se espera), y nunca mientras haya una
 * transferencia en curso (se lanza al terminar la última). ALT_TIM lo pone Velneo al dar
 * de alta; sin él, se miran las más antiguas por ID y se dejan en paz las que no se sabe cuándo son.
 */
export function purgarTemporal(velneo: ClienteVelneo, documentos: Documentos, zona = "Europe/Madrid") {
  if (enCurso > 0) return;
  const tabla = documentos.tablaTemporal;
  const ahora = Date.now();
  if ((ultimaPurga.get(tabla) ?? 0) > ahora - CADA_MS) return;
  ultimaPurga.set(tabla, ahora);
  purga = (async () => {
    try {
      const p = await velneo.tablas.listar(tabla, { campos: ["ID", "ALT_TIM"], orden: ["ID"], limite: 50 });
      for (const r of p.registros) {
        const t = fechaVelneo(r.ALT_TIM, zona);
        if (t !== null && t < ahora - VIEJA_MS) await borrarFicha(velneo, tabla, { clave: { ID: r.ID as string | number }, dir: Number(r._dir) });
      }
    } catch {
      /* la purga nunca molesta */
    } finally {
      purga = null;
    }
  })();
}

/** «2026-12-27T13:24:31.000» (hora local de la instancia, sin zona) → ms. Aproximado: la purga solo necesita la hora. */
function fechaVelneo(v: unknown, zona: string): number | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return null;
  const local = Date.parse(`${v.slice(0, 19)}Z`);
  if (Number.isNaN(local)) return null;
  // Desfase de la zona en ese momento (sin dependencias): lo que marca la zona menos lo que marca UTC.
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(local));
  const g = (t: string) => Number(f.find((x) => x.type === t)?.value);
  const enZona = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return local - (enZona - local);
}

export { nuevoToken };
