/**
 * Lo que VE un usuario en una rejilla, leído de nuevo en el servidor: la vista activa, sus filtros (los fijos de la
 * fuente, los suyos de la rejilla y los del panel de la página), su orden, la búsqueda y sus permisos, todo
 * recalculado aquí como al pintar. Lo usan «Exportar» (CSV) y «Interfaz: Procesar» con «todas».
 */
import "server-only";
import type { Filtro, Registro, TablaEsquema } from "@velneo-builder/conector";
import { estadoBusqueda, evaluarValor, type Nodo, type Pagina, contextosDePagina } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { filtroDe, filtrosUsuarioDePagina, panelDePagina } from "./datos";
import { contextoPersonalizacion, type ContextoPersonalizacion } from "./personalizacion";
import type { SesionActual } from "./sesion";
import { clienteVelneo, tablaEsquema } from "./velneo";

import { nuevaCacheMaestros, resolverMaestros } from "./maestros";

export interface VistaRejilla {
  cx: ContextoPersonalizacion;
  /** Fuente que ve el usuario (la principal o la de la vista elegida). */
  fuente: string;
  tabla: TablaEsquema | undefined;
  /** Un bloque de lo que ve (null si la búsqueda aún no se puede lanzar: le faltan datos). */
  leer(campos: string[], offset: number, limite: number): Promise<{ registros: Registro[]; hayMas: boolean; total: number | null }>;
}

export function vistaRejilla(
  app: AppEnEjecucion,
  sesion: SesionActual,
  pagina: Pagina,
  param: Record<string, string>,
  nodo: Nodo,
  query: Record<string, string>,
  prefsTodas: Record<string, unknown>,
): VistaRejilla | null {
  const rol = sesion.usuario.rol;
  const cx = contextoPersonalizacion(app, pagina, nodo, rol, query);
  const f = pagina.fuentes[cx.fuente];
  if (!f || f.tipo === "registro") return null;
  const panel = panelDePagina(app, pagina, query, rol);
  const valores = { param, usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria, filtros: panel.valores as Record<string, unknown>, contextosDatos: contextosDePagina(app.app, pagina) };
  const velneo = clienteVelneo(app, rol, valores);
  const tabla = cx.tabla ? tablaEsquema(app, cx.tabla) : undefined;
  // Columnas de maestros («FAM.NAME»): se pide el puntero y se leen los maestros (lib/maestros.ts).
  const cache = nuevaCacheMaestros();
  const base = (campos: string[]) => [...new Set(campos.map((c) => c.split(".")[0]!))];
  const conMaestros = async (registros: Registro[], campos: string[]) => {
    if (tabla) await resolverMaestros(velneo, app, tabla.id, registros as Record<string, unknown>[], campos.filter((c) => c.includes(".")), cache);
    return registros;
  };
  if (f.tipo === "lista") {
    const u = filtrosUsuarioDePagina(app, pagina, query, rol, prefsTodas).get(cx.fuente);
    // Los del usuario y los del panel se SUMAN a los fijos: un filtro fijo puede ser seguridad (EMP = $EMPRESA).
    const filtros = [...f.filtros.map((x) => filtroDe(x, valores)).filter((x): x is Filtro => x !== null), ...((u?.filtros ?? []) as Filtro[]), ...((panel.porFuente.get(cx.fuente)?.actual ?? []) as Filtro[])];
    return {
      cx,
      fuente: cx.fuente,
      tabla,
      leer: async (campos, offset, limite) => {
        const p = await velneo.tablas.listar(f.tabla, { campos: base(campos), orden: u?.orden ?? f.orden, filtros, limite, offset });
        return { registros: await conMaestros(p.registros, campos), hayMas: p.hayMas, total: p.totalExacto ? p.total : null };
      },
    };
  }
  const est = estadoBusqueda(f, app.esquema?.busquedas.find((b) => b.id === f.busqueda), query, cx.fuente, (x) => evaluarValor(x, valores));
  // Las fijas las pone el servidor y mandan sobre cualquier otra cosa.
  const fijas = Object.fromEntries(
    Object.entries(f.variables)
      .map(([k, v]) => [k, evaluarValor(v, valores)] as const)
      .filter((e): e is readonly [string, string | number | boolean] => e[1] !== undefined && e[1] !== null),
  );
  return {
    cx,
    fuente: cx.fuente,
    tabla,
    leer: async (campos, offset, limite) => {
      if (!est.buscar) return { registros: [], hayMas: false, total: 0 };
      const p = await velneo.busquedas.ejecutar(f.busqueda, { ...est.enviar, ...fijas }, { limite, offset });
      return { registros: await conMaestros(p.registros, campos), hayMas: p.hayMas, total: p.totalExacto ? p.total : null };
    },
  };
}
