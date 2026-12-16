/** Carga de las fuentes de datos de una página. */
import { codigoError, mensajeError } from "@/lib/errores";
import "server-only";
import { VelneoError, type Filtro, type Pagina as PaginaDatos, type Registro } from "@velneo-builder/conector";
import { declaracion, propiedadesDe, filtrosDePanel, rolesEfectivos, rolPermitido, type FiltroPanel, type ResultadoPanel, COMPONENTES_CAMPO, camposDeInstrucciones, estadoBusqueda, type EstadoBusqueda, evaluarValor, filtrosDeRejilla, vistaActiva, type PropsVistas, formula, fuentesPermitidas, subramasDe, type ConfigFiltrosRejilla, type ContextoValores, type Fuente, type Instruccion, type Nodo, type Pagina, type ResultadoFiltrosRejilla } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "./app";
import { ejecutarBusqueda } from "./reglas";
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

/** Campos que la página usa de cada fuente (para `campos: "auto"`). */
export function camposUsados(pagina: Pagina): Map<string, Set<string>> {
  const usados = new Map<string, Set<string>>();
  const anadir = (fuente: string, campo: string) => {
    let s = usados.get(fuente);
    if (!s) usados.set(fuente, (s = new Set()));
    s.add(campo);
  };
  const camposFormula = (fuente: string, texto: string | undefined) => {
    const f = texto ? formula(texto) : null;
    if (f?.ok) for (const c of f.dependencias.campos) anadir(fuente, c.split(".")[0]!);
  };
  /** Dentro de un formulario: sus campos y los #CAMPO de las condiciones de todo lo que contiene. */
  const recogerFormulario = (fuente: string, n: Nodo) => {
    if (COMPONENTES_CAMPO.has(n.tipo) && typeof n.props?.campo === "string") anadir(fuente, n.props.campo);
    for (const t of [n.visibleSi, n.activoSi, n.soloLecturaSi, n.obligatorioSi, ...(n.estiloSi ?? []).map((e) => e.condicion)]) camposFormula(fuente, t);
    // Fórmulas con #CAMPO de la cabecera: filtros y variables de combos y buscadores; enlace, valores y totales de las líneas.
    const pr = (n.props ?? {}) as Record<string, unknown>;
    // Cualquier propiedad que es una fórmula (etiqueta y valor, textos con datos, contadores…) puede leer #CAMPO.
    const decl = declaracion(n.tipo);
    for (const [k, , meta] of decl ? propiedadesDe(decl.propiedades) : []) if (meta.editor.control === "formula" && typeof pr[k] === "string") camposFormula(fuente, pr[k] as string);
    if (n.tipo === "imagen" && pr.origen !== "recurso" && typeof pr.campo === "string") anadir(fuente, pr.campo);
    const deMapa = (m: unknown) => {
      for (const v of Object.values((m as Record<string, unknown>) ?? {})) if (typeof v === "string") camposFormula(fuente, v);
    };
    if (n.tipo === "combo" || n.tipo === "opciones" || n.tipo === "buscadorMaestro") {
      deMapa(pr.filtros);
      deMapa(pr.variables);
    }
    if (n.tipo === "subrejilla") {
      camposFormula(fuente, typeof pr.valorEnlace === "string" ? pr.valorEnlace : "#ID");
      deMapa(pr.valoresAlta);
      for (const c of (pr.columnas as { totalFormula?: string }[] | undefined) ?? []) camposFormula(fuente, c.totalFormula);
    }
    for (const h of n.hijos ?? []) recogerFormulario(fuente, h);
  };
  /** Fuente cuyo registro ve cada control en sus señales (#CAMPO): la de la ficha que lo contiene o la de la rejilla. */
  const fuenteDeControl = new Map<string, string>();
  const visitar = (n: Nodo, ficha: string | null = null) => {
    if (ficha) fuenteDeControl.set(n.id, ficha);
    if (n.tipo === "formulario" && n.props) {
      const fuente = String(n.props.fuente);
      fuenteDeControl.set(n.id, fuente);
      recogerFormulario(fuente, n);
      ficha = fuente;
    }
    if (n.tipo === "rejilla" && n.props) {
      const fuente = String(n.props.fuente);
      fuenteDeControl.set(n.id, fuente);
      for (const c of (n.props.columnas as (string | { campo: string })[]) ?? []) anadir(fuente, typeof c === "string" ? c : c.campo);
      for (const af of (n.props.accionesFila as { visibleSi?: string; activoSi?: string }[] | undefined) ?? []) {
        for (const cond of [af.visibleSi, af.activoSi]) {
          const f = cond ? formula(cond) : null;
          if (f?.ok) for (const c of f.dependencias.campos) anadir(fuente, c.split(".")[0]!);
        }
      }
    }
    if (n.tipo === "tarjetas" && n.props) {
      const fuente = String(n.props.fuente);
      fuenteDeControl.set(n.id, fuente);
      recogerTarjeta(fuente, n, true);
    }
    for (const h of n.hijos ?? []) visitar(h, n.tipo === "tarjetas" && n.props ? String(n.props.fuente) : ficha);
  };
  /** Tarjetas: los #CAMPO de sus huecos, la imagen, el campo de las columnas y, desde cero, lo que pintan sus componentes. */
  const recogerTarjeta = (fuente: string, n: Nodo, raiz: boolean) => {
    const pr = (n.props ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(pr)) {
      if (typeof v !== "string" || !v) continue;
      if (k === "campo" || (raiz && (k === "imagen" || k === "agruparPor"))) anadir(fuente, v);
      else if (v.includes("#")) camposFormula(fuente, v);
    }
    for (const v of Object.values((pr.enlaceParametros as Record<string, unknown>) ?? {})) if (typeof v === "string") camposFormula(fuente, v);
    for (const t of [n.visibleSi, n.activoSi, ...(n.estiloSi ?? []).map((e) => e.condicion)]) camposFormula(fuente, t);
    for (const h of n.hijos ?? []) recogerTarjeta(fuente, h, false);
  };
  visitar(pagina.raiz);

  // Manejadores: los #CAMPO que usan se piden a la fuente del control que los dispara (y a la de quien los llama).
  const fuentesDe = new Map<string, Set<string>>();
  const pendientes: [string, string][] = pagina.conexiones.flatMap((cx) => {
    const f = fuenteDeControl.get(cx.control);
    return f ? [[cx.manejador, f] as [string, string]] : [];
  });
  while (pendientes.length) {
    const [id, fuente] = pendientes.pop()!;
    const vistas = fuentesDe.get(id) ?? new Set();
    if (vistas.has(fuente) || !pagina.manejadores[id]) continue;
    vistas.add(fuente);
    fuentesDe.set(id, vistas);
    const llamar = (l: readonly Instruccion[]) =>
      l.forEach((i) => {
        if (i.cmd === "ejecutarManejador" && typeof i.manejador === "string") pendientes.push([i.manejador, fuente]);
        subramasDe(i).forEach((s) => llamar(s.lista));
      });
    llamar(pagina.manejadores[id]!.instrucciones);
  }
  for (const [id, fuentes] of fuentesDe) {
    const campos = camposDeInstrucciones(pagina.manejadores[id]!.instrucciones);
    for (const f of fuentes) for (const c of campos) anadir(f, c);
  }
  // Vistas de una rejilla: la misma tabla y las mismas columnas → los mismos campos que la fuente principal.
  const vistas = (n: Nodo) => {
    if (n.tipo === "rejilla" && n.props) {
      const base = usados.get(String(n.props.fuente)) ?? new Set<string>();
      for (const v of (n.props.vistas as { fuente: string }[] | undefined) ?? []) for (const c of base) anadir(v.fuente, c);
    }
    for (const h of n.hijos ?? []) vistas(h);
  };
  vistas(pagina.raiz);
  return usados;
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
          datos.pagina = await velneo.tablas.listar(f.tabla, {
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
