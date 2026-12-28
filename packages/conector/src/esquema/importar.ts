/**
 * Importador de esquema: recorre la instancia y genera esquema.lock.json.
 *
 * 1. data/tables → catálogo.
 * 2. data/tables/{T}/schema de todas, en paralelo (8 por defecto).
 * 3. data/static-tables + ítems.
 * 4. openapi.json de la credencial de diseño y de cada rol, con If-None-Match → permisos, procesos y búsquedas.
 * 5. Inspector de esquema (FWK_INSPECTOR), si está instalado: enlaces, plurales, subtipos, partes de índices.
 * 6. Huella SHA-256 de la estructura.
 * Un fallo en una tabla no detiene la importación: queda en `avisos`.
 */
import { createHash } from "node:crypto";
import { VelneoError } from "../errores.js";
import type { ClienteVelneo } from "../index.js";
import { enriquecerConInspector, leerInspector } from "./inspector.js";
import { leerDisco } from "./disco.js";
import { leerOpenApi, traducirTabla, type OpenApiInstancia } from "./traducir.js";
import { FORMATO_ESQUEMA, type AvisoEsquema, type EsquemaLock, type PermisosRol, type TablaEsquema, type TablaEstaticaEsquema } from "./tipos.js";

export interface OpcionesImportar {
  /** Credencial de diseño (perfil con acceso completo): define qué existe. */
  diseno: ClienteVelneo;
  /** Credenciales de los roles de la app: definen qué puede usar cada uno. */
  roles?: Record<string, ClienteVelneo>;
  /** Lock anterior: reutiliza los OpenAPI que no cambiaron (304). */
  anterior?: EsquemaLock | undefined;
  /** Peticiones simultáneas de schema/ítems. Por defecto 8. */
  concurrencia?: number;
  alProgreso?: (mensaje: string) => void;
  /** Reloj (tests). */
  ahora?: () => Date;
  /** Usar el inspector de esquema si está instalado. Por defecto sí; false para importaciones rápidas. */
  inspector?: boolean;
  /** Proceso del disco del servidor a consultar si está en el esquema (DISCO-VIRTUAL.md). Por defecto FWK_DISCO. */
  procesoDisco?: string;
}

export const ROL_DISENO = "diseno";

async function enParalelo<T, R>(items: readonly T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, trabajador));
  return out;
}

function textoError(e: unknown): string {
  return e instanceof VelneoError ? `${e.status}: ${e.mensaje}` : e instanceof Error ? e.message : String(e);
}

interface OpenApiLeido {
  etag: string | null;
  sinCambios: boolean;
  doc: OpenApiInstancia | null;
}

async function leerOpenApiConEtag(cliente: ClienteVelneo, etagAnterior: string | null | undefined): Promise<OpenApiLeido> {
  const resp = await cliente.http.crudo("GET", "openapi.json", {
    cabeceras: etagAnterior ? { "If-None-Match": etagAnterior } : undefined,
  });
  const etag = resp.headers.get("etag");
  if (resp.status === 304) {
    await resp.body?.cancel();
    return { etag: etag ?? etagAnterior ?? null, sinCambios: true, doc: null };
  }
  return { etag, sinCambios: false, doc: (await resp.json()) as OpenApiInstancia };
}

export function calcularHuella(e: Omit<EsquemaLock, "huella" | "generado">): string {
  const roles = Object.fromEntries(
    Object.keys(e.roles)
      .sort()
      .map((r) => {
        const { etag: _etag, ...resto } = e.roles[r]!;
        return [r, resto];
      }),
  );
  const canonico = JSON.stringify({
    formato: e.formato,
    tablas: e.tablas,
    tablasEstaticas: e.tablasEstaticas,
    procesos: e.procesos,
    busquedas: e.busquedas,
    roles,
  });
  return `sha256:${createHash("sha256").update(canonico).digest("hex")}`;
}

/** Reintenta una lectura que falla por algo pasajero (2 reintentos, 0,6 s y 1,8 s). Los errores de permisos no. */
async function conReintentos<T>(f: () => Promise<T>, esperas: readonly number[] = [600, 1800]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      const estado = (e as { estado?: number; status?: number }).estado ?? (e as { status?: number }).status;
      if (i >= esperas.length || estado === 401 || estado === 403 || estado === 404) throw e;
      await new Promise((r) => setTimeout(r, esperas[i]));
    }
  }
}

