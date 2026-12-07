/**
 * Declaraciones de los componentes de serie (sin React): el validador y el futuro editor las usan;
 * el runtime asocia cada `tipo` a su componente visual.
 *
 * v0: las propiedades se describen con Zod directamente. El contrato final (definirComponente + prop.*,
 * MODELO-APLICACION §7.1) generará el panel del editor; se migrará cuando empiece el editor (deuda técnica).
 */
import { z } from "zod";
import { Accion } from "./esquemas.js";

export const ColumnaRejilla = z.union([
  z.string().regex(/^[A-Za-z0-9_]+$/),
  z.object({ campo: z.string().regex(/^[A-Za-z0-9_]+$/), titulo: z.string().optional(), ancho: z.number().optional() }),
]);

/** Acción de fila: botón en cada fila. `roles` es seguridad; `visibleSi`/`activoSi` se evalúan fila a fila (#CAMPO). */
export const AccionFila = z.object({
  id: z.string().regex(/^[a-z][a-zA-Z0-9_]*$/),
  texto: z.string().min(1),
  alPulsar: z.array(Accion).min(1),
  roles: z.array(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/)).optional(),
  visibleSi: z.string().min(1).optional(),
  activoSi: z.string().min(1).optional(),
});
export type AccionFila = z.infer<typeof AccionFila>;

export interface DeclaracionComponente {
  tipo: string;
  nombre: string;
  categoria: "estructura" | "campos" | "relaciones" | "datos" | "acciones" | "presentacion" | "personalizados";
  hijos: boolean;
  /** Si el componente edita datos: solo entonces tienen efecto rolesEdicion, soloLecturaSi y obligatorioSi. */
  editable?: boolean;
  propiedades: z.ZodType;
}

const registro = new Map<string, DeclaracionComponente>();

export function definirComponente(d: DeclaracionComponente): DeclaracionComponente {
  if (registro.has(d.tipo)) throw new Error(`Componente duplicado: ${d.tipo}`);
  registro.set(d.tipo, d);
  return d;
}

export function declaracion(tipo: string): DeclaracionComponente | undefined {
  return registro.get(tipo);
}

export function componentesRegistrados(): DeclaracionComponente[] {
  return [...registro.values()];
}

// ---------------------------------------------------------------- Catálogo de serie (v0)

export const Seccion = definirComponente({
  tipo: "seccion",
  nombre: "Sección",
  categoria: "estructura",
  hijos: true,
  propiedades: z.object({ titulo: z.string().optional() }),
});

export const Texto = definirComponente({
  tipo: "texto",
  nombre: "Texto",
  categoria: "presentacion",
  hijos: false,
  propiedades: z.object({ texto: z.string(), estilo: z.enum(["titulo", "subtitulo", "normal", "nota"]).default("normal") }),
});

export const Rejilla = definirComponente({
  tipo: "rejilla",
  nombre: "Rejilla",
  categoria: "datos",
  hijos: false,
  propiedades: z.object({
    fuente: z.string(),
    columnas: z.array(ColumnaRejilla).min(1),
    accionesFila: z.array(AccionFila).default([]),
    /** Muestra los campos objeto de tipo imagen como miniatura. */
    miniaturas: z.boolean().default(true),
  }),
});
