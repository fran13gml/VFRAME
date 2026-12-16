/**
 * Valores de un indicador (KPI), en el servidor: el valor, el de comparación, el objetivo y la serie de la
 * minigráfica. Cada valor sale de una fórmula, del total de una fuente, de un agregado de un campo de una fuente,
 * de una tabla con filtros, de un campo de un registro o de un proceso de Velneo.
 */
import { codigoError, mensajeError } from "@/lib/errores";
import "server-only";
import type { Filtro } from "@velneo-builder/conector";
import { agregar, agregarParaGrafico, aTexto, evaluarValor, type Agregacion, type ContextoValores, type Nodo, type Pagina, type ValorExpresion } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import type { DatosFuente } from "@/lib/datos";
import { filtroDe } from "@/lib/datos";
import { leerTodos } from "@/lib/graficos/datos";
import { clienteVelneo } from "@/lib/velneo";

export interface ValoresKpi {
  valor: number | null;
  anterior: number | null;
  objetivo: number | null;
  serie: { etiquetas: string[]; valores: (number | null)[] } | null;
  error?: string;
}

const numero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

async function valorDe(app: AppEnEjecucion, pagina: Pagina, pr: Record<string, unknown>, pre: "" | "comp", ctx: ContextoValores, query: Record<string, string>, datos: Record<string, DatosFuente>, diseno: boolean, anterior = false): Promise<number | null> {
  const k = (n: string) => (pre ? `${pre}${n[0]!.toUpperCase()}${n.slice(1)}` : n);
  const s = (n: string) => (typeof pr[k(n)] === "string" ? (pr[k(n)] as string) : "");
  const origen = s("origen") || (pre ? "ninguna" : "formula");
  const rol = (ctx.usuario as { rol: string } | undefined)?.rol ?? app.app.roles[0]!.id;
  const velneo = clienteVelneo(app, rol, ctx);
  const ag = (s("agregacion") || "suma") as Agregacion;
  switch (origen) {
    case "ninguna":
      return null;
    case "formula":
      return numero(evaluarValor(s("formula"), ctx));
    case "campoRegistro":
      return numero(datos[s("fuente")]?.registro?.[s("campo")]);
    case "totalFuente":
    case "agregado": {
      const nombre = s("fuente");
      const f = pagina.fuentes[nombre];
      if (!f || f.tipo === "registro") return null;
      // Los filtros de la rejilla y del panel cuentan igual que en lo que se ve; con «anterior», los del periodo anterior.
      const d = datos[nombre];
      if (anterior && !d?.extraAnterior) return null;
      const extra = (anterior ? d?.extraAnterior : d?.extra) ?? [];
      if (origen === "totalFuente" || ag === "cuenta") {
        // Ya cargada con los mismos filtros: su total. Si no, solo el total (una fila).
        if (!anterior && d?.pagina && d.pagina.total !== null && d.pagina.total !== undefined) return d.pagina.total;
        if (f.tipo === "lista") {
          const filtros = [...f.filtros.map((x) => filtroDe(x, ctx)).filter((x): x is Filtro => x !== null), ...extra];
          return (await velneo.tablas.listar(f.tabla, { filtros, limite: 1 })).total ?? null;
        }
        const { registros } = await leerTodos(app, pagina, nombre, [], ctx, query, 50000);
        return registros.length;
      }
      const { registros } = await leerTodos(app, pagina, nombre, [s("campo")], ctx, query, 50000, extra);
      // Sin registros, la suma es 0 (no «sin dato»): así un periodo vacío también se compara.
      if (!registros.length && ag === "suma") return 0;
      return agregar(registros.map((r) => r[s("campo")]), ag);
    }
    case "tabla": {
      const tabla = s("tabla");
      if (!tabla) return null;
      const filtros: Filtro[] = [];
      for (const [campo, expr] of Object.entries((pr[k("filtros")] as Record<string, ValorExpresion>) ?? {})) {
        const v = evaluarValor(expr, ctx);
        if (v === null || v === undefined) continue;
        filtros.push({ campo, op: "eq", valor: typeof v === "number" || typeof v === "boolean" ? v : aTexto(v) });
      }
      if (ag === "cuenta") return (await velneo.tablas.listar(tabla, { filtros, limite: 1 })).total ?? null;
      const valores: unknown[] = [];
      for (let offset = 0; valores.length < 50000; ) {
        const p = await velneo.tablas.listar(tabla, { campos: [s("campo")], filtros, limite: 500, offset });
        valores.push(...p.registros.map((r) => r[s("campo")]));
        if (!p.hayMas || !p.registros.length) break;
        offset += p.registros.length;
      }
      return agregar(valores, ag);
    }
    case "proceso": {
      if (diseno) return pre ? 1000 : 1234;
      const args: Record<string, string | number | boolean> = {};
      for (const [kv, expr] of Object.entries((pr[k("variables")] as Record<string, ValorExpresion>) ?? {})) {
        const v = evaluarValor(expr, ctx);
        if (v !== null && v !== undefined) args[kv] = typeof v === "number" || typeof v === "boolean" ? v : aTexto(v);
      }
      const r = await velneo.procesos.ejecutar(s("proceso"), args);
      const salida = (s("salida") || "RETORNO").trim();
      return numero(salida.toUpperCase() === "RETORNO" ? r.valorRetorno : r.variables[salida]);
    }
    default:
      return null;
  }
}

