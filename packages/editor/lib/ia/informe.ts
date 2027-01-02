/**
 * IA de informes (INFORMES-DISENO.md §7, I3b): la IA recibe la petición del desarrollador, el informe que hay (es
 * estructura: bandas, fuentes, fórmulas) y la ESTRUCTURA de las tablas de Velneo que toca. Nunca datos de negocio.
 * Propone el informe entero con `proponer_informe`; el juez (esquema + validador) decide si vale. Si no, se le
 * devuelven los errores y tiene dos intentos más. Si solo le preguntan algo, contesta con texto.
 * La IA propone; el desarrollador acepta o descarta en el editor.
 */
import "server-only";
import { contextoInformeIA, costeUSD, HERRAMIENTA_INFORME, juzgarInforme, sistemaInformes, type Informe } from "@velneo-builder/modelo";
import type { EsquemaLock } from "@velneo-builder/conector";
import type { MensajeIA, ProveedorIA, UsoIA } from "./proveedor";

export type ResultadoInformeIA =
  | { ok: true; informe?: Informe; explicacion: string; avisos: string[]; intentos: number; modelo: string; uso: UsoIA }
  | { ok: false; error: string; intentos: number; modelo: string; uso: UsoIA };

const INTENTOS = 3;

export async function informeConIA(
  proveedor: ProveedorIA,
  e: { peticion: string; actual?: unknown; esquema: EsquemaLock | null; roles: readonly string[]; contextos: readonly string[]; modelo?: string; senal?: AbortSignal },
): Promise<ResultadoInformeIA> {
  const modelo = e.modelo ?? proveedor.modelo;
  const uso: UsoIA = { entrada: 0, salida: 0, cache: 0, cacheEscrita: 0, llamadas: 0, costeUSD: 0 };
  const sumar = (m: string, u: UsoIA) => {
    uso.entrada += u.entrada;
    uso.salida += u.salida;
    uso.cache += u.cache;
    uso.cacheEscrita = (uso.cacheEscrita ?? 0) + (u.cacheEscrita ?? 0);
    uso.llamadas = (uso.llamadas ?? 0) + 1;
    const c = u.costeUSD ?? costeUSD(m, { entrada: u.entrada, salida: u.salida, cache: u.cache, cacheEscrita: u.cacheEscrita ?? 0 });
    if (c === null) uso.sinPrecio = true;
    else uso.costeUSD = (uso.costeUSD ?? 0) + c;
  };
  const actual = e.actual && typeof e.actual === "object" ? JSON.stringify(e.actual) : null;
  const contexto = contextoInformeIA(e.esquema, e.peticion, e.actual);
  const roles = e.roles.length ? `Roles de la app: ${e.roles.join(", ")}.` : "";
  const contextos = e.contextos.length ? `Contextos de datos de la app: ${e.contextos.join(", ")}.` : "";
  const mensajes: MensajeIA[] = [
    {
      rol: "usuario",
      bloques: [{ tipo: "texto", texto: `${contexto}\n${roles} ${contextos}\n\n${actual ? `# INFORME QUE HAY AHORA\n${actual}\n\n` : "# INFORME NUEVO\n\n"}# PETICIÓN\n${e.peticion}` }],
    },
  ];
  for (let intento = 1; intento <= INTENTOS; intento++) {
    const r = await proveedor.conversar({ sistema: [{ texto: sistemaInformes(), cachear: true }], mensajes, herramientas: [HERRAMIENTA_INFORME], maxTokens: 8000, modelo, ...(e.senal ? { senal: e.senal } : {}) });
    sumar(r.modelo ?? modelo, r.uso);
    const llamada = r.bloques.find((b): b is Extract<typeof b, { tipo: "herramienta" }> => b.tipo === "herramienta" && b.nombre === HERRAMIENTA_INFORME.nombre);
    const texto = r.bloques.flatMap((b) => (b.tipo === "texto" ? [b.texto] : [])).join("\n").trim();
    if (!llamada) {
      // Solo una respuesta (una pregunta sobre el informe): se enseña tal cual.
      if (texto) return { ok: true, explicacion: texto, avisos: [], intentos: intento, modelo, uso };
      return { ok: false, error: "La IA no propuso nada", intentos: intento, modelo, uso };
    }
    const juicio = juzgarInforme(llamada.entrada.informe, e.esquema, e.roles, e.contextos);
    const explicacion = typeof llamada.entrada.explicacion === "string" ? llamada.entrada.explicacion : texto;
    if (juicio.ok) return { ok: true, informe: juicio.informe, explicacion, avisos: juicio.avisos, intentos: intento, modelo, uso };
    mensajes.push(
      { rol: "asistente", bloques: r.bloques },
      { rol: "usuario", bloques: [{ tipo: "resultado", id: llamada.id, contenido: `El informe no vale. Corrige y vuelve a proponerlo entero:\n- ${juicio.errores.join("\n- ")}`, error: true }] },
    );
  }
  return { ok: false, error: "La IA no consiguió un informe válido; prueba a pedirlo de otra forma o con más detalle", intentos: INTENTOS, modelo, uso };
}
