/**
 * Opción de ECharts a partir del tipo, los datos (ya con la forma de su contrato) y la apariencia. Se ejecuta en el
 * navegador (los formateadores son funciones). `libre`: los datos SON la opción. Al final se mezclan las «opciones
 * de ECharts» escritas en la definición (todo lo que ECharts permite).
 */
import { tipoGrafico } from "@velneo-builder/modelo";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Op = Record<string, any>;

export interface Apariencia {
  tipo: string;
  leyenda: string;
  etiquetas: boolean;
  formato: string;
  decimales: number;
  paleta: string;
  zoom: boolean;
  herramientas: boolean;
  animacion: boolean;
  objetivo: number | null;
  maximo: number;
  colorPrincipal: string;
  extra?: Op | null;
}

const PALETAS: Record<string, string[]> = {
  vivos: ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#64748b"],
  pastel: ["#93c5fd", "#fcd34d", "#86efac", "#fca5a5", "#c4b5fd", "#67e8f9", "#f9a8d4", "#bef264", "#fdba74", "#cbd5e1"],
  calidos: ["#b91c1c", "#ea580c", "#f59e0b", "#facc15", "#dc2626", "#fb923c", "#fbbf24", "#a16207"],
  frios: ["#1e3a8a", "#2563eb", "#0891b2", "#0d9488", "#4f46e5", "#7c3aed", "#0284c7", "#059669"],
  semaforo: ["#16a34a", "#f59e0b", "#dc2626", "#2563eb", "#64748b"],
};

function mezclar(c1: string, c2: string, t: number): string {
  const h = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const a = h(c1);
  const b = h(c2);
  return `#${a.map((x, i) => Math.round(x + (b[i]! - x) * t).toString(16).padStart(2, "0")).join("")}`;
}

export function paleta(nombre: string, principal: string): string[] {
  const p = /^#[0-9a-f]{6}$/i.test(principal) ? principal : "#185fa5";
  if (nombre === "monocromo") return [0, 0.25, 0.45, 0.6, 0.72, 0.82].map((t) => mezclar(p, "#ffffff", t));
  if (nombre === "tema") return [p, "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#64748b"];
  return PALETAS[nombre] ?? PALETAS.vivos!;
}

export function formateador(formato: string, decimales: number): (v: unknown) => string {
  return (v: unknown) => {
    const n = typeof v === "number" ? v : Number(v);
    if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return v === null || v === undefined ? "" : String(v);
    switch (formato) {
      case "entero":
        return Math.round(n).toLocaleString("es-ES");
      case "moneda":
        return n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: decimales });
      case "porcentaje":
        return `${n.toLocaleString("es-ES", { maximumFractionDigits: decimales })} %`;
      case "compacto":
        return new Intl.NumberFormat("es-ES", { notation: "compact", maximumFractionDigits: 1 }).format(n);
      default:
        return n.toLocaleString("es-ES", { maximumFractionDigits: decimales });
    }
  };
}

/** Mezcla profunda (los arrays se sustituyen). */
export function mezclarOpcion(a: Op, b: Op | null | undefined): Op {
  if (!b) return a;
  const r: Op = { ...a };
  for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" && !Array.isArray(a[k]) ? mezclarOpcion(a[k], v) : v;
  return r;
}

const cuartiles = (vals: number[]): number[] => {
  const s = [...vals].sort((x, y) => x - y);
  if (!s.length) return [0, 0, 0, 0, 0];
  const q = (p: number) => {
    const i = (s.length - 1) * p;
    const lo = Math.floor(i);
    return s[lo]! + (s[Math.ceil(i)]! - s[lo]!) * (i - lo);
  };
  return [s[0]!, q(0.25), q(0.5), q(0.75), s[s.length - 1]!];
};

