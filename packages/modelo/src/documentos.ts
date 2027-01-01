/**
 * Ficheros de la app: disco del servidor de Velneo y gestor documental de la solución (claude/DISCO-VIRTUAL.md).
 *
 * `app.json › documentos` declara DÓNDE pueden ir los ficheros y QUIÉN puede leer, escribir o borrar en cada sitio:
 *   - destino `disco`: carpetas compartidas del vServer, servidas por el proceso JavaScript FWK_DISCO (lista blanca
 *     de carpetas en el propio script);
 *   - destino `proceso`: el gestor documental de la solución (S3, Drive, Dropbox, OneDrive…), con procesos de Velneo
 *     propios. Velella nunca habla con esas plataformas ni ve sus credenciales.
 * El fichero viaja SIEMPRE por la tabla temporal (FWK_DISCO_TMP): un registro con el fichero entero en un campo objeto.
 *
 * Aquí solo hay estructura y reglas puras (sin E/S): las usan el validador, el BFF y el editor.
 */
import { z } from "zod";

const idVelneo = z.string().regex(/^[A-Za-z0-9_]+$/, "identificador Velneo: letras, números y _");
/** Nombre de carpeta compartida (el de vAdmin y el de CARPETAS en FWK_DISCO.js). */
export const RE_NOMBRE_CARPETA = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;
const nombreCarpeta = z.string().regex(RE_NOMBRE_CARPETA, "carpeta: letras, números, _ . y - (sin espacios ni /)");
/** Rol de la app, o «*» (todos los roles). */
const rolOTodos = z.string().regex(/^(\*|[a-z][a-zA-Z0-9_]*)$/, "un rol de la app o *");

export const TODOS_LOS_ROLES = "*";

/** Quién puede qué en un sitio de ficheros. Vacío = nadie. «*» = todos los roles. */
export const PermisosFicheros = z.object({
  leer: z.array(rolOTodos).default([TODOS_LOS_ROLES]),
  escribir: z.array(rolOTodos).default([]),
  borrar: z.array(rolOTodos).default([]),
});
export type PermisosFicheros = z.infer<typeof PermisosFicheros>;

export const CarpetaDisco = PermisosFicheros.extend({
  /** Para qué es (se enseña en el editor). */
  descripcion: z.string().optional(),
});
export type CarpetaDisco = z.infer<typeof CarpetaDisco>;

export const DestinoDisco = z.object({
  tipo: z.literal("disco"),
  /** Proceso JavaScript que toca el disco (velneo/FWK_DISCO.js). */
  proceso: idVelneo.default("FWK_DISCO"),
  /** Carpetas compartidas que usa la app (tienen que estar en CARPETAS de FWK_DISCO.js). */
  carpetas: z.record(nombreCarpeta, CarpetaDisco),
});
export type DestinoDisco = z.infer<typeof DestinoDisco>;

export const DestinoProceso = z.object({
  tipo: z.literal("proceso"),
  /** Entrada: TOKEN (registro de la tabla temporal), RUTA. Salida: RUTA_FINAL, ERROR. Borra el registro al terminar. */
  subir: idVelneo,
  /** Entrada: RUTA, TOKEN. Deja el fichero en la tabla temporal con ese TOKEN. Salida: ERROR. */
  bajar: idVelneo,
  /** Entrada: RUTA. Salida: ERROR. Sin él, quitar un documento no borra el fichero. */
  borrar: idVelneo.optional(),
  permisos: PermisosFicheros.default({ leer: [TODOS_LOS_ROLES], escribir: [], borrar: [] }),
  descripcion: z.string().optional(),
});
export type DestinoProceso = z.infer<typeof DestinoProceso>;

export const DestinoFicheros = z.discriminatedUnion("tipo", [DestinoDisco, DestinoProceso]);
export type DestinoFicheros = z.infer<typeof DestinoFicheros>;

/** Máximo de un fichero, en MB. 7 MB ≈ 9,3 MiB en base64: cabe en el cuerpo de 10 MiB por defecto de la API. */
export const MAXIMO_MB_DEFECTO = 7;
/** Tope absoluto: el campo objeto se lee hasta 32 MB; al subir manda el límite del perfil de la ruta en vAdmin. */
export const MAXIMO_MB_TOPE = 30;

