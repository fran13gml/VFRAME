/**
 * Núcleo HTTP del conector: credencial, timeout, normalización de errores, reintentos y trazas.
 * Solo servidor: la credencial no debe llegar nunca al navegador.
 */
import { Cortacircuitos, cortacircuitosDe, type OpcionesCortacircuitos } from "./cortacircuitos.js";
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
  /**
   * Tiempo total de una LECTURA, reintentos incluidos. Por defecto 10000. Las escrituras y los procesos no se
   * cortan antes de `timeoutMs`: cortarlos no los para en Velneo y solo confundiría.
   */
  plazoLecturaMs?: number;
  /**
   * Momento (epoch ms) a partir del cual no tiene sentido seguir leyendo: el plazo de la página que se está
   * pintando. Se consulta en cada lectura; undefined = sin plazo propio.
   */
  plazo?: () => number | undefined;
  /**
   * Cortacircuitos (ver cortacircuitos.ts). Por defecto, uno compartido por URL base. `false` lo quita (tests);
   * unas opciones crean uno compartido con ellas.
   */
  cortacircuitos?: Cortacircuitos | OpcionesCortacircuitos | false;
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
  /** Tiempo máximo de ESTA petición (p. ej. el inspector de esquema, ~20 s con vERP). Por defecto el del cliente. */
  timeoutMs?: number | undefined;
}

const LECTURAS: ReadonlySet<MetodoHttp> = new Set(["GET", "HEAD"]);
const MAX_ESPERA_MS = 30_000;
/** Un intento cortado antes de esto (por el plazo de la página) no dice nada de si Velneo está caído. */
const ESPERA_QUE_CUENTA_MS = 3_000;

function caido(metodo: string, ruta: string, ms: number): VelneoError {
  const s = Math.ceil(ms / 1000);
  return new VelneoError({
    status: 503,
    tipo: "velneo-caido",
    mensaje: `Velneo no responde: tras varios fallos seguidos se ha dejado de insistir. Se vuelve a probar en ${s} s`,
    metodo,
    ruta,
    sinReintento: true,
  });
}

function sinTiempo(metodo: string, ruta: string): VelneoError {
  return new VelneoError({ status: 0, tipo: "plazo", mensaje: "Velneo tarda demasiado: estos datos no han llegado a tiempo", metodo, ruta, sinReintento: true });
}

export class ClienteHttp {
  readonly base: string;
  readonly origen: string;
  private readonly credencial: string;
  private readonly timeoutMs: number;
  private readonly plazoLecturaMs: number;
  private readonly plazo: (() => number | undefined) | undefined;
  readonly cortacircuitos: Cortacircuitos | null;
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
    this.plazoLecturaMs = op.plazoLecturaMs ?? 10_000;
    this.plazo = op.plazo;
    this.cortacircuitos =
      op.cortacircuitos === false ? null : op.cortacircuitos instanceof Cortacircuitos ? op.cortacircuitos : cortacircuitosDe(this.base, op.cortacircuitos ?? {});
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
      const html = /html/i.test(resp.headers.get("content-type") ?? "") || /^\s*</.test(texto);
      throw new VelneoError({
        status: resp.status,
        tipo: "respuesta-invalida",
        mensaje: html
          ? "La dirección devuelve una página web, no la API de Velneo. Revisa la URL: ¿un proxy, un portal o una ruta equivocada?"
          : `Velneo devolvió una respuesta que no es JSON (${resp.headers.get("content-type") ?? "sin tipo"})`,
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

    const lectura = LECTURAS.has(metodo);
    const maxIntentos = lectura ? this.reintentos + 1 : 1;
    // Las lecturas tienen un plazo total (el suyo y el de la página, el que acabe antes).
    const pagina = lectura ? this.plazoActual() : undefined;
    const limite = lectura ? Math.min(Date.now() + this.plazoLecturaMs, pagina ?? Infinity) : Infinity;
    const cc = this.cortacircuitos;
    const tope = op.timeoutMs ?? this.timeoutMs;
    for (let intento = 1; ; intento++) {
      const paso = cc?.pasar() ?? { ok: true };
      if (!paso.ok) throw caido(metodo, rutaTraza, paso.reintentarEnMs);
      const restante = limite - Date.now();
      if (restante <= 0) {
        cc?.liberar();
        throw sinTiempo(metodo, rutaTraza);
      }
      const espera = Math.min(tope, restante);
      const t0 = Date.now();
      let resp: Response;
      try {
        resp = await this.fetchImpl(url, {
          method: metodo,
          headers,
          body: body ?? null,
          redirect: "manual",
          signal: AbortSignal.timeout(espera),
        });
      } catch (causa) {
        let err = errorDeRed(metodo, rutaTraza, causa);
        const ms = Date.now() - t0;
        this.trazar({ metodo, ruta: rutaTraza, status: 0, ms, intento });
        if (err.tipo === "certificado") cc?.liberar();
        else if (err.tipo !== "timeout" || ms >= Math.min(ESPERA_QUE_CUENTA_MS, tope)) cc?.fallo();
        else cc?.liberar();
        // Cortado por el plazo (no por el de la propia petición): se dice así.
        if (err.tipo === "timeout" && espera < tope) err = sinTiempo(metodo, rutaTraza);
        if (err.reintentable && intento < maxIntentos) {
          const w = this.retroceso(intento);
          if (Date.now() + w < limite) {
            await this.esperar(w);
            continue;
          }
        }
        throw err;
      }

      const requestId = resp.headers.get("x-request-id") ?? undefined;
      this.trazar({ metodo, ruta: rutaTraza, status: resp.status, ms: Date.now() - t0, intento, requestId });
      // 502 y 503: Velneo (o lo que hay delante) no está disponible. Cualquier otra respuesta: está vivo.
      if (resp.status === 502 || resp.status === 503) cc?.fallo();
      else cc?.exito();
      if (resp.ok || resp.status === 304) return resp;

      const err = errorDesdeRespuesta({
        status: resp.status,
        cuerpo: await resp.text().catch(() => ""),
        metodo,
        ruta: rutaTraza,
        requestId,
        tipoContenido: resp.headers.get("content-type") ?? undefined,
        ubicacion: resp.headers.get("location") ?? undefined,
      });
      if (err.reintentable && intento < maxIntentos) {
        const w = this.esperaReintento(resp.headers.get("retry-after"), intento);
        if (Date.now() + w < limite) {
          await this.esperar(w);
          continue;
        }
      }
      throw err;
    }
  }

  private plazoActual(): number | undefined {
    try {
      const p = this.plazo?.();
      return typeof p === "number" && Number.isFinite(p) ? p : undefined;
    } catch {
      return undefined;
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
