/**
 * Datos de un gráfico, en el servidor (COMPONENTES-LOTE-V1.md §2 quinquies):
 *   · fuente: lee TODOS los registros de la fuente (solo los campos que hacen falta, con sus filtros fijos y los
 *     de la búsqueda que haya en la URL; hasta `maximoRegistros`) y los agrega con la forma del tipo;
 *   · proceso: ejecuta el proceso de Velneo y toma el JSON de RETORNO o de la variable indicada;
 *   · json / fórmula: el JSON escrito o lo que dé la fórmula.
 * Siempre se comprueba la forma del tipo; si no encaja, se devuelve qué se esperaba (con un ejemplo).
 */
import { codigoError, mensajeError } from "@/lib/errores";
import "server-only";
import type { Filtro, Registro } from "@velneo-builder/conector";
import { LIMITE_MAXIMO } from "@velneo-builder/conector";
import { agregarParaGrafico, camposDeMapa, estadoBusqueda, evaluarValor, FAMILIAS, tipoGrafico, validarDatosGrafico, type ContextoValores, type MapaGrafico, type Nodo, type Pagina, type ValorExpresion } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { filtroDe, type DatosFuente } from "@/lib/datos";
import { ejecutarBusqueda } from "@/lib/reglas";
import { clienteVelneo, reglasDe, tablaEsquema } from "@/lib/velneo";

export type DatosGrafico =
  | { ok: true; datos: unknown; objetivo: number | null; avisos: string[] }
  | { ok: false; mensaje: string; ejemplo: unknown; vacio?: boolean };

interface PropsGraficoRt {
  tipoGrafico: string;
  origen: string;
  fuente?: string;
  dimension?: string;
  agruparFecha?: MapaGrafico["agruparFecha"];
  series?: MapaGrafico["series"];
  seriePor?: string;
  campoX?: string;
  campoY?: string;
  campoTamano?: string;
  campoInicio?: string;
  campoFin?: string;
  ordenar?: string;
  limite?: number;
  maximoRegistros?: number;
  maximo?: number;
  proceso?: string;
  variables?: Record<string, ValorExpresion>;
  salida?: string;
  datos?: string;
  formula?: string;
  objetivo?: string;
}

/** Todos los registros de una fuente (lista o búsqueda), con los campos pedidos y sus filtros. */
/**
 * Plan de datos (AUDITORIA-PROPUESTAS §1): campos de cada fuente que leen ENTERA los indicadores y los gráficos de
 * la página. Todos piden la unión: con los mismos filtros, la lectura es idéntica y la memoria de la petición la
 * hace una sola vez (antes, un indicador y dos gráficos de la misma fuente eran tres lecturas completas).
 */
const planes = new WeakMap<Pagina, Map<string, string[]>>();
export function camposLecturaCompleta(pagina: Pagina): Map<string, string[]> {
  let plan = planes.get(pagina);
  if (plan) return plan;
  const m = new Map<string, Set<string>>();
  const anadir = (fuente: unknown, campos: unknown[]) => {
    if (typeof fuente !== "string" || !fuente) return;
    const cs = campos.filter((c): c is string => typeof c === "string" && !!c);
    if (!cs.length) return;
    let x = m.get(fuente);
    if (!x) m.set(fuente, (x = new Set()));
    for (const c of cs) x.add(c);
  };
  const visitar = (n: Nodo) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    if (n.tipo === "kpi") {
      for (const pre of ["", "comp"]) {
        const k = (x: string) => (pre ? `${pre}${x[0]!.toUpperCase()}${x.slice(1)}` : x);
        if (pr[k("origen")] === "agregado" && pr[k("agregacion")] !== "cuenta") anadir(pr[k("fuente")], [pr[k("campo")]]);
      }
      if (pr.tendenciaFecha) anadir(pr.tendenciaFuente, [pr.tendenciaFecha, pr.tendenciaCampo]);
    }
    if (n.tipo === "grafico" && (pr.origen === undefined || pr.origen === "fuente")) {
      const series = Array.isArray(pr.series) ? (pr.series as { campo?: string }[]) : [];
      anadir(pr.fuente, [pr.dimension, pr.seriePor, pr.campoX, pr.campoY, pr.campoTamano, pr.campoInicio, pr.campoFin, ...series.map((x) => x.campo)]);
    }
    for (const h of n.hijos ?? []) visitar(h);
  };
  visitar(pagina.raiz);
  plan = new Map([...m].map(([f, cs]) => [f, [...cs].sort()]));
  planes.set(pagina, plan);
  return plan;
}

