/** Contexto de personalización de una rejilla para un rol: lo calcula SIEMPRE el servidor (seguridad). */
import {
  camposAnadibles,
  clavePreferencias,
  PreferenciasRejilla,
  rolesEfectivos,
  rolPermitido,
  nivelPara,
  vistaActiva,
  type ColumnaDecl,
  type ConfigPersonalizacion,
  type NivelPersonalizacion,
  type Nodo,
  type Pagina,
  type PropsVistas,
} from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { tablaEsquema } from "./velneo";

export interface ContextoPersonalizacion {
  nivel: NivelPersonalizacion;
  tabla: string | null;
  fuente: string;
  declaradas: ColumnaDecl[];
  anadibles: string[];
}

export function contextoPersonalizacion(app: AppEnEjecucion, pagina: Pagina, nodo: Nodo, rol: string, query: Record<string, string>): ContextoPersonalizacion {
  const props = (nodo.props ?? {}) as unknown as PropsVistas & ConfigPersonalizacion & { columnas: (string | ColumnaDecl)[] };
  const fuente = vistaActiva(props, query, rol).fuente;
  const f = pagina.fuentes[fuente];
  const tabla = f && f.tipo !== "busqueda" ? f.tabla : (f?.tabla ?? null);
  const declaradas = (props.columnas ?? []).map((c) => (typeof c === "string" ? { campo: c } : c));
  const nivel = nivelPara(props, rol);
  // Permiso de lectura de la tabla en el perfil de la API del rol (sin datos de ese rol: no se ofrece nada).
  const puedeLeer = !!tabla && !!app.esquema?.roles[rol]?.tablas[tabla]?.includes("GET");
  const anadibles = camposAnadibles(tabla ? tablaEsquema(app, tabla) : undefined, props, declaradas.map((c) => c.campo), puedeLeer, rol);
  return { nivel, tabla, fuente, declaradas, anadibles };
}

/**
 * Campos añadidos por el usuario que hay que pedir a Velneo, por fuente (la de la vista activa de cada rejilla).
 * Solo los que el servidor permite AHORA (preferencias manipuladas o permisos retirados no cuentan).
 */
export function camposExtraDePagina(app: AppEnEjecucion, pagina: Pagina, query: Record<string, string>, rol: string, prefs: Record<string, unknown>): Map<string, Set<string>> {
  const res = new Map<string, Set<string>>();
  const visitar = (n: Nodo, heredados: string[] | undefined) => {
    const roles = rolesEfectivos(n.roles, heredados);
    if (!rolPermitido(roles, rol)) return;
    if (n.tipo === "rejilla") {
      const p = PreferenciasRejilla.safeParse(prefs[clavePreferencias(pagina.id, n.id)] ?? {});
      const cx = contextoPersonalizacion(app, pagina, n, rol, query);
      if (p.success && cx.nivel === "campos") {
        const s = res.get(cx.fuente) ?? new Set<string>();
        for (const c of p.data.anadidas ?? []) if (cx.anadibles.includes(c)) s.add(c);
        res.set(cx.fuente, s);
      }
    }
    for (const h of n.hijos ?? []) visitar(h, roles);
  };
  visitar(pagina.raiz, pagina.roles);
  return res;
}
