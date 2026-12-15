/**
 * Gráficos (COMPONENTES-LOTE-V1.md §2 quinquies). Cada tipo pide sus datos con una FORMA de JSON fija (contrato):
 * la entregue un proceso de Velneo, una fórmula o la agregación de una fuente de la página, se comprueba con su
 * esquema y, si no encaja, se dice qué se esperaba con un ejemplo. El dibujo (ECharts) sale de tipo + datos +
 * apariencia; `libre` es la opción completa de ECharts (máxima potencia, la entrega un proceso).
 */
import { z } from "zod";

// ---------------------------------------------------------------- contratos (formas del JSON)

const num = z.number().finite();
const texto = z.union([z.string(), z.number()]).transform(String);

export const DatosCategorias = z.object({
  categorias: z.array(texto),
  series: z
    .array(
      z.object({
        nombre: texto,
        datos: z.array(num.nullable()),
        /** En los combinados: cómo se dibuja esta serie y en qué eje. */
        tipo: z.enum(["barras", "lineas", "area"]).optional(),
        eje: z.union([z.literal(0), z.literal(1)]).optional(),
      }),
    )
    .min(1),
});
export const DatosPartes = z.object({ datos: z.array(z.object({ nombre: texto, valor: num })) });
export interface NodoJerarquia {
  nombre: string;
  valor?: number | undefined;
  hijos?: NodoJerarquia[] | undefined;
}
const NodoJ: z.ZodType<NodoJerarquia> = z.lazy(() => z.object({ nombre: texto, valor: num.optional(), hijos: z.array(NodoJ).optional() }));
export const DatosJerarquia = z.object({ datos: z.array(NodoJ) });
export const DatosPuntos = z.object({ series: z.array(z.object({ nombre: texto, puntos: z.array(z.array(num).min(2).max(3)) })).min(1) });
export const DatosRadar = z.object({ indicadores: z.array(z.object({ nombre: texto, max: num.optional() })).min(3), series: z.array(z.object({ nombre: texto, valores: z.array(num) })).min(1) });
export const DatosIndicador = z.object({ valor: num, min: num.optional(), max: num.optional(), objetivo: num.optional(), nombre: texto.optional() });
export const DatosMatriz = z.object({ x: z.array(texto), y: z.array(texto), datos: z.array(z.tuple([z.number().int(), z.number().int(), num.nullable()])) });
export const DatosCalendario = z.object({ datos: z.array(z.tuple([z.string().regex(/^\d{4}-\d{2}-\d{2}/), num])) });
export const DatosFlujo = z.object({ nodos: z.array(z.object({ nombre: texto })), enlaces: z.array(z.object({ origen: texto, destino: texto, valor: num })) });
export const DatosCajas = z.object({ categorias: z.array(texto), series: z.array(z.object({ nombre: texto, datos: z.array(z.array(num)) })).min(1) });
export const DatosVelas = z.object({ categorias: z.array(texto), datos: z.array(z.tuple([num, num, num, num])) });
export const DatosTareas = z.object({
  tareas: z.array(z.object({ nombre: texto, inicio: z.string(), fin: z.string(), grupo: texto.optional(), progreso: num.min(0).max(100).optional() })),
});
export const DatosLibre = z.record(z.string(), z.unknown());

