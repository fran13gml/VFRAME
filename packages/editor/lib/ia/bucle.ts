/**
 * Bucle del generador por intención (GENERADOR-IA.md §2): la IA consulta lo que necesite (tablas, procesos,
 * páginas), propone un esbozo, VFRAME lo compila y valida, y si hay problemas NUEVOS se los devuelve para que
 * corrija (máx. 3 vueltas). Cada paso se avisa al editor para que el desarrollador vea qué está pasando.
 */
import "server-only";
import type { EsquemaLock } from "@velneo-builder/conector";
import { compilarEsbozo, ejecutarHerramientaConsulta, HERRAMIENTAS_IA, sistemaIA, type AppCargada, type CambioVelneo, type DeclaradoVelneo, type Operacion, type Problema, type ProcesoNecesario, type TareaVelneo } from "@velneo-builder/modelo";
import { ErrorProveedor, type BloqueIA, type MensajeIA, type ProveedorIA, type UsoIA } from "./proveedor";

/** Un turno anterior del chat (solo texto; las propuestas viajan como su esbozo). */
export interface TurnoChat {
  rol: "usuario" | "asistente";
  texto: string;
}

export interface PropuestaIA {
  resumen: string;
  ops: Operacion[];
  creadas: string[];
  tocadas: string[];
  /** Problemas que quedan tras las correcciones (se enseñan; la propuesta se puede aceptar igual como borrador). */
  problemas: Problema[];
  /** Qué hay que hacer en Velneo para que funcione, en orden (crear, permisos, actualizar esquema). */
  tareasVelneo: TareaVelneo[];
  /** Lo que la IA declaró (para volver a comprobar las tareas cuando se actualice el esquema). */
  declarado: DeclaradoVelneo;
  /** El esbozo, para la conversación (siguientes retoques) y para depurar. */
  esbozo: unknown;
}

export type EventoIA =
  | { tipo: "estado"; texto: string }
  | { tipo: "propuesta"; propuesta: PropuestaIA; uso: UsoIA }
  | { tipo: "preguntas"; resumen: string; preguntas: string[]; uso: UsoIA }
  | { tipo: "texto"; texto: string; uso: UsoIA }
  | { tipo: "error"; mensaje: string };

const MAX_LLAMADAS = 12;
const MAX_CORRECCIONES = 3;

const describirConsulta = (nombre: string, e: Record<string, unknown>) =>
  nombre === "ver_tablas" ? `Mirando las tablas ${(e.tablas as string[] | undefined)?.join(", ") ?? ""}` : nombre === "ver_procesos" ? `Mirando los procesos ${(e.ids as string[] | undefined)?.join(", ") ?? ""}` : nombre === "ver_pagina" ? `Leyendo la página ${String(e.id ?? "")}` : nombre;

const listaProblemas = (ps: Problema[]) =>
  ps
    .slice(0, 25)
    .map((p) => `- [${p.nivel}] ${p.donde}: ${p.mensaje}`)
    .join("\n") + (ps.length > 25 ? `\n… y ${ps.length - 25} más` : "");

