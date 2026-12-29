/** Carga de las fuentes de datos de una página. */
import { codigoError, mensajeError } from "@/lib/errores";
import "server-only";
import { VelneoError, type Filtro, type Pagina as PaginaDatos, type Registro } from "@velneo-builder/conector";
import { camposUsados, maestrosUsados, fuentesSoloEnteras, filtrosDePanel, rolesEfectivos, rolPermitido, type FiltroPanel, type ResultadoPanel, estadoBusqueda, type EstadoBusqueda, evaluarValor, filtrosDeRejilla, vistaActiva, type PropsVistas, fuentesPermitidas, type ConfigFiltrosRejilla, type ContextoValores, type Fuente, type Nodo, type Pagina, type ResultadoFiltrosRejilla } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { ejecutarBusqueda } from "./reglas";

/** Los campos que la página usa de cada fuente viven en el modelo (también los enseña el editor). */
export { camposUsados };
import { nuevaCacheMaestros, resolverMaestros } from "./maestros";
import { campoClave, clienteVelneo, reglasDe, tablaEsquema } from "./velneo";
import { columnasVisiblesFiltrables } from "./personalizacion";

export interface DatosFuente {
  tabla: string | null;
  campoClave: string | null;
  pagina?: PaginaDatos<Registro>;
  registro?: Registro | null;
  error?: string;
  /** Código del error (404: el registro no existe o no está en el ámbito del usuario). */
  codigo?: number;
  /** Filtros, búsqueda y orden que ha puesto el usuario en la rejilla (para los chips). */
  usuario?: ResultadoFiltrosRejilla;
  /**
   * Filtros que se suman a los fijos (los del usuario en la rejilla y los de los paneles): los gráficos y los
   * indicadores, que leen la fuente entera, los aplican igual. `extraAnterior`: con el periodo anterior del panel.
   */
  extra?: Filtro[];
  extraAnterior?: Filtro[] | null;
  /** Formulario de búsqueda: variables que se preguntan, lo escrito, las obligatorias que faltan. */
  busqueda?: Pick<EstadoBusqueda, "elementos" | "valores" | "faltan" | "avisos" | "buscar">;
  /** La lista espera a que el usuario busque o filtre (carga «buscar primero»): no se ha llamado a Velneo. */
  esperando?: boolean;
}

/**
 * Paneles de filtros de la página (componente `filtros`): solo los que el rol puede ver. Lo que llega de la URL
 * se reduce a los filtros declarados (filtrosPanel.ts).
 */
export function panelDePagina(app: AppEnEjecucion, pagina: Pagina, query: Record<string, string>, rol: string): ResultadoPanel {
  const paneles: { id: string; filtros: FiltroPanel[] }[] = [];
  const visitar = (n: Nodo, roles: string[] | undefined) => {
    const r = rolesEfectivos(n.roles, roles);
    if (!rolPermitido(r, rol)) return;
    if (n.tipo === "filtros") paneles.push({ id: n.id, filtros: ((n.props?.filtros as FiltroPanel[] | undefined) ?? []) });
    for (const h of n.hijos ?? []) visitar(h, r);
  };
  visitar(pagina.raiz, pagina.roles);
  return filtrosDePanel(
    paneles,
    (fu) => {
      const f = pagina.fuentes[fu];
      return f && f.tipo === "lista" ? tablaEsquema(app, f.tabla) : undefined;
    },
    query,
    { zonaHoraria: app.app.zonaHoraria, ahora: new Date() },
  );
}

/**
 * Filtros del usuario de cada fuente de lista, a partir de la URL y de lo DECLARADO en sus rejillas (FILTROS-REJILLA §4).
 * Si dos rejillas comparten fuente, se unen sus declaraciones.
 */
