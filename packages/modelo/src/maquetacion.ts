/**
 * Maquetación (LIENZO.md §4): las reglas de los layouts, iguales en la app y en el lienzo del editor.
 * Equivalen a los layouts de Velneo (horizontal, vertical, grid, flujo) y al «ancho/alto en layout» de cada
 * control (fijo, por defecto, proporcional). El contenedor «libre» es el X/Y de vDevelop para casos especiales.
 *
 * Las funciones devuelven estilos en objeto (claves de React). El paso a una columna en pantallas estrechas
 * se hace con clases + *container queries* (`vf-apilar`), así el lienzo lo simula con el ancho de la pantalla.
 */
import { z } from "zod";

export const TIPOS_LAYOUT = ["vertical", "horizontal", "rejilla", "flujo", "libre"] as const;
export type TipoLayout = (typeof TIPOS_LAYOUT)[number];

/** "auto" | px fijos | "2*" (proporcional, con peso). */
export const Medida = z.union([z.literal("auto"), z.number().int().min(1).max(4000), z.string().regex(/^\d+(\.\d+)?\*$/, "proporcional: un número seguido de * (p. ej. 2*)")]);
export type Medida = z.infer<typeof Medida>;

export const Tamano = z
  .object({
    ancho: Medida.optional(),
    alto: Medida.optional(),
    /** Columnas que ocupa dentro de un layout de rejilla. */
    columnas: z.number().int().min(1).max(12).optional(),
  })
  .strict();
export type Tamano = z.infer<typeof Tamano>;

export const Posicion = z.object({ x: z.number().int().min(0).max(4000), y: z.number().int().min(0).max(4000) }).strict();
export type Posicion = z.infer<typeof Posicion>;

export interface PropsLayout {
  tipo?: TipoLayout;
  columnas?: number;
  alineacionH?: "inicio" | "centro" | "fin" | "justificado";
  alineacionV?: "inicio" | "centro" | "fin" | "estirar";
  espaciado?: number;
  margen?: number;
  apilarEnMovil?: boolean;
  /** Alto del contenedor libre (px). */
  alto?: number;
  /** Etiquetas de los campos de dentro: arriba (por defecto) o a la izquierda. */
  etiquetas?: "arriba" | "izquierda";
}

type Estilo = Record<string, string | number>;

const FLEX = { inicio: "flex-start", centro: "center", fin: "flex-end", justificado: "space-between", estirar: "stretch" } as const;

/** Peso de una medida proporcional ("2*" → 2), o null. */
export function pesoDe(m: Medida | undefined): number | null {
  return typeof m === "string" && m.endsWith("*") ? Number(m.slice(0, -1)) || 1 : null;
}

/** Estilo del contenedor de un layout. */
export function estiloLayout(p: PropsLayout): Estilo {
  const tipo = p.tipo ?? "vertical";
  const gap = p.espaciado ?? 12;
  const base: Estilo = { padding: p.margen ?? 0, gap };
  switch (tipo) {
    case "horizontal":
      return { ...base, display: "flex", flexDirection: "row", justifyContent: FLEX[p.alineacionH ?? "inicio"], alignItems: p.alineacionV === "estirar" ? "stretch" : FLEX[p.alineacionV ?? "inicio"] };
    case "flujo":
      return { ...base, display: "flex", flexDirection: "row", flexWrap: "wrap", justifyContent: FLEX[p.alineacionH ?? "inicio"], alignItems: p.alineacionV === "estirar" ? "stretch" : FLEX[p.alineacionV ?? "inicio"] };
    case "rejilla":
      return {
        ...base,
        display: "grid",
        gridTemplateColumns: `repeat(${p.columnas ?? 2}, minmax(0, 1fr))`,
        justifyItems: p.alineacionH === "justificado" || !p.alineacionH ? "stretch" : FLEX[p.alineacionH],
        alignItems: p.alineacionV === "estirar" || !p.alineacionV ? "stretch" : FLEX[p.alineacionV],
      };
    case "libre":
      return { position: "relative", height: p.alto ?? 320, padding: 0 };
    default:
      return {
        ...base,
        display: "flex",
        flexDirection: "column",
        alignItems: p.alineacionH === "justificado" || !p.alineacionH ? "stretch" : FLEX[p.alineacionH],
        justifyContent: FLEX[p.alineacionV === "estirar" ? "inicio" : (p.alineacionV ?? "inicio")],
      };
  }
}

/** Clases del contenedor (para el paso a una columna con container queries). */
export function clasesLayout(p: PropsLayout): string {
  const tipo = p.tipo ?? "vertical";
  return `vf-layout vf-${tipo}${p.apilarEnMovil !== false && (tipo === "horizontal" || tipo === "rejilla" || tipo === "libre") ? " vf-apilar" : ""}${p.etiquetas === "izquierda" ? " vf-etiquetas-izquierda" : ""}`;
}

/** Estilo de un hijo según el layout que lo contiene (su «ancho/alto en layout»). */
export function estiloCelda(tipoPadre: TipoLayout | null, tamano: Tamano | undefined, posicion?: Posicion): Estilo {
  const t = tamano ?? {};
  const e: Estilo = { minWidth: 0 };
  const pa = pesoDe(t.ancho);
  const pl = pesoDe(t.alto);
  switch (tipoPadre) {
    case "horizontal":
    case "flujo":
      if (typeof t.ancho === "number") e.flex = `0 0 ${t.ancho}px`;
      else if (pa) e.flex = `${pa} 1 0`;
      else e.flex = "0 1 auto";
      if (typeof t.alto === "number") e.height = t.alto;
      break;
    case "rejilla":
      if (t.columnas && t.columnas > 1) e.gridColumn = `span ${t.columnas}`;
      if (typeof t.ancho === "number") e.width = t.ancho;
      if (typeof t.alto === "number") e.height = t.alto;
      break;
    case "libre":
      e.position = "absolute";
      e.left = posicion?.x ?? 0;
      e.top = posicion?.y ?? 0;
      e.width = typeof t.ancho === "number" ? t.ancho : 160;
      if (typeof t.alto === "number") e.height = t.alto;
      break;
    default:
      // vertical (y cualquier contenedor que apila)
      if (typeof t.alto === "number") e.height = t.alto;
      else if (pl) e.flex = `${pl} 1 0`;
      if (typeof t.ancho === "number") e.width = t.ancho;
  }
  return e;
}

/** CSS común (app y lienzo): el paso a una columna en pantallas estrechas (≤ 640 px de ancho de la página). */
export const CSS_MAQUETACION = `
.vf-pagina { container-type: inline-size; container-name: vfpagina; }
.vf-celda { box-sizing: border-box; }
.vf-celda:empty { display: none; }
@container vfpagina (max-width: 640px) {
  .vf-apilar.vf-horizontal { flex-direction: column !important; align-items: stretch !important; }
  .vf-apilar.vf-rejilla { grid-template-columns: minmax(0, 1fr) !important; }
  .vf-apilar.vf-libre { height: auto !important; display: flex !important; flex-direction: column !important; gap: 12px; }
  .vf-apilar > .vf-celda { flex: 0 0 auto !important; width: auto !important; grid-column: auto !important; position: static !important; }
}
`;