export const FAMILIAS = {
  categorias: { esquema: DatosCategorias, ejemplo: { categorias: ["Ene", "Feb", "Mar"], series: [{ nombre: "Ventas", datos: [120, 200, 150] }, { nombre: "Compras", datos: [80, 90, 110] }] } },
  partes: { esquema: DatosPartes, ejemplo: { datos: [{ nombre: "Madrid", valor: 40 }, { nombre: "Sevilla", valor: 25 }, { nombre: "Valencia", valor: 18 }] } },
  jerarquia: { esquema: DatosJerarquia, ejemplo: { datos: [{ nombre: "Carnes", hijos: [{ nombre: "Pollo", valor: 30 }, { nombre: "Pavo", valor: 12 }] }, { nombre: "Huevos", valor: 20 }] } },
  puntos: { esquema: DatosPuntos, ejemplo: { series: [{ nombre: "Lotes", puntos: [[10, 2.1], [20, 2.4, 8], [30, 2.2]] }] } },
  radar: { esquema: DatosRadar, ejemplo: { indicadores: [{ nombre: "Calidad", max: 10 }, { nombre: "Plazo", max: 10 }, { nombre: "Precio", max: 10 }], series: [{ nombre: "Proveedor A", valores: [8, 6, 7] }] } },
  indicador: { esquema: DatosIndicador, ejemplo: { valor: 72, min: 0, max: 100, objetivo: 85, nombre: "OEE" } },
  matriz: { esquema: DatosMatriz, ejemplo: { x: ["L", "M", "X"], y: ["Mañana", "Tarde"], datos: [[0, 0, 5], [1, 0, 7], [2, 1, 3]] } },
  calendario: { esquema: DatosCalendario, ejemplo: { datos: [["2026-01-02", 4], ["2026-01-03", 9]] } },
  flujo: { esquema: DatosFlujo, ejemplo: { nodos: [{ nombre: "Granja" }, { nombre: "Matadero" }, { nombre: "Tienda" }], enlaces: [{ origen: "Granja", destino: "Matadero", valor: 100 }, { origen: "Matadero", destino: "Tienda", valor: 80 }] } },
  cajas: { esquema: DatosCajas, ejemplo: { categorias: ["Lote 1", "Lote 2"], series: [{ nombre: "Peso", datos: [[2.1, 2.3, 2.2, 2.6], [2.0, 2.4, 2.5]] }] } },
  velas: { esquema: DatosVelas, ejemplo: { categorias: ["L", "M", "X"], datos: [[20, 34, 10, 38], [40, 35, 30, 50], [31, 38, 33, 44]] } },
  tareas: { esquema: DatosTareas, ejemplo: { tareas: [{ nombre: "Revisión caldera", inicio: "2026-01-05", fin: "2026-01-07", grupo: "Mantenimiento", progreso: 50 }] } },
  libre: { esquema: DatosLibre, ejemplo: { xAxis: { type: "category", data: ["A", "B"] }, yAxis: {}, series: [{ type: "bar", data: [3, 5] }] } },
} as const;
export type FamiliaGrafico = keyof typeof FAMILIAS;

export interface TipoGrafico {
  id: string;
  nombre: string;
  familia: FamiliaGrafico;
  grupo: string;
  descripcion: string;
}