export async function leerTodos(app: AppEnEjecucion, pagina: Pagina, nombre: string, campos: string[], ctx: ContextoValores, query: Record<string, string>, maximo: number, extra: Filtro[] = []): Promise<{ registros: Registro[]; truncado: boolean }> {
  const f = pagina.fuentes[nombre];
  if (!f || f.tipo === "registro") return { registros: [], truncado: false };
  const velneo = clienteVelneo(app, (ctx.usuario as { rol: string } | undefined)?.rol ?? app.app.roles[0]!.id, ctx);
  const out: Registro[] = [];
  if (f.tipo === "lista") {
    // Los fijos y, sumados, los del usuario y los del panel de filtros (los mismos que ve la rejilla).
    const filtros = [...f.filtros.map((x) => filtroDe(x, ctx)).filter((x): x is Filtro => x !== null), ...extra];
    // Los campos del plan de la página (unión de todos los que leen esta fuente entera), si los cubre.
    const plan = camposLecturaCompleta(pagina).get(nombre);
    const pedir = campos.length && plan && campos.every((c) => plan.includes(c)) ? plan : campos;
    for (let offset = 0; out.length < maximo; ) {
      const lim = Math.min(LIMITE_MAXIMO, maximo - out.length);
      const p = await velneo.tablas.listar(f.tabla, { campos: pedir, filtros, ...(f.orden ? { orden: f.orden } : {}), limite: lim, offset });
      out.push(...p.registros);
      if (!p.hayMas || p.registros.length === 0) return { registros: out, truncado: false };
      offset += p.registros.length;
    }
    return { registros: out, truncado: true };
  }
  // Búsqueda: sus variables fijas y las que el usuario haya preguntado (de la URL), como en la rejilla.
  const esq = app.esquema?.busquedas.find((b) => b.id === f.busqueda);
  const est = estadoBusqueda(f, esq, query, nombre, (formula) => evaluarValor(formula, ctx));
  if (!est.buscar) return { registros: [], truncado: false };
  const fijas = Object.fromEntries(
    Object.entries(f.variables)
      .map(([k, v]) => [k, evaluarValor(v, ctx)] as const)
      .filter((e): e is readonly [string, string | number | boolean] => e[1] !== undefined && e[1] !== null),
  );
  for (let offset = 0; out.length < maximo; ) {
    const lim = Math.min(LIMITE_MAXIMO, maximo - out.length);
    const p = await ejecutarBusqueda(velneo, reglasDe(app, (ctx.usuario as { rol: string } | undefined)?.rol ?? app.app.roles[0]!.id, ctx), f.busqueda, f.tabla ?? null, { ...est.enviar, ...fijas }, { limite: lim, offset });
    out.push(...(p.registros as Registro[]));
    if (!p.hayMas || p.recibidos === 0) return { registros: out, truncado: false };
    offset += p.recibidos;
  }
  return { registros: out, truncado: true };
}

