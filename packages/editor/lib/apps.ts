/**
 * Apps del espacio: listar, crear (con su conexión de desarrollo) y probar la conexión. Lo que se guarda va al
 * almacén (`almacenes.ts`); la carpeta de trabajo del modo ficheros está en `carpetas.ts`.
 *
 * Las claves solo se guardan en los secretos de la app (en modo ficheros, su .env). Nunca se devuelven al navegador.
 */
import "server-only";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fetchDeConexion } from "@velneo-builder/conector/certificado";
import { crearCliente, diagnosticarConexion, importarEsquema, VelneoError, type ClienteVelneo, type PasoDiagnostico } from "@velneo-builder/conector";
import { VERSION_MODELO } from "@velneo-builder/modelo";
import { almacenes, type ResumenApp } from "./almacenes";
import { carpetaApps, carpetaDe } from "./carpetas";
import { formatoEnv } from "./env";
import { appActivaFicheros, FICHERO_ACTIVA } from "./ficheros";
import { paginasDePlantilla } from "./plantillas";

export { carpetaApps, carpetaDe, FICHERO_ACTIVA };
export type { ResumenApp };

/** Las apps del espacio (en modo ficheros, de la carpeta de trabajo). */
export const listarApps = () => almacenes().apps.listar();
/** La app que sigue la vista previa local (solo modo ficheros). */
export const appActiva = appActivaFicheros;
/** Anota la app abierta: el runtime (vista previa) pasa a servir esa. */
export const marcarActiva = (id: string) => almacenes().apps.marcarActiva(id);

/** "Gestión de pedidos" → "gestion-de-pedidos". */
export function idDeNombre(nombre: string): string {
  return (
    nombre
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "app"
  );
}

export async function idLibreApp(nombre: string): Promise<string> {
  const base = idDeNombre(nombre);
  let id = base;
  for (let n = 2; await almacenes().apps.existe(id); n++) id = `${base}-${n}`;
  return id;
}

// ---------------------------------------------------------------- conexión

export interface DatosConexion {
  url: string;
  clave: string;
  /** El vServer usa su certificado propio (autofirmado): no comprobarlo. Solo pruebas. */
  certificadoPropio: boolean;
}

export type ResultadoConexion =
  | { ok: true; instancia: string | null; version: string | null; tablas: number; procesos: number; busquedas: number; pasos: PasoDiagnostico[] }
  | { ok: false; mensaje: string; detalle?: string; pasos?: PasoDiagnostico[] };

export function normalizarUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function cliente(d: DatosConexion, f?: typeof fetch, timeoutMs = 20_000): ClienteVelneo {
  // Certificado propio del vServer: solo para ESTA conexión (conector/certificado), nunca para todo el proceso.
  const g = f ?? fetchDeConexion(secretosDeConexion(d));
  return crearCliente({ url: normalizarUrl(d.url), credencial: d.clave.trim(), timeoutMs, reintentos: 0, ...(g ? { fetch: g } : {}) });
}

/** Explica un fallo de conexión en palabras de desarrollador Velneo. */
export function explicarFallo(e: unknown, certificadoPropio: boolean): { mensaje: string; detalle: string } {
  const detalle = e instanceof VelneoError ? `${e.status} ${e.mensaje}` : e instanceof Error ? `${e.message}${e.cause instanceof Error ? ` (${e.cause.message})` : ""}` : String(e);
  if (e instanceof VelneoError) {
    if (e.status === 401 || e.status === 403) return { mensaje: "Velneo rechaza la clave. Revisa la API Key del perfil de seguridad.", detalle };
    if (e.status === 404) return { mensaje: "No hay una ruta «Apirest instancia» en esa dirección. Revisa la última parte (p. ej. /fwk_api).", detalle };
    if (e.status === 503) return { mensaje: "Velneo responde, pero no hay licencias de ejecución libres (503). Cierra enganches en vAdmin y vuelve a probar.", detalle };
    return { mensaje: `Velneo responde con un error (${e.status}).`, detalle };
  }
  if (/certificate|self.signed|CERT_|UNABLE_TO_VERIFY/i.test(detalle) && !certificadoPropio)
    return { mensaje: "El vServer usa un certificado propio. Marca «Certificado propio del vServer» (solo para pruebas).", detalle };
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|timeout|aborted/i.test(detalle)) return { mensaje: "No se llega al servidor. Revisa la dirección y el puerto, y que vServer esté en marcha.", detalle };
  return { mensaje: "No se ha podido conectar.", detalle };
}

