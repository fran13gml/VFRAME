/** Fetch simulado que sirve respuestas reales de los sondeos (test/fixtures). */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crearCliente, type ClienteVelneo, type TrazaPeticion } from "../src/index.js";

export const BASE = "https://77.216.204.2/fwk_api";

export function fixture(nombre: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${nombre}`, import.meta.url)), "utf8");
}

export interface RespuestaSimulada {
  status?: number;
  cuerpo?: string | Uint8Array;
  tipo?: string;
  cabeceras?: Record<string, string>;
}

export interface Llamada {
  metodo: string;
  url: URL;
  cabeceras: Record<string, string>;
  cuerpo: unknown;
}

export function json(nombreFixture: string, status = 200): RespuestaSimulada {
  return {
    status,
    cuerpo: fixture(nombreFixture),
    tipo: status >= 400 ? "application/problem+json; charset=utf-8" : "application/json; charset=utf-8",
  };
}

/**
 * Crea un cliente cuyo fetch responde con la cola de respuestas dada (en orden),
 * o con una función que decide por llamada.
 */
export function clienteSimulado(
  respuestas: RespuestaSimulada[] | ((l: Llamada) => RespuestaSimulada),
  extra: { reintentos?: number; cortacircuitos?: import("../src/index.js").Cortacircuitos; plazo?: () => number | undefined; plazoLecturaMs?: number; fetch?: typeof fetch } = {},
): { cliente: ClienteVelneo; llamadas: Llamada[]; trazas: TrazaPeticion[]; esperas: number[] } {
  const llamadas: Llamada[] = [];
  const trazas: TrazaPeticion[] = [];
  const esperas: number[] = [];
  const cola = Array.isArray(respuestas) ? [...respuestas] : null;

  const fetchFalso: typeof fetch = async (entrada, init) => {
    const cabeceras = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    const l: Llamada = {
      metodo: init?.method ?? "GET",
      url: new URL(String(entrada)),
      cabeceras,
      cuerpo: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    llamadas.push(l);
    const r = cola ? cola.shift() : (respuestas as (l: Llamada) => RespuestaSimulada)(l);
    if (!r) throw new Error(`Llamada no esperada: ${l.metodo} ${l.url}`);
    if (r.status === -1) throw new TypeError("fetch failed");
    const h = new Headers(r.cabeceras ?? {});
    if (r.tipo) h.set("content-type", r.tipo);
    h.set("x-request-id", `req-${llamadas.length}`);
    const status = r.status ?? 200;
    const cuerpo = status === 204 || status === 304 ? null : (r.cuerpo ?? "");
    return new Response(cuerpo, { status, headers: h });
  };

  const cliente = crearCliente({
    url: BASE,
    credencial: "CLAVE_SECRETA",
    fetch: extra.fetch ?? fetchFalso,
    cortacircuitos: extra.cortacircuitos ?? false,
    ...(extra.plazo ? { plazo: extra.plazo } : {}),
    ...(extra.plazoLecturaMs !== undefined ? { plazoLecturaMs: extra.plazoLecturaMs } : {}),
    alPeticion: (t) => trazas.push(t),
    esperar: async (ms) => {
      esperas.push(ms);
    },
    ...(extra.reintentos !== undefined ? { reintentos: extra.reintentos } : {}),
  });
  return { cliente, llamadas, trazas, esperas };
}