/** Catálogo de tipos (lo que se ofrece en el editor). */
export const TIPOS_GRAFICO: readonly TipoGrafico[] = [
  { id: "barras", nombre: "Barras", familia: "categorias", grupo: "Comparar", descripcion: "Comparar cantidades por categoría (meses, familias, clientes)." },
  { id: "barrasHorizontales", nombre: "Barras horizontales", familia: "categorias", grupo: "Comparar", descripcion: "Rankings y nombres largos (top clientes, artículos)." },
  { id: "barrasApiladas", nombre: "Barras apiladas", familia: "categorias", grupo: "Comparar", descripcion: "El total y cómo se reparte en cada categoría." },
  { id: "barras100", nombre: "Barras apiladas al 100 %", familia: "categorias", grupo: "Comparar", descripcion: "El reparto en porcentaje de cada categoría." },
  { id: "barrasPolares", nombre: "Barras polares", familia: "categorias", grupo: "Comparar", descripcion: "Barras en círculo (ciclos: horas del día, meses)." },
  { id: "lineas", nombre: "Líneas", familia: "categorias", grupo: "Evolución", descripcion: "Evolución en el tiempo." },
  { id: "lineasSuaves", nombre: "Líneas suaves", familia: "categorias", grupo: "Evolución", descripcion: "Evolución con curvas suaves." },
  { id: "area", nombre: "Área", familia: "categorias", grupo: "Evolución", descripcion: "Evolución destacando el volumen." },
  { id: "areaApilada", nombre: "Área apilada", familia: "categorias", grupo: "Evolución", descripcion: "Evolución del total y de cada parte." },
  { id: "escalones", nombre: "Escalones", familia: "categorias", grupo: "Evolución", descripcion: "Valores que cambian a saltos (precios, stock)." },
  { id: "combinado", nombre: "Barras y líneas (doble eje)", familia: "categorias", grupo: "Evolución", descripcion: "Unidades en barras y porcentaje o importe en línea, cada uno en su eje." },
  { id: "pareto", nombre: "Pareto", familia: "categorias", grupo: "Análisis", descripcion: "Causas ordenadas de mayor a menor y el % acumulado (80/20)." },
  { id: "cascada", nombre: "Cascada", familia: "categorias", grupo: "Análisis", descripcion: "Cómo se llega de un valor a otro sumando y restando (márgenes, tesorería)." },
  { id: "tarta", nombre: "Tarta", familia: "partes", grupo: "Reparto", descripcion: "Reparto de un total (pocas partes)." },
  { id: "donut", nombre: "Donut", familia: "partes", grupo: "Reparto", descripcion: "Reparto con el total en el centro." },
  { id: "rosa", nombre: "Rosa (Nightingale)", familia: "partes", grupo: "Reparto", descripcion: "Reparto con el radio según el valor." },
  { id: "embudo", nombre: "Embudo", familia: "partes", grupo: "Reparto", descripcion: "Fases de un proceso (ofertas → pedidos → facturas)." },
  { id: "treemap", nombre: "Mapa de árbol", familia: "jerarquia", grupo: "Reparto", descripcion: "Reparto jerárquico en rectángulos (familias y artículos)." },
  { id: "sunburst", nombre: "Sol (anillos)", familia: "jerarquia", grupo: "Reparto", descripcion: "Reparto jerárquico en anillos." },
  { id: "dispersion", nombre: "Dispersión", familia: "puntos", grupo: "Relación", descripcion: "Relación entre dos valores (peso y edad, precio y margen)." },
  { id: "burbujas", nombre: "Burbujas", familia: "puntos", grupo: "Relación", descripcion: "Dispersión con un tercer valor en el tamaño." },
  { id: "radar", nombre: "Radar", familia: "radar", grupo: "Relación", descripcion: "Comparar varios aspectos (evaluación de proveedores)." },
  { id: "matriz", nombre: "Mapa de calor", familia: "matriz", grupo: "Relación", descripcion: "Intensidad en una tabla (día × turno, línea × defecto)." },
  { id: "calendario", nombre: "Calendario de calor", familia: "calendario", grupo: "Evolución", descripcion: "Actividad por día del año (incidencias, entregas)." },
  { id: "flujo", nombre: "Flujo (Sankey)", familia: "flujo", grupo: "Relación", descripcion: "De dónde viene y a dónde va (trazabilidad, costes)." },
  { id: "velocimetro", nombre: "Velocímetro", familia: "indicador", grupo: "Indicador", descripcion: "Un valor sobre una escala, con objetivo (OEE, ocupación)." },
  { id: "progresoCircular", nombre: "Progreso circular", familia: "indicador", grupo: "Indicador", descripcion: "Un porcentaje de cumplimiento." },
  { id: "cajas", nombre: "Cajas y bigotes", familia: "cajas", grupo: "Análisis", descripcion: "Dispersión de valores por grupo (calidad, pesos por lote)." },
  { id: "velas", nombre: "Velas", familia: "velas", grupo: "Análisis", descripcion: "Apertura, cierre, mínimo y máximo por periodo (precios de materias primas)." },
  { id: "gantt", nombre: "Gantt", familia: "tareas", grupo: "Planificación", descripcion: "Tareas en el tiempo (órdenes de trabajo, producción, proyectos)." },
  { id: "libre", nombre: "ECharts libre", familia: "libre", grupo: "Avanzado", descripcion: "Un proceso entrega la opción completa de ECharts: cualquier gráfico." },
];
export const IDS_TIPO_GRAFICO = TIPOS_GRAFICO.map((t) => t.id) as [string, ...string[]];
export const tipoGrafico = (id: string) => TIPOS_GRAFICO.find((t) => t.id === id);