export async function datosGrafico(app: AppEnEjecucion, pagina: Pagina, nodo: Nodo, ctx: ContextoValores, query: Record<string, string>, diseno: boolean, datos: Record<string, DatosFuente> = {}): Promise<DatosGrafico> {
  const pr = (nodo.props ?? {}) as unknown as PropsGraficoRt;
  const tipo = tipoGrafico(pr.tipoGrafico ?? "barras");
  if (!tipo) return { ok: false, mensaje: `Tipo de gráfico desconocido: ${pr.tipoGrafico}`, ejemplo: null };
  const ejemplo = FAMILIAS[tipo.familia].ejemplo;
  const objetivo = (() => {
    if (!pr.objetivo) return null;
    const v = Number(evaluarValor(pr.objetivo, ctx));
    return Number.isFinite(v) ? v : null;
  })();
  const comprobar = (json: unknown, avisos: string[] = []): DatosGrafico => {
    const r = validarDatosGrafico(tipo.id, json);
    return r.ok ? { ok: true, datos: r.datos, objetivo, avisos } : { ok: false, mensaje: r.mensaje, ejemplo: r.ejemplo };
  };
  try {
    switch (pr.origen) {
      case "json":
        return comprobar(pr.datos ?? "");
      case "formula": {
        const v = pr.formula ? evaluarValor(pr.formula, ctx) : null;
        if (v === null || v === undefined || v === "") return { ok: false, mensaje: "La fórmula no da datos", ejemplo, vacio: true };
        return comprobar(v);
      }
      case "proceso": {
        // En el lienzo no se ejecutan procesos: se ve el ejemplo de la forma que tiene que entregar.
        if (diseno) return { ok: true, datos: ejemplo, objetivo, avisos: ["Ejemplo: en el lienzo no se ejecuta el proceso"] };
        if (!pr.proceso) return { ok: false, mensaje: "Falta el proceso", ejemplo };
        const args: Record<string, string | number | boolean> = {};
        for (const [k, expr] of Object.entries(pr.variables ?? {})) {
          const v = evaluarValor(expr, ctx);
          if (v !== null && v !== undefined) args[k] = typeof v === "number" || typeof v === "boolean" ? v : String(v);
        }
        const velneo = clienteVelneo(app, (ctx.usuario as { rol: string } | undefined)?.rol ?? app.app.roles[0]!.id, ctx);
        const r = await velneo.procesos.ejecutar(pr.proceso, args);
        const salida = (pr.salida || "RETORNO").trim();
        const json = salida.toUpperCase() === "RETORNO" ? r.valorRetorno : r.variables[salida];
        if (json === null || json === undefined || json === "") return { ok: false, mensaje: `El proceso ${pr.proceso} no ha devuelto nada en ${salida}`, ejemplo, vacio: true };
        return comprobar(json);
      }
      default: {
        if (!pr.fuente) return { ok: false, mensaje: "Falta la fuente", ejemplo };
        const mapa: MapaGrafico = {
          series: pr.series ?? [],
          ...(pr.dimension ? { dimension: pr.dimension } : {}),
          ...(pr.agruparFecha ? { agruparFecha: pr.agruparFecha } : {}),
          ...(pr.seriePor ? { seriePor: pr.seriePor } : {}),
          ...(pr.campoX ? { campoX: pr.campoX } : {}),
          ...(pr.campoY ? { campoY: pr.campoY } : {}),
          ...(pr.campoTamano ? { campoTamano: pr.campoTamano } : {}),
          ...(pr.campoInicio ? { campoInicio: pr.campoInicio } : {}),
          ...(pr.campoFin ? { campoFin: pr.campoFin } : {}),
          ...(pr.ordenar && pr.ordenar !== "auto" ? { ordenar: pr.ordenar as MapaGrafico["ordenar"] } : {}),
          ...(pr.limite ? { limite: pr.limite } : {}),
          ...(pr.maximo !== undefined ? { maximo: pr.maximo } : {}),
        };
        const f = pagina.fuentes[pr.fuente];
        const tabla = f && f.tipo !== "registro" ? tablaEsquema(app, (f as { tabla?: string }).tabla ?? "") : undefined;
        const esFecha = (c: string) => {
          const t = tabla?.campos.find((x) => x.id === c)?.tipo;
          return t === "fecha" || t === "fechaHora";
        };
        const { registros, truncado } = await leerTodos(app, pagina, pr.fuente, camposDeMapa(mapa), ctx, query, pr.maximoRegistros ?? 5000, datos[pr.fuente]?.extra ?? []);
        if (!registros.length) return { ok: false, mensaje: "Sin datos", ejemplo, vacio: true };
        return comprobar(agregarParaGrafico(tipo.id, registros, mapa, esFecha), truncado ? [`Solo los primeros ${registros.length} registros`] : []);
      }
    }
  } catch (e) {
    return { ok: false, mensaje: mensajeError(e, "No se pudieron leer los datos"), ejemplo };
  }
}
