/** Formato del plan de la app (IA-APP-COMPLETA.md §4.2). Aparte de plan.ts para que esquemas.ts no dependa de la lógica. */
import { z } from "zod";

const idPlan = z.string().regex(/^[a-z][a-zA-Z0-9_]*$/, "id: minúscula inicial, letras, números y _");

export const TIPOS_PAGINA_PLAN = ["lista", "ficha", "listaFicha", "panel", "inicio", "libre"] as const;
export type TipoPaginaPlan = (typeof TIPOS_PAGINA_PLAN)[number];
/** Las que se generan sin IA (plantillas de página). */
export const TIPOS_SIN_IA: readonly TipoPaginaPlan[] = ["lista", "ficha", "listaFicha"];
export const NOMBRES_TIPO_PAGINA: Record<TipoPaginaPlan, string> = {
  lista: "Lista",
  ficha: "Ficha",
  listaFicha: "Lista + ficha",
  panel: "Cuadro de mando",
  inicio: "Inicio de un rol",
  libre: "Otra (la describe «para»)",
};

export const PaginaPlan = z.object({
  /** Id de la página que se creará (en «Lista + ficha», el de la lista; la ficha es ficha_<id>). */
  id: idPlan,
  titulo: z.string().min(1),
  tipo: z.enum(TIPOS_PAGINA_PLAN),
  /** Tabla de Velneo (listas y fichas; en los paneles, la principal si la hay). */
  tabla: z.string().regex(/^[A-Za-z0-9_]+$/).optional(),
  /**
   * Solo una parte de la tabla (CONTEXTOS-DATOS.md): «EPIS» en «Artículos de EPIS». Al generar, Velella deduce el
   * contexto (o usa uno de la app con ese id) y la página lo declara.
   */
  de: z.string().max(80).optional(),
  /** Contexto de la app que usa (si ya existe). */
  contexto: z.string().optional(),
  /** Para qué sirve, en palabras del negocio: es lo que recibe la IA para las páginas que no son plantilla. */
  para: z.string().max(1000).optional(),
});
export type PaginaPlan = z.infer<typeof PaginaPlan>;

export const ModuloPlan = z.object({
  id: idPlan,
  titulo: z.string().min(1),
  /** Icono de Lucide (kebab-case) para el grupo del menú. */
  icono: z.string().optional(),
  /** Roles que ven el módulo; vacío = todos. */
  roles: z.array(idPlan).default([]),
  paginas: z.array(PaginaPlan).default([]),
});
export type ModuloPlan = z.infer<typeof ModuloPlan>;

export const DISPOSITIVOS = ["oficina", "movil", "ambos"] as const;

export const PersonaPlan = z.object({
  rol: idPlan,
  /** Qué tiene que poder hacer, en sus palabras: «Recepcionar pedidos de compra». */
  tareas: z.array(z.string().min(1).max(300)).default([]),
  dispositivo: z.enum(DISPOSITIVOS).optional(),
});
export type PersonaPlan = z.infer<typeof PersonaPlan>;

/** Tipos de campo de una tabla nueva (se traducen a los de vDevelop en los pasos). */
export const TIPOS_CAMPO_NUEVO = ["codigo", "alfa", "numero", "fecha", "fechaHora", "hora", "booleano", "textoLargo", "imagen", "binario", "puntero", "estatica"] as const;
const idTabla = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "id de tabla de Velneo: mayúsculas, números y _");

export const CampoNuevoPlan = z.object({
  id: idTabla,
  nombre: z.string().min(1),
  tipo: z.enum(TIPOS_CAMPO_NUEVO),
  /** Alfa: caracteres (por defecto 64). */
  longitud: z.number().int().min(1).max(255).optional(),
  /** Número: decimales (por defecto 0). */
  decimales: z.number().int().min(0).max(6).optional(),
  /** Puntero: tabla maestra; estática: tabla estática. */
  tabla: idTabla.optional(),
  /** Contenido inicial (fórmula de Velneo), p. ej. currentDate(). */
  contenidoInicial: z.string().max(200).optional(),
  notas: z.string().max(300).optional(),
});
export type CampoNuevoPlan = z.infer<typeof CampoNuevoPlan>;

/**
 * Tabla que hay que crear en Velneo para el plan (la IA la define cuando no existe ninguna que sirva). Velella la
 * convierte en una tarea paso a paso para vDevelop; cuando aparece en el esquema, sus páginas se generan.
 */
export const TablaNuevaPlan = z.object({
  id: idTabla,
  /** Nombre en plural («Puestos de trabajo»). */
  nombre: z.string().min(1),
  singular: z.string().optional(),
  tipo: z.enum(["maestra", "submaestra", "historica", "arbolada"]).default("maestra"),
  /** Para qué es, en palabras del negocio. */
  para: z.string().max(500).optional(),
  campos: z.array(CampoNuevoPlan).min(1),
  indices: z.array(z.object({ id: idTabla, tipo: z.enum(["clave_unica", "acepta_repetidas", "palabras", "trozos_palabras"]), partes: z.array(idTabla).min(1) })).default([]),
  /** Líneas de esta tabla (plural): tabla de las líneas, su puntero a esta y el índice que lo resuelve. */
  plurales: z.array(z.object({ id: idTabla, nombre: z.string().min(1), tabla: idTabla, campo: idTabla, indice: idTabla })).default([]),
});
export type TablaNuevaPlan = z.infer<typeof TablaNuevaPlan>;

export const PlanApp = z.object({
  objetivo: z.string().max(2000).optional(),
  personas: z.array(PersonaPlan).default([]),
  modulos: z.array(ModuloPlan).default([]),
  /** Página de inicio de cada rol (de este plan o de la app). */
  inicios: z.record(idPlan, idPlan).optional(),
  /** Tablas que hay que crear en Velneo (las define la IA o el desarrollador). */
  tablasNuevas: z.array(TablaNuevaPlan).optional(),
  /** De dónde sale el plan. */
  origen: z.object({ tipo: z.enum(["cero", "vclient"]), detalle: z.string().optional() }).optional(),
});
export type PlanApp = z.infer<typeof PlanApp>;