export type ResultadoDatos = { ok: true; datos: unknown } | { ok: false; mensaje: string; ejemplo: unknown };

/** Comprueba (y normaliza) el JSON que llega para un tipo; si no encaja, qué se esperaba. */
export function validarDatosGrafico(tipo: string, json: unknown): ResultadoDatos {
  const t = tipoGrafico(tipo);
  if (!t) return { ok: false, mensaje: `Tipo de gráfico desconocido: ${tipo}`, ejemplo: null };
  const f = FAMILIAS[t.familia];
  let v = json;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return { ok: false, mensaje: "No es un JSON válido", ejemplo: f.ejemplo };
    }
  }
  const r = (f.esquema as z.ZodType).safeParse(v);
  if (!r.success) {
    const i = r.error.issues[0]!;
    return { ok: false, mensaje: `El JSON no tiene la forma de «${t.nombre}»: ${i.path.join(".") || "raíz"}: ${i.message}`, ejemplo: f.ejemplo };
  }
  if (t.familia === "categorias") {
    const d = r.data as z.infer<typeof DatosCategorias>;
    const malas = d.series.find((s) => s.datos.length !== d.categorias.length);
    if (malas) return { ok: false, mensaje: `La serie «${malas.nombre}» tiene ${malas.datos.length} valores y hay ${d.categorias.length} categorías`, ejemplo: f.ejemplo };
  }
  return { ok: true, datos: r.data };
}

/** Lo que trae «Al pulsar un punto» como registro: #CATEGORIA, #SERIE y #VALOR (para el validador y el editor). */
export const TABLA_PUNTO_GRAFICO = {
  id: "PUNTO_GRAFICO",
  nombre: "Punto del gráfico",
  indiceLista: "",
  tieneIndiceId: false,
  indices: [],
  campos: (
    [
      ["CATEGORIA", "Categoría", "texto"],
      ["SERIE", "Serie", "texto"],
      ["VALOR", "Valor", "numero"],
    ] as const
  ).map(([id, nombre, tipo]) => ({ id, nombre, tipo, velneo: { tipo: tipo === "numero" ? 6 : 0, longitud: 0, decimales: 6 }, calculado: true, punteroCompuesto: null, enlace: null })),
} as unknown as import("@velneo-builder/conector").TablaEsquema;

// ---------------------------------------------------------------- agregación de una fuente

export const AGREGACIONES = ["suma", "media", "cuenta", "minimo", "maximo", "distintos"] as const;
export type Agregacion = (typeof AGREGACIONES)[number];
export const AGRUPAR_FECHA = ["ninguno", "dia", "semana", "mes", "trimestre", "anio", "diaSemana", "hora"] as const;
export type AgruparFecha = (typeof AGRUPAR_FECHA)[number];

export interface SerieGrafico {
  campo?: string;
  agregacion?: Agregacion;
  nombre?: string;
  tipo?: "barras" | "lineas" | "area";
  eje?: 0 | 1;
}

export interface MapaGrafico {
  dimension?: string;
  agruparFecha?: AgruparFecha;
  series: SerieGrafico[];
  seriePor?: string;
  /** Dispersión / burbujas; Gantt. */
  campoX?: string;
  campoY?: string;
  campoTamano?: string;
  campoInicio?: string;
  campoFin?: string;
  ordenar?: "categoria" | "valorDesc" | "valorAsc";
  /** Solo las N mayores; el resto, en «Otros». */
  limite?: number;
  maximo?: number;
  min?: number;
}

