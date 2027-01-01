/**
 * Bucle del generador por intención (GENERADOR-IA.md §2): la IA consulta lo que necesite (tablas, procesos,
 * páginas), propone un esbozo, Velella lo compila y valida, y si hay problemas NUEVOS se los devuelve para que
 * corrija (máx. 3 vueltas). Cada paso se avisa al editor para que el desarrollador vea qué está pasando.
 */
import "server-only";
import type { EsquemaLock } from "@velneo-builder/conector";
import { aplicarReemplazos, autoCorregir, compilarEsbozo, conPistas, contextoDePeticion, ejecutarHerramientaConsulta, HERRAMIENTAS_DOC_VELNEO, HERRAMIENTAS_IA, impactoComoTexto, impactoDeCambios, leerPreguntas, revisarPlan, sistemaIA, type PlanApp, type PreguntaConOpciones, type Impacto, type AppCargada, type CambioVelneo, type DeclaradoVelneo, type Operacion, type Problema, type ProcesoNecesario, type TareaVelneo, fueraDeAmbito, paginaDeAmbito, compilarFormula, HERRAMIENTA_FORMULA, type AmbitoIA } from "@velneo-builder/modelo";
import { costeUSD, euros, LIMITES_POR_DEFECTO, type LimitesIA } from "@velneo-builder/modelo";
import { buscarDocVelneo, docVelneoActiva, leerDocVelneo } from "./doc-velneo";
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
  /** Otras partes de la app afectadas que la propuesta no toca (con la sugerencia para pedirlo). */
  impactos: Impacto[];
  /** Lo que la IA dice al revisar el impacto (por qué no toca algo). */
  notaIA?: string;
  /** El esbozo, para la conversación (siguientes retoques) y para depurar. */
  esbozo: unknown;
  /** Lo que cambia fuera del ámbito de la petición (se enseña aparte en la tarjeta; IA-EN-CONTEXTO §7.1). */
  fuera: string[];
}

export type EventoIA =
  | { tipo: "estado"; texto: string }
  | { tipo: "propuesta"; propuesta: PropuestaIA; uso: UsoIA }
  | { tipo: "preguntas"; resumen: string; preguntas: PreguntaConOpciones[]; uso: UsoIA }
  | { tipo: "plan"; resumen: string; plan: PlanApp; avisos: string[]; uso: UsoIA }
  | { tipo: "texto"; texto: string; uso: UsoIA }
  /** Ámbito «fórmula»: la fórmula propuesta (ya compilada) y su explicación. */
  | { tipo: "formula"; formula: string; explicacion: string; uso: UsoIA }
  /** Lo gastado en toda la petición (lo manda la ruta al final, haya ido bien o no). */
  | { tipo: "uso"; uso: UsoIA; ms: number }
  | { tipo: "error"; mensaje: string };

const MAX_LLAMADAS = 12;
const MAX_CORRECCIONES = 3;

const describirConsulta = (nombre: string, e: Record<string, unknown>) =>
  nombre === "buscar_doc_velneo"
    ? `Buscando en la documentación de Velneo: ${String(e.texto ?? "")}`
    : nombre === "leer_doc_velneo"
      ? `Leyendo la documentación de Velneo: ${String(e.url ?? "").replace(/^https:\/\/doc\.velneo\.com\//, "").replace(/\.md$/, "")}`
      : nombre === "ver_relaciones"
        ? `Mirando qué usa ${String(e.objeto ?? "")} en la app`
        : nombre === "ver_dominio"
          ? `Mirando el área de ${String(e.tabla ?? "")}`
          : nombre === "ver_tablas" ? `Mirando las tablas ${(e.tablas as string[] | undefined)?.join(", ") ?? ""}` : nombre === "ver_procesos" ? `Mirando los procesos ${(e.ids as string[] | undefined)?.join(", ") ?? ""}` : nombre === "ver_pagina" ? `Leyendo la página ${String(e.id ?? "")}` : nombre;

const listaProblemas = (ps: Problema[]) =>
  ps
    .slice(0, 25)
    .map((p) => `- [${p.nivel}] ${p.donde}: ${p.mensaje}`)
    .join("\n") + (ps.length > 25 ? `\n… y ${ps.length - 25} más` : "");