export const Documentos = z.object({
  maximoMB: z.number().min(0.1).max(MAXIMO_MB_TOPE).default(MAXIMO_MB_DEFECTO),
  /** Tabla de paso de los ficheros (TOKEN alfa 256 con índice único TOKEN, NAME alfa UTF-8, FICHERO objeto binario, ALT_TIM). */
  tablaTemporal: idVelneo.default("FWK_DISCO_TMP"),
  destinos: z.record(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/, "id: minúscula inicial, letras, números y _"), DestinoFicheros),
  /** Destino que usan los componentes y comandos que no eligen otro. */
  porDefecto: z.string(),
});
export type Documentos = z.infer<typeof Documentos>;

/** Lo que el esquema sabe del disco (FWK_DISCO «carpetas» al actualizar el esquema). */
export interface DiscoEsquema {
  proceso: string;
  carpetas: { nombre: string; existe: boolean; instancias: boolean }[];
}

// ---------------------------------------------------------------- reglas

export type AccionFicheros = "leer" | "escribir" | "borrar";

export function rolPuede(lista: readonly string[] | undefined, rol: string): boolean {
  return !!lista && (lista.includes(TODOS_LOS_ROLES) || lista.includes(rol));
}

/** Destino por id, o el de por defecto. */
export function destinoFicheros(doc: Documentos | undefined, id?: string | null): { id: string; destino: DestinoFicheros } | null {
  if (!doc) return null;
  const clave = id || doc.porDefecto;
  const destino = doc.destinos[clave];
  return destino ? { id: clave, destino } : null;
}

/** Permisos de una carpeta (disco) o del destino (proceso). null si la carpeta no está declarada. */
export function permisosDe(destino: DestinoFicheros, carpeta: string | null | undefined): PermisosFicheros | null {
  if (destino.tipo === "proceso") return destino.permisos;
  return carpeta && Object.prototype.hasOwnProperty.call(destino.carpetas, carpeta) ? destino.carpetas[carpeta]! : null;
}

export function puedeFicheros(destino: DestinoFicheros, carpeta: string | null | undefined, rol: string, accion: AccionFicheros): boolean {
  const p = permisosDe(destino, carpeta);
  return !!p && rolPuede(p[accion], rol);
}

export type RutaNormalizada = { ok: true; partes: string[]; texto: string } | { ok: false; motivo: string };

/**
 * Ruta relativa dentro de una carpeta: «ART_M/4/plano.pdf». Mismas reglas que FWK_DISCO.js (y una más, la
 * longitud): sin rutas absolutas, sin «.» ni «..», sin «\» ni caracteres de control. Las barras repetidas se juntan.
 */
export function normalizarRuta(ruta: unknown, o: { permitirVacia?: boolean } = {}): RutaNormalizada {
  const r = typeof ruta === "string" ? ruta : ruta === null || ruta === undefined ? "" : String(ruta);
  if (r.length > 1024) return { ok: false, motivo: "La ruta es demasiado larga" };
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\\]/.test(r)) return { ok: false, motivo: "La ruta tiene caracteres no válidos" };
  if (/^[A-Za-z]:/.test(r) || r.startsWith("/")) return { ok: false, motivo: "La ruta es relativa a la carpeta: sin «/» ni unidad al principio" };
  const partes = r.split("/").filter((p) => p !== "");
  if (partes.some((p) => p === "." || p === "..")) return { ok: false, motivo: "La ruta no puede subir de carpeta" };
  if (!partes.length && !o.permitirVacia) return { ok: false, motivo: "Falta la ruta del fichero" };
  return { ok: true, partes, texto: partes.join("/") };
}

/** Une una base («ART_M/4») y una ruta relativa a ella. La ruta no puede salir de la base. */
export function rutaDentroDe(base: string, ruta: unknown, o: { permitirVacia?: boolean } = {}): RutaNormalizada {
  const b = normalizarRuta(base, { permitirVacia: true });
  if (!b.ok) return b;
  const r = normalizarRuta(ruta, o);
  if (!r.ok) return r;
  const partes = [...b.partes, ...r.partes];
  return { ok: true, partes, texto: partes.join("/") };
}

/** Ruta completa de disco virtual (la que guarda Velneo, «CARPETA/ART_M/4/plano.pdf») a carpeta + relativa. */
export function partirRutaDisco(completa: unknown): { carpeta: string; relativa: string } | null {
  const n = normalizarRuta(completa);
  if (!n.ok || n.partes.length < 2 || !RE_NOMBRE_CARPETA.test(n.partes[0]!)) return null;
  return { carpeta: n.partes[0]!, relativa: n.partes.slice(1).join("/") };
}

