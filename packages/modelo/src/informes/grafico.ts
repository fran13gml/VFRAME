/**
 * Gráficos de los informes con ECharts (el mismo de la app): la opción sale de la especificación ya calculada por el
 * motor, y `svgDeGrafico` la dibuja en SVG con el módulo que le pasen (en el servidor, el de Node con ssr; en el
 * navegador del editor, el suyo). Sin animación: se imprime tal cual.
 */
import type { EspecGrafico } from "./motor.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Op = Record<string, any>;

/** Colores de la casa (los de los gráficos de la app, «vivos»). */
export const PALETA_INFORMES = ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#64748b"];

/** 1 mm en píxeles CSS (96 ppp). */
export const PX_POR_MM = 96 / 25.4;

// Con separador de miles siempre (como los números del informe: 1.234).
const numeroEs = (v: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2, useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(v);

/** Opción de ECharts de un gráfico del informe (con formateadores en español). */
export function opcionGrafico(e: EspecGrafico): Op {
  const paleta = e.series.map((s, i) => s.color ?? PALETA_INFORMES[i % PALETA_INFORMES.length]!);
  const circular = e.grafico === "tarta" || e.grafico === "anillo";
  const texto = { fontFamily: "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", fontSize: 10, color: "#334155" };
  const base: Op = {
    animation: false,
    color: circular ? PALETA_INFORMES : paleta,
    textStyle: texto,
    title: e.titulo ? { text: e.titulo, left: "center", top: 2, textStyle: { fontSize: 11, fontWeight: 700, color: "#1f2937" } } : undefined,
    legend: e.leyenda && (circular || e.series.length > 1) ? { bottom: 0, type: "plain", itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 9 } } : undefined,
  };
  if (circular) {
    const s = e.series[0]!;
    return {
      ...base,
      series: [
        {
          type: "pie",
          radius: e.grafico === "anillo" ? ["42%", "68%"] : "68%",
          center: ["50%", e.titulo ? "52%" : "48%"],
          data: e.categorias.map((c, i) => ({ name: c, value: s.valores[i] ?? 0, label: { formatter: e.etiquetas ? `${c}: ${s.textos[i] ?? ""}` : c } })),
          label: { show: true, fontSize: 9 },
        },
      ],
    };
  }
  const horizontal = e.grafico === "barrasHorizontales";
  const categorias = { type: "category", data: e.categorias, axisLabel: { fontSize: 9, interval: 0, hideOverlap: true }, axisTick: { alignWithLabel: true } };
  const valores = { type: "value", axisLabel: { fontSize: 9, formatter: numeroEs }, splitLine: { lineStyle: { color: "#e2e8f0" } } };
  return {
    ...base,
    grid: { left: 8, right: 12, top: e.titulo ? 26 : 10, bottom: base.legend ? 28 : 8, containLabel: true },
    xAxis: horizontal ? valores : categorias,
    yAxis: horizontal ? { ...categorias, inverse: true } : valores,
    series: e.series.map((s) => ({
      name: s.nombre,
      type: e.grafico === "lineas" || e.grafico === "area" ? "line" : "bar",
      ...(e.grafico === "area" ? { areaStyle: { opacity: 0.25 } } : {}),
      data: s.valores.map((v, i) => ({ value: v, label: { formatter: s.textos[i] ?? "" } })),
      label: { show: e.etiquetas, position: horizontal ? "right" : "top", fontSize: 8 },
      barMaxWidth: 36,
    })),
  };
}

/** Lo mínimo de ECharts que hace falta (así el modelo no depende de él). */
export interface ModuloECharts {
  init(dom: null | unknown, tema: null, o: { renderer: "svg"; ssr?: boolean; width: number; height: number }): { setOption(o: Op): void; renderToSVGString(): string; dispose(): void };
}

/** SVG del gráfico con el ECharts que se pase (ssr: sin DOM). */
export function svgDeGrafico(echarts: ModuloECharts, e: EspecGrafico): string {
  const g = echarts.init(null, null, { renderer: "svg", ssr: true, width: Math.max(40, Math.round(e.ancho * PX_POR_MM)), height: Math.max(30, Math.round(e.alto * PX_POR_MM)) });
  try {
    g.setOption(opcionGrafico(e));
    return g.renderToSVGString();
  } finally {
    g.dispose();
  }
}