export function filtrosUsuarioDePagina(app: AppEnEjecucion, pagina: Pagina, query: Record<string, string>, rol: string | null = null, prefs: Record<string, unknown> = {}): Map<string, ResultadoFiltrosRejilla> {
  const cfgs = new Map<string, Required<ConfigFiltrosRejilla>>();
  const visitar = (n: Nodo) => {
    if (n.tipo === "rejilla" && n.props) {
      const p0 = n.props as unknown as ConfigFiltrosRejilla & PropsVistas;
      // Los filtros del usuario se aplican a la vista elegida (su fuente es la que se carga).
      const p = { ...p0, fuente: vistaActiva(p0, query, rol).fuente };
      const c = cfgs.get(p.fuente) ?? { busquedaRapida: [], filtrosUsuario: [], ordenUsuario: [] };
      c.busquedaRapida.push(...(p.busquedaRapida ?? []));
      c.filtrosUsuario.push(...(p.filtrosUsuario ?? []));
      c.ordenUsuario.push(...(p.ordenUsuario ?? []));
      // Rejilla personalizable: las columnas que ve el usuario también se filtran (cabecera) y ordenan.
      if (rol) {
        const visibles = columnasVisiblesFiltrables(app, pagina, n, rol, query, prefs);
        c.filtrosUsuario.push(...visibles.filter((v) => !c.filtrosUsuario.some((x) => (typeof x === "string" ? x : x.campo) === v)));
        c.ordenUsuario.push(...visibles.filter((v) => !c.ordenUsuario.includes(v)));
      }
      cfgs.set(p.fuente, c);
    }
    for (const h of n.hijos ?? []) visitar(h);
  };
  visitar(pagina.raiz);
  const res = new Map<string, ResultadoFiltrosRejilla>();
  for (const [fuente, cfg] of cfgs) {
    const f = pagina.fuentes[fuente];
    if (f?.tipo !== "lista") continue; // las búsquedas solo filtran con sus variables (sondeo 5)
    res.set(fuente, filtrosDeRejilla(cfg, tablaEsquema(app, f.tabla), query, fuente, { zonaHoraria: app.app.zonaHoraria, ahora: new Date() }));
  }
  return res;
}


export function filtroDe(f: { campo: string; op: string; valor?: unknown }, ctx: ContextoValores): Filtro | null {
  if (f.op === "empty" || f.op === "notEmpty") return { campo: f.campo, op: f.op };
  if (f.op === "between" && Array.isArray(f.valor)) {
    const a = evaluarValor(f.valor[0], ctx);
    const b = evaluarValor(f.valor[1], ctx);
    if (a === undefined || a === null || a === "" || b === undefined || b === null || b === "") return null;
    return { campo: f.campo, op: "between", valor: [a as string | number, b as string | number] };
  }
  const v = evaluarValor(f.valor as string, ctx);
  // Un filtro cuyo valor queda vacío se omite (búsquedas opcionales).
  if (v === undefined || v === null || v === "") return null;
  return { campo: f.campo, op: f.op as Exclude<Filtro["op"], "between" | "empty" | "notEmpty">, valor: v as string | number | boolean };
}