type Reg = Record<string, unknown>;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

/** Clave (ordenable) y etiqueta de una fecha agrupada. */
export function claveFecha(v: unknown, modo: AgruparFecha): { clave: string; etiqueta: string } | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}))?/.exec(s);
  if (!m) return { clave: s, etiqueta: s };
  const [, a, me, d, h] = m;
  const fecha = new Date(Date.UTC(+a!, +me! - 1, +d!));
  switch (modo) {
    case "dia":
      return { clave: `${a}-${me}-${d}`, etiqueta: `${d}/${me}/${a}` };
    case "semana": {
      const t = new Date(fecha);
      const dia = (t.getUTCDay() + 6) % 7;
      t.setUTCDate(t.getUTCDate() - dia + 3);
      const anio = t.getUTCFullYear();
      const primero = new Date(Date.UTC(anio, 0, 4));
      const sem = 1 + Math.round(((t.getTime() - primero.getTime()) / 86400000 - 3 + ((primero.getUTCDay() + 6) % 7)) / 7);
      return { clave: `${anio}-S${String(sem).padStart(2, "0")}`, etiqueta: `S${sem} ${anio}` };
    }
    case "mes":
      return { clave: `${a}-${me}`, etiqueta: `${MESES[+me! - 1]} ${a}` };
    case "trimestre":
      return { clave: `${a}-T${Math.ceil(+me! / 3)}`, etiqueta: `T${Math.ceil(+me! / 3)} ${a}` };
    case "anio":
      return { clave: a!, etiqueta: a! };
    case "diaSemana": {
      const i = (fecha.getUTCDay() + 6) % 7;
      return { clave: String(i), etiqueta: DIAS[i]! };
    }
    case "hora":
      return h === undefined ? null : { clave: h, etiqueta: `${h}:00` };
    default:
      return { clave: s, etiqueta: s };
  }
}

export function agregar(valores: unknown[], ag: Agregacion): number | null {
  if (ag === "cuenta") return valores.length;
  if (ag === "distintos") return new Set(valores.map(String)).size;
  const n = valores.map((v) => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : Number(v))).filter((x) => Number.isFinite(x));
  if (!n.length) return null;
  if (ag === "suma") return n.reduce((a, b) => a + b, 0);
  if (ag === "media") return n.reduce((a, b) => a + b, 0) / n.length;
  if (ag === "minimo") return Math.min(...n);
  return Math.max(...n);
}

const nombreSerie = (s: SerieGrafico) => s.nombre || (s.agregacion === "cuenta" || !s.campo ? "Registros" : s.campo);

/**
 * Registros de una fuente → JSON con la forma del tipo. `etiquetaDe` da el nombre de un valor (p. ej. el texto de
 * una tabla estática); `esFecha` dice si un campo es fecha (para agrupar).
 */
