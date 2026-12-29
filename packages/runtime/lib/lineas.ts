/**
 * Líneas de una ficha (subrejilla, COMPONENTES-LOTE-V1.md §2 quater): registros de otra tabla cuyo campo de enlace
 * vale lo que dice la cabecera (por defecto, su #ID). Todo se decide en el servidor: qué líneas son de esta
 * cabecera, qué columnas se pueden escribir y qué valores pone el alta.
 */
import { codigoError, mensajeError } from "@/lib/errores";
import "server-only";
import type { CampoEsquema, Registro, TablaEsquema } from "@velneo-builder/conector";
import { aTexto, evaluarValor, type ColumnaLinea, type ContextoValores, type Nodo, type ValorExpresion } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { buscarOpciones, propsBuscador } from "@/lib/opciones";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";

export interface PropsLineas {
  titulo: string;
  tabla: string;
  campoEnlace: string;
  valorEnlace: ValorExpresion;
  columnas: ColumnaLinea[];
  orden: string[];
  maximo: number;
  permitirAlta: boolean;
  permitirEditar: boolean;
  permitirEliminar: boolean;
  confirmarEliminar: string;
  valoresAlta: Record<string, ValorExpresion>;
}

export function propsLineas(n: Nodo): PropsLineas {
  const p = (n.props ?? {}) as Record<string, unknown>;
  return {
    titulo: typeof p.titulo === "string" ? p.titulo : "",
    tabla: String(p.tabla ?? ""),
    campoEnlace: String(p.campoEnlace ?? ""),
    valorEnlace: (p.valorEnlace as ValorExpresion) ?? "#ID",
    columnas: Array.isArray(p.columnas) ? (p.columnas as ColumnaLinea[]) : [],
    orden: Array.isArray(p.orden) ? (p.orden as string[]) : [],
    maximo: typeof p.maximo === "number" ? p.maximo : 300,
    permitirAlta: p.permitirAlta !== false,
    permitirEditar: p.permitirEditar !== false,
    permitirEliminar: p.permitirEliminar !== false,
    confirmarEliminar: typeof p.confirmarEliminar === "string" ? p.confirmarEliminar : "¿Eliminar esta línea?",
    valoresAlta: (p.valoresAlta as Record<string, ValorExpresion>) ?? {},
  };
}

/** Valor del enlace para esta cabecera (`ctx.fila` = el registro de la cabecera); null si aún no existe (alta). */
export function valorEnlaceDe(pr: PropsLineas, ctx: ContextoValores): string | number | null {
  const v = evaluarValor(pr.valorEnlace, ctx);
  if (v === null || v === undefined || v === "" || v === 0) return null;
  return typeof v === "number" ? v : aTexto(v);
}

export interface ColumnaVista {
  campo: string;
  titulo: string;
  tipo: string;
  decimales: number;
  longitud: number;
  ancho?: number;
  editable: boolean;
  /** Puntero a un maestro: se ve su texto y se elige con el buscador. */
  buscador: boolean;
  total?: string;
}

export interface LineasCargadas {
  clave: string;
  /** null: la cabecera aún no existe (alta): no hay líneas ni se pueden añadir. */
  enlace: string | number | null;
  columnas: ColumnaVista[];
  filas: { clave: string; valores: Record<string, unknown>; textos: Record<string, string> }[];
  hayMas: boolean;
  /** Totales ya calculados (texto con formato), por campo. */
  totales: Record<string, string>;
  error?: string;
}

const fmt = (v: number, d: number) => v.toLocaleString("es-ES", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });

export function columnasVista(t: TablaEsquema | undefined, pr: PropsLineas): ColumnaVista[] {
  return pr.columnas.map((c) => {
    const def: CampoEsquema | undefined = t?.campos.find((x) => x.id === c.campo);
    const v: ColumnaVista = {
      campo: c.campo,
      titulo: c.titulo || def?.nombre || c.campo,
      tipo: def?.tipo ?? "texto",
      decimales: def?.velneo.decimales ?? 0,
      longitud: def?.velneo.longitud ?? 0,
      editable: !!c.editable && !!def && !def.calculado && !def.rellenaVelneo && c.campo !== pr.campoEnlace,
      buscador: !!c.buscarEn,
    };
    if (c.ancho) v.ancho = c.ancho;
    if (c.total) v.total = c.total;
    return v;
  });
}