/** Nombre de fichero seguro para el disco y para Velneo: sin barras ni caracteres reservados, recortado. */
export function sanearNombreFichero(nombre: unknown): string {
  const base = String(nombre ?? "")
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (!base) return "fichero";
  if (base.length <= 120) return base;
  const punto = base.lastIndexOf(".");
  const ext = punto > 0 && base.length - punto <= 10 ? base.slice(punto) : "";
  return base.slice(0, 120 - ext.length) + ext;
}

/** Trozo de ruta seguro (una carpeta): como un nombre de fichero, sin puntos al principio. */
const trozo = (v: unknown) => sanearNombreFichero(v).replace(/\//g, "-");

export const PLANTILLA_RUTA_DEFECTO = "{tabla}/{clave}/{nombre}";

/**
 * Ruta de un documento nuevo a partir de su plantilla: {tabla}, {clave}, {nombre}, {base} (nombre sin extensión),
 * {ext}, {fecha} (AAAA-MM-DD), {hora} (HHMMSS), {aleatorio} (8 caracteres). Cada trozo se sanea.
 */
export function rutaDePlantilla(plantilla: string, v: { tabla: string; clave: string | number; nombre: string; ahora?: Date; aleatorio?: string }): RutaNormalizada {
  const nombre = sanearNombreFichero(v.nombre);
  const punto = nombre.lastIndexOf(".");
  const ahora = v.ahora ?? new Date();
  const dos = (n: number) => String(n).padStart(2, "0");
  const valores: Record<string, string> = {
    tabla: trozo(v.tabla),
    clave: trozo(v.clave),
    nombre,
    base: punto > 0 ? nombre.slice(0, punto) : nombre,
    ext: punto > 0 ? nombre.slice(punto + 1) : "",
    fecha: `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`,
    hora: `${dos(ahora.getHours())}${dos(ahora.getMinutes())}${dos(ahora.getSeconds())}`,
    aleatorio: (v.aleatorio ?? Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/gi, "").slice(0, 8) || "x",
  };
  const texto = (plantilla || PLANTILLA_RUTA_DEFECTO).replace(/\{(\w+)\}/g, (m, k: string) => valores[k] ?? m);
  if (/\{\w+\}/.test(texto)) return { ok: false, motivo: `La plantilla tiene un hueco desconocido: ${/\{\w+\}/.exec(texto)![0]}` };
  return normalizarRuta(texto);
}

/** Huecos que admite la plantilla de ruta (para el validador y el editor). */
export const HUECOS_PLANTILLA = ["tabla", "clave", "nombre", "base", "ext", "fecha", "hora", "aleatorio"] as const;

/** Tipo MIME por extensión (para abrir en el navegador lo que Velneo entrega como application/octet-stream). */
export function tipoPorNombre(nombre: string): string {
  const ext = nombre.toLowerCase().split(".").pop() ?? "";
  return (
    {
      pdf: "application/pdf",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
      txt: "text/plain; charset=utf-8",
      csv: "text/csv; charset=utf-8",
      json: "application/json",
      xml: "application/xml",
      html: "text/html; charset=utf-8",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ppt: "application/vnd.ms-powerpoint",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      zip: "application/zip",
      mp4: "video/mp4",
      mp3: "audio/mpeg",
    } as Record<string, string>
  )[ext] ?? "application/octet-stream";
}

/** Se puede enseñar dentro del navegador sin riesgo (no HTML ni SVG: podrían ejecutar código en el origen de la app). */
export function seVeEnNavegador(tipo: string): boolean {
  return /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain|text\/csv)/.test(tipo);
}

/** ¿Encaja un fichero con un filtro de tipos estilo <input accept>? («image/*,.pdf»). Vacío = cualquiera. */
export function tipoAceptado(filtro: string | undefined, nombre: string, tipo: string): boolean {
  const partes = (filtro ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (!partes.length) return true;
  const n = nombre.toLowerCase();
  const t = tipo.toLowerCase();
  return partes.some((p) => (p.startsWith(".") ? n.endsWith(p) : p.endsWith("/*") ? t.startsWith(p.slice(0, -1)) : t === p));
}