export async function importarEsquema(op: OpcionesImportar): Promise<EsquemaLock> {
  const { diseno } = op;
  const n = op.concurrencia ?? 8;
  const progreso = op.alProgreso ?? (() => {});
  const avisos: AvisoEsquema[] = [];

  // 1–2. Tablas y su schema
  const catalogo = await diseno.tablas.catalogo();
  progreso(`${catalogo.length} tablas; leyendo su estructura…`);
  let hechas = 0;
  const tablasLeidas = await enParalelo(catalogo, n, async (t): Promise<TablaEsquema | null> => {
    try {
      const s = await conReintentos(() => diseno.tablas.esquema(t.id));
      return traducirTabla(s, t.nombre);
    } catch (e) {
      // Una tabla que está en el catálogo pero no se pudo leer (tiempo de espera, vServer ocupado) NO desaparece del
      // esquema: se conserva la del lock anterior. Si no, un fallo pasajero «borraba» tablas que siguen existiendo
      // (visto en Velneo real, 2026-12-28) y rompía la validación de las páginas que las usan.
      const previa = op.anterior?.tablas.find((x) => x.id === t.id);
      avisos.push({ codigo: "SCHEMA_ILEGIBLE", objeto: t.id, mensaje: `${textoError(e)}${previa ? " (se conserva la estructura anterior)" : ""}` });
      return previa ?? null;
    } finally {
      if (++hechas % 50 === 0) progreso(`  ${hechas}/${catalogo.length} tablas`);
    }
  });
  const tablas = tablasLeidas.filter((t): t is TablaEsquema => t !== null).sort((a, b) => a.id.localeCompare(b.id));

  // 3. Tablas estáticas
  const estaticasCat = await diseno.estaticas.catalogo();
  progreso(`${estaticasCat.length} tablas estáticas…`);
  const estaticasLeidas = await enParalelo(estaticasCat, n, async (t): Promise<TablaEstaticaEsquema | null> => {
    try {
      return { id: t.id, nombre: t.nombre, items: await conReintentos(() => diseno.estaticas.items(t.id)) };
    } catch (e) {
      const previa = op.anterior?.tablasEstaticas.find((x) => x.id === t.id);
      avisos.push({ codigo: "ESTATICA_ILEGIBLE", objeto: t.id, mensaje: `${textoError(e)}${previa ? " (se conserva la anterior)" : ""}` });
      return previa ?? null;
    }
  });
  const tablasEstaticas = estaticasLeidas.filter((t): t is TablaEstaticaEsquema => t !== null).sort((a, b) => a.id.localeCompare(b.id));

  // 4. OpenAPI: diseño + roles
  const roles: Record<string, PermisosRol> = {};
  const todos: [string, ClienteVelneo][] = [[ROL_DISENO, diseno], ...Object.entries(op.roles ?? {})];
  let procesos = op.anterior?.procesos ?? [];
  let busquedas = op.anterior?.busquedas ?? [];
  let titulo: string | null = op.anterior?.origen.titulo ?? null;
  let version: string | null = op.anterior?.origen.version ?? null;

  for (const [rol, cliente] of todos) {
    progreso(`Permisos del rol "${rol}" (openapi.json)…`);
    const previo = op.anterior?.roles[rol];
    const leido = await leerOpenApiConEtag(cliente, previo?.etag);
    if (leido.sinCambios && previo) {
      roles[rol] = { ...previo, etag: leido.etag };
      continue;
    }
    if (!leido.doc) throw new Error(`openapi.json de "${rol}" sin cambios pero sin lock anterior`);
    const r = leerOpenApi(leido.doc);
    roles[rol] = { etag: leido.etag, ...r.permisos };
    if (rol === ROL_DISENO) {
      procesos = r.procesos;
      busquedas = r.busquedas;
      titulo = leido.doc.info?.title ?? null;
      version = leido.doc.info?.version ?? null;
    }
  }

  // 5. Inspector (opcional): un fallo no tumba la importación, queda en avisos.
  let inspector: EsquemaLock["inspector"] = null;
  if (op.inspector !== false) {
    try {
      const ins = await leerInspector(diseno, { alProgreso: progreso });
      if (ins) {
        enriquecerConInspector(tablas, ins, avisos);
        inspector = { contrato: ins.contrato, huella: ins.huella, generado: ins.generado };
      } else {
        avisos.push({ codigo: "INSPECTOR_NO_INSTALADO", objeto: "FWK_INSPECTOR", mensaje: "Sin inspector: los punteros no saben su tabla maestra y no hay plurales (PLAN-VERSION-INTERNA.md §3)" });
      }
    } catch (e) {
      avisos.push({ codigo: "INSPECTOR_FALLO", objeto: "FWK_INSPECTOR", mensaje: textoError(e) });
    }
  }

  // 6. Disco del servidor (opcional): carpetas de la lista blanca de FWK_DISCO.js.
  let disco: EsquemaLock["disco"] = null;
  const procesoDisco = op.procesoDisco ?? "FWK_DISCO";
  if (procesos.some((p) => p.id === procesoDisco)) {
    try {
      disco = await leerDisco(diseno, procesoDisco);
      if (!disco) avisos.push({ codigo: "DISCO_ANTIGUO", objeto: procesoDisco, mensaje: "El proceso no devuelve sus carpetas: pega la versión actual de FWK_DISCO.js" });
    } catch (e) {
      avisos.push({ codigo: "DISCO_FALLO", objeto: procesoDisco, mensaje: textoError(e) });
    }
  }

  // Coherencia: tablas que el OpenAPI de diseño ve pero schema no pudo leer
  for (const t of Object.keys(roles[ROL_DISENO]?.tablas ?? {})) {
    if (!tablas.some((x) => x.id === t) && !avisos.some((a) => a.objeto === t)) {
      avisos.push({ codigo: "TABLA_SIN_SCHEMA", objeto: t, mensaje: "Aparece en el OpenAPI pero no en data/tables" });
    }
  }

  const base: Omit<EsquemaLock, "huella" | "generado"> = {
    formato: FORMATO_ESQUEMA,
    origen: { url: diseno.http.base, titulo, version },
    tablas,
    tablasEstaticas,
    procesos,
    busquedas,
    roles,
    avisos: avisos.sort((a, b) => a.objeto.localeCompare(b.objeto)),
  };
  return { ...base, generado: (op.ahora?.() ?? new Date()).toISOString(), huella: calcularHuella(base), inspector, disco };
}