export async function cargarLineas(app: AppEnEjecucion, rol: string, pr: PropsLineas, ctx: ContextoValores): Promise<LineasCargadas> {
  const t = tablaEsquema(app, pr.tabla);
  const clave = campoClave(t) ?? "ID";
  const columnas = columnasVista(t, pr);
  const enlace = valorEnlaceDe(pr, ctx);
  const base: LineasCargadas = { clave, enlace, columnas, filas: [], hayMas: false, totales: {} };
  if (enlace === null || !pr.tabla || !pr.campoEnlace) return base;
  try {
    const velneo = clienteVelneo(app, rol, ctx);
    const p = await velneo.tablas.listar(pr.tabla, {
      campos: [...new Set([clave, pr.campoEnlace, ...pr.columnas.map((c) => c.campo)])],
      filtros: [{ campo: pr.campoEnlace, op: "eq", valor: enlace }],
      orden: pr.orden.length ? pr.orden : [clave],
      limite: pr.maximo,
    });
    // Textos de los punteros (columnas con buscador): uno por valor distinto (con tope).
    const textos = new Map<string, string>();
    const pendientes: Promise<void>[] = [];
    pr.columnas.forEach((c, i) => {
      if (!c.buscarEn) return;
      const prb = propsBuscador(app, { props: c.buscarEn });
      const valores = [...new Set(p.registros.map((r) => r[c.campo]).filter((v) => v !== null && v !== undefined && v !== "" && v !== 0).map(String))].slice(0, 100);
      for (const v of valores) {
        pendientes.push(
          buscarOpciones(app, prb, rol, ctx, { valor: v })
            .then((r) => void textos.set(`${i}:${v}`, r.opciones[0]?.texto ?? v))
            .catch(() => void textos.set(`${i}:${v}`, v)),
        );
      }
    });
    await Promise.all(pendientes);
    base.filas = p.registros.map((r: Registro) => {
      const t2: Record<string, string> = {};
      pr.columnas.forEach((c, i) => {
        const v = r[c.campo];
        if (c.buscarEn && v !== null && v !== undefined && v !== "" && v !== 0) t2[c.campo] = textos.get(`${i}:${String(v)}`) ?? String(v);
      });
      return { clave: String(r[clave] ?? r._dir ?? ""), valores: Object.fromEntries(pr.columnas.map((c) => [c.campo, r[c.campo] ?? null])), textos: t2 };
    });
    base.hayMas = p.hayMas;
    // Totales sobre las líneas cargadas (o la fórmula: p. ej. el total que calcula Velneo en la cabecera).
    for (const c of columnas) {
      if (!c.total) continue;
      const def = pr.columnas.find((x) => x.campo === c.campo)!;
      if (c.total === "formula") {
        const v = def.totalFormula ? evaluarValor(def.totalFormula, ctx) : null;
        base.totales[c.campo] = v === null || v === undefined ? "" : typeof v === "number" ? fmt(v, c.decimales || (Number.isInteger(v) ? 0 : 2)) : aTexto(v);
        continue;
      }
      const nums = base.filas.map((f) => Number(f.valores[c.campo])).filter((n) => Number.isFinite(n));
      const d = c.decimales;
      const r =
        c.total === "cuenta"
          ? fmt(base.filas.length, 0)
          : !nums.length
            ? ""
            : c.total === "suma"
              ? fmt(nums.reduce((a, b) => a + b, 0), d)
              : c.total === "media"
                ? fmt(nums.reduce((a, b) => a + b, 0) / nums.length, Math.max(d, 2))
                : c.total === "minimo"
                  ? fmt(Math.min(...nums), d)
                  : fmt(Math.max(...nums), d);
      base.totales[c.campo] = r;
    }
  } catch (e) {
    base.error = mensajeError(e, "No se pudieron cargar las líneas");
  }
  return base;
}
