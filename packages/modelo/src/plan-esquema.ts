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

export const PlanApp = z.object({
  objetivo: z.string().max(2000).optional(),
  personas: z.array(PersonaPlan).default([]),
  modulos: z.array(ModuloPlan).default([]),
  /** Página de inicio de cada rol (de este plan o de la app). */
  inicios: z.record(idPlan, idPlan).optional(),
  /** De dónde sale el plan. */
  origen: z.object({ tipo: z.enum(["cero", "vclient"]), detalle: z.string().optional() }).optional(),
});
export type PlanApp = z.infer<typeof PlanApp>;