export function agregarParaGrafico(tipo: string, regs: readonly Reg[], m: MapaGrafico, esFecha: (campo: string) => boolean = () => false): unknown {
  const t = tipoGrafico(tipo);
  if (!t) return null;
  const series = m.series.length ? m.series : [{ agregacion: "cuenta" as const }];
  const claveDe = (r: Reg, campo: string | undefined): { clave: string; etiqueta: string } | null => {
    if (!campo) return { clave: "", etiqueta: "Total" };
    const v = r[campo];
    if (esFecha(campo) && m.agruparFecha && m.agruparFecha !== "ninguno") return claveFecha(v, m.agruparFecha);
    if (v === null || v === undefined || v === "") return { clave: "\u0000", etiqueta: "(sin valor)" };
    return { clave: String(v), etiqueta: typeof v === "boolean" ? (v ? "Sí" : "No") : String(v) };
  };
  // Agrupar: categoría → (serie) → valores.
  const grupos = new Map<string, { etiqueta: string; filas: Reg[] }>();
  for (const r of regs) {
    const k = claveDe(r, m.dimension);
    if (!k) continue;
    const g = grupos.get(k.clave) ?? grupos.set(k.clave, { etiqueta: k.etiqueta, filas: [] }).get(k.clave)!;
    g.filas.push(r);
  }
  let claves = [...grupos.keys()];
  const total = (k: string) => agregar(grupos.get(k)!.filas.map((r) => r[series[0]!.campo ?? ""]), series[0]!.agregacion ?? (series[0]!.campo ? "suma" : "cuenta")) ?? 0;
  const ordenar = tipo === "pareto" ? "valorDesc" : (m.ordenar ?? (m.dimension && esFecha(m.dimension) ? "categoria" : t.familia === "partes" ? "valorDesc" : "categoria"));
  if (ordenar === "valorDesc") claves.sort((a, b) => total(b) - total(a));
  else if (ordenar === "valorAsc") claves.sort((a, b) => total(a) - total(b));
  else claves.sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  // Top N + «Otros».
  let otros: Reg[] | null = null;
  if (m.limite && claves.length > m.limite && t.familia !== "tareas") {
    otros = claves.slice(m.limite).flatMap((k) => grupos.get(k)!.filas);
    claves = claves.slice(0, m.limite);
  }
  const etiquetas = claves.map((k) => grupos.get(k)!.etiqueta);
  const filasDe = (i: number) => (i < claves.length ? grupos.get(claves[i]!)!.filas : (otros ?? []));
  const nCat = claves.length + (otros ? 1 : 0);
  const cats = otros ? [...etiquetas, "Otros"] : etiquetas;
  const valor = (filas: Reg[], s: SerieGrafico) => agregar(filas.map((r) => (s.campo ? r[s.campo] : 1)), s.agregacion ?? (s.campo ? "suma" : "cuenta"));

  switch (t.familia) {
    case "categorias": {
      if (m.seriePor) {
        const s0 = series[0]!;
        const sub = [...new Set(regs.map((r) => claveDe(r, m.seriePor)?.etiqueta ?? "(sin valor)"))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
        return {
          categorias: cats,
          series: sub.map((nombre) => ({ nombre, datos: Array.from({ length: nCat }, (_, i) => valor(filasDe(i).filter((r) => (claveDe(r, m.seriePor)?.etiqueta ?? "(sin valor)") === nombre), s0)) })),
        };
      }
      return {
        categorias: cats,
        series: series.map((s) => ({ nombre: nombreSerie(s), datos: Array.from({ length: nCat }, (_, i) => valor(filasDe(i), s)), ...(s.tipo ? { tipo: s.tipo } : {}), ...(s.eje !== undefined ? { eje: s.eje } : {}) })),
      };
    }
    case "partes":
      return { datos: cats.map((nombre, i) => ({ nombre, valor: valor(filasDe(i), series[0]!) ?? 0 })) };
    case "jerarquia": {
      const s0 = series[0]!;
      return {
        datos: cats.map((nombre, i) => {
          const filas = filasDe(i);
          if (!m.seriePor) return { nombre, valor: valor(filas, s0) ?? 0 };
          const sub = new Map<string, Reg[]>();
          for (const r of filas) {
            const k = claveDe(r, m.seriePor)?.etiqueta ?? "(sin valor)";
            (sub.get(k) ?? sub.set(k, []).get(k)!).push(r);
          }
          return { nombre, hijos: [...sub].map(([n, f]) => ({ nombre: n, valor: valor(f, s0) ?? 0 })) };
        }),
      };
    }
    case "puntos": {
      const por = new Map<string, number[][]>();
      for (const r of regs) {
        const x = Number(r[m.campoX ?? ""]);
        const y = Number(r[m.campoY ?? ""]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const nombre = m.seriePor ? (claveDe(r, m.seriePor)?.etiqueta ?? "(sin valor)") : (m.campoY ?? "Puntos");
        const p = m.campoTamano ? [x, y, Number(r[m.campoTamano]) || 0] : [x, y];
        (por.get(nombre) ?? por.set(nombre, []).get(nombre)!).push(p);
      }
      return { series: [...por].map(([nombre, puntos]) => ({ nombre, puntos })) };
    }
    case "radar": {
      // Cada serie del mapa es un indicador; cada categoría, una línea.
      const ind = series.map((s) => ({ nombre: nombreSerie(s) }));
      const lineas = cats.map((nombre, i) => ({ nombre, valores: series.map((s) => valor(filasDe(i), s) ?? 0) }));
      const max = series.map((_, j) => Math.max(0, ...lineas.map((l) => l.valores[j]!)) * 1.1 || 1);
      return { indicadores: ind.map((x, j) => ({ ...x, max: max[j] })), series: lineas };
    }
    case "indicador":
      return { valor: valor([...regs], series[0]!) ?? 0, min: m.min ?? 0, max: m.maximo ?? 100 };
    case "matriz": {
      const ys = [...new Set(regs.map((r) => claveDe(r, m.seriePor)?.etiqueta ?? "(sin valor)"))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
      const datos: [number, number, number | null][] = [];
      cats.forEach((_, i) => ys.forEach((y, j) => datos.push([i, j, valor(filasDe(i).filter((r) => (claveDe(r, m.seriePor)?.etiqueta ?? "(sin valor)") === y), series[0]!)])));
      return { x: cats, y: ys, datos };
    }
    case "calendario":
      return { datos: claves.map((k, i) => [k.slice(0, 10), valor(filasDe(i), series[0]!) ?? 0]).filter(([k]) => /^\d{4}-\d{2}-\d{2}/.test(String(k))) };
    case "flujo": {
      const enlaces = new Map<string, number>();
      for (const r of regs) {
        const o = claveDe(r, m.dimension)?.etiqueta;
        const d = claveDe(r, m.seriePor)?.etiqueta;
        if (!o || !d || o === d) continue;
        const k = `${o}\u0000${d}`;
        enlaces.set(k, (enlaces.get(k) ?? 0) + (series[0]!.campo ? Number(r[series[0]!.campo]) || 0 : 1));
      }
      const l = [...enlaces].map(([k, valor]) => {
        const [origen, destino] = k.split("\u0000");
        return { origen: origen!, destino: destino!, valor };
      });
      return { nodos: [...new Set(l.flatMap((x) => [x.origen, x.destino]))].map((nombre) => ({ nombre })), enlaces: l };
    }
    case "cajas":
      return { categorias: cats, series: [{ nombre: nombreSerie(series[0]!), datos: cats.map((_, i) => filasDe(i).map((r) => Number(r[series[0]!.campo ?? ""])).filter((x) => Number.isFinite(x))) }] };
    case "tareas":
      return {
        tareas: regs
          .filter((r) => r[m.campoInicio ?? ""] && r[m.campoFin ?? ""])
          .map((r) => ({
            nombre: String(r[m.dimension ?? ""] ?? ""),
            inicio: String(r[m.campoInicio!]),
            fin: String(r[m.campoFin!]),
            ...(m.seriePor ? { grupo: String(r[m.seriePor] ?? "") } : {}),
          })),
      };
    default:
      return null;
  }
}

/** Campos de la fuente que hacen falta para un mapa (para pedir solo esos). */
export function camposDeMapa(m: MapaGrafico): string[] {
  return [...new Set([m.dimension, m.seriePor, m.campoX, m.campoY, m.campoTamano, m.campoInicio, m.campoFin, ...m.series.map((s) => s.campo)].filter((x): x is string => !!x))];
}
