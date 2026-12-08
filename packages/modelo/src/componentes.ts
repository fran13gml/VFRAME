/**
 * Declaraciones de los componentes de serie (sin React): el validador y el futuro editor las usan;
 * el runtime asocia cada `tipo` a su componente visual.
 *
 * v0: las propiedades se describen con Zod directamente. El contrato final (definirComponente + prop.*,
 * MODELO-APLICACION §7.1) generará el panel del editor; se migrará cuando empiece el editor (deuda técnica).
 */
import { z } from "zod";
import { Accion, ValorExpresion } from "./esquemas.js";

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

// ---------------------------------------------------------------- Fichas (fase 1, tarea 6)

/**
 * Formulario (ficha) ligado a una fuente `registro`. Si la clave de la fuente queda vacía es un ALTA; si no,
 * una MODIFICACIÓN. Equivale al formulario de vDevelop con su registro. Graba solo los `campo` que contiene.
 * En `alGuardar` y `alEliminar`, `#CAMPO` es el registro guardado (o el que se ha eliminado).
 */
export const Formulario = definirComponente({
  tipo: "formulario",
  nombre: "Formulario (ficha)",
  categoria: "campos",
  hijos: true,
  editable: true,
  propiedades: z.object({
    fuente: z.string(),
    textoGuardar: z.string().min(1).default("Guardar"),
    permitirEliminar: z.boolean().default(false),
    textoEliminar: z.string().min(1).default("Eliminar"),
    confirmarEliminar: z.string().min(1).default("¿Seguro que quieres eliminarlo?"),
    alGuardar: z.array(Accion).default([]),
    alEliminar: z.array(Accion).default([]),
    /**
     * Valores que pone el SERVIDOR al grabar (como el contenido inicial de Velneo, pero calculado en el servidor
     * y sin que el usuario pueda tocarlos). Fórmulas: `{ "ALT_USR": "usuario.id", "EMP": "$EMPRESA" }`.
     * Un valor vacío no se envía. Ganan a lo que escriba el usuario en un campo del mismo nombre.
     */
    valoresAlta: z.record(z.string().regex(/^[A-Za-z0-9_]+$/), ValorExpresion).default({}),
    valoresModificacion: z.record(z.string().regex(/^[A-Za-z0-9_]+$/), ValorExpresion).default({}),
  }),
});

/** Campo de la tabla del formulario. El tipo de control sale del esquema (texto, número, fecha, sí/no…). */
export const Campo = definirComponente({
  tipo: "campo",
  nombre: "Campo",
  categoria: "campos",
  hijos: false,
  editable: true,
  propiedades: z.object({
    campo: z.string().regex(/^[A-Za-z0-9_]+$/),
    /** Por defecto, el nombre del campo en el esquema. */
    etiqueta: z.string().optional(),
    ayuda: z.string().optional(),
  }),
});

/** Botón de página: lanza sus acciones (`eventos.alPulsar`) en el servidor. */
export const Boton = definirComponente({
  tipo: "boton",
  nombre: "Botón",
  categoria: "acciones",
  hijos: false,
  propiedades: z.object({
    texto: z.string().min(1),
    variante: z.enum(["principal", "secundario", "peligro"]).default("principal"),
    /** Si se indica, se pide confirmación con este texto antes de ejecutar. */
    confirmar: z.string().optional(),
  }),
});