export async function* generar(o: { proveedor: ProveedorIA; app: AppCargada; esquema: EsquemaLock | null; paginaAbierta?: string; historial: TurnoChat[]; peticion: string; senal?: AbortSignal }): AsyncGenerator<EventoIA> {
  const sistema = sistemaIA(o.app, o.esquema, o.paginaAbierta && o.app.paginas.some((p) => p.id === o.paginaAbierta) ? o.paginaAbierta : undefined);
  // El historial se pasa como texto; los turnos seguidos del mismo rol se juntan (la API pide alternarlos).
  const mensajes: MensajeIA[] = [];
  for (const t of [...o.historial.slice(-12), { rol: "usuario" as const, texto: o.peticion }]) {
    const previo = mensajes.at(-1);
    if (previo?.rol === t.rol) previo.bloques.push({ tipo: "texto", texto: t.texto });
    else mensajes.push({ rol: t.rol, bloques: [{ tipo: "texto", texto: t.texto }] });
  }
  if (mensajes[0]?.rol === "asistente") mensajes.shift();
  const uso: UsoIA = { entrada: 0, salida: 0, cache: 0 };
  let correcciones = 0;
  let ultima: PropuestaIA | null = null;

  yield { tipo: "estado", texto: `Pensando con ${o.proveedor.nombre}…` };
  for (let llamada = 0; llamada < MAX_LLAMADAS; llamada++) {
    let r;
    try {
      r = await o.proveedor.conversar({ sistema, mensajes, herramientas: HERRAMIENTAS_IA, maxTokens: 16000, ...(o.senal ? { senal: o.senal } : {}) });
    } catch (e) {
      yield { tipo: "error", mensaje: e instanceof ErrorProveedor ? e.message : `Fallo de la IA: ${e instanceof Error ? e.message : String(e)}` };
      return;
    }
    uso.entrada += r.uso.entrada;
    uso.salida += r.uso.salida;
    uso.cache += r.uso.cache;
    mensajes.push({ rol: "asistente", bloques: r.bloques });
    const llamadas = r.bloques.filter((b): b is Extract<BloqueIA, { tipo: "herramienta" }> => b.tipo === "herramienta");
    if (!llamadas.length) {
      if (ultima) {
        yield { tipo: "propuesta", propuesta: ultima, uso };
        return;
      }
      const t = r.bloques.flatMap((b) => (b.tipo === "texto" ? [b.texto] : [])).join("\n").trim();
      yield r.parada === "limite" ? { tipo: "error", mensaje: "La respuesta de la IA se ha cortado (demasiado larga). Pide algo más acotado." } : { tipo: "texto", texto: t || "La IA no ha propuesto nada.", uso };
      return;
    }
    const resultados: BloqueIA[] = [];
    for (const h of llamadas) {
      if (h.nombre !== "proponer") {
        yield { tipo: "estado", texto: describirConsulta(h.nombre, h.entrada) };
        resultados.push({ tipo: "resultado", id: h.id, contenido: ejecutarHerramientaConsulta(h.nombre, h.entrada, o.app, o.esquema) });
        continue;
      }
      yield { tipo: "estado", texto: "Comprobando la propuesta con el validador…" };
      const esbozo = h.entrada.esbozo;
      const c = compilarEsbozo(o.app, o.esquema, esbozo);
      const e = (esbozo ?? {}) as { resumen?: string; preguntas?: string[]; procesosNecesarios?: ProcesoNecesario[]; cambiosVelneo?: CambioVelneo[] };
      const sinCambios = !c.ops.length && !c.problemas.length;
      if (sinCambios && e.preguntas?.length) {
        yield { tipo: "preguntas", resumen: String(e.resumen ?? ""), preguntas: e.preguntas.slice(0, 5).map(String), uso };
        return;
      }
      const errores = c.problemas.filter((p) => p.nivel === "error");
      ultima = {
        resumen: String(e.resumen ?? ""),
        ops: c.ops,
        creadas: c.creadas,
        tocadas: c.tocadas,
        problemas: c.problemas,
        tareasVelneo: c.tareasVelneo,
        declarado: { procesos: Array.isArray(e.procesosNecesarios) ? e.procesosNecesarios : [], cambios: Array.isArray(e.cambiosVelneo) ? e.cambiosVelneo : [] },
        esbozo,
      };
      if ((errores.length || !c.ops.length) && correcciones < MAX_CORRECCIONES) {
        correcciones++;
        yield { tipo: "estado", texto: `Corrigiendo ${errores.length || 1} problema${errores.length === 1 ? "" : "s"} (vuelta ${correcciones} de ${MAX_CORRECCIONES})…` };
        resultados.push({ tipo: "resultado", id: h.id, error: true, contenido: errores.length ? `El validador de VFRAME rechaza la propuesta. Corrige esto y vuelve a llamar a «proponer» con el esbozo COMPLETO:\n${listaProblemas(errores)}` : "La propuesta no cambia nada: entrega páginas o retoques, o preguntas si falta información." });
        continue;
      }
      // Válida (o sin más vueltas): se entrega. Lo que quede, el desarrollador lo ve.
      yield { tipo: "propuesta", propuesta: ultima, uso };
      return;
    }
    mensajes.push({ rol: "usuario", bloques: resultados });
  }
  if (ultima) yield { tipo: "propuesta", propuesta: ultima, uso };
  else yield { tipo: "error", mensaje: "La IA no ha llegado a una propuesta. Prueba a pedirlo de otra forma o por partes." };
}
