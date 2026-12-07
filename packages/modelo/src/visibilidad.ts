/**
 * Aplicación de las propiedades comunes (puro: lo usan el runtime, la vista previa y los tests).
 *
 * Seguridad (roles): se hereda de padres a hijos; si nadie la fija, lo ve cualquier rol.
 * Pantalla (visibleSi, activoSi…): fórmulas; activo y solo lectura también se heredan (un hijo de algo
 * inactivo está inactivo).
 */
import type { AccionFila } from "./componentes.js";
import type { Nodo, Pagina, PropiedadesComunes, Variante } from "./esquemas.js";
import { esVerdadero } from "./formulas/index.js";
import { evaluarValor, type ContextoValores } from "./valores.js";

/** Roles que valen para un nodo: los suyos o, si no tiene, los heredados. `undefined` = cualquiera. */
export function rolesEfectivos(propios: string[] | undefined, heredados: string[] | undefined): string[] | undefined {
  return propios ?? heredados;
}

export function rolPermitido(roles: string[] | undefined, rol: string): boolean {
  return roles === undefined || roles.includes(rol);
}

/** Una condición vacía vale `porDefecto`; una fórmula rota vale `porDefecto` también (no tumba la página). */
export function cumpleCondicion(formula: string | undefined, ctx: ContextoValores, porDefecto: boolean): boolean {
  if (formula === undefined) return porDefecto;
  const v = evaluarValor(formula, ctx);
  return v === null ? porDefecto : esVerdadero(v);
}

export interface EstadoNodo {
  /** Roles efectivos (para pasarlos a los hijos). */
  roles: string[] | undefined;
  /** false = no se envía al navegador (seguridad). */
  permitido: boolean;
  visible: boolean;
  activo: boolean;
  soloLectura: boolean;
  obligatorio: boolean;
  variante: Variante | null;
}

export interface EstadoPadre {
  roles: string[] | undefined;
  activo: boolean;
  soloLectura: boolean;
}

export const RAIZ: EstadoPadre = { roles: undefined, activo: true, soloLectura: false };

/** Calcula cómo se pinta un nodo. Si no está permitido, el resto no se evalúa. */
export function estadoNodo(n: PropiedadesComunes, padre: EstadoPadre, ctx: ContextoValores & { usuario: { rol: string } }): EstadoNodo {
  const roles = rolesEfectivos(n.roles, padre.roles);
  const permitido = rolPermitido(roles, ctx.usuario.rol);
  if (!permitido) return { roles, permitido, visible: false, activo: false, soloLectura: true, obligatorio: false, variante: null };
  const puedeEditar = rolPermitido(n.rolesEdicion, ctx.usuario.rol);
  return {
    roles,
    permitido,
    visible: cumpleCondicion(n.visibleSi, ctx, true),
    activo: padre.activo && cumpleCondicion(n.activoSi, ctx, true),
    soloLectura: padre.soloLectura || !puedeEditar || cumpleCondicion(n.soloLecturaSi, ctx, false),
    obligatorio: cumpleCondicion(n.obligatorioSi, ctx, false),
    variante: n.estiloSi?.find((e) => cumpleCondicion(e.condicion, ctx, false))?.variante ?? null,
  };
}

/** Estado de una acción de fila para un registro concreto. */
export function estadoAccionFila(a: AccionFila, rolesRejilla: string[] | undefined, ctx: ContextoValores & { usuario: { rol: string } }) {
  const permitido = rolPermitido(rolesEfectivos(a.roles, rolesRejilla), ctx.usuario.rol);
  return {
    permitido,
    visible: permitido && cumpleCondicion(a.visibleSi, ctx, true),
    activo: permitido && cumpleCondicion(a.activoSi, ctx, true),
  };
}

/** Camino desde la raíz hasta el nodo con ese id (incluido), o null. */
export function caminoA(raiz: Nodo, id: string): Nodo[] | null {
  if (raiz.id === id) return [raiz];
  for (const h of raiz.hijos ?? []) {
    const c = caminoA(h, id);
    if (c) return [raiz, ...c];
  }
  return null;
}

/** Roles efectivos de un nodo según la página y sus antepasados (comprobación de seguridad en el servidor). */
export function rolesDelCamino(pagina: Pagina, camino: Nodo[]): string[] | undefined {
  return camino.reduce<string[] | undefined>((heredados, n) => rolesEfectivos(n.roles, heredados), pagina.roles);
}

/**
 * Fuentes de la página que el rol puede necesitar: las que usa algún nodo que el rol puede ver y las que
 * no usa ningún nodo. Las que solo usan nodos prohibidos para el rol NO se piden a Velneo.
 */
export function fuentesPermitidas(pagina: Pagina, rol: string): Set<string> {
  const usadas = new Map<string, boolean>(); // fuente → ¿la usa algún nodo permitido?
  const visitar = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    const fuente = typeof n.props?.fuente === "string" ? n.props.fuente : null;
    if (fuente) usadas.set(fuente, (usadas.get(fuente) ?? false) || rolPermitido(roles, rol));
    for (const h of n.hijos ?? []) visitar(h, roles);
  };
  visitar(pagina.raiz, pagina.roles);
  return new Set(Object.keys(pagina.fuentes).filter((f) => usadas.get(f) !== false));
}
