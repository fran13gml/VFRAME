/**
 * Núcleo HTTP del conector: credencial, timeout, normalización de errores, reintentos y trazas.
 * Solo servidor: la credencial no debe llegar nunca al navegador.
 */
import { errorDeRed, errorDesdeRespuesta, ErrorUsoConector, VelneoError } from "./errores.js";

export type MetodoHttp = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface TrazaPeticion {
  metodo: MetodoHttp;
  /** Ruta relativa a la base, sin credencial (la credencial nunca va en la URL). */
  ruta: string;
  status: number;
  ms: number;
  intento: number;
  requestId?: string | undefined;
}

export interface OpcionesCliente {
  /** URL de la ruta "Apirest instancia", p. ej. https://servidor/fwk_api (con o sin barra final). */
  url: string;
  /** API Key estática (o token OAuth) del perfil de seguridad. Se envía como Bearer. */
  credencial: string;
  /** Milisegundos antes de abortar una petición. Por defecto 15000. */
  timeoutMs?: number;
  /** Reintentos máximos de lecturas ante 429 / 503 / red. Por defecto 2. */
  reintentos?: number;
  /** Se llama tras cada intento (éxito o error). Útil para logs y métricas. */
  alPeticion?: (traza: TrazaPeticion) => void;
  /** Implementación de fetch (tests). Por defecto la global. */
  fetch?: typeof fetch;
  /** Espera entre reintentos (tests). */
  esperar?: (ms: number) => Promise<void>;
}

export interface OpcionesPeticion {
  query?: URLSearchParams | undefined;
  cuerpo?: unknown;
  /** Cabeceras extra (p. ej. If-None-Match). No pueden sustituir a Authorization. */
  cabeceras?: Record<string, string> | undefined;
}

const LECTURAS: ReadonlySet<MetodoHttp> = new Set(["GET", "HEAD"]);
const MAX_ESPERA_MS = 30_000;

export class ClienteHttp {
  readonly base: string;
  readonly origen: string;
  private readonly credencial: string;
  private readonly timeoutMs: number;
  private readonly reintentos: number;
  private readonly alPeticion: ((t: TrazaPeticion) => void) | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly esperar: (ms: number) => Promise<void>;

  constructor(op: OpcionesCliente) {
    if (!op.url) throw new ErrorUsoConector("Falta la URL de la ruta de Velneo");
    if (!op.credencial) throw new ErrorUsoConector("Falta la credencial de Velneo");
    let u: URL;
    try {
      u = new URL(op.url);
    } catch {
      throw new ErrorUsoConector(`URL de Velneo no válida: ${op.url}`);
    }
    // Sin barra final Velneo responde 302: la normalizamos aquí.
    this.base = u.href.endsWith("/") ? u.href : `${u.href}/`;
    this.origen = u.origin;
    this.credencial = op.credencial;
    this.timeoutMs = op.timeoutMs ?? 15_000;
    this.reintentos = op.reintentos ?? 2;
    this.alPeticion = op.alPeticion;
    this.fetchImpl = op.fetch ?? globalThis.fetch.bind(globalThis);
    this.esperar = op.esperar ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /**
   * Convierte una URL devuelta por Velneo (las de campos objeto llegan relativas:
   * "/fwk_api/data/tables/ART_M/records/2/IMG") en una ruta relativa a la base.
   */
  rutaDesdeUrlVelneo(url: string): string {
    const absoluta = new URL(url, this.origen).href;
    if (!absoluta.startsWith(this.base)) {
      throw new ErrorUsoConector(`La URL ${url} no pertenece a la ruta ${this.base}`);
    }
    return absoluta.slice(this.base.length);
  }

  /** Petición que devuelve JSON (o undefined en 204 / HEAD). */
  async json<T>(metodo: MetodoHttp, ruta: string, op: OpcionesPeticion = {}): Promise<T> {
    const resp = await this.enviar(metodo, ruta, op);
    if (resp.status === 204 || metodo === "HEAD") return undefined as T;
    const texto = await resp.text();
    if (!texto) return undefined as T;
    try {
      return JSON.parse(texto) as T;
    } catch {
      throw new VelneoError({
        status: resp.status,
        tipo: "respuesta-invalida",
        mensaje: `Velneo devolvió una respuesta que no es JSON (${resp.headers.get("content-type") ?? "sin tipo"})`,
        metodo,
        ruta,
        requestId: resp.headers.get("x-request-id") ?? undefined,
      });
    }
  }

  /** Petición que devuelve la Response sin leer (descargas en streaming). */
  async crudo(metodo: MetodoHttp, ruta: string, op: OpcionesPeticion = {}): Promise<Response> {
    return this.enviar(metodo, ruta, op);
  }

  private async enviar(metodo: MetodoHttp, ruta: string, op: OpcionesPeticion): Promise<Response> {
    const qs = op.query && [...op.query.keys()].length > 0 ? `?${op.query.toString()}` : "";
    const url = `${this.base}${ruta}${qs}`;
    const rutaTraza = `${ruta}${qs}`;
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.credencial}`,
      accept: "application/json, application/problem+json, */*",
    };
    for (const [k, v] of Object.entries(op.cabeceras ?? {})) {
      if (k.toLowerCase() !== "authorization") headers[k.toLowerCase()] = v;
    }
    let body: string | undefined;
    if (op.cuerpo !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(op.cuerpo);
    }

    const maxIntentos = LECTURAS.has(metodo) ? this.reintentos + 1 : 1;
    for (let intento = 1; ; intento++) {
      const t0 = Date.now();
      let resp: Response;
      try {
        resp = await this.fetchImpl(url, {
          method: metodo,
          headers,
          body: body ?? null,
          redirect: "manual",
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (causa) {
        const err = errorDeRed(metodo, rutaTraza, causa);
        this.trazar({ metodo, ruta: rutaTraza, status: 0, ms: Date.now() - t0, intento });
        if (err.reintentable && intento < maxIntentos) {
          await this.esperar(this.retroceso(intento));
          continue;
        }
        throw err;
      }

      const requestId = resp.headers.get("x-request-id") ?? undefined;
      this.trazar({ metodo, ruta: rutaTraza, status: resp.status, ms: Date.now() - t0, intento, requestId });
      if (resp.ok || resp.status === 304) return resp;

      const err = errorDesdeRespuesta({
        status: resp.status,
        cuerpo: await resp.text().catch(() => ""),
        metodo,
        ruta: rutaTraza,
        requestId,
      });
      if (err.reintentable && intento < maxIntentos) {
        await this.esperar(this.esperaReintento(resp.headers.get("retry-after"), intento));
        continue;
      }
      throw err;
    }
  }

  private retroceso(intento: number): number {
    return Math.min(300 * 2 ** (intento - 1), MAX_ESPERA_MS);
  }

  private esperaReintento(retryAfter: string | null, intento: number): number {
    if (retryAfter) {
      const s = Number(retryAfter);
      if (Number.isFinite(s) && s >= 0) return Math.min(s * 1000, MAX_ESPERA_MS);
      const fecha = Date.parse(retryAfter);
      if (!Number.isNaN(fecha)) return Math.min(Math.max(fecha - Date.now(), 0), MAX_ESPERA_MS);
    }
    return this.retroceso(intento);
  }

  private trazar(t: TrazaPeticion): void {
    if (!this.alPeticion) return;
    try {
      this.alPeticion(t);
    } catch {
      /* un fallo en el log no debe romper la petición */
    }
  }
}
