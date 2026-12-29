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
import { enriquecerConInspector, huellaInspector, huellaTablaInspector, leerInspector, type EsquemaInspector, type HuellaRapida } from "./inspector.js";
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
  /** Releerlo todo aunque la huella rápida diga que no ha cambiado nada. */
  forzar?: boolean;
}

/** Resultado de la importación: el lock y lo que ha pasado (para avisar en el editor). */
export interface ResumenImportacion {
  /** true = Velneo no ha cambiado: se devuelve el lock anterior tal cual. */
  sinCambios: boolean;
  /** Tablas cuyo schema se ha releído (nuevas o cambiadas); el resto se reutiliza del lock anterior. */
  releidas: string[];
  nuevas: string[];
  quitadas: string[];
  /** Milisegundos por paso. */
  tiempos: Record<string, number>;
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

async function leerOpenApiConEtag(cliente: ClienteVelneo, etagAnterior: string | null | undefined, soloComprobar = false): Promise<OpenApiLeido> {
  const resp = await cliente.http.crudo("GET", "openapi.json", {
    cabeceras: etagAnterior ? { "If-None-Match": etagAnterior } : undefined,
  });
  const etag = resp.headers.get("etag");
  if (resp.status === 304) {
    await resp.body?.cancel();
    return { etag: etag ?? etagAnterior ?? null, sinCambios: true, doc: null };
  }
  if (soloComprobar) {
    await resp.body?.cancel();
    return { etag, sinCambios: false, doc: null };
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
  return (await importarEsquemaConResumen(op)).esquema;
}

/** Comprobación barata (~1 s): ¿ha cambiado algo en Velneo desde el lock? null = no se puede saber (inspector < 1.2). */
export async function hayCambiosEnVelneo(op: Pick<OpcionesImportar, "diseno" | "roles" | "anterior">): Promise<boolean | null> {
  if (!op.anterior?.inspector?.huella) return null;
  const rapida = await huellaInspector(op.diseno);
  if (!rapida) return null;
  if (rapida.huella !== op.anterior.inspector.huella) return true;
  for (const [rol, cliente] of [[ROL_DISENO, op.diseno] as const, ...Object.entries(op.roles ?? {})]) {
    const previo = op.anterior.roles[rol];
    if (!previo) return true;
    const leido = await leerOpenApiConEtag(cliente, previo.etag, true);
    if (!leido.sinCambios) return true;
  }
  return false;
}

export async function importarEsquemaConResumen(op: OpcionesImportar): Promise<{ esquema: EsquemaLock; resumen: ResumenImportacion }> {
  const { diseno } = op;
  const n = op.concurrencia ?? 8;
  const progreso = op.alProgreso ?? (() => {});
  const avisos: AvisoEsquema[] = [];
  const tiempos: Record<string, number> = {};
  const medir = async <T,>(paso: string, f: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    try {
      return await f();
    } finally {
      tiempos[paso] = Date.now() - t0;
    }
  };
  const anterior = op.anterior;

  // 0. Huella rápida (inspector 1.2) y permisos (OpenAPI con etag): si nada ha cambiado, no se relee nada.
  let rapida: HuellaRapida | null = null;
  if (op.inspector !== false) {
    try {
      rapida = await medir("huella", () => huellaInspector(diseno));
    } catch (e) {
      avisos.push({ codigo: "INSPECTOR_FALLO", objeto: "FWK_INSPECTOR", mensaje: textoError(e) });
    }
  }
  const roles: Record<string, PermisosRol> = {};
  const todos: [string, ClienteVelneo][] = [[ROL_DISENO, diseno], ...Object.entries(op.roles ?? {})];
  let procesos = anterior?.procesos ?? [];
  let busquedas = anterior?.busquedas ?? [];
  let titulo: string | null = anterior?.origen.titulo ?? null;
  let version: string | null = anterior?.origen.version ?? null;
  let permisosSinCambios = true;
  await medir("permisos", async () => {
    for (const [rol, cliente] of todos) {
      progreso(`Permisos del rol "${rol}" (openapi.json)…`);
      const previo = anterior?.roles[rol];
      const leido = await leerOpenApiConEtag(cliente, previo?.etag);
      if (leido.sinCambios && previo) {
        roles[rol] = { ...previo, etag: leido.etag };
        continue;
      }
      permisosSinCambios = false;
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
  });
  const mismosRoles = !!anterior && Object.keys(anterior.roles).sort().join() === Object.keys(roles).sort().join();
  if (!op.forzar && anterior && rapida && anterior.inspector?.huella === rapida.huella && permisosSinCambios && mismosRoles) {
    progreso("Sin cambios en Velneo.");
    return { esquema: anterior, resumen: { sinCambios: true, releidas: [], nuevas: [], quitadas: [], tiempos } };
  }

  // 1. Catálogo de tablas y el inspector a la vez (son independientes).
  progreso("Leyendo el catálogo de tablas y el inspector…");
  let ins: EsquemaInspector | null = null;
  const [catalogo] = await Promise.all([
    medir("catalogo", () => diseno.tablas.catalogo()),
    op.inspector === false
      ? Promise.resolve()
      : medir("inspector", async () => {
          try {
            ins = await leerInspector(diseno, { alProgreso: progreso, rapida });
          } catch (e) {
            avisos.push({ codigo: "INSPECTOR_FALLO", objeto: "FWK_INSPECTOR", mensaje: textoError(e) });
          }
        }),
  ]);
  const insLeido = ins as EsquemaInspector | null;

  // 2. Schema de cada tabla: solo las nuevas o las que el inspector dice que han cambiado (si no, la del lock).
  const huellaIns = new Map((insLeido?.tablas ?? []).map((t) => [t.id, huellaTablaInspector(t)]));
  const previas = new Map((anterior?.tablas ?? []).map((t) => [t.id, t]));
  const reutilizable = (id: string) => {
    const p = previas.get(id);
    return !op.forzar && !!p?.huellaInspector && huellaIns.get(id) === p.huellaInspector ? p : null;
  };
  const aLeer = catalogo.filter((t) => !reutilizable(t.id));
  progreso(aLeer.length === catalogo.length ? `${catalogo.length} tablas; leyendo su estructura…` : `${catalogo.length} tablas: ${aLeer.length} nuevas o cambiadas, el resto sin cambios`);
  let hechas = 0;
  const tablasLeidas = await medir("tablas", () =>
    enParalelo(catalogo, n, async (t): Promise<TablaEsquema | null> => {
      const p = reutilizable(t.id);
      if (p) return structuredClone(p);
      try {
        const s = await conReintentos(() => diseno.tablas.esquema(t.id));
        return traducirTabla(s, t.nombre);
      } catch (e) {
        // Una tabla que está en el catálogo pero no se pudo leer (tiempo de espera, vServer ocupado) NO desaparece del
        // esquema: se conserva la del lock anterior. Si no, un fallo pasajero «borraba» tablas que siguen existiendo
        // (visto en Velneo real, 2026-12-28) y rompía la validación de las páginas que las usan.
        const previa = previas.get(t.id);
        avisos.push({ codigo: "SCHEMA_ILEGIBLE", objeto: t.id, mensaje: `${textoError(e)}${previa ? " (se conserva la estructura anterior)" : ""}` });
        return previa ? structuredClone(previa) : null;
      } finally {
        if (++hechas % 50 === 0 && aLeer.length > 50) progreso(`  ${hechas}/${catalogo.length} tablas`);
      }
    }),
  );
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

  // 4. Inspector: relaciones, plurales, lógica de Velneo… sobre las tablas (las reutilizadas también: es idempotente).
  let inspector: EsquemaLock["inspector"] = null;
  if (insLeido) {
    enriquecerConInspector(tablas, insLeido, avisos);
    inspector = { contrato: insLeido.contrato, huella: insLeido.huella, generado: insLeido.generado };
  } else if (op.inspector !== false && !avisos.some((a) => a.codigo === "INSPECTOR_FALLO")) {
    avisos.push({ codigo: "INSPECTOR_NO_INSTALADO", objeto: "FWK_INSPECTOR", mensaje: "Sin inspector: los punteros no saben su tabla maestra y no hay plurales (PLAN-VERSION-INTERNA.md §3)" });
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
  const esquema: EsquemaLock = { ...base, generado: (op.ahora?.() ?? new Date()).toISOString(), huella: calcularHuella(base), inspector, disco };
  const ids = new Set(tablas.map((t) => t.id));
  const resumen: ResumenImportacion = {
    sinCambios: false,
    releidas: aLeer.map((t) => t.id).filter((id) => ids.has(id)),
    nuevas: tablas.filter((t) => !previas.has(t.id)).map((t) => t.id),
    quitadas: [...previas.keys()].filter((id) => !ids.has(id)),
    tiempos,
  };
  return { esquema, resumen };
}