export async function* generar(o: {
  proveedor: ProveedorIA;
  fetchDoc?: typeof fetch;
  app: AppCargada;
  esquema: EsquemaLock | null;
  paginaAbierta?: string;
  /** Sobre qué trabaja (la app, una página, un manejador). Sin él, la app con la página abierta, como siempre. */
  ambito?: AmbitoIA;
  /** Solo explicar lo que hay en el ámbito: texto, sin herramientas de proponer. */
  explicar?: boolean;
  historial: TurnoChat[];
  peticion: string;
  senal?: AbortSignal;
  /** Se va sumando aquí lo gastado (también si la petición acaba en error). */
  uso?: UsoIA;
  /** Aviso y tope de coste por petición (AGENTES-Y-MCP §1.3). */
  limites?: LimitesIA;
  /** Modelo de la conversación (tabla de modelos); sin él, el del proveedor. */
  modelo?: string;
  /** Se pone a true si la petición se para por el tope de coste. */
  parada?: { tope: boolean };
}): AsyncGenerator<EventoIA> {
  const limites = o.limites ?? LIMITES_POR_DEFECTO;
  let avisado = false;
  const abierta = paginaDeAmbito(o.ambito) ?? o.paginaAbierta;
  const sistema = sistemaIA(o.app, o.esquema, abierta && o.app.paginas.some((p) => p.id === abierta) ? abierta : undefined, o.ambito, o.explicar);
  // El historial se pasa como texto; los turnos seguidos del mismo rol se juntan (la API pide alternarlos).
  const mensajes: MensajeIA[] = [];
  for (const t of [...o.historial.slice(-12), { rol: "usuario" as const, texto: o.peticion }]) {
    const previo = mensajes.at(-1);
    if (previo?.rol === t.rol) previo.bloques.push({ tipo: "texto", texto: t.texto });
    else mensajes.push({ rol: t.rol, bloques: [{ tipo: "texto", texto: t.texto }] });
  }
  if (mensajes[0]?.rol === "asistente") mensajes.shift();
  // Las tablas que la petición va a necesitar, de entrada: así la IA no gasta viajes en «ver_tablas».
  const previo = contextoDePeticion(o.esquema, o.peticion);
  if (previo) mensajes.at(-1)!.bloques.push({ tipo: "texto", texto: previo });
  const uso: UsoIA = o.uso ?? { entrada: 0, salida: 0, cache: 0 };
  uso.cacheEscrita ??= 0;
  uso.llamadas ??= 0;
  let correcciones = 0;
  let ultima: PropuestaIA | null = null;
  let impactoOfrecido = false;
  /** El último esbozo entregado (sobre él se aplican las correcciones de «corregir»). */
  let esbozoAnterior: unknown = null;
  // Explicar: solo consultas. Fórmula: consultas y «proponer_formula» (ni páginas ni retoques).
  const PROPONER = new Set(["proponer", "corregir", "proponer_plan"]);
  const base = o.explicar || o.ambito?.tipo === "formula" ? HERRAMIENTAS_IA.filter((h) => !PROPONER.has(h.nombre)) : HERRAMIENTAS_IA;
  const herramientas = [...base, ...(o.ambito?.tipo === "formula" && !o.explicar ? [HERRAMIENTA_FORMULA] : []), ...(docVelneoActiva() ? HERRAMIENTAS_DOC_VELNEO : [])];

  yield { tipo: "estado", texto: `Pensando con ${o.proveedor.nombre}…` };
  for (let llamada = 0; llamada < MAX_LLAMADAS; llamada++) {
    let r;
    try {
      r = await o.proveedor.conversar({ sistema, mensajes, herramientas, maxTokens: 16000, ...(o.senal ? { senal: o.senal } : {}), ...(o.modelo ? { modelo: o.modelo } : {}) });
    } catch (e) {
      yield { tipo: "error", mensaje: e instanceof ErrorProveedor ? e.message : `Fallo de la IA: ${e instanceof Error ? e.message : String(e)}` };
      return;
    }
    uso.entrada += r.uso.entrada;
    uso.salida += r.uso.salida;
    uso.cache += r.uso.cache;
    uso.cacheEscrita = (uso.cacheEscrita ?? 0) + (r.uso.cacheEscrita ?? 0);
    uso.llamadas = (uso.llamadas ?? 0) + 1;
    const coste = costeUSD(r.modelo ?? o.modelo ?? o.proveedor.modelo, r.uso);
    if (coste === null) uso.sinPrecio = true;
    else uso.costeUSD = (uso.costeUSD ?? 0) + coste;
    const gastadoEUR = (uso.costeUSD ?? 0) * limites.cambio;
    mensajes.push({ rol: "asistente", bloques: r.bloques });
    if (gastadoEUR >= limites.topeEUR) {
      // Tope por petición: se para y se entrega lo que haya (el desarrollador puede pedir que siga).
      if (o.parada) o.parada.tope = true;
      const aviso = `Parada por el tope de coste: lleva ${euros(uso.costeUSD, limites.cambio)} (tope ${euros(limites.topeEUR / limites.cambio, limites.cambio)} por petición). Pide «sigue» para continuar o sube VFRAME_IA_TOPE_EUR.`;
      yield ultima ? { tipo: "propuesta", propuesta: { ...ultima, notaIA: [ultima.notaIA, aviso].filter(Boolean).join("\n") }, uso } : { tipo: "error", mensaje: aviso };
      return;
    }
    if (!avisado && gastadoEUR >= limites.avisoEUR) {
      avisado = true;
      yield { tipo: "estado", texto: `Lleva ${euros(uso.costeUSD, limites.cambio)} en esta petición (aviso a ${euros(limites.avisoEUR / limites.cambio, limites.cambio)}); sigue…` };
    }
    const llamadas = r.bloques.filter((b): b is Extract<BloqueIA, { tipo: "herramienta" }> => b.tipo === "herramienta");
    if (!llamadas.length) {
      if (ultima) {
        const nota = r.bloques.flatMap((b) => (b.tipo === "texto" ? [b.texto] : [])).join("\n").trim();
        yield { tipo: "propuesta", propuesta: nota ? { ...ultima, notaIA: nota } : ultima, uso };
        return;
      }
      const t = r.bloques.flatMap((b) => (b.tipo === "texto" ? [b.texto] : [])).join("\n").trim();
      yield r.parada === "limite" ? { tipo: "error", mensaje: "La respuesta de la IA se ha cortado (demasiado larga). Pide algo más acotado." } : { tipo: "texto", texto: t || "La IA no ha propuesto nada.", uso };
      return;
    }
    const resultados: BloqueIA[] = [];
    for (const h of llamadas) {
      if (h.nombre === "proponer_plan") {
        yield { tipo: "estado", texto: "Comprobando el plan…" };
        const rp = revisarPlan(o.app.app, o.app.paginas, o.esquema, h.entrada.plan);
        if (!rp.plan && correcciones < MAX_CORRECCIONES) {
          correcciones++;
          resultados.push({ tipo: "resultado", id: h.id, error: true, contenido: `El plan no tiene el formato bueno. Corrígelo y vuelve a llamar a «proponer_plan» con el plan COMPLETO:\n${rp.errores.join("\n")}` });
          continue;
        }
        if (!rp.plan) {
          yield { tipo: "error", mensaje: `La IA no ha llegado a un plan válido: ${rp.errores.slice(0, 3).join("; ")}` };
          return;
        }
        yield { tipo: "plan", resumen: String(h.entrada.resumen ?? ""), plan: rp.plan, avisos: rp.avisos, uso };
        return;
      }
      if (h.nombre === "proponer_formula") {
        const formula = String(h.entrada.formula ?? "").trim();
        const c = compilarFormula(formula);
        if (!c.ok && correcciones < MAX_CORRECCIONES) {
          correcciones++;
          yield { tipo: "estado", texto: "Corrigiendo la fórmula…" };
          resultados.push({ tipo: "resultado", id: h.id, error: true, contenido: `La fórmula no compila: ${c.error.message}. Corrígela y vuelve a llamar a «proponer_formula».` });
          continue;
        }
        if (!c.ok) {
          yield { tipo: "error", mensaje: `La IA no ha llegado a una fórmula que compile: ${c.error.message}` };
          return;
        }
        yield { tipo: "formula", formula, explicacion: String(h.entrada.explicacion ?? ""), uso };
        return;
      }
      if (h.nombre !== "proponer" && h.nombre !== "corregir") {
        yield { tipo: "estado", texto: describirConsulta(h.nombre, h.entrada) };
        const contenido =
          h.nombre === "buscar_doc_velneo" ? await buscarDocVelneo(String(h.entrada.texto ?? ""), o.fetchDoc) : h.nombre === "leer_doc_velneo" ? await leerDocVelneo(String(h.entrada.url ?? ""), o.fetchDoc) : ejecutarHerramientaConsulta(h.nombre, h.entrada, o.app, o.esquema);
        resultados.push({ tipo: "resultado", id: h.id, contenido });
        continue;
      }
      let esbozo: unknown;
      if (h.nombre === "corregir") {
        const a = aplicarReemplazos(esbozoAnterior, h.entrada.cambios);
        if (a.error) {
          correcciones++;
          if (correcciones > MAX_CORRECCIONES + 1) {
            yield ultima ? { tipo: "propuesta", propuesta: ultima, uso } : { tipo: "error", mensaje: `La IA no ha sabido corregir su propuesta: ${a.error}` };
            return;
          }
          resultados.push({ tipo: "resultado", id: h.id, error: true, contenido: a.error });
          continue;
        }
        esbozo = a.esbozo;
        yield { tipo: "estado", texto: "Aplicando las correcciones…" };
      } else esbozo = h.entrada.esbozo;
      yield { tipo: "estado", texto: "Comprobando la propuesta con el validador…" };
      let c = compilarEsbozo(o.app, o.esquema, esbozo);
      // Lo que tiene arreglo claro (un campo o una tabla mal escrita) lo arregla Velella, sin otra vuelta de la IA.
      const errores0 = c.problemas.filter((p) => p.nivel === "error");
      let arreglos: string[] = [];
      if (errores0.length) {
        const a = autoCorregir(esbozo, errores0, o.esquema);
        if (a.cambios.length) {
          const c2 = compilarEsbozo(o.app, o.esquema, a.esbozo);
          if (c2.problemas.filter((p) => p.nivel === "error").length < errores0.length) {
            yield { tipo: "estado", texto: `Arreglados sin IA: ${a.cambios.join(", ")}` };
            esbozo = a.esbozo;
            c = c2;
            arreglos = a.cambios;
          }
        }
      }
      esbozoAnterior = esbozo;
      const e = (esbozo ?? {}) as { resumen?: string; preguntas?: unknown; procesosNecesarios?: ProcesoNecesario[]; cambiosVelneo?: CambioVelneo[] };
      const sinCambios = !c.ops.length && !c.problemas.length;
      const preguntas = leerPreguntas(e.preguntas);
      if (sinCambios && preguntas.length) {
        yield { tipo: "preguntas", resumen: String(e.resumen ?? ""), preguntas, uso };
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
        fuera: fueraDeAmbito(o.ambito, c.ops, o.app),
        impactos: c.ops.length ? impactoDeCambios(o.app, c.app, { creadas: c.creadas, tocadas: c.tocadas, declarado: { procesos: Array.isArray(e.procesosNecesarios) ? e.procesosNecesarios : [], cambios: Array.isArray(e.cambiosVelneo) ? e.cambiosVelneo : [] } }) : [],
      };
      if ((errores.length || !c.ops.length) && correcciones < MAX_CORRECCIONES) {
        correcciones++;
        yield { tipo: "estado", texto: `Corrigiendo ${errores.length || 1} problema${errores.length === 1 ? "" : "s"} (vuelta ${correcciones} de ${MAX_CORRECCIONES})…` };
        resultados.push({ tipo: "resultado", id: h.id, error: true, contenido: errores.length ? `El validador de Velella rechaza la propuesta.${arreglos.length ? ` (Ya he arreglado yo: ${arreglos.join(", ")}; tu esbozo actual los lleva.)` : ""} Arregla esto con «corregir» (solo los cambios, sobre este JSON compacto):\n${listaProblemas(conPistas(errores, o.esquema))}\n\nTu esbozo actual:\n${JSON.stringify(esbozo)}` : "La propuesta no cambia nada: entrega páginas o retoques, o preguntas si falta información." });
        continue;
      }
      // Válida: antes de entregarla, una vuelta para que mire a qué más afecta (la app es un todo).
      // Con un ámbito estrecho (una página, un manejador) no se pide la vuelta de impacto: lo de fuera se enseña aparte.
      if (!errores.length && ultima.impactos.length && !impactoOfrecido && (!o.ambito || o.ambito.tipo === "app")) {
        impactoOfrecido = true;
        yield { tipo: "estado", texto: `Revisando a qué más afecta (${ultima.impactos.length})…` };
        resultados.push({
          tipo: "resultado",
          id: h.id,
          contenido: `La propuesta es válida. Pero afecta a otras partes de la app:\n${impactoComoTexto(ultima.impactos)}\nSi para que la app funcione como un todo hay que cambiar alguna, añade esos retoques con «corregir» (o «proponer» con el esbozo completo). Si alguna no hace falta, no la incluyas y explica brevemente por qué en tu respuesta (sin llamar a herramientas).`,
        });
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
