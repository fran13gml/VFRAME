/**
 * Procesos y búsquedas.
 *
 * Proceso (sondeo 2): POST data/processes/{ID} con {"arguments": {...}} o GET con las variables en la query.
 * Respuesta: { processId, processName, resolvedScope, returnValue, status, variables }.
 * Un argumento desconocido → 400. Las variables vuelven con tipo JSON nativo.
 */
import type { ClienteHttp } from "./cliente-http.js";
import { aPagina, id, normalizarLimite, valorQuery } from "./consulta.js";
import { ErrorUsoConector } from "./errores.js";
import type { ListaVelneo, Pagina, Registro, ResultadoProceso } from "./tipos.js";

export type ValorArgumento = string | number | boolean | null;

export interface OpcionesProceso {
  /** Instancia de datos o de aplicación. Obligatorio si el proceso existe en las dos. */
  ambito?: "data" | "app";
  /**
   * Usar GET (variables en la query). Pensado para procesos de solo lectura usados como fuente de datos.
   * Las acciones usan POST (por defecto).
   */
  soloLectura?: boolean;
  /** Tiempo máximo de la llamada, para procesos largos conocidos (inspector de esquema). */
  timeoutMs?: number;
}

interface RespuestaProceso {
  processId: string;
  processName: string;
  resolvedScope?: string;
  returnValue: unknown;
  status: string;
  variables?: Record<string, unknown>;
}

export class Procesos {
  constructor(private readonly http: ClienteHttp) {}

  /**
   * Ejecuta un proceso. NUNCA se reintenta (podría ejecutarse dos veces).
   * Un 504 significa que el proceso sigue ejecutándose en Velneo (VelneoError.procesoEnCurso).
   */
  async ejecutar(proceso: string, argumentos: Record<string, ValorArgumento> = {}, op: OpcionesProceso = {}): Promise<ResultadoProceso> {
    const ruta = `data/processes/${id(proceso, "Proceso")}`;
    const q = new URLSearchParams();
    if (op.ambito) q.set("scope", op.ambito);
    let r: RespuestaProceso;
    if (op.soloLectura) {
      for (const [k, v] of Object.entries(argumentos)) q.set(id(k, "Variable"), v === null ? "" : valorQuery(v));
      r = await this.http.json<RespuestaProceso>("GET", ruta, { query: q, timeoutMs: op.timeoutMs });
    } else {
      for (const k of Object.keys(argumentos)) id(k, "Variable");
      r = await this.http.json<RespuestaProceso>("POST", ruta, { query: q, cuerpo: { arguments: argumentos }, timeoutMs: op.timeoutMs });
    }
    return {
      idProceso: r.processId,
      nombreProceso: r.processName,
      estado: r.status,
      valorRetorno: r.returnValue ?? null,
      variables: r.variables ?? {},
      ambito: r.resolvedScope,
    };
  }
}

export interface PaginaBusqueda<R> extends Pagina<R> {
  idBusqueda: string | undefined;
  nombreBusqueda: string | undefined;
}

export class Busquedas {
  constructor(private readonly http: ClienteHttp) {}

  /** Ejecuta una búsqueda de Velneo. Sus variables no privadas van como parámetros con su nombre. */
  async ejecutar<R extends Registro = Registro>(
    busqueda: string,
    variables: Record<string, string | number | boolean> = {},
    op: { limite?: number; offset?: number } = {},
  ): Promise<PaginaBusqueda<R>> {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(variables)) {
      if (k === "limit" || k === "offset" || k === "scope") throw new ErrorUsoConector(`Nombre de variable reservado: ${k}`);
      q.set(id(k, "Variable"), valorQuery(v));
    }
    q.set("limit", String(normalizarLimite(op.limite)));
    if (op.offset) q.set("offset", String(op.offset));
    const l = await this.http.json<ListaVelneo<R>>("GET", `data/queries/${id(busqueda, "Búsqueda")}`, { query: q });
    return { ...aPagina(l), idBusqueda: l.queryId, nombreBusqueda: l.queryName };
  }
}