export async function valoresKpi(app: AppEnEjecucion, pagina: Pagina, nodo: Nodo, ctx: ContextoValores, query: Record<string, string>, datos: Record<string, DatosFuente>, diseno: boolean): Promise<ValoresKpi> {
  const pr = (nodo.props ?? {}) as Record<string, unknown>;
  const r: ValoresKpi = { valor: null, anterior: null, objetivo: null, serie: null };
  try {
    // «El periodo anterior»: el mismo cálculo del valor con el periodo anterior del panel (en las fórmulas,
    // filtros.x.desde y .hasta pasan a ser los del periodo anterior).
    const comparaPeriodo = pr.compOrigen === "periodoAnterior";
    const ctxAnterior: ContextoValores = { ...ctx, filtros: ctx.filtrosAnteriores ?? ctx.filtros };
    const [valor, anterior] = await Promise.all([
      valorDe(app, pagina, pr, "", ctx, query, datos, diseno),
      comparaPeriodo ? (ctx.filtrosAnteriores ? valorDe(app, pagina, pr, "", ctxAnterior, query, datos, diseno, true) : Promise.resolve(null)) : valorDe(app, pagina, pr, "comp", ctx, query, datos, diseno),
    ]);
    r.valor = valor;
    r.anterior = anterior;
    if (typeof pr.objetivo === "string" && pr.objetivo) r.objetivo = numero(evaluarValor(pr.objetivo, ctx));
    const tf = typeof pr.tendenciaFuente === "string" ? pr.tendenciaFuente : "";
    const fecha = typeof pr.tendenciaFecha === "string" ? pr.tendenciaFecha : "";
    if (tf && fecha) {
      const campo = typeof pr.tendenciaCampo === "string" ? pr.tendenciaCampo : "";
      const { registros } = await leerTodos(app, pagina, tf, [fecha, ...(campo ? [campo] : [])], ctx, query, 20000, (datos[tf]?.extra ?? []).filter((x) => x.campo !== fecha));
      const d = agregarParaGrafico("lineas", registros, { dimension: fecha, agruparFecha: (pr.tendenciaAgrupar as "mes") ?? "mes", series: [campo ? { campo, agregacion: "suma" } : { agregacion: "cuenta" }] }, () => true) as { categorias: string[]; series: { datos: (number | null)[] }[] } | null;
      if (d && d.categorias.length) r.serie = { etiquetas: d.categorias.slice(-12), valores: d.series[0]!.datos.slice(-12) };
    }
  } catch (e) {
    r.error = mensajeError(e, "No se pudo calcular");
  }
  return r;
}