export async function cargarFuentes(
  app: AppEnEjecucion,
  pagina: Pagina,
  ctx: ContextoValores,
  numeroPagina: (fuente: string) => number,
  usuario: Map<string, ResultadoFiltrosRejilla> = new Map(),
  /** Fuentes que no se piden: vistas de rejilla no elegidas (o sin rol). */
  omitir: Set<string> = new Set(),
  /** Parámetros de la URL (formulario de búsqueda). */
  query: Record<string, string> = {},
  /** Campos añadidos por el usuario a sus rejillas (ya comprobados por el servidor). */
  camposExtra: Map<string, Set<string>> = new Map(),
  /** Filas por página elegidas por el usuario. */
  limites: Map<string, number> = new Map(),
  /** Fuentes de las que solo hace falta el total (contador de una pestaña cerrada): se pide una fila. */
  soloTotal: Set<string> = new Set(),
  /** Paneles de filtros de la página. */
  panel: ResultadoPanel | null = null,
): Promise<Record<string, DatosFuente>> {
  const rolDatos = ctx.usuario?.rol ?? app.app.roles[0]!.id;
  const velneo = clienteVelneo(app, rolDatos, ctx);
  const reglas = reglasDe(app, rolDatos, ctx);
  const usados = camposUsados(pagina);
  const maestros = maestrosUsados(pagina);
  // Una caché para toda la página: dos rejillas con la misma familia la leen una vez.
  const cacheMaestros = nuevaCacheMaestros();
  // Listas que solo leen enteras los indicadores y gráficos: sus filtros sí, su primera página no (modelo › plan-datos).
  const soloEnteras = fuentesSoloEnteras(pagina);
  // Seguridad: las fuentes que solo usan nodos prohibidos para el rol no se piden a Velneo.
  const permitidas = ctx.usuario ? fuentesPermitidas(pagina, ctx.usuario.rol) : new Set(Object.keys(pagina.fuentes));
  const entradas = await Promise.all(
    Object.entries(pagina.fuentes).filter(([nombre]) => permitidas.has(nombre) && !omitir.has(nombre)).map(async ([nombre, f]: [string, Fuente]): Promise<[string, DatosFuente]> => {
      const tabla = f.tipo === "busqueda" ? (f.tabla ?? null) : f.tabla;
      const clave = campoClave(tabla ? tablaEsquema(app, tabla) : undefined);
      const total = soloTotal.has(nombre);
      const campos = total ? new Set<string>() : f.tipo !== "busqueda" && Array.isArray(f.campos) ? new Set(f.campos) : new Set(usados.get(nombre) ?? []);
      if (clave) campos.add(clave);
      for (const c of camposExtra.get(nombre) ?? []) campos.add(c);
      const datos: DatosFuente = { tabla, campoClave: clave };
      try {
        if (f.tipo === "lista") {
          const n = total ? 1 : numeroPagina(nombre);
          const porPagina = total ? 1 : (limites.get(nombre) ?? f.pagina);
          const u = usuario.get(nombre);
          if (u) datos.usuario = u;
          const p = panel?.porFuente.get(nombre);
          datos.extra = [...((u?.filtros ?? []) as Filtro[]), ...((p?.actual ?? []) as Filtro[])];
          datos.extraAnterior = panel?.periodoAnterior ? [...((u?.filtros ?? []) as Filtro[]), ...((p?.anterior ?? []) as Filtro[])] : null;
          if (f.esperarBusqueda && !datos.extra.length) {
            // «Buscar primero»: sin búsqueda ni filtros del usuario no se trae nada (LISTAS-OBJETO §4).
            datos.esperando = true;
            datos.pagina = { registros: [], total: 0, offset: 0, limite: porPagina, hayMas: false, totalExacto: true };
          } else if (!soloEnteras.has(nombre)) datos.pagina = await velneo.tablas.listar(f.tabla, {
            campos: [...campos],
            orden: u?.orden ?? f.orden,
            // Los del usuario y los del panel se SUMAN a los fijos: un filtro fijo puede ser seguridad (EMP = $EMPRESA).
            filtros: [...f.filtros.map((x) => filtroDe(x, ctx)).filter((x): x is Filtro => x !== null), ...datos.extra],
            limite: porPagina,
            offset: (n - 1) * porPagina,
          });
        } else if (f.tipo === "busqueda") {
          const n = numeroPagina(nombre);
          // Formulario de búsqueda (FILTROS-REJILLA §8): de la URL solo se aceptan las variables que se preguntan.
          const esq = app.esquema?.busquedas.find((b) => b.id === f.busqueda);
          const est = estadoBusqueda(f, esq, query, nombre, (formula) => evaluarValor(formula, ctx));
          datos.busqueda = { elementos: est.elementos, valores: est.valores, faltan: est.faltan, avisos: est.avisos, buscar: est.buscar };
          // Las fijas las pone el servidor y mandan sobre cualquier otra cosa.
          const fijas = Object.fromEntries(
            Object.entries(f.variables)
              .map(([k, v]) => [k, evaluarValor(v, ctx)] as const)
              .filter((e): e is readonly [string, string | number | boolean] => e[1] !== undefined && e[1] !== null),
          );
          const porPagina = total ? 1 : (limites.get(nombre) ?? f.pagina);
          if (est.buscar) datos.pagina = await ejecutarBusqueda(velneo, reglas, f.busqueda, f.tabla ?? null, { ...est.enviar, ...fijas }, { limite: porPagina, offset: total ? 0 : (n - 1) * porPagina });
        } else {
          const valor = evaluarValor(f.clave, ctx);
          if (valor === undefined || valor === null || valor === "") datos.registro = null;
          else {
            const campo = f.campoClave ?? clave;
            datos.registro = campo
              ? await velneo.tablas.leer(f.tabla, { partes: { [campo]: valor as string | number } }, { campos: [...campos] })
              : await velneo.tablas.leer(f.tabla, { dir: Number(valor) }, { campos: [...campos] });
          }
        }
        // Campos de maestros (#FAM.NAME, columna FAM.NAME): la API no navega punteros; se leen aquí.
        if (tabla && !total) {
          const filas = datos.pagina ? (datos.pagina.registros as Record<string, unknown>[]) : datos.registro ? [datos.registro as Record<string, unknown>] : [];
          await resolverMaestros(velneo, app, tabla, filas, maestros.get(nombre), cacheMaestros);
        }
      } catch (e) {
        datos.error = mensajeError(e, "No se pudieron leer los datos");
        const codigo = codigoError(e);
        if (codigo !== undefined) datos.codigo = codigo;
      }
      return [nombre, datos];
    }),
  );
  return Object.fromEntries(entradas);
}

/**
 * `fuentes.x` en las fórmulas (FORMULAS.md): de una lista o búsqueda, `total` y `hayMas`; de un registro, sus campos
 * (`fuentes.pedido.NUM`). Una fuente con error o sin cargar no aparece (la fórmula da nulo y no rompe nada).
 */
export function valoresDeFuentes(datos: Record<string, DatosFuente>): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  for (const [id, d] of Object.entries(datos)) {
    if (d.error) continue;
    if (d.pagina) r[id] = { total: d.pagina.total ?? d.pagina.registros.length, hayMas: d.pagina.hayMas };
    else if (d.registro) r[id] = { ...d.registro };
  }
  return r;
}