/** Prueba la conexión paso a paso (conector › diagnosticarConexion). No guarda nada. */
export async function probarConexion(d: DatosConexion, f?: typeof fetch): Promise<ResultadoConexion> {
  const g = f ?? fetchDeConexion(secretosDeConexion(d));
  const r = await diagnosticarConexion({ url: normalizarUrl(d.url), credencial: d.clave, timeoutMs: 20_000, ...(g ? { fetch: g } : {}) });
  if (!r.ok) {
    const fallo = r.pasos.find((p) => p.estado === "error");
    return { ok: false, mensaje: fallo?.mensaje ?? "No se ha podido conectar", ...(fallo?.detalle ? { detalle: fallo.detalle } : {}), pasos: r.pasos };
  }
  const p = r.permisos;
  return { ok: true, instancia: r.instancia, version: r.version, tablas: p ? Object.keys(p.tablas).length : 0, procesos: p?.procesos.length ?? 0, busquedas: p?.busquedas.length ?? 0, pasos: r.pasos };
}

// ---------------------------------------------------------------- crear

export interface DatosNuevaApp extends DatosConexion {
  nombre: string;
}

/** La conexión de desarrollo de una app nueva (lo que va a su .env). */
export function secretosDeConexion(d: DatosConexion): Record<string, string> {
  return { VELNEO_URL: normalizarUrl(d.url), VELNEO_KEY: d.clave.trim(), ...(d.certificadoPropio ? { VELNEO_CERTIFICADO: "sin-comprobar" } : {}) };
}

/** Contenido del .env de una app nueva. */
export const contenidoEnv = (d: DatosConexion): string => formatoEnv(secretosDeConexion(d));

/**
 * Crea la app: app.json, página «Inicio» en blanco, conexión de desarrollo y esquema de la instancia.
 * Si algo falla, no queda nada a medias (lo garantiza el almacén).
 */
export async function crearApp(d: DatosNuevaApp, f?: typeof fetch): Promise<{ ok: true; id: string; avisos: number } | { ok: false; mensaje: string; detalle?: string }> {
  const nombre = d.nombre.trim();
  if (!nombre) return { ok: false, mensaje: "Escribe el nombre de la app" };
  const id = await idLibreApp(nombre);
  try {
    const c = cliente(d, f, 60_000);
    const esquema = await importarEsquema({ diseno: c, roles: { admin: c } });
    const [inicio] = paginasDePlantilla({ tipo: "blanco", titulo: "Inicio", id: "inicio", ruta: "/inicio" }, []);
    await almacenes().apps.crear(id, {
      app: { modelo: VERSION_MODELO, id, nombre, version: "0.1.0", inicio: "inicio", roles: [{ id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" }] },
      paginas: [{ fichero: "paginas/inicio.json", datos: inicio as unknown as Record<string, unknown> }],
      esquema,
      secretos: secretosDeConexion(d),
    });
    return { ok: true, id, avisos: esquema.avisos.length };
  } catch (e) {
    return { ok: false, ...explicarFallo(e, d.certificadoPropio) };
  }
}

/** Copia a la carpeta de trabajo una app que ya existe en otra carpeta (p. ej. C:\VFRAME\ejemplos\articulos). */
export async function copiarApp(origen: string): Promise<{ ok: true; id: string } | { ok: false; mensaje: string }> {
  // Solo modo ficheros: con la nube, las apps se importan subiendo su carpeta (N1.4).
  if ((process.env.VFRAME_ALMACEN ?? "ficheros") !== "ficheros") return { ok: false, mensaje: "En la nube, las apps se importan desde «Importar app»" };
  const dirOrigen = resolve(origen.trim().replace(/^"|"$/g, ""));
  if (!existsSync(join(dirOrigen, "app.json"))) return { ok: false, mensaje: `No hay app.json en ${dirOrigen}` };
  if (dirOrigen.startsWith(carpetaApps())) return { ok: false, mensaje: "Esa app ya está en la carpeta de trabajo" };
  const id = await idLibreApp(basename(dirOrigen));
  mkdirSync(carpetaApps(), { recursive: true });
  cpSync(dirOrigen, carpetaDe(id), { recursive: true, filter: (s) => !/node_modules|\.git$/.test(s) });
  return { ok: true, id };
}