const aTiempo = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00` : s).getTime();

export function construirOpcion(datos: any, a: Apariencia): Op {
  const t = tipoGrafico(a.tipo);
  const fmt = formateador(a.formato, a.decimales);
  const colores = paleta(a.paleta, a.colorPrincipal);
  const etiqueta = (pos?: string) => ({ show: a.etiquetas, ...(pos ? { position: pos } : {}), formatter: (p: any) => fmt(Array.isArray(p.value) ? p.value[p.value.length - 1] : p.value), fontSize: 11 });
  const base: Op = {
    color: colores,
    animation: a.animacion,
    animationDuration: 500,
    textStyle: { fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" },
    tooltip: { trigger: "item", valueFormatter: fmt, confine: true },
    grid: { left: 12, right: 16, top: 36, bottom: 12, containLabel: true },
  };
  const leyenda = (forzar = false): Op => {
    if (a.leyenda === "ninguna") return { show: false };
    if (a.leyenda === "auto" && !forzar) return { show: false };
    const pos = a.leyenda === "auto" ? "arriba" : a.leyenda;
    return { show: true, type: "scroll", ...(pos === "abajo" ? { bottom: 0, left: "center" } : pos === "derecha" ? { right: 0, top: "middle", orient: "vertical" } : { top: 0, left: 0, right: a.herramientas ? 112 : 0 }) };
  };
  const herramientas = (magic: boolean): Op =>
    a.herramientas
      ? {
          toolbox: {
            right: 4,
            top: 0,
            itemSize: 13,
            feature: {
              ...(magic ? { magicType: { type: ["line", "bar"], title: { line: "Líneas", bar: "Barras" } } } : {}),
              dataView: { readOnly: true, title: "Ver los datos", lang: ["Datos", "Cerrar", "Actualizar"] },
              restore: { title: "Restablecer" },
              saveAsImage: { title: "Descargar imagen", pixelRatio: 2 },
            },
          },
        }
      : {};
  if (!t) return base;
  let op: Op;
  switch (t.familia) {
    case "libre":
      return mezclarOpcion(mezclarOpcion({ ...base, ...herramientas(false) }, datos), a.extra);
    case "categorias": {
      const cats: string[] = datos.categorias;
      let series: any[] = datos.series;
      const horizontal = t.id === "barrasHorizontales";
      const muchas = series.length > 1;
      const ejeCat: Op = { type: "category", data: cats, axisTick: { alignWithLabel: true }, axisLabel: { hideOverlap: true } };
      const ejeVal: Op = { type: "value", axisLabel: { formatter: fmt }, splitLine: { lineStyle: { color: "#eef0f3" } } };
      const marca = a.objetivo !== null ? { markLine: { silent: true, symbol: "none", lineStyle: { type: "dashed", color: "#dc2626" }, label: { position: "insideEndTop", formatter: `Objetivo ${fmt(a.objetivo)}`, color: "#dc2626", fontSize: 11 }, data: [horizontal ? { xAxis: a.objetivo } : { yAxis: a.objetivo }] } } : {};
      const zoom = a.zoom ? { dataZoom: [{ type: "inside" }, { type: "slider", height: 18, bottom: 4 }] } : {};
      if (a.zoom) base.grid.bottom = 36;
      if (t.id === "pareto") {
        const s0 = series[0];
        const orden = cats.map((c, i) => [c, Number(s0.datos[i]) || 0] as const).sort((x, y) => y[1] - x[1]);
        const tot = orden.reduce((s, x) => s + x[1], 0) || 1;
        let acc = 0;
        op = {
          ...base,
          tooltip: { trigger: "axis" },
          legend: leyenda(true),
          xAxis: { ...ejeCat, data: orden.map((x) => x[0]) },
          yAxis: [ejeVal, { type: "value", max: 100, axisLabel: { formatter: "{value} %" }, splitLine: { show: false } }],
          series: [
            { name: s0.nombre, type: "bar", data: orden.map((x) => x[1]), label: etiqueta("top"), tooltip: { valueFormatter: fmt } },
            { name: "% acumulado", type: "line", yAxisIndex: 1, smooth: true, symbolSize: 6, data: orden.map((x) => +(((acc += x[1]) / tot) * 100).toFixed(1)), tooltip: { valueFormatter: (v: number) => `${v} %` }, markLine: { silent: true, symbol: "none", lineStyle: { type: "dashed", color: "#dc2626" }, data: [{ yAxis: 80 }], label: { position: "insideStartTop", formatter: "80 %", color: "#dc2626", fontSize: 11 } } },
          ],
          ...zoom,
        };
        break;
      }
      if (t.id === "cascada") {
        const d: number[] = series[0].datos.map((x: any) => Number(x) || 0);
        let run = 0;
        const baseV: number[] = [];
        const sube: (number | string)[] = [];
        const baja: (number | string)[] = [];
        for (const v of d) {
          baseV.push(v >= 0 ? run : run + v);
          sube.push(v >= 0 ? v : "-");
          baja.push(v < 0 ? -v : "-");
          run += v;
        }
        op = {
          ...base,
          tooltip: { trigger: "axis", formatter: (ps: any[]) => `${ps[0].name}: ${fmt(d[ps[0].dataIndex] ?? run)}` },
          xAxis: { ...ejeCat, data: [...cats, "Total"] },
          yAxis: ejeVal,
          series: [
            { type: "bar", stack: "c", silent: true, itemStyle: { color: "transparent" }, data: [...baseV, 0] },
            { name: "Sube", type: "bar", stack: "c", itemStyle: { color: "#16a34a" }, label: etiqueta("top"), data: [...sube, "-"] },
            { name: "Baja", type: "bar", stack: "c", itemStyle: { color: "#dc2626" }, label: etiqueta("bottom"), data: [...baja, "-"] },
            { name: "Total", type: "bar", stack: "c", itemStyle: { color: colores[0] }, label: etiqueta("top"), data: [...d.map(() => "-"), run] },
          ],
        };
        break;
      }
      if (t.id === "barras100") {
        const tot = cats.map((_, i) => series.reduce((s, x) => s + (Number(x.datos[i]) || 0), 0) || 1);
        series = series.map((s) => ({ ...s, datos: s.datos.map((v: any, i: number) => +(((Number(v) || 0) / tot[i]!) * 100).toFixed(2)) }));
      }
      const polar = t.id === "barrasPolares";
      const tipoSerie = (s: any, i: number) => {
        if (t.id === "combinado") return s.tipo ?? (i === 0 ? "barras" : "lineas");
        if (["lineas", "lineasSuaves", "escalones"].includes(t.id)) return "lineas";
        if (["area", "areaApilada"].includes(t.id)) return "area";
        return "barras";
      };
      const dobleEje = series.some((s, i) => s.eje === 1 || (t.id === "combinado" && i > 0 && s.eje !== 0 && !s.tipo));
      op = {
        ...base,
        tooltip: { trigger: "axis", axisPointer: { type: polar ? "none" : "shadow" }, valueFormatter: t.id === "barras100" ? (v: number) => `${v} %` : fmt, confine: true },
        legend: leyenda(muchas),
        ...(polar
          ? { polar: { radius: [24, "78%"] }, angleAxis: { type: "category", data: cats, startAngle: 90 }, radiusAxis: { axisLabel: { formatter: fmt } } }
          : {
              xAxis: horizontal ? ejeVal : { ...ejeCat, boundaryGap: !["lineas", "lineasSuaves", "area", "areaApilada", "escalones"].includes(t.id) },
              yAxis: horizontal ? { ...ejeCat, inverse: true } : dobleEje ? [ejeVal, { ...ejeVal, axisLabel: { formatter: formateador(a.formato === "moneda" ? "numero" : a.formato, a.decimales) }, splitLine: { show: false } }] : t.id === "barras100" ? { ...ejeVal, max: 100, axisLabel: { formatter: "{value} %" } } : ejeVal,
            }),
        series: series.map((s, i) => {
          const tipoS = tipoSerie(s, i);
          return {
            name: s.nombre,
            type: tipoS === "barras" ? "bar" : "line",
            data: s.datos,
            ...(polar ? { coordinateSystem: "polar", stack: "p" } : {}),
            ...(["barrasApiladas", "barras100", "areaApilada"].includes(t.id) ? { stack: "total" } : {}),
            ...(tipoS !== "barras" ? { smooth: t.id === "lineasSuaves" || t.id === "areaApilada" || t.id === "area" ? 0.3 : false, symbolSize: 6, showSymbol: cats.length <= 40 } : { barMaxWidth: 48, itemStyle: { borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0] } }),
            ...(tipoS === "area" ? { areaStyle: { opacity: 0.25 } } : {}),
            ...(t.id === "escalones" ? { step: "middle" } : {}),
            ...(dobleEje && (s.eje === 1 || (t.id === "combinado" && i > 0 && s.eje !== 0 && !s.tipo)) ? { yAxisIndex: 1, tooltip: { valueFormatter: formateador(a.formato === "moneda" ? "numero" : a.formato, a.decimales) } } : {}),
            ...(i === 0 ? marca : {}),
            label: etiqueta(horizontal ? "right" : "top"),
            emphasis: { focus: "series" },
          };
        }),
        ...zoom,
      };
      if (horizontal) base.grid.right = 40;
      break;
    }
    case "partes": {
      const d = (datos.datos as any[]).map((x) => ({ name: x.nombre, value: x.valor }));
      const total = d.reduce((s, x) => s + (Number(x.value) || 0), 0);
      if (t.id === "embudo") {
        op = { ...base, legend: leyenda(true), series: [{ type: "funnel", left: "10%", width: "80%", top: 32, bottom: 12, sort: "descending", gap: 2, label: { show: true, position: "inside", formatter: (p: any) => `${p.name}\n${fmt(p.value)}` }, data: d }] };
        break;
      }
      op = {
        ...base,
        tooltip: { trigger: "item", formatter: (p: any) => `${p.marker}${p.name}: <b>${fmt(p.value)}</b> (${p.percent} %)` },
        legend: leyenda(true),
        ...(t.id === "donut" ? { title: { text: fmt(total), subtext: "Total", left: "center", top: "51%", textStyle: { fontSize: 20, fontWeight: 600 }, subtextStyle: { fontSize: 12 }, itemGap: 2 } } : {}),
        series: [
          {
            type: "pie",
            name: "Valor",
            center: ["50%", "56%"],
            radius: t.id === "donut" ? ["44%", "66%"] : t.id === "rosa" ? ["12%", "66%"] : "64%",
            avoidLabelOverlap: true,
            labelLine: { length: 8, length2: 8 },
            ...(t.id === "rosa" ? { roseType: "area" } : {}),
            itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: t.id === "donut" ? 6 : 2 },
            label: { show: true, formatter: a.etiquetas ? (p: any) => `${p.name}\n${fmt(p.value)}` : "{b}\n{d} %", fontSize: 11, overflow: "break", width: 84, lineHeight: 14 },
            data: d,
          },
        ],
      };
      break;
    }
    case "jerarquia": {
      const map = (n: any): Op => ({ name: n.nombre, ...(n.valor !== undefined ? { value: n.valor } : {}), ...(n.hijos ? { children: n.hijos.map(map) } : {}) });
      const d = (datos.datos as any[]).map(map);
      op =
        t.id === "treemap"
          ? { ...base, series: [{ type: "treemap", data: d, roam: false, breadcrumb: { show: true, bottom: 0 }, label: { show: true, formatter: (p: any) => `${p.name}\n${fmt(p.value)}` }, upperLabel: { show: true, height: 20 }, levels: [{ itemStyle: { borderColor: "#fff", borderWidth: 3, gapWidth: 3 } }, { itemStyle: { borderColor: "#fff", borderWidth: 1, gapWidth: 1 }, colorSaturation: [0.35, 0.6] }] }] }
          : { ...base, series: [{ type: "sunburst", data: d, radius: ["12%", "90%"], label: { rotate: "radial", fontSize: 11 }, itemStyle: { borderColor: "#fff", borderWidth: 2 }, emphasis: { focus: "ancestor" } }] };
      break;
    }
    case "puntos": {
      const max = Math.max(1, ...(datos.series as any[]).flatMap((s) => s.puntos.map((p: number[]) => p[2] ?? 0)));
      op = {
        ...base,
        tooltip: { trigger: "item", formatter: (p: any) => `${p.seriesName}<br/>X: ${fmt(p.value[0])} · Y: ${fmt(p.value[1])}${p.value[2] !== undefined ? ` · ${fmt(p.value[2])}` : ""}` },
        legend: leyenda(datos.series.length > 1),
        xAxis: { type: "value", scale: true, axisLabel: { formatter: fmt }, splitLine: { lineStyle: { color: "#eef0f3" } } },
        yAxis: { type: "value", scale: true, axisLabel: { formatter: fmt }, splitLine: { lineStyle: { color: "#eef0f3" } } },
        series: (datos.series as any[]).map((s) => ({ name: s.nombre, type: "scatter", data: s.puntos, symbolSize: t.id === "burbujas" ? (v: number[]) => 8 + Math.sqrt((v[2] ?? 0) / max) * 40 : 9, itemStyle: { opacity: 0.8 }, emphasis: { focus: "series" } })),
        ...(a.zoom ? { dataZoom: [{ type: "inside", xAxisIndex: 0 }, { type: "inside", yAxisIndex: 0 }] } : {}),
      };
      break;
    }
    case "radar": {
      const ind = (datos.indicadores as any[]).map((x, j) => ({ name: x.nombre, max: x.max ?? Math.max(1, ...(datos.series as any[]).map((s) => s.valores[j] ?? 0)) * 1.1 }));
      op = { ...base, legend: leyenda(true), radar: { indicator: ind, radius: "62%", center: ["50%", "58%"], splitArea: { areaStyle: { color: ["#fafbfc", "#f3f5f8"] } } }, series: [{ type: "radar", data: (datos.series as any[]).map((s) => ({ name: s.nombre, value: s.valores, areaStyle: { opacity: 0.15 } })) }] };
      break;
    }
    case "indicador": {
      const min = datos.min ?? 0;
      const max = datos.max ?? a.maximo ?? 100;
      const obj = datos.objetivo ?? a.objetivo;
      if (t.id === "progresoCircular") {
        const pct = max > min ? ((datos.valor - min) / (max - min)) * 100 : 0;
        op = {
          ...base,
          series: [
            {
              type: "gauge",
              startAngle: 90,
              endAngle: -270,
              min: 0,
              max: 100,
              pointer: { show: false },
              progress: { show: true, overlap: false, roundCap: true, clip: false, width: 16, itemStyle: { color: colores[0] } },
              axisLine: { lineStyle: { width: 16, color: [[1, "#eef0f3"]] } },
              splitLine: { show: false },
              axisTick: { show: false },
              axisLabel: { show: false },
              title: { show: !!datos.nombre, offsetCenter: [0, "28%"], fontSize: 13, color: "#5f6b76" },
              detail: { valueAnimation: true, offsetCenter: [0, datos.nombre ? "-8%" : 0], fontSize: 26, fontWeight: 600, formatter: () => `${pct.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %` },
              data: [{ value: +pct.toFixed(2), name: datos.nombre ?? "" }],
            },
          ],
        };
        break;
      }
      const tramos: [number, string][] = obj !== null && obj !== undefined && max > min ? [[Math.max(0, Math.min(1, (obj - min) / (max - min))), "#e5e7eb"], [1, "#dcfce7"]] : [[1, "#e5e7eb"]];
      op = {
        ...base,
        series: [
          {
            type: "gauge",
            min,
            max,
            radius: "92%",
            center: ["50%", "60%"],
            startAngle: 200,
            endAngle: -20,
            progress: { show: true, width: 14, itemStyle: { color: colores[0] } },
            axisLine: { lineStyle: { width: 14, color: tramos } },
            pointer: { length: "58%", width: 5, itemStyle: { color: "#334155" } },
            anchor: { show: true, size: 10, itemStyle: { color: "#334155" } },
            axisTick: { distance: -20, length: 5, lineStyle: { color: "#94a3b8" } },
            splitLine: { distance: -22, length: 10, lineStyle: { color: "#94a3b8" } },
            axisLabel: { distance: -8, fontSize: 10, color: "#64748b", formatter: (v: number) => formateador(a.formato === "porcentaje" ? "numero" : a.formato, 0)(v) },
            title: { show: !!datos.nombre, offsetCenter: [0, "45%"], fontSize: 13, color: "#5f6b76" },
            detail: { valueAnimation: true, offsetCenter: [0, "20%"], fontSize: 24, fontWeight: 600, formatter: fmt },
            data: [{ value: datos.valor, name: datos.nombre ?? "" }],
            ...(obj !== null && obj !== undefined ? { markPoint: undefined } : {}),
          },
        ],
      };
      break;
    }
    case "matriz": {
      const vals = (datos.datos as any[]).map((d) => d[2]).filter((v: any) => typeof v === "number");
      op = {
        ...base,
        tooltip: { trigger: "item", formatter: (p: any) => `${datos.x[p.value[0]]} · ${datos.y[p.value[1]]}: <b>${fmt(p.value[2])}</b>` },
        grid: { ...base.grid, bottom: 64 },
        xAxis: { type: "category", data: datos.x, splitArea: { show: true } },
        yAxis: { type: "category", data: datos.y, splitArea: { show: true } },
        visualMap: { min: Math.min(0, ...vals), max: Math.max(1, ...vals), calculable: true, orient: "horizontal", left: "center", bottom: 0, itemHeight: 120, inRange: { color: [mezclar(colores[0]!, "#ffffff", 0.88), colores[0]] }, formatter: fmt },
        series: [{ type: "heatmap", data: datos.datos, label: { show: a.etiquetas, formatter: (p: any) => fmt(p.value[2]) }, itemStyle: { borderColor: "#fff", borderWidth: 1 } }],
      };
      break;
    }
    case "calendario": {
      const d = datos.datos as [string, number][];
      const anios = [...new Set(d.map((x) => x[0].slice(0, 4)))].sort().slice(-3);
      const vals = d.map((x) => x[1]);
      // Un solo año y pocos meses: solo esos meses (no el año entero).
      const fechas = d.map((x) => x[0].slice(0, 10)).sort();
      const corto = anios.length === 1 && fechas.length > 0 && +fechas.at(-1)!.slice(5, 7) - +fechas[0]!.slice(5, 7) < 6;
      const rango = (y: string) => (corto ? [`${fechas[0]!.slice(0, 7)}-01`, `${fechas.at(-1)!.slice(0, 7)}-28`] : y);
      op = {
        ...base,
        tooltip: { trigger: "item", formatter: (p: any) => `${p.value[0]}: <b>${fmt(p.value[1])}</b>` },
        visualMap: { min: 0, max: Math.max(1, ...vals), calculable: true, orient: "horizontal", left: "center", bottom: 0, inRange: { color: [mezclar(colores[0]!, "#ffffff", 0.9), colores[0]] } },
        calendar: anios.map((y, i) => ({ range: rango(y), top: 40 + i * 150, left: 40, right: 16, cellSize: corto ? ["auto", 18] : ["auto", 14], dayLabel: { firstDay: 1, nameMap: ["D", "L", "M", "X", "J", "V", "S"] }, monthLabel: { nameMap: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] }, yearLabel: { show: anios.length > 1 }, itemStyle: { borderColor: "#fff" } })),
        series: anios.map((y, i) => ({ type: "heatmap", coordinateSystem: "calendar", calendarIndex: i, data: d.filter((x) => x[0].startsWith(y)).map((x) => [x[0].slice(0, 10), x[1]]) })),
      };
      break;
    }
    case "flujo":
      op = {
        ...base,
        tooltip: { trigger: "item", valueFormatter: fmt },
        series: [{ type: "sankey", left: 8, right: 90, nodeWidth: 14, nodeGap: 10, data: (datos.nodos as any[]).map((n, i) => ({ name: n.nombre, itemStyle: { color: colores[i % colores.length] } })), links: (datos.enlaces as any[]).map((l) => ({ source: l.origen, target: l.destino, value: l.valor })), emphasis: { focus: "adjacency" }, lineStyle: { color: "gradient", curveness: 0.5, opacity: 0.35 }, label: { fontSize: 11 } }],
      };
      break;
    case "cajas":
      op = {
        ...base,
        legend: leyenda(datos.series.length > 1),
        tooltip: { trigger: "item", formatter: (p: any) => (Array.isArray(p.value) && p.value.length >= 6 ? `${p.name}<br/>Máx ${fmt(p.value[5])}<br/>Q3 ${fmt(p.value[4])}<br/>Mediana ${fmt(p.value[3])}<br/>Q1 ${fmt(p.value[2])}<br/>Mín ${fmt(p.value[1])}` : p.name) },
        xAxis: { type: "category", data: datos.categorias },
        yAxis: { type: "value", scale: true, axisLabel: { formatter: fmt }, splitLine: { lineStyle: { color: "#eef0f3" } } },
        series: (datos.series as any[]).map((s) => ({ name: s.nombre, type: "boxplot", data: s.datos.map((v: number[]) => cuartiles(v)), itemStyle: { borderWidth: 1.5 } })),
      };
      break;
    case "velas":
      op = {
        ...base,
        tooltip: { trigger: "axis", axisPointer: { type: "cross" } },
        xAxis: { type: "category", data: datos.categorias, boundaryGap: true },
        yAxis: { type: "value", scale: true, axisLabel: { formatter: fmt }, splitLine: { lineStyle: { color: "#eef0f3" } } },
        series: [{ type: "candlestick", data: datos.datos, itemStyle: { color: "#16a34a", color0: "#dc2626", borderColor: "#16a34a", borderColor0: "#dc2626" } }],
        ...(a.zoom ? { dataZoom: [{ type: "inside" }, { type: "slider", height: 18, bottom: 4 }] } : {}),
      };
      break;
    case "tareas": {
      const tareas = datos.tareas as any[];
      const grupos = [...new Set(tareas.map((x) => x.grupo ?? ""))];
      const nombres = tareas.map((x) => x.nombre);
      op = {
        ...base,
        tooltip: { trigger: "item", formatter: (p: any) => `<b>${p.value[3]}</b><br/>${new Date(p.value[1]).toLocaleDateString("es-ES")} → ${new Date(p.value[2]).toLocaleDateString("es-ES")}${p.value[4] !== undefined ? `<br/>${p.value[4]} %` : ""}` },
        legend: { show: false },
        grid: { ...base.grid, left: 12 },
        xAxis: { type: "time", position: "top", minInterval: 86400000, splitLine: { lineStyle: { color: "#eef0f3" } }, axisLabel: { hideOverlap: true, formatter: (v: number) => new Date(v).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }) } },
        yAxis: { type: "category", data: nombres, inverse: true, axisTick: { show: false } },
        dataZoom: a.zoom ? [{ type: "inside", xAxisIndex: 0, filterMode: "weakFilter" }, { type: "slider", xAxisIndex: 0, height: 16, bottom: 4, filterMode: "weakFilter" }] : [],
        series: [
          {
            type: "custom",
            encode: { x: [1, 2], y: 0 },
            renderItem: (_p: any, api: any) => {
              const y = api.value(0);
              const ini = api.coord([api.value(1), y]);
              const fin = api.coord([api.value(2), y]);
              const alto = api.size([0, 1])[1] * 0.55;
              const ancho = Math.max(2, fin[0] - ini[0]);
              const prog = api.value(4);
              const color = colores[grupos.indexOf(tareas[api.value(5)]?.grupo ?? "") % colores.length];
              return {
                type: "group",
                children: [
                  { type: "rect", shape: { x: ini[0], y: ini[1] - alto / 2, width: ancho, height: alto, r: 4 }, style: { fill: color, opacity: 0.35 } },
                  { type: "rect", shape: { x: ini[0], y: ini[1] - alto / 2, width: (ancho * (Number.isFinite(prog) ? prog : 100)) / 100, height: alto, r: 4 }, style: { fill: color } },
                ],
              };
            },
            data: tareas.map((x, i) => [i, aTiempo(x.inicio), aTiempo(x.fin), x.nombre, x.progreso, i]),
          },
        ],
      };
      break;
    }
    default:
      op = base;
  }
  const magic = t.familia === "categorias" && !["pareto", "cascada", "barrasPolares", "combinado"].includes(t.id);
  return mezclarOpcion({ ...op, ...herramientas(magic) }, a.extra);
}
