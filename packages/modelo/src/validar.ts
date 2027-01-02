/**
 * Validador de una app contra su esquema.lock.json.
 * Devuelve problemas para mostrar en el editor (o en el runtime en desarrollo); no lanza.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { destinoPuntero, rutaMaestro } from "./maestros.js";
import { lineasPropuestas } from "./asistente.js";
import { controlPorTipo } from "./rejilla/filtros.js";
import { camposDe, formularioBusqueda, PARECE_SEGURIDAD } from "./busqueda/formulario.js";
import type { z } from "zod";
import { COMPONENTES_CAMPO, declaracion, motivoNoContiene, PLANTILLAS_TARJETA } from "./componentes.js";
import type { ColumnaLinea } from "./props.js";
import { TABLA_PUNTO_GRAFICO, tipoGrafico, validarDatosGrafico } from "./graficos.js";
import { TABLA_ENTRADA_DISCO } from "./componentes-ficheros.js";
import { CAMPOS_SENAL_ACTIVIDAD, CAMPOS_SENAL_CALENDARIO, CAMPOS_SENAL_ESTADOS, CAMPOS_SENAL_FIRMA, campoPadreDe, conCamposSenal, leerEstados } from "./componentes-negocio.js";
import { HUECOS_PLANTILLA } from "./documentos.js";
import { validarPlan } from "./plan.js";
import { expandirPropios, TIPO_PROPIO, validarPropios } from "./propios.js";
import { usosDocumentos, validarDocumentosApp, validarUsoFicheros, valorTablaDocumento } from "./validar-documentos.js";
import { COMANDOS_CON_GESTOR, esComandoDisco } from "./eventos/serie8.js";
import { App, Pagina, type Fuente, type Nodo } from "./esquemas.js";
import { buscarComando, subramasDe } from "./eventos/catalogo.js";
import { interfazObjeto, manejadoresObjeto, objetoDe, propAplica, SALIDAS_ESPECIALES } from "./eventos/objetos.js";
import { SENALES_PAGINA, type DeclaracionSenal } from "./eventos/senales.js";
import type { Instruccion } from "./eventos/tipos.js";
import { compatibles, inferirTipo } from "./eventos/inferir.js";
import { describirTipo, ETIQUETAS_TIPO, type DeclaracionVariable } from "./eventos/variables.js";
import { propiedadesDe, propVisible } from "./props.js";
import { camposGrabaProcesar, eliminaProcesar, esComandoDatos, ETIQUETAS_OPERADOR, filtrosDe, OPERADORES_DATOS, ordenDe, origenDe, sinValor } from "./eventos/datos.js";
import { migrarApp, type AppCruda, type ResultadoMigracion } from "./migraciones.js";
import { parametrosRuta, segmentosRuta } from "./rutas.js";
import { atajoValido, normalizarAtajo } from "./atajos.js";
import { validarListas } from "./listas.js";
import { validarInformes } from "./informes/validar.js";
import { validarTextosDocumentacion } from "./documentacion/validar-textos.js";
import { validarCorreos } from "./correos/validar.js";
import { datosDePlantilla } from "./correos/plantilla.js";
import { EstiloCasaInformes } from "./informes/casa.js";
import { validarContextos, validarLogica } from "./validar-contextos.js";
import { problemasDeCoherencia } from "./coherencia.js";
import { CONTENEDORES_FORMULARIO, esFormulario, expandirPagina, formulariosDe, rutaFormulario } from "./formularios.js";
import { buscarNodo } from "./operaciones.js";
import { campoClaveDurable } from "./plan-datos.js";
import { TABLA_LECTURA } from "./codigos/formatos.js";
import { ATAJOS_PANEL, type FiltroPanel } from "./props.js";
import { formula, PROPIEDADES_FILTRO_PANEL, RAICES_CONTEXTO } from "./valores.js";

/** Primeros tramos de ruta que usa el propio runtime. */
export const RUTAS_RESERVADAS = ["entrar", "salir", "api", "_next", "_formulario"];


/** Variable que Velella rellena en los procesos con el usuario de la sesión. */
export const VARIABLE_USUARIO = "FWK_USUARIO";

/** Tipos de campo que la ficha muestra sin editar (de momento). */
const TIPOS_SOLO_LECTURA = new Set(["objeto", "imagen", "textoLargo", "textoEnriquecido", "binario", "formula", "punteroVirtual", "desconocido"]);

export interface Problema {
  nivel: "error" | "aviso";
  /** Dónde: "app.json", "paginas/articulos.json › rejilla › columnas". */
  donde: string;
  mensaje: string;
}

export interface AppCargada {
  app: App;
  paginas: Pagina[];
}

/** Valida la estructura de ficheros crudos (JSON parseado). */
export function validarEstructura(appCruda: unknown, paginasCrudas: { fichero: string; datos: unknown }[]): { cargada: AppCargada | null; problemas: Problema[] } {
  const problemas: Problema[] = [];
  const zodAProblemas = (donde: string, e: z.ZodError) => {
    for (const i of e.issues) problemas.push({ nivel: "error", donde: [donde, ...i.path.map(String)].join(" › "), mensaje: i.message });
  };
  const a = App.safeParse(appCruda);
  if (!a.success) zodAProblemas("app.json", a.error);
  const paginas: Pagina[] = [];
  for (const p of paginasCrudas) {
    // Formularios reutilizables: en `formularios/`, sin ruta en el fichero (en memoria, /_formulario/<id>).
    const datos =
      (p.fichero.startsWith("formularios/") || (p.datos as { tipo?: unknown } | null)?.tipo === "formulario") && p.datos && typeof p.datos === "object"
        ? { ...(p.datos as Record<string, unknown>), tipo: "formulario", ruta: rutaFormulario(String((p.datos as { id?: unknown }).id ?? ""), !!(p.datos as { tabla?: unknown }).tabla) }
        : p.datos;
    const r = Pagina.safeParse(datos);
    if (r.success) paginas.push(r.data);
    else zodAProblemas(p.fichero, r.error);
  }
  return { cargada: a.success && problemas.length === 0 ? { app: a.data, paginas } : null, problemas };
}

/**
 * Prepara una app cruda: la migra a la versión actual del formato (en memoria) y valida su estructura.
 * Es lo que usan el runtime y las herramientas al cargar una app.
 */
export function prepararApp(entrada: AppCruda): { cargada: AppCargada | null; problemas: Problema[]; migracion: ResultadoMigracion } {
  const migracion = migrarApp(entrada);
  if (migracion.error) {
    return { cargada: null, problemas: [{ nivel: "error", donde: "app.json › modelo", mensaje: migracion.error }], migracion };
  }
  const { cargada, problemas } = validarEstructura(migracion.app.app, migracion.app.paginas);
  const avisos: Problema[] = migracion.avisos.map((mensaje) => ({ nivel: "aviso", donde: "migración", mensaje }));
  if (migracion.aplicadas.length > 0) {
    avisos.unshift({
      nivel: "aviso",
      donde: "app.json › modelo",
      mensaje: `Formato ${migracion.versionOriginal} migrado en memoria (${migracion.aplicadas.join(", ")}). Ábrela y guárdala con el editor para actualizar los ficheros.`,
    });
  }
  return { cargada, problemas: [...problemas, ...avisos], migracion };
}

/** Valida una app ya estructurada contra el esquema de la instancia. */
/** Lo que usa una página (o la app, fuera de las páginas): para saber el alcance real de cada rol. */
export interface UsosVelneo {
  tablas: Set<string>;
  procesos: Set<string>;
  busquedas: Set<string>;
}

/** Escritura que hace la app: tabla, verbos y qué roles la ven. */
export interface EscrituraApp {
  tabla: string;
  eliminar: boolean;
  roles: string[] | undefined;
  donde: string;
  verbos?: readonly ("POST" | "PATCH" | "DELETE")[];
  /** Página donde está (null = fuera de páginas o en un formulario reutilizable). */
  pagina?: string | null;
}

/** Un Set que además apunta cada valor en los usos de la página que se está validando. */
class UsoConPagina extends Set<string> {
  constructor(
    private readonly clave: keyof UsosVelneo,
    private readonly destino: () => UsosVelneo,
  ) {
    super();
  }
  override add(v: string): this {
    super.add(v);
    this.destino?.()[this.clave].add(v);
    return this;
  }
}

export function validarApp(c: AppCargada, esquema: EsquemaLock | null): Problema[] {
  return analizarApp(c, esquema).problemas;
}

/**
 * Valida la app y además dice qué usa cada página (tablas, procesos, búsquedas y escrituras). `sinPagina` es lo que
 * usa la app fuera de las páginas (documentos) o dentro de formularios reutilizables: cuenta para todos los roles.
 */
export function analizarApp(c: AppCargada, esquema: EsquemaLock | null): { problemas: Problema[]; porPagina: Map<string, UsosVelneo>; sinPagina: UsosVelneo; escrituras: EscrituraApp[] } {
  const out: Problema[] = [];
  const err = (donde: string, mensaje: string) => out.push({ nivel: "error", donde, mensaje });
  const aviso = (donde: string, mensaje: string) => out.push({ nivel: "aviso", donde, mensaje });

  if (!esquema) aviso("esquema.lock.json", "Sin esquema: no se comprueban tablas, campos ni procesos (genera uno con velneo-esquema)");
  const tablas = new Map((esquema?.tablas ?? []).map((t) => [t.id, t]));
  const procesos = new Map((esquema?.procesos ?? []).map((p) => [p.id, p]));
  const busquedas = new Map((esquema?.busquedas ?? []).map((b) => [b.id, b]));
  const idsPagina = new Set<string>();
  const idsRol = new Set(c.app.roles.map((r) => r.id));
  const comprobarRoles = (roles: string[] | undefined, donde: string) => {
    for (const r of roles ?? []) if (!idsRol.has(r)) err(donde, `El rol "${r}" no existe en app.json`);
  };
  for (const m of c.app.navegacion?.menu ?? []) comprobarRoles(m.roles, `app.json › menú › ${m.id} › roles`);

  // app.json
  for (const p of c.paginas) {
    if (idsPagina.has(p.id)) err(`paginas/${p.id}.json`, `id de página repetido: ${p.id}`);
    idsPagina.add(p.id);
  }
  const formularios = formulariosDe(c.paginas.map((x) => expandirPropios(x, c.app).pagina));
  if (!idsPagina.has(c.app.inicio)) err("app.json › inicio", `La página de inicio "${c.app.inicio}" no existe`);
  else if (formularios.has(c.app.inicio)) err("app.json › inicio", `"${c.app.inicio}" es un formulario reutilizable: la de inicio tiene que ser una página`);
  for (const m of c.app.navegacion?.menu ?? []) {
    if (!idsPagina.has(m.pagina)) err(`app.json › menú › ${m.id}`, `La página "${m.pagina}" no existe`);
    else if (formularios.has(m.pagina)) err(`app.json › menú › ${m.id}`, `"${m.pagina}" es un formulario reutilizable: en el menú van páginas`);
  }
  // Navegación (ENTRADA-Y-NAVEGACION.md): menú con parámetros, inicio por rol, acciones rápidas y buscador.
  const paginaDe = (id: string) => c.paginas.find((x) => x.id === id && !formularios.has(x.id));
  const comprobarDestino = (pagina: string, parametros: Record<string, string> | undefined, donde: string) => {
    const pg = paginaDe(pagina);
    if (!pg) {
      err(donde, idsPagina.has(pagina) ? `"${pagina}" es un formulario reutilizable: aquí va una página` : `La página "${pagina}" no existe`);
      return undefined;
    }
    const permitidos = parametrosRuta(pg.ruta);
    for (const k of Object.keys(parametros ?? {})) if (!permitidos.includes(k)) err(donde, `La ruta de ${pagina} (${pg.ruta}) no tiene el parámetro ${k}`);
    return pg;
  };
  for (const m of c.app.navegacion?.menu ?? []) if (m.parametros) comprobarDestino(m.pagina, m.parametros, `app.json › menú › ${m.id}`);
  for (const [rol, pagina] of Object.entries(c.app.navegacion?.inicioPorRol ?? {})) {
    const d = `app.json › navegación › inicio de ${rol}`;
    if (!idsRol.has(rol)) err(d, `El rol "${rol}" no existe en app.json`);
    const pg = comprobarDestino(pagina, undefined, d);
    if (pg && pg.roles && !pg.roles.includes(rol)) err(d, `El rol ${rol} no puede abrir la página ${pagina}`);
    if (pg && /:[a-z0-9_]+(\/|$)/i.test(pg.ruta)) err(d, `La página de inicio no puede pedir parámetros (${pg.ruta})`);
  }
  const idsAccion = new Set<string>();
  for (const a of c.app.navegacion?.acciones ?? []) {
    const d = `app.json › acciones rápidas › ${a.id}`;
    if (idsAccion.has(a.id)) err(d, `id de acción repetido: ${a.id}`);
    idsAccion.add(a.id);
    comprobarRoles(a.roles, `${d} › roles`);
    comprobarDestino(a.pagina, a.parametros, d);
  }
  const idsBuscador = new Set<string>();
  for (const b of c.app.navegacion?.buscador ?? []) {
    const d = `app.json › buscador › ${b.id}`;
    if (idsBuscador.has(b.id)) err(d, `id repetido en el buscador: ${b.id}`);
    idsBuscador.add(b.id);
    comprobarRoles(b.roles, `${d} › roles`);
    const pg = comprobarDestino(b.pagina, undefined, d);
    if (pg && !parametrosRuta(pg.ruta).includes(b.parametro)) err(d, `La ruta de ${b.pagina} (${pg.ruta}) no tiene el parámetro ${b.parametro} para la clave`);
    if (!!b.campo === !!b.busqueda) err(d, "Indica dónde buscar: un campo o una búsqueda de Velneo (una de las dos)");
    if (b.busqueda && !b.variable) err(d, "Indica la variable de la búsqueda que recibe lo escrito");
    const t = tablas.get(b.tabla);
    if (esquema && !t) err(d, `La tabla ${b.tabla} no existe en el esquema`);
    if (t) {
      for (const campo of [b.campo, ...b.columnas].filter((x): x is string => !!x)) if (!t.campos.some((x) => x.id === campo)) err(d, `${b.tabla} no tiene el campo ${campo}`);
      if (!campoClaveDurable(t)) err(d, `${b.tabla} no tiene clave durable (ID): los resultados no se podrían abrir`);
    }
    if (b.busqueda && esquema) {
      const bq = busquedas.get(b.busqueda);
      if (!bq) err(d, `La búsqueda ${b.busqueda} no existe en el esquema`);
      else if (b.variable && !bq.variables.some((v) => v.id === b.variable)) err(d, `La búsqueda ${b.busqueda} no tiene la variable ${b.variable}`);
    }
  }
  const emp = c.app.sesion?.empresas;
  if (emp) {
    if (!c.app.sesion?.variables[emp.variable]) err("app.json › sesion › empresas", `La variable de sesión ${emp.variable} no está declarada (sesion › variables)`);
    if (!c.app.login) aviso("app.json › sesion › empresas", "Elegir empresa solo se usa con login");
    if (esquema && !procesos.has(emp.proceso)) aviso("app.json › sesion › empresas", `El proceso ${emp.proceso} no está en el esquema (créalo con la variable EMPRESAS y acceso web)`);
  }
  for (const p of c.paginas) {
    if (esFormulario(p)) continue;
    const primera = p.ruta.split("/")[1];
    if (primera && RUTAS_RESERVADAS.includes(primera)) err(`paginas/${p.id}.json › ruta`, `La ruta /${primera} la usa Velella (${RUTAS_RESERVADAS.map((r) => "/" + r).join(", ")})`);
  }
  if (esquema && c.app.login) {
    for (const pr of ["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA"]) {
      if (!procesos.has(pr)) aviso("app.json › login", `El proceso ${pr} no está en el esquema (créalo en Velneo con acceso web y vuelve a generar el esquema)`);
    }
  }
  if (c.app.sesion && Object.keys(c.app.sesion.variables).length > 0) {
    const pr = procesos.get(c.app.sesion.inicio);
    if (esquema && !pr) aviso("app.json › sesion › inicio", `El proceso ${c.app.sesion.inicio} no está en el esquema`);
    for (const v of Object.keys(c.app.sesion.variables)) {
      if (pr && !pr.variables.some((x) => x.id === v)) err(`app.json › sesion › variables › ${v}`, `${c.app.sesion.inicio} no tiene la variable ${v}`);
    }
    if (!c.app.login) aviso("app.json › sesion", "Sin login, las variables de sesión quedan vacías");
  }
  const rutas = new Map<string, string>();
  let entradasPagina: ReadonlySet<string> = new Set();
  for (const p of c.paginas) {
    // Las variables de ENTRADA se conocen al pintar (las da quien abre la página): valen en las fórmulas de sus
    // componentes y fuentes. El resto de variables de página solo existen en los manejadores.
    entradasPagina = new Set(Object.entries(p.variables ?? {}).filter(([, d]) => d.entrada).map(([k]) => k));
    const otra = rutas.get(p.ruta);
    if (otra) err(`paginas/${p.id}.json › ruta`, `Ruta ${p.ruta} repetida (también en ${otra})`);
    rutas.set(p.ruta, p.id);
  }

  // Permisos: lo que usa la app debe poder usarlo cada rol (el que ve cada página: ver más abajo)
  const vacio = (): UsosVelneo => ({ tablas: new Set(), procesos: new Set(), busquedas: new Set() });
  const porPagina = new Map<string, UsosVelneo>();
  const sinPagina = vacio();
  let paginaActual: string | null = null;
  const destino = () => {
    if (!paginaActual) return sinPagina;
    let u = porPagina.get(paginaActual);
    if (!u) porPagina.set(paginaActual, (u = vacio()));
    return u;
  };
  const usos = { tablas: new UsoConPagina("tablas", destino), procesos: new UsoConPagina("procesos", destino), busquedas: new UsoConPagina("busquedas", destino) };

  const campoExiste = (t: TablaEsquema, campo: string) => t.campos.some((x) => x.id === campo);

  // Reglas de datos (AUDITORIA-PROPUESTAS §4): aislamiento que el servidor aplica a toda lectura y escritura.
  // Sus valores solo pueden depender del usuario y de la sesión: nada de la página ni del navegador.
  const tablasConRegla = new Set<string>();
  let reglaConSesion = false;
  const valorDeRegla = (v: unknown, donde: string) => {
    if (typeof v !== "string") return;
    const f = formula(v);
    if (!f.ok) return err(donde, `Fórmula no válida, columna ${f.error.columna}: ${f.error.mensaje}`);
    for (const x of f.dependencias.campos) err(donde, `#${x}: una regla de datos no tiene registro; usa el usuario o la sesión ($VARIABLE)`);
    for (const n of f.dependencias.variables) {
      reglaConSesion = true;
      if (!c.app.sesion?.variables[n]) err(donde, `$${n}: variable de sesión no declarada en app.json › sesion › variables`);
    }
    for (const x of f.dependencias.contexto) {
      if (!["usuario.rol", "usuario.id", "usuario.nombre"].includes(x)) err(donde, `${x}: en una regla de datos solo valen el usuario (usuario.id, usuario.rol, usuario.nombre) y la sesión ($VARIABLE)`);
    }
  };
  for (const [tabla, r] of Object.entries(c.app.reglasDatos ?? {})) {
    const d = `app.json › reglasDatos › ${tabla}`;
    const t = tablas.get(tabla);
    if (esquema && !t) {
      err(d, `La tabla ${tabla} no existe en el esquema`);
      continue;
    }
    comprobarRoles(r.exentos, `${d} › exentos`);
    if (!r.filtros.length && !Object.keys(r.alta).length) aviso(d, "Regla vacía: sin filtros ni valores de alta no hace nada");
    if (c.app.roles.every((x) => r.exentos.includes(x.id))) aviso(d, "Todos los roles están exentos: la regla no se aplica a nadie");
    for (const [i, f] of r.filtros.entries()) {
      const df = `${d} › filtros[${i}]`;
      if (t && !campoExiste(t, f.campo)) err(df, `${tabla}.${f.campo} no existe`);
      if (f.op !== "empty" && f.op !== "notEmpty" && (f.valor === undefined || f.valor === null || f.valor === "")) err(df, "Falta el valor");
      if (f.op === "between" && !Array.isArray(f.valor)) err(df, "«between» lleva dos valores: [desde, hasta]");
      for (const v of Array.isArray(f.valor) ? f.valor : [f.valor]) valorDeRegla(v, df);
    }
    for (const [k, v] of Object.entries(r.alta)) {
      if (t && !campoExiste(t, k)) err(`${d} › alta › ${k}`, `${tabla}.${k} no existe`);
      valorDeRegla(v, `${d} › alta › ${k}`);
    }
    if (c.app.roles.some((x) => !r.exentos.includes(x.id))) tablasConRegla.add(tabla);
  }
  if (reglaConSesion && !c.app.login) aviso("app.json › reglasDatos", "Sin login, las variables de sesión están vacías: una regla que las use no deja ver nada (falla cerrada)");

  /** Formularios que graban: tabla, si borran y qué roles los ven. */
  const escrituras: EscrituraApp[] = [];
  const escribir = escrituras.push.bind(escrituras);
  escrituras.push = (...xs: EscrituraApp[]) => escribir(...xs.map((x) => ({ ...x, pagina: paginaActual })));

  // Plan de la app (IA-APP-COMPLETA.md §4): solo avisos, el plan no bloquea publicar.
  for (const x of validarPlan(c.app, c.paginas, esquema)) out.push({ nivel: "aviso", ...x });

  // Ficheros (DISCO-VIRTUAL.md): destinos, carpetas, procesos y tabla temporal. Lo que piden a Velneo, a los permisos.
  out.push(...validarDocumentosApp(c.app, esquema));
  {
    const ud = usosDocumentos(c.app.documentos);
    for (const pr of ud.procesos) if (procesos.has(pr)) usos.procesos.add(pr);
    if (ud.tablaTemporal && tablas.has(ud.tablaTemporal)) {
      usos.tablas.add(ud.tablaTemporal);
      escrituras.push({ tabla: ud.tablaTemporal, eliminar: true, roles: undefined, donde: "app.json › documentos › tablaTemporal", verbos: ["POST", "DELETE"] });
    }
  }

  // Componentes y comandos propios (propios.ts): sus definiciones aquí; su contenido, expandido en cada página.
  for (const pr of validarPropios(c.app, (t) => !!declaracion(t), (id) => !!buscarComando(id))) (pr.nivel === "error" ? err : aviso)(pr.donde, pr.mensaje);
  for (const pr of validarListas(c.app.listas as Record<string, unknown> | undefined, esquema, c.paginas)) (pr.nivel === "error" ? err : aviso)(pr.donde, pr.mensaje);
  // El estilo de la casa de los informes que retoca la app (el del sistema se comprueba al guardarlo).
  const casa = (c.app.tema as { informes?: unknown } | undefined)?.informes;
  if (casa !== undefined) {
    const r = EstiloCasaInformes.safeParse(casa);
    if (!r.success) for (const i of r.error.issues.slice(0, 5)) err(`app.json › tema › informes › ${i.path.join(" › ")}`, i.message);
  }
  for (const pr of validarTextosDocumentacion(c)) (pr.nivel === "error" ? err : aviso)(pr.donde, pr.mensaje);
  for (const pr of validarCorreos(c.app.correos, esquema, c.app.roles.map((r) => r.id), c.app.informes as Record<string, unknown> | undefined)) (pr.nivel === "error" ? err : aviso)(pr.donde, pr.mensaje);
  for (const pr of validarInformes(c.app.informes as Record<string, unknown> | undefined, esquema, c.app.roles.map((r) => r.id), Object.keys(c.app.contextos ?? {}))) (pr.nivel === "error" ? err : aviso)(pr.donde, pr.mensaje);
  for (const pr of [...validarContextos(c.app, esquema, c.paginas), ...validarLogica(c.app, esquema), ...problemasDeCoherencia(c, esquema)]) (pr.nivel === "error" ? err : aviso)(pr.donde, pr.mensaje);
  for (const pSinExpandir of c.paginas) {
    paginaActual = esFormulario(pSinExpandir) ? null : pSinExpandir.id;
    const base = `${esFormulario(pSinExpandir) ? "formularios" : "paginas"}/${pSinExpandir.id}.json`;
    const ep = expandirPropios(pSinExpandir, c.app);
    for (const pr of ep.problemas) (pr.nivel === "error" ? err : aviso)(`${base} › ${pr.nodo}`, pr.mensaje);
    const pOriginal = ep.pagina;
    comprobarRoles(pOriginal.roles, `${base} › roles`);
    // Usos de formularios reutilizables: se validan sus reglas (entradas, clave, tabla, nombres repetidos) y la
    // página se valida EXPANDIDA (así las conexiones a señales propias y las fuentes de los formularios cuentan).
    // Lo que está dentro de un formulario se valida en el propio formulario, no en cada uso.
    const expandida = expandirPagina(pOriginal, formularios);
    for (const pr of expandida.problemas) (pr.nivel === "error" ? err : aviso)(`${base} › ${pr.nodo}`, pr.mensaje);
    const incluidos = new Set<string>();
    const marcarIncluidos = (n: Nodo, dentro: boolean) => {
      if (dentro) incluidos.add(n.id);
      for (const h of n.hijos ?? []) marcarIncluidos(h, dentro || (CONTENEDORES_FORMULARIO.has(n.tipo) && !!n.props?.formulario));
    };
    marcarIncluidos(expandida.pagina.raiz, false);
    const p = { ...pOriginal, fuentes: expandida.pagina.fuentes, variables: expandida.pagina.variables, manejadores: expandida.pagina.manejadores, conexiones: expandida.pagina.conexiones } as Pagina;
    const senalesFormulario = new Map<string, DeclaracionSenal[]>();
    const recogerUsos = (n: Nodo) => {
      const fid = n.props?.formulario;
      if (CONTENEDORES_FORMULARIO.has(n.tipo) && typeof fid === "string" && formularios.get(fid)?.senales?.length)
        senalesFormulario.set(n.id, formularios.get(fid)!.senales!.map((s) => ({ id: s.id, nombre: s.nombre, descripcion: s.descripcion ?? "", registro: "ninguno" }) as DeclaracionSenal));
      for (const h of n.hijos ?? []) recogerUsos(h);
    };
    recogerUsos(p.raiz);
    if (esFormulario(p)) {
      if (p.tabla && esquema && !esquema.tablas.some((t) => t.id === p.tabla)) err(`${base} › tabla`, `La tabla ${p.tabla} no está en el esquema`);
      const ids = new Set<string>();
      for (const s of p.senales ?? []) {
        if (ids.has(s.id)) err(`${base} › senales`, `Señal repetida: ${s.id}`);
        if (["alPulsar", "alCambiar", "alCargar"].includes(s.id)) aviso(`${base} › senales`, `«${s.id}» se confunde con las señales de serie: mejor un nombre propio (p. ej. alGuardarCliente)`);
        ids.add(s.id);
      }
    }
    // «Emitir señal»: solo en formularios y con una señal declarada.
    {
      const propias = new Set((p.senales ?? []).map((s) => s.id));
      const revisar = (lista: unknown, donde: string) => {
        for (const i of (Array.isArray(lista) ? lista : []) as Record<string, unknown>[]) {
          if (i.cmd === "emitirSenal") {
            if (!esFormulario(p)) err(donde, "«Emitir señal» solo se usa en un formulario reutilizable");
            else if (!propias.has(String(i.senal ?? ""))) err(donde, `El formulario no declara la señal "${String(i.senal ?? "")}"`);
          }
          for (const v of Object.values(i)) if (Array.isArray(v)) revisar(v, donde);
        }
      };
      for (const [k, m] of Object.entries(pOriginal.manejadores ?? {})) revisar(m.instrucciones, `${base} › manejadores › ${k}`);
    }
    // Ids de los filtros de los paneles de la página (para `filtros.x` en las fórmulas).
    const filtrosPanel = new Set<string>();
    const barrasConRejilla = new Set<string>();
    const recogerFiltros = (n: Nodo) => {
      if (n.tipo === "barraAcciones" && n.props?.rejilla) for (const h of n.hijos ?? []) barrasConRejilla.add(h.id);
      if (n.tipo === "filtros") for (const f of ((n.props?.filtros as { id?: string }[] | undefined) ?? [])) if (typeof f.id === "string") filtrosPanel.add(f.id);
      for (const h of n.hijos ?? []) recogerFiltros(h);
    };
    recogerFiltros(p.raiz);
    const tablaDeFuente = new Map<string, TablaEsquema | undefined>();

    // Fuentes
    for (const [nombre, f] of Object.entries(p.fuentes)) {
      const donde = `${base} › fuentes › ${nombre}`;
      tablaDeFuente.set(nombre, validarFuente(f, donde));
    }

    function validarFuente(f: Fuente, donde: string): TablaEsquema | undefined {
      if (f.tipo === "busqueda") {
        usos.busquedas.add(f.busqueda);
        const b = busquedas.get(f.busqueda);
        if (esquema && !b) err(donde, `La búsqueda ${f.busqueda} no existe o no tiene acceso`);
        // Con reglas de datos, el servidor necesita saber de qué tabla son sus registros para filtrarlos.
        if (tablasConRegla.size && !f.tabla) err(`${donde} › tabla`, "Esta app tiene reglas de datos: indica la tabla de los registros de la búsqueda para aplicárselas (sin ella, el servidor no la ejecuta)");
        for (const v of Object.keys(f.variables)) {
          if (b && !b.variables.some((x) => x.id === v)) err(`${donde} › variables › ${v}`, `La búsqueda ${f.busqueda} no tiene la variable ${v}`);
        }
        // Formulario de búsqueda (FILTROS-REJILLA §8).
        for (const [v, pr] of Object.entries(f.preguntar ?? {})) {
          const dv = `${donde} › preguntar › ${v}`;
          if (b && !b.variables.some((x) => x.id === v)) err(dv, `La búsqueda ${f.busqueda} no tiene la variable ${v}`);
          if (v in f.variables) err(dv, `${v} es fija (tiene valor en «variables») y a la vez se pregunta al usuario: elige una de las dos`);
          if (pr.control === "opciones" && !pr.opciones?.length) err(dv, `${v} es de opciones pero no tiene ninguna`);
          if (pr.inicial) validarValor(pr.inicial, `${dv} › inicial`, null, new Set());
        }
        const preguntadas = new Set(camposDe(formularioBusqueda(f, b)).map((x) => x.variable));
        for (const [i, r] of (f.rangos ?? []).entries()) {
          for (const v of [r.desde, r.hasta]) if (!preguntadas.has(v)) err(`${donde} › rangos[${i}]`, `${v} no se pregunta al usuario: no puede formar parte de un rango`);
        }
        for (const v of preguntadas) {
          if (PARECE_SEGURIDAD.test(v)) aviso(`${donde} › preguntar › ${v}`, `${v} parece de seguridad (empresa, ejercicio, usuario…) y la elige el usuario: si debe ser fija, dale valor en «variables» (p. ej. $EMPRESA)`);
        }
        if (f.tabla) {
          usos.tablas.add(f.tabla);
          const t = tablas.get(f.tabla);
          if (esquema && !t) err(`${donde} › tabla`, `La tabla ${f.tabla} no existe en Velneo o no es accesible`);
          return t;
        }
        return undefined;
      }
      usos.tablas.add(f.tabla);
      const t = tablas.get(f.tabla);
      if (esquema && !t) {
        err(donde, `La tabla ${f.tabla} no existe en Velneo o no es accesible`);
        return undefined;
      }
      if (!t) return undefined;
      if (Array.isArray(f.campos)) for (const cmp of f.campos) if (!campoExiste(t, cmp)) err(`${donde} › campos`, `${f.tabla}.${cmp} no existe`);
      if (f.tipo === "lista") {
        for (const o of f.orden) {
          const cmp = o.replace(/^-/, "");
          if (!campoExiste(t, cmp)) err(`${donde} › orden`, `${f.tabla}.${cmp} no existe`);
        }
        for (const fl of f.filtros) if (!campoExiste(t, fl.campo)) err(`${donde} › filtros`, `${f.tabla}.${fl.campo} no existe`);
      }
      if (f.tipo === "registro" && f.campoClave && !campoExiste(t, f.campoClave)) err(`${donde} › campoClave`, `${f.tabla}.${f.campoClave} no existe`);
      return t;
    }

    // Nodos
    const idsNodo = new Set<string>();
    /** Lo que necesitan las conexiones de cada control: sus señales, el registro de su contexto y sus acciones de fila. */
    const infoNodo = new Map<string, { tipo: string; senales: readonly DeclaracionSenal[]; tabla: TablaEsquema | null; subcontroles: Set<string>; permitirEliminar?: boolean; donde: string }>();
    /** Contexto del recorrido: formulario abierto (su tabla) y roles heredados (para los permisos de escritura). */
    interface Contexto {
      formulario: { id: string; tabla: TablaEsquema | null } | null;
      roles: string[] | undefined;
      /** Dentro de una tarjeta diseñada desde cero: se muestra, no se edita. */
      tarjeta?: string;
    }

    /** Padre de cada nodo (para «Abrir pestaña»: la pestaña tiene que ser de esas pestañas). */
    const padreNodo = new Map<string, string>();
    const visitar = (n: Nodo, camino: string, ctx: Contexto) => {
      const donde = `${camino} › ${n.id}`;
      if (idsNodo.has(n.id)) err(donde, `id de nodo repetido en la página: ${n.id}`);
      idsNodo.add(n.id);
      const decl = declaracion(n.tipo);
      if (!decl) {
        err(donde, `Componente desconocido: "${n.tipo}"`);
        return;
      }
      const roles = n.roles ?? ctx.roles;
      if (ctx.tarjeta && (COMPONENTES_CAMPO.has(n.tipo) || ["formulario", "rejilla", "subrejilla", "tarjetas", "pestanas"].includes(n.tipo)))
        err(donde, `Una tarjeta enseña su registro, no lo edita ni anida listas: usa texto, etiqueta y valor, imagen, icono o botón (no «${decl?.nombre ?? n.tipo}»)`);
      const tablaCtx = ctx.formulario?.tabla ?? null;
      validarComunes(n, donde, decl.editable === true, tablaCtx);
      let hijo: Contexto = { ...ctx, roles };
      const info = { tipo: n.tipo, senales: [...(decl.senales ?? []), ...(senalesFormulario.get(n.id) ?? [])], tabla: tablaCtx, subcontroles: new Set<string>(), donde } as NonNullable<ReturnType<typeof infoNodo.get>>;
      infoNodo.set(n.id, info);
      const props = decl.propiedades.safeParse(n.props ?? {});
      if (!props.success) {
        for (const i of props.error.issues) err([donde, "props", ...i.path.map(String)].join(" › "), i.message);
      } else if (n.tipo === "rejilla") {
        const pr = props.data as RejillaProps;
        info.tabla = validarRejilla(pr, donde);
        for (const a of pr.accionesFila) info.subcontroles.add(a.id);
      } else if (n.tipo === "formulario") {
        hijo = { ...hijo, formulario: validarFormulario(props.data as FormularioProps, donde, ctx, roles, n.id) };
        info.tabla = hijo.formulario?.tabla ?? null;
        info.permitirEliminar = (props.data as FormularioProps).permitirEliminar;
      } else if (COMPONENTES_CAMPO.has(n.tipo)) {
        validarCampo({ campo: String((props.data as { campo?: string }).campo ?? "") }, donde, ctx, n.tipo);
        if (n.tipo === "buscadorMaestro") validarControlFicha(n.tipo, { ...(props.data as PropsControlFicha), origen: "maestro" }, donde, ctx);
        else if (n.tipo !== "campo") validarControlFicha(n.tipo, props.data as PropsControlFicha, donde, ctx);
      } else if (n.tipo === "grafico") {
        validarGrafico(props.data as PropsGrafico, donde, ctx);
        // «Al pulsar un punto»: #CATEGORIA, #SERIE y #VALOR.
        info.tabla = TABLA_PUNTO_GRAFICO;
      } else if (n.tipo === "barraAcciones") {
        validarBarra(props.data as Record<string, unknown>, donde, n);
      } else if (n.tipo === "filtros") {
        validarPanelFiltros(props.data as Record<string, unknown>, donde);
      } else if (n.tipo === "boton") {
        const pr = props.data as { seleccion?: string; atajo?: string };
        if (pr.atajo && !atajoValido(pr.atajo)) err(`${donde} › props › atajo`, `«${pr.atajo}» no es un atajo: usa p. ej. Ctrl+S, Alt+N, Supr, F2 o Mayús+Supr`);
        if (pr.seleccion && pr.seleccion !== "no" && !barrasConRejilla.has(n.id)) aviso(`${donde} › props › seleccion`, "Solo cuenta en una barra de acciones enlazada a una rejilla");
      } else if (n.tipo === "tarjetas") {
        const t = validarTarjetas(props.data as Record<string, unknown>, donde, n);
        info.tabla = t;
        if ((props.data as { modo?: string }).modo === "libre") hijo = { ...hijo, formulario: { id: n.id, tabla: t }, tarjeta: n.id };
      } else if (n.tipo === "etiquetaValor") {
        // #CAMPO y #PUNTERO.CAMPO del registro de la ficha (o de la tarjeta) que la contiene.
        const v = (props.data as { valor?: string }).valor;
        // Las variables de la página (y las entradas de un formulario reutilizable) también se pueden enseñar.
        if (v) validarValor(v, `${donde} › props › valor`, ctx.formulario?.tabla ?? null, new Set(), new Set([...entradasPagina, ...Object.keys(p.variables ?? {})]));
      } else if (n.tipo === "kpi") {
        validarKpi(props.data as Record<string, unknown>, donde, ctx);
      } else if (n.tipo === "subrejilla") {
        validarSubrejilla(props.data as PropsSubrejilla, donde, ctx);
      } else if (n.tipo === TIPO_PROPIO) {
        // Solo quedan sin expandir los HTML (los compuestos ya son componentes de serie).
        const def = c.app.componentes?.[String(n.props?.componente ?? "")];
        if (def?.tipo === "html") {
          const valores = (n.props?.valores ?? {}) as Record<string, unknown>;
          for (const [k, pr] of Object.entries(def.propiedades)) {
            const v = valores[k];
            const d = `${donde} › props › valores › ${k}`;
            if (v === undefined || v === "") continue;
            if (pr.tipo === "numero" && typeof v !== "number") err(d, `«${pr.etiqueta}» es un número`);
            if (pr.tipo === "booleano" && typeof v !== "boolean") err(d, `«${pr.etiqueta}» es sí o no`);
            if (pr.tipo === "opciones" && !pr.opciones?.includes(String(v))) err(d, `«${pr.etiqueta}»: ${String(v)} no es una de sus opciones`);
            if (pr.tipo === "fuente" && !p.fuentes[String(v)]) err(d, `La fuente "${String(v)}" no existe en la página`);
            if (pr.tipo === "formula") validarValor(String(v), d, tablaCtx, new Set());
          }
          info.senales = def.senales.map((x) => ({ id: x.id, nombre: x.nombre, descripcion: x.descripcion, registro: "fila" as const }));
          info.tabla = conCamposSenal(null, {
            id: "",
            nombre: "",
            indiceLista: "",
            tieneIndiceId: false,
            indices: [],
            campos: [...new Set(def.senales.flatMap((x) => x.variables))].map((id) => ({ id, nombre: id, tipo: "texto", velneo: { tipo: 0, longitud: 0, decimales: 0 }, calculado: true, punteroCompuesto: null, enlace: null })),
          } as unknown as TablaEsquema);
        }
      } else if (n.tipo === "calendario" || n.tipo === "arbol") {
        info.tabla = validarDeFuente(props.data as Record<string, unknown>, donde, n.tipo);
      } else if (n.tipo === "lineaEstados") {
        validarEstados(props.data as Record<string, unknown>, donde, ctx);
        info.tabla = conCamposSenal(tablaCtx, CAMPOS_SENAL_ESTADOS);
      } else if (n.tipo === "actividad") {
        validarActividad(props.data as Record<string, unknown>, donde, ctx);
        info.tabla = conCamposSenal(tablaCtx, CAMPOS_SENAL_ACTIVIDAD);
      } else if (n.tipo === "firma") {
        const ci = (props.data as { campoImagen?: string }).campoImagen;
        if (!ctx.formulario) aviso(donde, "La firma va dentro de una ficha: así #ID dice de qué registro es");
        if (ci && tablaCtx) {
          const c = tablaCtx.campos.find((x) => x.id === ci);
          if (!c) err(`${donde} › props › campoImagen`, `${tablaCtx.id}.${ci} no existe`);
          else if (!["objeto", "imagen", "binario"].includes(c.tipo)) err(`${donde} › props › campoImagen`, `${ci} no es un campo imagen u objeto`);
        }
        info.tabla = conCamposSenal(tablaCtx, CAMPOS_SENAL_FIRMA);
      } else if (n.tipo === "exploradorDisco") {
        const pr = props.data as { destino?: string; carpeta?: string; subcarpeta?: string };
        validarUsoFicheros(c.app, { ...pr, soloDisco: true, que: "El explorador de disco" }, `${donde} › props`, err);
        if (pr.subcarpeta) validarValor(pr.subcarpeta, `${donde} › props › subcarpeta`, null, new Set());
        // Sus señales traen la entrada pulsada o subida: #RUTA, #NOMBRE, #BYTES…
        info.tabla = TABLA_ENTRADA_DISCO;
      } else if (n.tipo === "documentos") {
        validarDocumentos(props.data as PropsDocumentos, donde, ctx, roles);
      }
      if (n.hijos?.length && !decl.hijos) err(donde, `"${n.tipo}" no admite hijos`);
      // Componentes compuestos (pestañas → pestaña): quién va dentro de quién.
      for (const h of n.hijos ?? []) {
        const m = decl.hijos ? motivoNoContiene(n.tipo, h.tipo) : null;
        if (m) err(`${donde} › ${h.id}`, m);
      }
      if (decl.hijosPermitidos && decl.hijos && !(n.hijos ?? []).length) aviso(donde, `«${decl.nombre}» está vacío: añádele ${decl.hijosPermitidos.map((t) => declaracion(t)?.nombre.toLowerCase() ?? t).join(" o ")}`);
      for (const h of n.hijos ?? []) {
        padreNodo.set(h.id, n.id);
        visitar(h, donde, hijo);
      }
    };

    interface FormularioProps {
      fuente: string;
      valoresAlta: Record<string, unknown>;
      valoresModificacion: Record<string, unknown>;
      permitirEliminar: boolean;
    }
    function validarFormulario(pr: FormularioProps, donde: string, ctx: Contexto, roles: string[] | undefined, id: string): Contexto["formulario"] {
      if (ctx.formulario) err(donde, `Un formulario no puede ir dentro de otro ("${ctx.formulario.id}")`);
      const f = p.fuentes[pr.fuente];
      if (!f) {
        err(`${donde} › props › fuente`, `La fuente "${pr.fuente}" no existe en la página`);
        return { id, tabla: null };
      }
      if (f.tipo !== "registro") {
        err(`${donde} › props › fuente`, `Un formulario necesita una fuente de tipo "registro", no "${f.tipo}"`);
        return { id, tabla: null };
      }
      const t = tablaDeFuente.get(pr.fuente) ?? null;
      escrituras.push({ tabla: f.tabla, eliminar: pr.permitirEliminar, roles, donde });
      for (const prop of ["valoresAlta", "valoresModificacion"] as const) {
        for (const [campo, v] of Object.entries(pr[prop])) {
          const d = `${donde} › ${prop} › ${campo}`;
          if (t) {
            const c = t.campos.find((x) => x.id === campo);
            if (!c) err(d, `${t.id}.${campo} no existe`);
            else if (c.calculado) err(d, `${t.id}.${campo} es calculado: no se puede grabar`);
            else if (c.rellenaVelneo) aviso(d, `${t.id}.${campo} lo escribe Velneo (${c.rellenaVelneo}): lo que se grabe aquí se pisará o descuadrará`);
          }
          validarValor(v, d, t, new Set());
        }
      }
      return { id, tabla: t };
    }

    function validarCampo(pr: { campo: string }, donde: string, ctx: Contexto, tipo = "campo") {
      if (!ctx.formulario) {
        err(donde, `${tipo === "campo" ? "Un campo" : (declaracion(tipo)?.nombre ?? tipo)} tiene que ir dentro de un formulario`);
        return;
      }
      const t = ctx.formulario.tabla;
      if (!t) return;
      const c = t.campos.find((x) => x.id === pr.campo);
      if (!pr.campo) err(`${donde} › props › campo`, "Elige el campo de la ficha");
      else if (!c) err(`${donde} › props › campo`, `${t.id}.${pr.campo} no existe`);
      else if (tipo === "interruptor" && c.tipo !== "booleano") err(`${donde} › props › campo`, `${t.id}.${pr.campo} es de tipo ${c.tipo}: un interruptor necesita un campo booleano`);
      else if ((tipo === "combo" || tipo === "opciones") && (c.tipo === "objeto" || c.tipo === "imagen")) err(`${donde} › props › campo`, `${t.id}.${pr.campo} es de tipo ${c.tipo}: no se elige de una lista`);
      else if (c.calculado) aviso(`${donde} › props › campo`, `${t.id}.${pr.campo} es calculado: se muestra pero no se graba`);
      else if (c.rellenaVelneo) aviso(`${donde} › props › campo`, `${t.id}.${pr.campo} lo escribe Velneo (${c.rellenaVelneo}): se muestra pero no se edita`);
      else if (tipo === "campo" && c.enlace?.tipo === "maestro") aviso(`${donde} › props › campo`, `${t.id}.${pr.campo} es un puntero a ${c.enlace.tabla}: mejor un buscador de maestro (se elige por código o nombre, no escribiendo el número)`);
      else if (TIPOS_SOLO_LECTURA.has(c.tipo)) aviso(`${donde} › props › campo`, `${t.id}.${pr.campo} es de tipo ${c.tipo}: de momento se muestra sin editar`);
    }

    interface PropsControlFicha {
      origen?: string;
      estatica?: string;
      opciones?: { valor: string; texto: string }[];
      busqueda?: string;
      variables?: Record<string, unknown>;
      tabla?: string;
      campoValor?: string;
      campoTexto?: string;
      campoDetalle?: string;
      filtros?: Record<string, unknown>;
    }
    /** Combo y opciones: que su origen de opciones exista y encaje (COMPONENTES-LOTE-V1.md §2 ter). */
    function validarControlFicha(tipo: string, pr: PropsControlFicha, donde: string, ctx: Contexto) {
      if (tipo === "interruptor") return;
      const d = `${donde} › props`;
      const tablaFicha = ctx.formulario?.tabla ?? null;
      switch (pr.origen ?? "estatica") {
        case "estatica":
          if (!pr.estatica) err(`${d} › estatica`, "Elige la tabla estática");
          else if (esquema && !esquema.tablasEstaticas.some((t) => t.id === pr.estatica)) err(`${d} › estatica`, `La tabla estática ${pr.estatica} no existe o no tiene acceso web`);
          break;
        case "lista": {
          const l = pr.opciones ?? [];
          if (!l.length) err(`${d} › opciones`, "Añade al menos una opción");
          const vistos = new Set<string>();
          for (const o of l) {
            if (vistos.has(o.valor)) err(`${d} › opciones`, `Valor repetido: ${o.valor}`);
            vistos.add(o.valor);
          }
          break;
        }
        case "maestro":
        case "busqueda": {
          if (pr.origen === "busqueda") {
            if (!pr.busqueda) err(`${d} › busqueda`, "Elige la búsqueda");
            else if (esquema) {
              const b = esquema.busquedas.find((x) => x.id === pr.busqueda);
              if (!b) err(`${d} › busqueda`, `La búsqueda ${pr.busqueda} no existe o no tiene acceso web`);
              else for (const k of Object.keys(pr.variables ?? {})) if (!b.variables.some((v) => v.id === k)) err(`${d} › variables › ${k}`, `${pr.busqueda} no tiene la variable ${k}`);
            }
            for (const [k, v] of Object.entries(pr.variables ?? {})) validarValor(v, `${d} › variables › ${k}`, tablaFicha, new Set());
          }
          if (!pr.tabla) {
            err(`${d} › tabla`, pr.origen === "busqueda" ? "Indica la tabla de los registros que devuelve la búsqueda" : "Elige la tabla maestra");
            break;
          }
          const t = esquema?.tablas.find((x) => x.id === pr.tabla);
          if (esquema && !t) {
            err(`${d} › tabla`, `La tabla ${pr.tabla} no existe o no tiene acceso web`);
            break;
          }
          if (!t) break;
          if (tipo === "buscadorMaestro") {
            const ex = pr as PropsControlFicha & { campoCodigo?: string; columnas?: string[] };
            if (ex.campoCodigo && !t.campos.some((c) => c.id === ex.campoCodigo)) err(`${d} › campoCodigo`, `${t.id}.${ex.campoCodigo} no existe`);
            for (const c of ex.columnas ?? []) if (!t.campos.some((x) => x.id === c)) err(`${d} › columnas`, `${t.id}.${c} no existe`);
          }
          const valor = pr.campoValor || (t.campos.some((c) => c.id === "ID") ? "ID" : "");
          const texto = pr.campoTexto || (t.campos.some((c) => c.id === "NAME") ? "NAME" : "");
          if (!valor) err(`${d} › campoValor`, `${t.id} no tiene ID: elige el campo que se graba`);
          else if (!t.campos.some((c) => c.id === valor)) err(`${d} › campoValor`, `${t.id}.${valor} no existe`);
          if (!texto) err(`${d} › campoTexto`, `${t.id} no tiene NAME: elige el campo que se ve`);
          else if (!t.campos.some((c) => c.id === texto)) err(`${d} › campoTexto`, `${t.id}.${texto} no existe`);
          if (pr.campoDetalle && !t.campos.some((c) => c.id === pr.campoDetalle)) err(`${d} › campoDetalle`, `${t.id}.${pr.campoDetalle} no existe`);
          for (const [k, v] of Object.entries(pr.filtros ?? {})) {
            if (!t.campos.some((c) => c.id === k)) err(`${d} › filtros › ${k}`, `${t.id}.${k} no existe`);
            validarValor(v, `${d} › filtros › ${k}`, tablaFicha, new Set());
          }
          break;
        }
      }
    }

    interface PropsGrafico {
      tipoGrafico: string;
      origen: string;
      fuente?: string;
      dimension?: string;
      series: { campo?: string; agregacion?: string }[];
      seriePor?: string;
      campoX?: string;
      campoY?: string;
      campoTamano?: string;
      campoInicio?: string;
      campoFin?: string;
      proceso?: string;
      variables?: Record<string, unknown>;
      datos?: string;
      formula?: string;
      objetivo?: string;
      opcionesExtra?: string;
    }
    /** Gráfico: el origen de los datos existe y, si es JSON escrito, tiene la forma de su tipo. */
    function validarGrafico(pr: PropsGrafico, donde: string, ctx: Contexto) {
      const d = `${donde} › props`;
      const tipo = tipoGrafico(pr.tipoGrafico)!;
      const tablaFicha = ctx.formulario?.tabla ?? null;
      if (pr.objetivo) validarValor(pr.objetivo, `${d} › objetivo`, tablaFicha, new Set());
      if (pr.opcionesExtra) {
        try {
          const o = JSON.parse(pr.opcionesExtra);
          if (!o || typeof o !== "object" || Array.isArray(o)) err(`${d} › opcionesExtra`, "Las opciones de ECharts tienen que ser un objeto JSON");
        } catch {
          err(`${d} › opcionesExtra`, "Las opciones de ECharts no son un JSON válido");
        }
      }
      switch (pr.origen) {
        case "json": {
          if (!pr.datos) return err(`${d} › datos`, "Escribe el JSON de los datos");
          const r = validarDatosGrafico(tipo.id, pr.datos);
          if (!r.ok) err(`${d} › datos`, `${r.mensaje}. Se espera algo como: ${JSON.stringify(r.ejemplo)}`);
          return;
        }
        case "formula":
          if (!pr.formula) return err(`${d} › formula`, "Escribe la fórmula que da el JSON");
          return validarValor(pr.formula, `${d} › formula`, tablaFicha, new Set());
        case "proceso":
          if (!pr.proceso) return err(`${d} › proceso`, "Elige el proceso que entrega el JSON");
          if (esquema) {
            const pc = esquema.procesos.find((x) => x.id === pr.proceso);
            if (!pc) return err(`${d} › proceso`, `El proceso ${pr.proceso} no existe o no tiene acceso web`);
            for (const k of Object.keys(pr.variables ?? {})) if (!pc.variables.some((v) => v.id === k)) err(`${d} › variables › ${k}`, `${pr.proceso} no tiene la variable ${k}`);
          }
          for (const [k, v] of Object.entries(pr.variables ?? {})) validarValor(v, `${d} › variables › ${k}`, tablaFicha, new Set());
          return;
        default: {
          if (tipo.familia === "libre") return err(`${d} › origen`, "«ECharts libre» necesita un proceso (o JSON) que entregue la opción completa");
          if (tipo.familia === "velas") return err(`${d} › origen`, "Las velas necesitan un proceso o un JSON con apertura, cierre, mínimo y máximo");
          const f = pr.fuente ? p.fuentes[pr.fuente] : undefined;
          if (!pr.fuente || !f) return err(`${d} › fuente`, pr.fuente ? `La fuente ${pr.fuente} no existe en la página` : "Elige la fuente de los datos");
          if (f.tipo === "registro") return err(`${d} › fuente`, "Un gráfico necesita una lista o una búsqueda (varios registros)");
          const t = esquema?.tablas.find((x) => x.id === (f as { tabla?: string }).tabla);
          if (!t) return;
          const hay = (c: string | undefined, k: string) => c && !t.campos.some((x) => x.id === c) && err(`${d} › ${k}`, `${t.id}.${c} no existe`);
          for (const k of ["dimension", "seriePor", "campoX", "campoY", "campoTamano", "campoInicio", "campoFin"] as const) hay(pr[k], k);
          pr.series.forEach((s, i) => hay(s.campo, `series › ${i}`));
          const necesitaDimension = !["puntos", "indicador"].includes(tipo.familia);
          if (necesitaDimension && !pr.dimension) err(`${d} › dimension`, `Elige el campo de la categoría de «${tipo.nombre}»`);
          if (tipo.familia === "puntos" && (!pr.campoX || !pr.campoY)) err(`${d} › campoX`, "La dispersión necesita los campos X e Y");
          if (tipo.id === "gantt" && (!pr.campoInicio || !pr.campoFin)) err(`${d} › campoInicio`, "El Gantt necesita los campos de inicio y fin");
          if ((tipo.familia === "matriz" || tipo.familia === "flujo") && !pr.seriePor) err(`${d} › seriePor`, tipo.familia === "flujo" ? "El Sankey necesita el campo de destino («Separar en series por»)" : "El mapa de calor necesita el campo del eje Y («Separar en series por»)");
        }
      }
    }

    /** Indicador: su valor (y la comparación) salen de algo que existe. */
    /** Barra de acciones: la rejilla enlazada existe y elige filas; atajos sin repetir. */
    function validarBarra(pr: Record<string, unknown>, donde: string, n: Nodo) {
      const d = `${donde} › props`;
      const rj = typeof pr.rejilla === "string" ? pr.rejilla : "";
      if (rj) {
        const r = buscarNodo(p.raiz, rj)?.nodo;
        if (!r || r.tipo !== "rejilla") err(`${d} › rejilla`, `"${rj}" no es una rejilla de esta página`);
        else if (!["una", "varias"].includes(String((r.props as { seleccion?: string } | undefined)?.seleccion ?? "ninguna"))) aviso(`${d} › rejilla`, `La rejilla ${rj} no deja elegir filas: ponle «Selección» una o varias`);
        else if (!(r.props as { variableSeleccion?: string } | undefined)?.variableSeleccion) aviso(`${d} › rejilla`, `Para que los botones sepan qué filas hay elegidas, dale a la rejilla ${rj} una variable de selección`);
      }
      const atajos = new Map<string, string>();
      for (const h of n.hijos ?? []) {
        const a = h.tipo === "boton" ? (h.props as { atajo?: string } | undefined)?.atajo : undefined;
        if (!a || !atajoValido(a)) continue;
        const k = normalizarAtajo(a);
        if (atajos.has(k)) err(`${donde} › ${h.id}`, `El atajo ${a} ya lo usa ${atajos.get(k)}`);
        else atajos.set(k, h.id);
      }
    }

    /** Panel de filtros: ids únicos, fuentes y campos que existen, control compatible, defecto y origen de las opciones. */
    function validarPanelFiltros(pr: Record<string, unknown>, donde: string) {
      const d = `${donde} › props › filtros`;
      const lista = (pr.filtros as FiltroPanel[] | undefined) ?? [];
      if (!lista.length) aviso(d, "El panel no tiene filtros");
      const ids = new Set<string>();
      lista.forEach((f, i) => {
        const df = `${d} › ${f.id || i}`;
        if (ids.has(f.id)) err(df, `Hay dos filtros "${f.id}"`);
        ids.add(f.id);
        const entradas = Object.entries(f.aplicaA ?? {});
        if (!entradas.length) err(df, `${f.titulo}: elige al menos una fuente a la que afecte`);
        const tipos = new Set<string>();
        for (const [fu, campo] of entradas) {
          const fuente = p.fuentes[fu];
          if (!fuente) {
            err(df, `${f.titulo}: la fuente "${fu}" no existe en la página`);
            continue;
          }
          if (fuente.tipo === "registro") err(df, `${f.titulo}: «${fu}» es un registro; un filtro afecta a listas`);
          if (fuente.tipo === "busqueda") err(df, `${f.titulo}: una búsqueda de Velneo no admite filtros; pasa filtros.${f.id}.desde (o .valor) a sus variables`);
          const t = esquema?.tablas.find((x) => x.id === (fuente as { tabla?: string }).tabla);
          const def = t?.campos.find((c) => c.id === campo);
          if (t && !def) err(df, `${f.titulo}: ${t.id}.${campo} no existe`);
          if (def) tipos.add(controlPorTipo(def.tipo) ?? "no");
        }
        if (tipos.has("no")) err(df, `${f.titulo}: hay un campo que no se puede filtrar (objeto o imagen)`);
        const control = f.control && f.control !== "auto" ? f.control : f.origen ? "opciones" : [...tipos][0];
        if (tipos.size > 1 && !f.origen && (!f.control || f.control === "auto")) err(df, `${f.titulo}: los campos son de tipos distintos (${[...tipos].join(", ")}); elige el control`);
        if (f.control && !["auto", "opciones"].includes(f.control) && tipos.size && ![...tipos].every((x) => x === f.control)) err(df, `${f.titulo}: el control «${f.control}» no sirve para un campo de tipo ${[...tipos].join(", ")}`);
        if (control === "fechas" && f.defecto && !(ATAJOS_PANEL as readonly string[]).includes(f.defecto)) err(df, `${f.titulo}: el defecto de unas fechas es un atajo (${ATAJOS_PANEL.join(", ")})`);
        if (control === "sino" && f.defecto && !["si", "no"].includes(f.defecto)) err(df, `${f.titulo}: el defecto de un sí/no es «si» o «no»`);
        if (control !== "fechas" && f.comparacion && f.comparacion !== "ninguna") aviso(df, `${f.titulo}: la comparación solo cuenta en un filtro de fechas`);
        if (control === "opciones") {
          const o = f.origen ?? "lista";
          if (o === "lista" && !f.opciones?.length) err(df, `${f.titulo}: escribe las opciones`);
          if (o === "estatica" && !esquema?.tablasEstaticas.some((x) => x.id === f.estatica)) err(df, `${f.titulo}: elige una tabla estática del esquema`);
          if (o === "maestro" && !esquema?.tablas.some((x) => x.id === f.tabla)) err(df, `${f.titulo}: elige la tabla del maestro`);
          if (o === "busqueda" && !esquema?.busquedas.some((x) => x.id === f.busqueda)) err(df, `${f.titulo}: elige la búsqueda`);
          for (const [k, v] of Object.entries({ ...(f.filtros ?? {}), ...(f.variables ?? {}) })) validarValor(v, `${df} › ${k}`, null, new Set());
        }
      });
    }

    /** Tarjetas: fuente de lista o búsqueda; huecos con #CAMPO de su tabla; agrupar e imagen, campos suyos. */
    /** Calendario y árbol: una lista, sus campos y fórmulas de fila. Devuelve la tabla (con los campos de la señal). */
    function validarDeFuente(pr: Record<string, unknown>, donde: string, tipo: "calendario" | "arbol"): TablaEsquema | null {
      const d = `${donde} › props`;
      const s = (k: string) => (typeof pr[k] === "string" ? (pr[k] as string) : "");
      const f = p.fuentes[s("fuente")];
      if (!f) {
        err(`${d} › fuente`, s("fuente") ? `La fuente "${s("fuente")}" no existe en la página` : "Elige la fuente");
        return null;
      }
      if (f.tipo !== "lista") {
        err(`${d} › fuente`, "Necesita una lista (se filtra por fechas o se lee entera)");
        return null;
      }
      const t = esquema?.tablas.find((x) => x.id === f.tabla) ?? null;
      const campo = (k: string, tipos?: string[]) => {
        const c = s(k);
        if (!c || !t) return;
        const def = t.campos.find((x) => x.id === c);
        if (!def) err(`${d} › ${k}`, `${t.id}.${c} no existe`);
        else if (tipos && !tipos.includes(def.tipo)) err(`${d} › ${k}`, `${c} es de tipo ${def.tipo}: hace falta ${tipos.join(" o ")}`);
      };
      for (const k of ["titulo", "detalle", "color"]) if (s(k)) validarValor(s(k), `${d} › ${k}`, t, new Set());
      if (s("enlacePagina") && !c.paginas.some((x) => x.id === s("enlacePagina"))) err(`${d} › enlacePagina`, `La página "${s("enlacePagina")}" no existe`);
      if (tipo === "calendario") {
        if (!s("campoInicio")) err(`${d} › campoInicio`, "Elige el campo de la fecha");
        campo("campoInicio", ["fecha", "fechaHora"]);
        campo("campoFin", ["fecha", "fechaHora"]);
        if (t && s("campoInicio") && !t.indices.some((i) => i.partes?.[0] === s("campoInicio")))
          aviso(`${d} › campoInicio`, `${s("campoInicio")} no encabeza ningún índice de ${t.id} (o el inspector no lo dice): con muchos registros, filtrar por fechas será lento. Crea un índice por ese campo en vDevelop`);
        const hi = typeof pr.horaInicio === "number" ? pr.horaInicio : 7;
        const hf = typeof pr.horaFin === "number" ? pr.horaFin : 20;
        if (hf <= hi) err(`${d} › horaFin`, "La última hora tiene que ser después de la primera");
        return conCamposSenal(t, CAMPOS_SENAL_CALENDARIO);
      }
      campo("campoPadre");
      if (t && !s("campoPadre") && !campoPadreDe(t)) err(`${d} › campoPadre`, `${t.id} no tiene un puntero a sí misma: elige el campo del padre`);
      return t;
    }

    function validarEstados(pr: Record<string, unknown>, donde: string, ctx: Contexto) {
      const d = `${donde} › props`;
      const campo = typeof pr.campo === "string" ? pr.campo : "";
      const valor = typeof pr.valor === "string" ? pr.valor : "";
      const t = ctx.formulario?.tabla ?? null;
      if (!campo && !valor) err(`${d} › campo`, "Elige el campo del estado (o escribe la fórmula)");
      if (campo && !ctx.formulario) err(`${d} › campo`, "Con un campo, la línea de estados va dentro de una ficha");
      let estatica: { id: string; nombre: string }[] | undefined;
      if (campo && t) {
        const def = t.campos.find((x) => x.id === campo);
        if (!def) err(`${d} › campo`, `${t.id}.${campo} no existe`);
        else if (def.enlace?.tipo === "estatica") estatica = esquema?.tablasEstaticas.find((x) => x.id === def.enlace!.tabla)?.items;
      }
      if (valor) validarValor(valor, `${d} › valor`, t, new Set());
      const estados = leerEstados(typeof pr.estados === "string" ? pr.estados : "", estatica);
      if (estados.length < 2) err(`${d} › estados`, "Hacen falta al menos dos estados (valor:texto separados por comas), o un campo con tabla estática");
      if (new Set(estados.map((e) => e.valor)).size !== estados.length) err(`${d} › estados`, "Hay estados repetidos");
    }

    function validarActividad(pr: Record<string, unknown>, donde: string, ctx: Contexto) {
      const d = `${donde} › props`;
      const s = (k: string) => (typeof pr[k] === "string" ? (pr[k] as string) : "");
      if (!ctx.formulario) err(donde, "La actividad va dentro de una ficha (es el historial de ese registro)");
      if (pr.cambios === false && !s("notas")) err(d, "Sin cambios ni notas no hay nada que enseñar");
      if (!s("notas")) return;
      const f = p.fuentes[s("notas")];
      if (!f || f.tipo !== "lista") {
        err(`${d} › notas`, `La fuente "${s("notas")}" tiene que ser una lista de la página`);
        return;
      }
      const t = esquema?.tablas.find((x) => x.id === f.tabla) ?? null;
      if (!s("campoTexto")) err(`${d} › campoTexto`, "Elige el campo del texto de la nota");
      for (const k of ["campoTexto", "campoFecha", "campoAutor"]) if (s(k) && t && !t.campos.some((x) => x.id === s(k))) err(`${d} › ${k}`, `${t.id}.${s(k)} no existe`);
      if (!f.filtros.length) aviso(`${d} › notas`, "La fuente de notas no tiene filtros: enseñaría las notas de todas las fichas. Fíltrala por la clave de esta ficha");
    }

    function validarTarjetas(pr: Record<string, unknown>, donde: string, n: Nodo): TablaEsquema | null {
      const d = `${donde} › props`;
      const s = (k: string) => (typeof pr[k] === "string" ? (pr[k] as string) : "");
      const fu = s("fuente");
      const f = p.fuentes[fu];
      if (!f) {
        err(`${d} › fuente`, fu ? `La fuente "${fu}" no existe en la página` : "Elige la fuente de las tarjetas");
        return null;
      }
      if (f.tipo === "registro") err(`${d} › fuente`, "Las tarjetas necesitan una lista o una búsqueda (varios registros)");
      const t = esquema?.tablas.find((x) => x.id === (f as { tabla?: string }).tabla) ?? null;
      const campoDe = (k: string) => {
        const c = s(k);
        if (c && t && !t.campos.some((x) => x.id === c)) err(`${d} › ${k}`, `${t.id}.${c} no existe`);
      };
      campoDe("agruparPor");
      if (s("modo") !== "libre") {
        const pl = PLANTILLAS_TARJETA.find((x) => x.id === (s("plantilla") || "basica"));
        if (pl) {
          for (const r of pl.ranuras) {
            if (r === "imagen") campoDe("imagen");
            else if (r !== "icono" && s(r)) validarValor(s(r), `${d} › ${r}`, t, new Set());
          }
          if (pl.ranuras.includes("titulo") && !s("titulo")) aviso(`${d} › titulo`, "La tarjeta no tiene título");
        }
        if (n.hijos?.length) aviso(donde, "Con una plantilla predefinida, lo que hay dentro no se pinta: pasa el diseño a «Desde cero» o quítalo");
      } else if (!n.hijos?.length) aviso(donde, "Tarjeta desde cero vacía: añádele texto, etiqueta y valor, imagen… con #CAMPO de su registro");
      const destino = c.paginas.find((x) => x.id === s("enlacePagina"));
      if (s("enlacePagina") && !destino) err(`${d} › enlacePagina`, `La página "${s("enlacePagina")}" no existe`);
      const dados = (pr.enlaceParametros as Record<string, unknown>) ?? {};
      if (destino)
        for (const seg of segmentosRuta(destino.ruta)) if (seg.parametro && !seg.opcional && !(seg.parametro in dados)) err(`${d} › enlaceParametros`, `La página "${destino.id}" (${destino.ruta}) necesita el parámetro "${seg.parametro}"`);
      for (const [a, x] of Object.entries(dados)) validarValor(x, `${d} › enlaceParametros › ${a}`, t, new Set());
      return t;
    }

    function validarKpi(pr: Record<string, unknown>, donde: string, ctx: Contexto) {
      const d = `${donde} › props`;
      const tablaFicha = ctx.formulario?.tabla ?? null;
      const s = (k: string) => (typeof pr[k] === "string" ? (pr[k] as string) : "");
      const tablaDe = (fuente: string) => {
        const f = p.fuentes[fuente];
        return f ? (esquema?.tablas.find((t) => t.id === (f as { tabla?: string }).tabla) ?? null) : null;
      };
      for (const pre of ["", "comp"]) {
        const k = (n: string) => (pre ? `${pre}${n[0]!.toUpperCase()}${n.slice(1)}` : n);
        const origen = s(k("origen")) || (pre ? "ninguna" : "formula");
        const dk = (n: string) => `${d} › ${k(n)}`;
        const etq = pre ? "La comparación" : "El valor";
        switch (origen) {
          case "ninguna":
            break;
          case "periodoAnterior":
            if (!filtrosPanel.size) err(dk("origen"), "Comparar con el periodo anterior necesita un panel de filtros con un filtro de fechas en la página");
            else if (!["totalFuente", "agregado"].includes(s("origen") || "formula")) aviso(dk("origen"), "Con una fórmula, una tabla o un proceso, el periodo anterior llega en filtros.x.desde y filtros.x.hasta: úsalos ahí");
            break;
          case "formula":
            if (!s(k("formula"))) err(dk("formula"), `${etq}: escribe la fórmula`);
            else validarValor(s(k("formula")), dk("formula"), tablaFicha, new Set());
            break;
          case "totalFuente":
          case "agregado":
          case "campoRegistro": {
            const fu = s(k("fuente"));
            const f = fu ? p.fuentes[fu] : undefined;
            if (!f) {
              err(dk("fuente"), fu ? `La fuente ${fu} no existe en la página` : `${etq}: elige la fuente`);
              break;
            }
            if (origen === "campoRegistro" ? f.tipo !== "registro" : f.tipo === "registro") err(dk("fuente"), origen === "campoRegistro" ? "Un campo de un registro necesita una fuente de registro" : "Un total o un agregado necesita una lista o una búsqueda");
            const campo = s(k("campo"));
            const ag = s(k("agregacion")) || "suma";
            if ((origen === "campoRegistro" || (origen === "agregado" && ag !== "cuenta")) && !campo) err(dk("campo"), `${etq}: indica el campo`);
            const t = tablaDe(fu);
            if (campo && t && !t.campos.some((c) => c.id === campo)) err(dk("campo"), `${t.id}.${campo} no existe`);
            break;
          }
          case "tabla": {
            const tb = s(k("tabla"));
            const t = esquema?.tablas.find((x) => x.id === tb);
            if (!tb) err(dk("tabla"), `${etq}: elige la tabla`);
            else if (esquema && !t) err(dk("tabla"), `La tabla ${tb} no existe o no tiene acceso web`);
            const campo = s(k("campo"));
            const ag = s(k("agregacion")) || "suma";
            if (ag !== "cuenta" && !campo) err(dk("campo"), `${etq}: indica el campo (o calcula «Cuenta»)`);
            if (t && campo && !t.campos.some((c) => c.id === campo)) err(dk("campo"), `${t.id}.${campo} no existe`);
            for (const [kf, v] of Object.entries((pr[k("filtros")] as Record<string, unknown>) ?? {})) {
              if (t && !t.campos.some((c) => c.id === kf)) err(`${dk("filtros")} › ${kf}`, `${t.id}.${kf} no existe`);
              validarValor(v, `${dk("filtros")} › ${kf}`, tablaFicha, new Set());
            }
            break;
          }
          case "proceso": {
            const pc = s(k("proceso"));
            if (!pc) err(dk("proceso"), `${etq}: elige el proceso`);
            else if (esquema && !esquema.procesos.some((x) => x.id === pc)) err(dk("proceso"), `El proceso ${pc} no existe o no tiene acceso web`);
            for (const [kv, v] of Object.entries((pr[k("variables")] as Record<string, unknown>) ?? {})) validarValor(v, `${dk("variables")} › ${kv}`, tablaFicha, new Set());
            break;
          }
        }
      }
      if (s("objetivo")) validarValor(s("objetivo"), `${d} › objetivo`, tablaFicha, new Set());
      if (s("tendenciaFuente") && !s("tendenciaFecha")) err(`${d} › tendenciaFecha`, "La minigráfica necesita el campo de fecha");
    }

    interface PropsSubrejilla {
      tabla?: string;
      campoEnlace?: string;
      valorEnlace?: string;
      columnas: ColumnaLinea[];
      orden?: string[];
      valoresAlta?: Record<string, unknown>;
    }
    /** Líneas (plural de la ficha): dentro de una ficha, con la tabla, el enlace y las columnas que existen. */
    function validarSubrejilla(pr: PropsSubrejilla, donde: string, ctx: Contexto) {
      const d = `${donde} › props`;
      if (!ctx.formulario) return err(donde, "Las líneas van dentro de una ficha (su cabecera)");
      const tablaFicha = ctx.formulario.tabla ?? null;
      validarValor(pr.valorEnlace ?? "#ID", `${d} › valorEnlace`, tablaFicha, new Set());
      if (!pr.tabla) return err(`${d} › tabla`, "Elige la tabla de las líneas");
      if (!pr.columnas.length) err(`${d} › columnas`, "Añade al menos una columna");
      const t = esquema?.tablas.find((x) => x.id === pr.tabla);
      if (!esquema) return;
      if (!t) return err(`${d} › tabla`, `La tabla ${pr.tabla} no existe o no tiene acceso web`);
      // Las líneas se leen, se añaden, se modifican y se quitan: el rol que ve la ficha necesita todo eso.
      usos.tablas.add(t.id);
      escrituras.push({ tabla: t.id, eliminar: true, roles: undefined, donde: `líneas ${donde.split(" › ").at(-1)}`, verbos: ["POST", "PATCH", "DELETE"] });
      const campo = (c: string | undefined) => (c ? t.campos.find((x) => x.id === c) : undefined);
      if (!pr.campoEnlace) err(`${d} › campoEnlace`, "Elige el campo de la línea que apunta a la cabecera");
      else if (!campo(pr.campoEnlace)) err(`${d} › campoEnlace`, `${t.id}.${pr.campoEnlace} no existe`);
      for (const o of pr.orden ?? []) if (!campo(o)) err(`${d} › orden`, `${t.id}.${o} no existe`);
      pr.columnas.forEach((c, i) => {
        const dc = `${d} › columnas › ${i}`;
        const def = campo(c.campo);
        if (!def) return err(dc, `${t.id}.${c.campo} no existe`);
        if (c.editable && (def.calculado || TIPOS_SOLO_LECTURA.has(def.tipo))) err(dc, `${t.id}.${c.campo} no se puede editar (${def.calculado ? "es calculado" : def.tipo})`);
        else if (c.editable && def.rellenaVelneo) aviso(dc, `${t.id}.${c.campo} lo escribe Velneo (${def.rellenaVelneo}): no se edita en la rejilla`);
        if (c.editable && c.campo === pr.campoEnlace) err(dc, "El campo de enlace no se edita: lo pone la cabecera");
        if ((c.total === "suma" || c.total === "media") && def.tipo !== "numero" && def.tipo !== "formula") aviso(dc, `Total «${c.total}» de ${c.campo}, que no es numérico`);
        if (c.total === "formula") {
          if (!c.totalFormula) err(dc, "Escribe la fórmula del total (p. ej. #TOTAL de la cabecera)");
          else validarValor(c.totalFormula, `${dc} › totalFormula`, tablaFicha, new Set());
        }
        if (c.buscarEn) {
          const m = esquema!.tablas.find((x) => x.id === c.buscarEn!.tabla);
          if (!m) err(dc, `La tabla ${c.buscarEn.tabla} no existe o no tiene acceso web`);
          else usos.tablas.add(m.id);
          if (m) for (const k of [c.buscarEn.campoValor, c.buscarEn.campoCodigo, c.buscarEn.campoTexto]) if (k && !m.campos.some((x) => x.id === k)) err(dc, `${m.id}.${k} no existe`);
        }
      });
      for (const [k, v] of Object.entries(pr.valoresAlta ?? {})) {
        if (!campo(k)) err(`${d} › valoresAlta › ${k}`, `${t.id}.${k} no existe`);
        validarValor(v, `${d} › valoresAlta › ${k}`, tablaFicha, new Set());
      }
    }

    interface PropsDocumentos {
      tabla: string;
      campoTabla: string;
      valorTabla?: string;
      campoClave: string;
      valorClave: string;
      campoRuta: string;
      campoNombre?: string;
      campoTamano?: string;
      campoFecha?: string;
      campoTitulo?: string;
      campoOrigen?: string;
      valoresAlta?: Record<string, unknown>;
      destino?: string;
      carpeta?: string;
      plantillaRuta: string;
      permitirSubir: boolean;
      permitirReemplazar: boolean;
      permitirEliminar: boolean;
    }
    /** Documentos de la ficha (DISCO-VIRTUAL.md §7): tabla de documentos, sus campos, el destino y la carpeta. */
    function validarDocumentos(pr: PropsDocumentos, donde: string, ctx: Contexto, roles: string[] | undefined) {
      const d = `${donde} › props`;
      if (!ctx.formulario) return err(donde, "Los documentos van dentro de una ficha (son los de su registro)");
      const tablaFicha = ctx.formulario.tabla ?? null;
      validarUsoFicheros(c.app, { destino: pr.destino, carpeta: pr.carpeta, que: "El componente «Documentos»" }, d, err);
      validarValor(pr.valorClave || "#ID", `${d} › valorClave`, tablaFicha, new Set());
      if (pr.valorTabla) validarValor(pr.valorTabla, `${d} › valorTabla`, tablaFicha, new Set());
      else if (tablaFicha && esquema && !tablaFicha.idRef) aviso(`${d} › valorTabla`, `Sin inspector de esquema se guarda «${valorTablaDocumento(tablaFicha, tablaFicha.id)}» como tabla; vERP guarda proyecto/ID (p. ej. velneo_verp_2_dat/${tablaFicha.id}). Instala FWK_INSPECTOR o escribe el valor`);
      const huecos = [...(pr.plantillaRuta ?? "").matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).filter((h) => !(HUECOS_PLANTILLA as readonly string[]).includes(h));
      if (huecos.length) err(`${d} › plantillaRuta`, `Hueco desconocido: {${huecos[0]}}. Valen ${HUECOS_PLANTILLA.map((h) => `{${h}}`).join(", ")}`);
      else if (!/\{(nombre|base|ext|aleatorio)\}/.test(pr.plantillaRuta ?? "")) aviso(`${d} › plantillaRuta`, "La ruta no lleva el nombre del fichero ({nombre}): todos los documentos de la ficha irían al mismo fichero");
      if (!pr.tabla) return err(`${d} › tabla`, "Elige la tabla de documentos (en vERP, DOC_W)");
      if (!esquema) return;
      const t = esquema.tablas.find((x) => x.id === pr.tabla);
      if (!t) return err(`${d} › tabla`, `La tabla ${pr.tabla} no existe o no tiene acceso web`);
      usos.tablas.add(t.id);
      const campo = (k: string | undefined) => (k ? t.campos.find((x) => x.id === k) : undefined);
      const debeSer = (prop: keyof PropsDocumentos, tipos: readonly string[], que: string, requerido = false) => {
        const k = pr[prop] as string | undefined;
        if (!k) {
          if (requerido) err(`${d} › ${prop}`, `Elige el campo de ${que}`);
          return;
        }
        const def = campo(k);
        if (!def) return err(`${d} › ${prop}`, `${t.id}.${k} no existe`);
        if (!tipos.includes(def.tipo)) err(`${d} › ${prop}`, `${t.id}.${k} es de tipo ${def.tipo}: aquí va ${que}`);
        else if (def.calculado) err(`${d} › ${prop}`, `${t.id}.${k} es calculado: no se puede grabar`);
      };
      debeSer("campoTabla", ["texto"], "la tabla (texto)", true);
      debeSer("campoClave", ["texto", "numero"], "la clave del registro", true);
      debeSer("campoRuta", ["texto", "textoLargo"], "la ruta del fichero (texto)", true);
      debeSer("campoNombre", ["texto", "textoLargo"], "el nombre del fichero (texto)");
      debeSer("campoTamano", ["numero"], "el tamaño en bytes (número)");
      debeSer("campoFecha", ["fechaHora", "fecha", "texto"], "la fecha de subida");
      debeSer("campoTitulo", ["texto", "textoLargo"], "el título (texto)");
      debeSer("campoOrigen", ["texto", "textoLargo"], "el nombre original (texto)");
      const ruta = campo(pr.campoRuta);
      if (ruta?.tipo === "texto" && ruta.velneo.longitud && ruta.velneo.longitud < 128) aviso(`${d} › campoRuta`, `${t.id}.${pr.campoRuta} tiene ${ruta.velneo.longitud} caracteres: una ruta larga no cabría`);
      for (const [k, v] of Object.entries(pr.valoresAlta ?? {})) {
        const def = campo(k);
        if (!def) err(`${d} › valoresAlta › ${k}`, `${t.id}.${k} no existe`);
        else if (def.calculado) err(`${d} › valoresAlta › ${k}`, `${t.id}.${k} es calculado: no se puede grabar`);
        validarValor(v, `${d} › valoresAlta › ${k}`, tablaFicha, new Set());
      }
      if (!campoClaveDurable(t)) err(`${d} › tabla`, `${t.id} no tiene clave durable (ID): sus documentos no se pueden reemplazar ni quitar por clave`);
      const verbos: ("POST" | "PATCH" | "DELETE")[] = [...(pr.permitirSubir ? (["POST"] as const) : []), ...(pr.permitirReemplazar ? (["PATCH"] as const) : []), ...(pr.permitirEliminar ? (["DELETE"] as const) : [])];
      if (verbos.length) escrituras.push({ tabla: t.id, eliminar: pr.permitirEliminar, roles, donde, verbos });
    }

    interface RejillaProps {
      fuente: string;
      columnas: (string | { campo: string })[];
      accionesFila: { id: string; roles?: string[]; visibleSi?: string; activoSi?: string }[];
      busquedaRapida?: string[];
      filtrosUsuario?: (string | { campo: string; control?: string })[];
      ordenUsuario?: string[];
      vistas?: { id: string; fuente: string }[];
      seleccion?: "ninguna" | "una" | "varias";
      variableSeleccion?: string;
    }
    function validarRejilla(pr: RejillaProps, donde: string): TablaEsquema | null {
      const f = p.fuentes[pr.fuente];
      if (!f) {
        err(`${donde} › props › fuente`, `La fuente "${pr.fuente}" no existe en la página`);
        return null;
      }
      if (f.tipo === "registro") err(`${donde} › props › fuente`, `Una rejilla necesita una fuente de lista o búsqueda, no "${f.tipo}"`);
      const t = tablaDeFuente.get(pr.fuente);
      for (const col of pr.columnas) {
        const campo = typeof col === "string" ? col : col.campo;
        if (!t) continue;
        if (campo.includes(".")) {
          // Columna de un maestro («Familia › Nombre»): el servidor lee el maestro (maestros.ts).
          const r = esquema ? rutaMaestro(esquema, t.id, campo) : null;
          if (r && !r.ok) err(`${donde} › columnas`, r.error.replace(/^#/, ""));
        } else if (!campoExiste(t, campo)) err(`${donde} › columnas`, `${t.id}.${campo} no existe`);
      }
      // Vistas (FILTROS-REJILLA §3, capa 1): misma tabla que la fuente principal, porque las columnas son las mismas.
      const idsVista = new Set<string>();
      for (const [i, v] of (pr.vistas ?? []).entries()) {
        const dv = `${donde} › vistas[${i}]`;
        if (idsVista.has(v.id)) err(dv, `Hay dos vistas con el identificador "${v.id}"`);
        idsVista.add(v.id);
        const fv = p.fuentes[v.fuente];
        if (!v.fuente) err(dv, `Falta «Fuente de datos» de la vista "${v.id}"`);
        else if (!fv) err(dv, `La fuente "${v.fuente}" no existe en la página`);
        else if (fv.tipo === "registro") err(dv, `Una vista necesita una fuente de lista o búsqueda, no "${fv.tipo}"`);
        else {
          const tv = tablaDeFuente.get(v.fuente);
          if (t && tv && tv.id !== t.id) err(dv, `La vista "${v.id}" es de ${tv.id} y la rejilla de ${t.id}: las vistas tienen que ser de la misma tabla`);
        }
      }
      // Selección: la variable recibe la lista de claves elegidas.
      if (pr.variableSeleccion) {
        const dv = `${donde} › variableSeleccion`;
        const decl = (p.variables ?? {})[pr.variableSeleccion];
        if (!decl) err(dv, `La variable ${pr.variableSeleccion} no está declarada en la página: declárala como Lista`);
        else if (decl.tipo !== "lista") err(dv, `La variable ${pr.variableSeleccion} es de tipo ${decl.tipo}: la selección necesita una Lista`);
        if ((pr.seleccion ?? "ninguna") === "ninguna") aviso(dv, `Hay variable de selección pero «Selección de filas» es «Ninguna»`);
      }
      // Filtros del usuario (FILTROS-REJILLA §4): una búsqueda de Velneo solo admite sus variables (sondeo 5).
      const conFiltros = (pr.busquedaRapida?.length ?? 0) + (pr.filtrosUsuario?.length ?? 0) + (pr.ordenUsuario?.length ?? 0) > 0;
      if (f.tipo === "busqueda" && conFiltros) {
        err(`${donde} › Filtros`, `La fuente "${pr.fuente}" es una búsqueda de Velneo: no admite filtros ni orden del usuario (el resultado lo define la búsqueda). Filtra con sus variables.`);
      } else if (t) {
        const revisar = (grupo: string, campo: string, que: "texto" | "filtrable" | "orden") => {
          const c = t.campos.find((x) => x.id === campo);
          if (!c) return err(`${donde} › ${grupo}`, `${t.id}.${campo} no existe`);
          const control = controlPorTipo(c.tipo);
          if (!control) return err(`${donde} › ${grupo}`, `${t.id}.${campo} es de tipo ${c.tipo}: no se puede filtrar ni ordenar`);
          if (que === "texto" && control !== "texto") err(`${donde} › ${grupo}`, `${t.id}.${campo} no es de texto: la búsqueda rápida es «contiene»`);
          if (c.tipo === "formula" || c.calculado)
            aviso(`${donde} › ${grupo}`, `${t.id}.${campo} es calculado: Velneo lo evalúa registro a registro y puede ir lento en tablas grandes`);
        };
        for (const c of pr.busquedaRapida ?? []) revisar("busquedaRapida", c, "texto");
        for (const fu of pr.filtrosUsuario ?? []) revisar("filtrosUsuario", typeof fu === "string" ? fu : fu.campo, "filtrable");
        for (const c of pr.ordenUsuario ?? []) revisar("ordenUsuario", c, "orden");
      }
      for (const a of pr.accionesFila) {
        const da = `${donde} › accionesFila › ${a.id}`;
        comprobarRoles(a.roles, `${da} › roles`);
        if (a.visibleSi) validarCondicion(a.visibleSi, `${da} › visibleSi`, t ?? null);
        if (a.activoSi) validarCondicion(a.activoSi, `${da} › activoSi`, t ?? null);
      }
      return t ?? null;
    }

    /** Propiedades comunes de un nodo (CATALOGO-COMPONENTES §2). */
    function validarComunes(n: Nodo, donde: string, editable: boolean, tablaCtx: TablaEsquema | null) {
      comprobarRoles(n.roles, `${donde} › roles`);
      comprobarRoles(n.rolesEdicion, `${donde} › rolesEdicion`);
      for (const prop of ["visibleSi", "activoSi", "soloLecturaSi", "obligatorioSi"] as const) {
        const f = n[prop];
        if (f) validarCondicion(f, `${donde} › ${prop}`, tablaCtx);
      }
      (n.estiloSi ?? []).forEach((e, i) => validarCondicion(e.condicion, `${donde} › estiloSi › ${i + 1}`, tablaCtx));
      if (!editable) {
        for (const prop of ["rolesEdicion", "soloLecturaSi", "obligatorioSi"] as const) {
          if (n[prop] !== undefined) aviso(`${donde} › ${prop}`, `"${n.tipo}" no edita datos: ${prop} no tiene efecto`);
        }
      }
    }

    /** Una condición (fórmula que se lee como sí/no). Avisa si solo mira el rol: eso es seguridad → roles. */
    function validarCondicion(texto: string, donde: string, tablaFila: TablaEsquema | null) {
      validarValor(texto, donde, tablaFila, new Set());
      const f = formula(texto);
      if (f.ok && f.dependencias.campos.length === 0 && f.dependencias.variables.length === 0 && f.dependencias.contexto.length > 0 && f.dependencias.contexto.every((x) => x === "usuario.rol")) {
        aviso(donde, "La condición solo depende del rol: si es por seguridad, usa la propiedad roles (se aplica en el servidor)");
      }
    }

    function validarValor(v: unknown, donde: string, tablaFila: TablaEsquema | null, resultados: Set<string>, locales: ReadonlySet<string> = entradasPagina) {
      if (typeof v !== "string") return;
      const f = formula(v);
      if (!f.ok) {
        const e = f.error;
        err(donde, `Fórmula no válida, columna ${e.columna}: ${e.mensaje}${e.sugerencia ? ` · Velneo la calcularía como: ${e.sugerencia}` : ""}`);
        return;
      }
      for (const c of f.dependencias.campos) {
        const [campo, ...resto] = c.split(".");
        if (!tablaFila) {
          if (esquema) err(donde, `#${c}: aquí no hay registro (los campos existen en una ficha, en una fila de rejilla o en la señal que los trae)`);
        } else if (!campoExiste(tablaFila, campo!)) err(donde, `#${c}: ${tablaFila.id}.${campo} no existe`);
        else if (resto.length && esquema) {
          const r = rutaMaestro(esquema, tablaFila.id, c);
          if (!r.ok) err(donde, r.error);
        }
      }
      for (const n of f.dependencias.variables) {
        if (!c.app.sesion?.variables[n]) err(donde, `$${n}: variable de sesión no declarada en app.json › sesion › variables`);
      }
      for (const c of f.dependencias.contexto) {
        const [raiz, primero, segundo] = c.split(".");
        if (locales.has(raiz!)) {
          // Decisión: dentro de una lista o un JSON se lee con funciones, no con punto.
          if (primero !== undefined) err(donde, `Para leer dentro de ${raiz} usa jsonGet(${raiz}, '${c.slice(raiz!.length + 1)}')`);
        } else if (raiz === "usuario") {
          if (!["usuario.rol", "usuario.id", "usuario.nombre"].includes(c)) err(donde, `${c}: el usuario tiene rol, id y nombre`);
        } else if (!(RAICES_CONTEXTO as readonly string[]).includes(raiz!) || raiz === "estado") {
          const pista = tablaFila && !c.includes(".") && campoExiste(tablaFila, c) ? ` ¿Querías decir #${c}?` : "";
          const local = /^[A-Z][A-Z0-9_]*$/.test(raiz!) ? ` Si es una variable, declárala con su tipo en el manejador o en la página.` : "";
          err(donde, `"${c}" no es nada conocido: usa #CAMPO, $VARIABLE, una VARIABLE local, param.x, resultado.x o error.x.${pista}${local}`);
        } else if (raiz === "resultado") {
          if (!primero || !resultados.has(primero)) err(donde, `No hay ningún proceso anterior con resultado "${primero ?? ""}"`);
          else if (segundo !== "variables" && segundo !== "valor") err(donde, `Usa resultado.${primero}.variables.X o resultado.${primero}.valor`);
        } else if (raiz === "filtros") {
          if (!primero || !filtrosPanel.has(primero)) err(donde, `No hay ningún filtro "${primero ?? ""}" en los paneles de filtros de la página`);
          else if (!segundo || !(PROPIEDADES_FILTRO_PANEL as readonly string[]).includes(segundo)) err(donde, `Usa filtros.${primero}.${PROPIEDADES_FILTRO_PANEL.join(" | ")}`);
        } else if (raiz === "param") {
          const nombres = [...p.ruta.matchAll(/:([a-z0-9_]+)/gi)].map((m) => m[1]);
          if (!primero || !nombres.includes(primero)) err(donde, `La ruta ${p.ruta} no tiene el parámetro :${primero ?? ""}`);
        }
      }
    }

    function validarManejadores() {
      const dm = (id: string) => `${base} › manejadores › ${id}`;
      const variablesPagina = new Set(Object.keys(p.variables));
      // Lo que trae un formulario usado se valida en el formulario; aquí, solo lo propio de la página.
      for (const [v, def] of Object.entries(pOriginal.variables ?? {})) {
        validarDeclaracion(def, `${base} › variables › ${v}`);
        if (def.inicial !== undefined) {
          validarValor(def.inicial, `${base} › variables › ${v}`, null, new Set());
          const t = inferirTipo(def.inicial, {}, null);
          if (!compatibles(def.tipo, t)) err(`${base} › variables › ${v}`, `El valor inicial es ${ETIQUETAS_TIPO[t as keyof typeof ETIQUETAS_TIPO] ?? t} y ${v} es ${describirTipo(def)}`);
        }
      }

      // Conexiones: control y señal existen, una por control + señal, el manejador existe.
      interface Origen { tabla: TablaEsquema | null; cancelable: boolean; texto: string }
      const origenes = new Map<string, Origen[]>();
      const vistas = new Set<string>();
      pOriginal.conexiones.forEach((cx, i) => {
        const d = `${base} › conexiones › ${i + 1}`;
        const clave = `${cx.control}|${cx.subcontrol ?? ""}|${cx.senal}`;
        if (vistas.has(clave)) err(d, `Ya hay otra conexión para ${cx.control || "la página"}${cx.subcontrol ? ` (${cx.subcontrol})` : ""} › ${cx.senal}: une los dos manejadores en uno o llama a uno desde el otro con «Interfaz: ejecutar manejador de evento»`);
        vistas.add(clave);
        let senal: DeclaracionSenal | undefined;
        let tabla: TablaEsquema | null = null;
        if (cx.control === "") {
          senal = SENALES_PAGINA.find((x) => x.id === cx.senal);
          // «Al escanear»: #CODIGO y #ORIGEN.
          if (cx.senal === "alEscanear") tabla = TABLA_LECTURA;
        } else {
          const n = infoNodo.get(cx.control);
          if (!n) return err(d, `El control "${cx.control}" no existe en la página`);
          senal = n.senales.find((x) => x.id === cx.senal);
          tabla = senal?.registro === "ninguno" ? null : n.tabla;
          if (senal?.subcontrol) {
            if (!cx.subcontrol) err(d, `Indica qué ${senal.subcontrol === "accionesFila" ? "acción de fila" : senal.subcontrol} dispara la señal`);
            else if (!n.subcontroles.has(cx.subcontrol)) err(d, `"${cx.control}" no tiene la acción de fila "${cx.subcontrol}"`);
          } else if (cx.subcontrol) err(d, `La señal ${cx.senal} no es de un subobjeto: quita "${cx.subcontrol}"`);
          if (senal && (cx.senal === "alEliminar" || cx.senal === "antesDeEliminar") && n.permitirEliminar === false) aviso(d, "No se usa: la ficha no permite eliminar");
        }
        if (!senal) return err(d, `"${cx.control || "La página"}" no tiene la señal "${cx.senal}"`);
        if (!p.manejadores[cx.manejador]) return err(d, `El manejador ${cx.manejador} no existe en la página`);
        const lista = origenes.get(cx.manejador) ?? [];
        lista.push({ tabla, cancelable: senal.cancelable === true, texto: `${cx.control || "página"} › ${senal.nombre}` });
        origenes.set(cx.manejador, lista);
      });

      // Controles que no hacen nada: botones y acciones de fila sin conectar.
      for (const [id, n] of infoNodo) {
        if (n.tipo === "boton" && !p.conexiones.some((x) => x.control === id && x.senal === "alPulsar")) aviso(n.donde, "El botón no hace nada: conéctale un manejador a «Al pulsar»");
        for (const sub of n.subcontroles) {
          if (!p.conexiones.some((x) => x.control === id && x.subcontrol === sub)) aviso(`${n.donde} › accionesFila › ${sub}`, "La acción de fila no hace nada: conéctale un manejador");
        }
      }

      // Manejadores que llaman a otros con «Interfaz: ejecutar manejador de evento»: heredan el contexto de quien los llama.
      const llamadas = new Map<string, Set<string>>();
      for (const [id, m] of Object.entries(pOriginal.manejadores ?? {})) {
        const a = new Set<string>();
        const ver = (l: readonly Instruccion[]) => l.forEach((i) => {
          if (i.cmd === "ejecutarManejador" && typeof i.manejador === "string" && !i.desactivada) a.add(i.manejador);
          subramasDe(i).forEach((sr) => ver(sr.lista));
        });
        ver(m.instrucciones);
        llamadas.set(id, a);
      }
      for (let cambio = true; cambio; ) {
        cambio = false;
        for (const [id, destinos] of llamadas) {
          const mios = origenes.get(id);
          if (!mios) continue;
          for (const dst of destinos) {
            const suyos = origenes.get(dst) ?? [];
            for (const o of mios) if (!suyos.some((x) => x.texto === o.texto)) { suyos.push(o); cambio = true; }
            origenes.set(dst, suyos);
          }
        }
      }

      for (const [id, m] of Object.entries(pOriginal.manejadores ?? {})) {
        const os = origenes.get(id) ?? [];
        if (os.length === 0) aviso(dm(id), "No está conectado a ninguna señal ni lo llama otro manejador: no se ejecuta nunca");
        const tablasDistintas = new Set(os.map((o) => o.tabla?.id ?? ""));
        const tabla = tablasDistintas.size === 1 ? (os[0]!.tabla ?? null) : null;
        if (tablasDistintas.size > 1) aviso(dm(id), `Lo disparan señales con registros distintos (${os.map((o) => o.texto).join(", ")}): #CAMPO no se comprueba`);
        const cancelable = os.length > 0 && os.every((o) => o.cancelable);
        if (m.lenguaje === "typescript") continue; // TypeScript: lo comprueba su compilador
        // Variables: como en Velneo, todas declaradas (las locales en el manejador, o las de la página).
        const decls: Record<string, DeclaracionVariable> = { ...p.variables };
        for (const [v, d] of Object.entries(m.variables ?? {})) {
          validarDeclaracion(d, `${dm(id)} › variables › ${v}`);
          if (v in p.variables) err(`${dm(id)} › variables › ${v}`, `${v} ya es una variable de la página: cambia el nombre de la local`);
          decls[v] = d;
        }
        const locales = new Set([...variablesPagina, ...Object.keys(m.variables ?? {})]);
        validarLista(m.instrucciones, dm(id), { tabla: tabla ?? null, cancelable, enBucle: false, locales, decls, resultados: new Set(), errorDisponible: false, id: id, procesar: null });
      }
    }

    interface Estado {
      tabla: TablaEsquema | null;
      cancelable: boolean;
      enBucle: boolean;
      locales: Set<string>;
      decls: Record<string, DeclaracionVariable>;
      resultados: Set<string>;
      errorDisponible: boolean;
      id: string;
      /** Dentro de «Interfaz: Procesar»: la tabla de la rejilla que se recorre (para «Modificar campo»). */
      procesar: { tabla: string; t: TablaEsquema | null } | null;
    }

    /** Tabla de la rejilla de un «Interfaz: Procesar» (la de su fuente principal). */
    function tablaProcesar(i: Instruccion): { tabla: string; t: TablaEsquema | null } | null {
      const n = typeof i.control === "string" && i.control ? buscarNodo(expandida.pagina.raiz, i.control)?.nodo : undefined;
      if (!n || n.tipo !== "rejilla") return null;
      const tabla = p.fuentes[String((n.props as { fuente?: string } | undefined)?.fuente ?? "")]?.tabla;
      return tabla ? { tabla, t: esquema?.tablas.find((x) => x.id === tabla) ?? null } : null;
    }

    /** Abrir ficha de la rejilla, Disparar señal y Cambiar de empresa (AUDITORIA-COMANDOS.md §2.1). */
    /** «Leer ficha de maestro» y «Cargar plurales»: el puntero o el plural, con el esquema del inspector (maestros.ts). */
    function comprobarMaestros(i: Instruccion, d: string, e: Estado) {
      if (i.cmd !== "leerMaestro" && i.cmd !== "cargarPlurales") return;
      const s = (k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
      const decl = (k: string) => (s(k) ? e.decls[s(k)] : undefined);
      if (!e.tabla) return err(d, "Aquí no hay registro en curso: va en un manejador de una ficha o de una rejilla");
      if (!esquema) return;
      if (i.cmd === "leerMaestro") {
        const puntero = s("puntero");
        if (!puntero) return err(`${d} › puntero`, "Elige el puntero");
        const r = rutaMaestro(esquema, e.tabla.id, `${puntero}.ID`);
        const campo = e.tabla.campos.find((c) => c.id === puntero);
        if (!campo) return err(`${d} › puntero`, `${e.tabla.id}.${puntero} no existe`);
        const destino = destinoPuntero(campo);
        if (!destino || destino.tipo !== "maestro") return err(`${d} › puntero`, !r.ok ? r.error.replace(/\.ID\b/, "") : `${puntero} no es un puntero a un maestro`);
        if (s("tabla") !== destino.tabla) err(`${d} › tabla`, `${puntero} apunta a ${destino.tabla}${s("tabla") ? `, no a ${s("tabla")}` : ""}: vuelve a elegir el puntero`);
        const x = decl("variable");
        if (x && !(x.tipo === "objeto" || (x.tipo === "registro" && (!x.tabla || x.tabla === destino.tabla)))) err(`${d} › variable`, `${s("variable")} es ${describirTipo(x)} y aquí va un registro de ${destino.tabla}`);
        return;
      }
      const posibles = lineasPropuestas(e.tabla, esquema);
      const l = posibles.find((x) => x.id === s("plural"));
      if (!l) {
        return err(`${d} › plural`, posibles.length ? `${e.tabla.id} no tiene el plural «${s("plural")}». Tiene: ${posibles.map((x) => x.id).join(", ")}` : `${e.tabla.id} no tiene plurales conocidos (¿inspector de esquema instalado?)`);
      }
      if (s("tabla") !== l.tabla || s("campoEnlace") !== l.campoEnlace) err(`${d} › plural`, `El plural ${l.id} es ${l.tabla} por ${l.campoEnlace}: vuelve a elegirlo`);
      const t = esquema.tablas.find((x) => x.id === l.tabla)!;
      for (const c of Array.isArray(i.orden) ? (i.orden as unknown[]) : []) if (typeof c === "string" && !t.campos.some((x) => x.id === c)) err(`${d} › orden`, `${t.id} no tiene el campo ${c}`);
      const x = decl("variable");
      if (x && !(x.tipo === "lista" || (x.tipo === "listaRegistros" && (!x.tabla || x.tabla === l.tabla)))) err(`${d} › variable`, `${s("variable")} es ${describirTipo(x)} y aquí va una lista de registros de ${l.tabla}`);
      const tot = decl("total");
      if (tot && tot.tipo !== "numero") err(`${d} › total`, `${s("total")} es ${describirTipo(tot)} y aquí va un número`);
    }

    function comprobarTanda2(i: Instruccion, d: string, _e: Estado) {
      if (i.cmd === "abrirFichaRejilla") {
        const n = typeof i.control === "string" && i.control ? buscarNodo(expandida.pagina.raiz, i.control)?.nodo : undefined;
        if (n && n.tipo !== "rejilla") err(`${d} › control`, `${i.control} no es una rejilla`);
        const destino = c.paginas.find((x) => x.id === i.pagina);
        if (typeof i.pagina === "string" && i.pagina && !destino) err(`${d} › pagina`, `La página ${i.pagina} no existe`);
        if (destino) {
          const param = typeof i.parametro === "string" && i.parametro ? i.parametro : "clave";
          const seg = segmentosRuta(destino.ruta).find((x) => x.parametro === param);
          if (!seg) err(`${d} › parametro`, `La ruta de ${destino.id} (${destino.ruta}) no tiene el parámetro «${param}»`);
          else if (i.operacion === "alta" && !seg.opcional) err(`${d} › operacion`, `Para dar de alta, el parámetro de ${destino.ruta} tiene que ser opcional (:${param}?)`);
        }
      }
      if (i.cmd === "dispararSenal" && typeof i.control === "string" && i.control) {
        const info = infoNodo.get(i.control);
        const senal = typeof i.senal === "string" && i.senal ? i.senal : "alPulsar";
        if (info && !info.senales.some((x) => x.id === senal)) err(`${d} › senal`, `${i.control} no tiene la señal «${senal}» (tiene: ${info.senales.map((x) => x.id).join(", ") || "ninguna"})`);
        else if (info && !(p.conexiones ?? []).some((x) => x.control === i.control && x.senal === senal)) aviso(d, `«${senal}» de ${i.control} no tiene ningún manejador conectado: no hará nada`);
      }
      if (i.cmd === "cambiarEmpresa" && !c.app.sesion?.empresas) aviso(d, "La app no tiene el paso de empresa (sesion.empresas): «Cambiar de empresa» no hará nada");
    }

    /** «Modificar campo»: dentro de un «Interfaz: Procesar», con campos de su tabla. */
    function comprobarModificarCampo(i: Instruccion, d: string, e: Estado) {
      if (i.cmd === "eliminarFicha" && !e.procesar) return err(d, "«Eliminar ficha» solo vale dentro de la subrama «Por cada ficha» de un «Interfaz: Procesar»");
      if (i.cmd !== "modificarCampo") return;
      // Fuera de un Procesar: la ficha (formulario) del evento.
      const destino = e.procesar ?? (e.tabla ? { tabla: e.tabla.id, t: e.tabla } : null);
      if (!destino) return err(d, "«Modificar campo» va dentro de «Por cada ficha» de un «Interfaz: Procesar» o en un evento de una ficha (formulario)");
      const valores = (i.valores as Record<string, unknown> | undefined) ?? {};
      if (!Object.keys(valores).length) err(`${d} › valores`, "Indica al menos un campo");
      for (const [c, x] of Object.entries(valores)) {
        const def = destino.t?.campos.find((y) => y.id === c);
        if (destino.t && !def) err(`${d} › valores › ${c}`, `${destino.tabla} no tiene el campo ${c}`);
        else if (def?.calculado) err(`${d} › valores › ${c}`, `${c} es un campo calculado: Velneo no deja grabarlo`);
        validarValor(x, `${d} › valores › ${c}`, e.tabla, e.resultados, e.locales);
      }
    }

    /** Asignaciones que no encajan: lista en una variable simple, número en una lista… */
    function comprobarTipos(i: Instruccion, d: string, e: Estado) {
      const decl = typeof i.variable === "string" ? e.decls[i.variable] : undefined;
      if (!decl) return;
      const no = (k: string, tipo: string) => err(`${d} › ${k}`, `${i.variable as string} es ${describirTipo(decl)} y aquí va ${tipo}`);
      const nombre = (t: string) => ETIQUETAS_TIPO[t as keyof typeof ETIQUETAS_TIPO] ?? t;
      if (i.cmd === "set") {
        const t = inferirTipo(i.valor, e.decls, e.tabla);
        if (!compatibles(decl.tipo, t)) no("valor", `un valor de tipo ${nombre(t)}`);
      } else if (i.cmd === "para" && decl.tipo !== "numero") {
        err(`${d} › variable`, `La variable de un «For» tiene que ser Número (${i.variable as string} es ${describirTipo(decl)})`);
      } else if (i.cmd === "paraCada") {
        const t = inferirTipo(i.lista, e.decls, e.tabla);
        if (!compatibles("lista", t)) err(`${d} › lista`, `«For each» recorre una lista y aquí va ${nombre(t)}`);
      } else if (["anadirALista", "quitarDeLista", "ordenarLista", "filtrarLista"].includes(i.cmd) && decl.tipo !== "lista" && decl.tipo !== "listaRegistros") {
        err(`${d} › variable`, `${i.variable as string} es ${describirTipo(decl)}: este comando trabaja con listas`);
      } else if (i.cmd === "ponerPropiedad" && !["objeto", "registro", "lista"].includes(decl.tipo)) {
        err(`${d} › variable`, `${i.variable as string} es ${describirTipo(decl)}: «Poner propiedad» trabaja con objetos (JSON)`);
      }
    }

    /**
     * Comandos de datos (Cargar lista, Leer, Alta, Modificar, Eliminar, ¿Ya existe?): tablas, campos y operadores que
     * existen, permisos por rol (lectura y escrituras) y el tipo de las variables de destino.
     */
    function comprobarDatos(i: Instruccion, d: string, e: Estado) {
      if (!esComandoDatos(i.cmd) && !["descargarObjeto", "enParalelo"].includes(i.cmd)) return;
      if (i.cmd === "enParalelo") {
        for (const x of Array.isArray(i.cuerpo) ? (i.cuerpo as Instruccion[]) : []) {
          if (!x.desactivada && ["sinoSi", "sino", "siFalla", "alFinal"].includes(x.cmd)) err(`${d} › cuerpo`, `En «En paralelo» cada línea va por su cuenta: «${buscarComando(x.cmd)?.nombre ?? x.cmd}» no tiene sentido suelto (mete el Si/Intentar entero en un manejador y llámalo)`);
          if (!x.desactivada && ["romper", "continuar"].includes(x.cmd)) err(`${d} › cuerpo`, "En «En paralelo» no se puede salir ni saltar de un bucle");
        }
        return;
      }
      const s = (k: string) => (typeof i[k] === "string" ? (i[k] as string) : "");
      const desdeBusqueda = i.cmd === "cargarLista" && origenDe(i) === "busqueda";
      const idTabla = desdeBusqueda ? s("tablaBusqueda") : s("tabla");
      const t = idTabla && esquema ? (esquema.tablas.find((x) => x.id === idTabla) ?? null) : null;
      const existe = (campo: string) => !t || t.campos.some((c) => c.id === campo);
      if (desdeBusqueda) {
        const b = s("busqueda");
        if (b) usos.busquedas.add(b);
        if (!idTabla && Object.keys(c.app.reglasDatos ?? {}).length) err(`${d} › tablaBusqueda`, "La app tiene reglas de datos: indica la tabla de los registros de la búsqueda para poder aplicarlas");
      } else if (!idTabla) {
        err(`${d} › tabla`, "Elige la tabla");
        return;
      }
      if (idTabla && esquema && !t) return err(`${d} › ${desdeBusqueda ? "tablaBusqueda" : "tabla"}`, `La tabla ${idTabla} no existe en el esquema`);
      if (idTabla) usos.tablas.add(idTabla);
      if (!desdeBusqueda) {
        filtrosDe(i).forEach((f, n) => {
          const df = `${d} › filtros › ${n + 1}`;
          if (!f.campo) err(df, "Elige el campo del filtro");
          else if (!existe(f.campo)) err(df, `${idTabla} no tiene el campo ${f.campo}`);
          if (f.op && !(OPERADORES_DATOS as readonly string[]).includes(f.op)) err(df, `Operador desconocido «${f.op}»`);
          if (sinValor(f.op ?? "eq")) {
            if (f.valor !== undefined && f.valor !== "") aviso(df, `«${ETIQUETAS_OPERADOR[f.op as keyof typeof ETIQUETAS_OPERADOR]}» no usa valor: se ignora`);
          } else if (f.op === "between") {
            const h = f.hasta;
            if ((f.valor === undefined || f.valor === "") && (h === undefined || h === "")) err(df, "«Entre» necesita al menos el desde o el hasta");
            if (f.valor !== undefined && f.valor !== "") validarValor(f.valor, `${df} › valor`, e.tabla, e.resultados, e.locales);
            if (h !== undefined && h !== "") validarValor(h, `${df} › hasta`, e.tabla, e.resultados, e.locales);
          } else if (f.valor === undefined || f.valor === "") err(df, "Falta el valor del filtro");
          else validarValor(f.valor, `${df} › valor`, e.tabla, e.resultados, e.locales);
        });
        for (const o of ordenDe(i)) if (o.campo && !existe(o.campo)) err(`${d} › orden`, `${idTabla} no tiene el campo ${o.campo}`);
        for (const campo of Array.isArray(i.campos) ? (i.campos as string[]) : []) if (!existe(campo)) err(`${d} › campos`, `${idTabla} no tiene el campo ${campo}`);
      }
      for (const campo of Object.keys((i.valores as Record<string, unknown>) ?? {})) if (!existe(campo)) err(`${d} › valores › ${campo}`, `${idTabla} no tiene el campo ${campo}`);
      if (i.cmd === "descargarObjeto" && s("campo") && !existe(s("campo"))) err(`${d} › campo`, `${idTabla} no tiene el campo ${s("campo")}`);
      if ((i.cmd === "crearRegistro" || i.cmd === "modificarRegistro") && !Object.keys((i.valores as object) ?? {}).length) err(`${d} › valores`, "Indica al menos un campo");
      const verbo = { crearRegistro: "POST", modificarRegistro: "PATCH", eliminarRegistro: "DELETE" }[i.cmd as string] as "POST" | "PATCH" | "DELETE" | undefined;
      if (verbo && idTabla) escrituras.push({ tabla: idTabla, eliminar: verbo === "DELETE", roles: p.roles, donde: `manejador ${e.id}`, verbos: [verbo] });

      // Tipos de las variables de destino.
      const tipo = (k: string) => (s(k) ? e.decls[s(k)] : undefined);
      const debe = (k: string, ok: (x: DeclaracionVariable) => boolean, que: string) => {
        const x = tipo(k);
        if (x && !ok(x)) err(`${d} › ${k}`, `${s(k)} es ${describirTipo(x)} y aquí va ${que}`);
      };
      const deTabla = (x: DeclaracionVariable) => !x.tabla || !idTabla || x.tabla === idTabla;
      if (i.cmd === "cargarLista") {
        debe("variable", (x) => x.tipo === "lista" || (x.tipo === "listaRegistros" && deTabla(x)), idTabla ? `una lista de registros de ${idTabla}` : "una lista");
        debe("total", (x) => x.tipo === "numero", "un número");
      }
      if (i.cmd === "leerRegistro" || i.cmd === "crearRegistro") debe("variable", (x) => x.tipo === "objeto" || (x.tipo === "registro" && deTabla(x)), `un registro de ${idTabla}`);
      if (i.cmd === "existeRegistro") debe("variable", (x) => x.tipo === "booleano", "Sí/No");
    }

    /** Comandos de rejilla: que el control sea una rejilla con selección y clave, campos y permisos de escritura. */
    function comprobarRejilla(i: Instruccion, d: string, e: Estado) {
      if (!["leerFilaRejilla", "seleccionarFila", "seleccionRejilla", "modificarFilasRejilla", "eliminarFilasRejilla", "procesarRejilla"].includes(i.cmd)) return;
      const id = typeof i.control === "string" ? i.control : "";
      const n = id ? buscarNodo(expandida.pagina.raiz, id)?.nodo : undefined;
      if (!n) return; // lo explica el control
      if (n.tipo !== "rejilla") return err(`${d} › control`, `${id} no es una rejilla`);
      const pr = (n.props ?? {}) as { fuente?: string; seleccion?: string; vistas?: { fuente?: string }[] };
      const fuentes = [pr.fuente, ...(pr.vistas ?? []).map((v) => v.fuente)].filter((x): x is string => !!x);
      const tablas = [...new Set(fuentes.map((f) => p.fuentes[f]?.tabla).filter((x): x is string => !!x))];
      const usaSeleccion =
        i.cmd === "seleccionRejilla" || (["modificarFilasRejilla", "eliminarFilasRejilla"].includes(i.cmd) && i.filas === "seleccionadas") || (i.cmd === "procesarRejilla" && (i.fichas ?? "seleccionadas") === "seleccionadas");
      // Procesar lee las fichas por su clave (o la página de lo que ve el usuario) y graba por clave: hace falta ID.
      const procesa = i.cmd === "procesarRejilla";
      const grabaProcesar = procesa && camposGrabaProcesar(i).size > 0;
      const borraProcesar = procesa && eliminaProcesar(i);
      if (usaSeleccion && (pr.seleccion ?? "ninguna") === "ninguna") err(`${d} › control`, `La rejilla ${id} no tiene selección de filas: ponla en «una» o «varias»`);
      const escribe = i.cmd === "modificarFilasRejilla" || i.cmd === "eliminarFilasRejilla" || grabaProcesar;
      if (!escribe && !usaSeleccion && !procesa) return;
      for (const tabla of tablas) {
        const t = esquema?.tablas.find((x) => x.id === tabla);
        if (esquema && t && !campoClaveDurable(t)) err(`${d} › control`, `${tabla} no tiene clave durable (ID): sus filas no se pueden ${escribe ? "grabar" : "seleccionar"} por clave`);
        if (i.cmd === "modificarFilasRejilla") for (const c of Object.keys((i.valores as object) ?? {})) if (t && !t.campos.some((x) => x.id === c)) err(`${d} › valores › ${c}`, `${tabla} no tiene el campo ${c}`);
        if (procesa && !escribe && esquema && t && !campoClaveDurable(t)) err(`${d} › control`, `${tabla} no tiene clave durable (ID): sus fichas no se pueden procesar`);
        if (escribe) escrituras.push({ tabla, eliminar: i.cmd === "eliminarFilasRejilla", roles: p.roles, donde: `manejador ${e.id}`, verbos: [i.cmd === "eliminarFilasRejilla" ? "DELETE" : "PATCH"] });
        if (borraProcesar) escrituras.push({ tabla, eliminar: true, roles: p.roles, donde: `manejador ${e.id}`, verbos: ["DELETE"] });
      }
      if (i.cmd === "modificarFilasRejilla" && !Object.keys((i.valores as object) ?? {}).length) err(`${d} › valores`, "Indica al menos un campo");
    }

    /** Disco del servidor: destino, carpeta y tipo de las variables de destino. */
    function comprobarDisco(i: Instruccion, d: string, e: Estado) {
      if (!esComandoDisco(i.cmd)) return;
      const decl0 = buscarComando(i.cmd);
      validarUsoFicheros(c.app, { destino: i.destino, carpeta: i.carpeta, soloDisco: !COMANDOS_CON_GESTOR.includes(i.cmd), que: `«${decl0?.nombre ?? i.cmd}»` }, d, err);
      const x = typeof i.variable === "string" && i.variable ? e.decls[i.variable] : undefined;
      const que = { subirAlDisco: ["un texto (la ruta)", ["texto"]], bajarDelDisco: ["un objeto (fichero)", ["objeto"]], listarDisco: ["una lista", ["lista"]], atributosDisco: ["un objeto", ["objeto", "registro"]] } as Record<string, [string, string[]]>;
      const q = que[i.cmd];
      if (x && q && !q[1].includes(x.tipo)) err(`${d} › variable`, `${String(i.variable)} es ${describirTipo(x)} y aquí va ${q[0]}`);
      if (i.cmd === "bajarDelDisco" && i.accion === "variable" && !i.variable) err(`${d} › variable`, "Con «Solo guardar en una variable», indica la variable");
    }

    /** Lectores y ficheros: tipo de las variables de destino; guardar fichero en un campo objeto que exista. */
    function comprobarLectores(i: Instruccion, d: string, e: Estado) {
      const decl = (k: string) => (typeof i[k] === "string" && i[k] ? e.decls[i[k] as string] : undefined);
      const debe = (k: string, ok: (t: string) => boolean, que: string) => {
        const x = decl(k);
        if (x && !ok(x.tipo)) err(`${d} › ${k}`, `${String(i[k])} es ${describirTipo(x)} y aquí va ${que}`);
      };
      if (i.cmd === "escanear") {
        const varios = i.modo === "varios" || i.modo === "rafaga";
        debe("variable", (t) => (varios ? t === "lista" : t === "texto"), varios ? "una lista (varios códigos)" : "un texto (un código)");
        debe("tipo", (t) => t === "texto", "un texto");
      } else if (i.cmd === "inventarioRfid") debe("variable", (t) => t === "lista", "una lista de EPC");
      else if (i.cmd === "interpretarGs1" || i.cmd === "decodificarEpc" || i.cmd === "hacerFoto" || i.cmd === "generarCodigo") debe("variable", (t) => t === "objeto", "un objeto");
      else if (i.cmd === "leerNfc") debe("variable", (t) => t === "objeto", "un objeto");
      else if (i.cmd === "leerTexto") {
        debe("variable", (t) => t === "texto", "un texto");
        debe("textoCompleto", (t) => t === "texto", "un texto");
        if (typeof i.patron === "string" && i.patron) {
          try {
            new RegExp(i.patron, "iu");
          } catch {
            err(`${d} › patron`, `«${i.patron}» no es una expresión regular válida`);
          }
        }
      } else if (i.cmd === "imprimirInforme") {
        debe("variable", (t) => t === "objeto", "un objeto (fichero)");
        if (i.accion === "variable" && !i.variable) err(`${d} › variable`, "Con «Solo guardar en una variable», indica la variable");
        if (typeof i.variablePdf === "string" && i.variablePdf && typeof i.proceso === "string" && esquema) {
          const pr = esquema.procesos.find((x) => x.id === i.proceso);
          if (pr && !pr.variables.some((v) => v.id === i.variablePdf)) err(`${d} › variablePdf`, `El proceso ${i.proceso} no tiene la variable ${i.variablePdf} (local y no privada)`);
        }
      } else if (i.cmd === "enviarCorreo") {
        const id = typeof i.plantilla === "string" ? i.plantilla : "";
        const pl = id ? c.app.correos?.plantillas[id] : undefined;
        if (id && !pl) err(`${d} › plantilla`, `La plantilla de correo ${id} no existe (app.json › correos)`);
        const dados = (i.datos as Record<string, unknown> | undefined) ?? {};
        if (pl) {
          const usa = datosDePlantilla(pl);
          for (const k of Object.keys(dados)) if (!usa.includes(k)) aviso(`${d} › datos › ${k}`, `La plantilla ${id} no usa datos.${k}`);
          const faltan = usa.filter((k) => !(k in dados));
          if (faltan.length) aviso(`${d} › datos`, `La plantilla usa ${faltan.map((k) => `datos.${k}`).join(", ")} y no se le da: saldrá vacío`);
          if (pl.tabla && !i.clave) aviso(`${d} › clave`, `La plantilla es de ${pl.tabla}: sin registro, sus #CAMPO saldrán vacíos`);
        }
        for (const [k, x] of Object.entries(dados)) validarValor(x, `${d} › datos › ${k}`, e.tabla, e.resultados, e.locales);
      } else if (i.cmd === "informeApp") {
        const id = typeof i.informe === "string" ? i.informe : "";
        const inf = id ? (c.app.informes as Record<string, { parametros?: Record<string, { obligatorio?: boolean; inicial?: string }> }> | undefined)?.[id] : undefined;
        if (id && !inf) err(`${d} › informe`, `El informe ${id} no existe`);
        if (inf) {
          const dados = Object.keys((i.parametros as Record<string, unknown> | undefined) ?? {});
          for (const k of dados) if (!inf.parametros?.[k]) err(`${d} › parametros`, `El informe ${id} no tiene el parámetro ${k}`);
          const faltan = Object.entries(inf.parametros ?? {}).filter(([k, p]) => p.obligatorio && !p.inicial && !dados.includes(k)).map(([k]) => k);
          if (faltan.length) aviso(`${d} › parametros`, `Sin ${faltan.join(", ")}: el informe se los preguntará al usuario`);
        }
      } else if (i.cmd === "localizar") {
        debe("variable", (t) => t === "objeto" || t === "registro", "un registro");
        const tabla = typeof i.tabla === "string" ? i.tabla : "";
        if (tabla) usos.tablas.add(tabla);
        if (i.origen === "busqueda" && typeof i.busqueda === "string" && i.busqueda) {
          usos.busquedas.add(i.busqueda);
          const b = esquema?.busquedas.find((x) => x.id === i.busqueda);
          if (b && typeof i.variableTexto === "string" && i.variableTexto && !b.variables.some((v) => v.id === i.variableTexto)) err(`${d} › variableTexto`, `La búsqueda ${i.busqueda} no tiene la variable ${i.variableTexto}`);
        }
      } else if (i.cmd === "elegirFicheros") debe("variable", (t) => (i.varios === true ? t === "lista" : t === "objeto"), i.varios === true ? "una lista de ficheros" : "un objeto (fichero)");
      else if (i.cmd === "guardarFichero") {
        const tabla = typeof i.tabla === "string" ? i.tabla : "";
        const campo = typeof i.campo === "string" ? i.campo : "";
        const t = tabla && esquema ? esquema.tablas.find((x) => x.id === tabla) : undefined;
        if (tabla && esquema && !t) return err(`${d} › tabla`, `La tabla ${tabla} no existe en el esquema`);
        if (tabla) usos.tablas.add(tabla);
        const c = t?.campos.find((x) => x.id === campo);
        if (t && campo && !c) err(`${d} › campo`, `${tabla} no tiene el campo ${campo}`);
        else if (c && !["objeto", "imagen", "binario"].includes(c.tipo)) err(`${d} › campo`, `${campo} no es un campo objeto o imagen (es ${c.tipo})`);
        if (tabla) escrituras.push({ tabla, eliminar: false, roles: p.roles, donde: `manejador ${e.id}`, verbos: ["PATCH"] });
      }
    }

    /** Objetos (OBJETOS-Y-VENTANAS.md): manejadores de objeto, sus variables y las salidas guardadas. */
    function comprobarObjeto(i: Instruccion, d: string, e: Estado) {
      if (i.cmd === "abrirPestana") {
        const c = typeof i.control === "string" ? i.control : "";
        const t = typeof i.pestana === "string" ? i.pestana : "";
        if (c && infoNodo.has(c) && infoNodo.get(c)!.tipo !== "pestanas") err(`${d} › control`, `${c} no son unas pestañas`);
        else if (t && infoNodo.has(t) && padreNodo.get(t) !== c) err(`${d} › pestana`, `${t} no es una pestaña de ${c}`);
        return;
      }
      if (i.cmd === "abrirObjeto") {
        for (const [k, destino] of Object.entries((i.salidas as Record<string, unknown>) ?? {})) {
          if (typeof destino === "string" && !e.decls[destino]) err(`${d} › salidas › ${k}`, `${destino} no está declarada: declárala con su tipo en el manejador (Variables) o en la página`);
        }
        if (objetoDe(i).tipo !== "pagina" && Array.isArray(i.alRecibir) && (i.alRecibir as unknown[]).length) aviso(`${d} › alRecibir`, "Un proceso o una búsqueda no emiten: «Al recibir» no se ejecuta nunca");
        return;
      }
      if (["setVariableObjeto", "getVariableObjeto", "dispararObjeto", "anadirFichaObjeto", "anadirListaObjeto", "cerrarObjeto"].includes(i.cmd)) {
        const h = typeof i.manejador === "string" ? i.manejador : "";
        const crea = manejadoresObjeto(p.manejadores[e.id]?.instrucciones ?? [], (x) => subramasDe(x).map((y) => y.lista)).get(h);
        if (!crea) return err(`${d} › manejador`, `No hay ningún «Crear manejador de objeto» ${h} en este manejador`);
        const o = objetoDe(crea);
        const ifz = o.id ? interfazObjeto(o.tipo, o.id, c.paginas, esquema) : null;
        if (!ifz) return;
        const v = typeof i.variable === "string" ? i.variable : "";
        if (i.cmd === "setVariableObjeto" && !ifz.entradas.some((y) => y.nombre === v)) err(`${d} › variable`, o.tipo === "pagina" ? `«${v}» no es una entrada de la página ${o.id}` : `${o.id} no tiene la variable ${v}`);
        if (i.cmd === "getVariableObjeto" && !ifz.salidas.some((y) => y.nombre === v) && !(o.tipo !== "pagina" && (SALIDAS_ESPECIALES[o.tipo] as readonly string[]).includes(v))) {
          err(`${d} › variable`, o.tipo === "pagina" ? `«${v}» no es una salida de la página ${o.id}` : `${o.id} no devuelve ${v}`);
        }
        if ((i.cmd === "anadirFichaObjeto" || i.cmd === "anadirListaObjeto") && o.tipo !== "pagina") err(d, "A un proceso o una búsqueda no se le pueden añadir fichas: pásale sus claves como entradas");
        return;
      }
      if (i.cmd === "aceptarVentana" || i.cmd === "emitir") {
        if (!Object.values(p.variables ?? {}).some((x) => (x as { salida?: boolean }).salida)) aviso(d, "La página no tiene variables de salida: quien la abra no recibirá nada (márcalas como salida en sus variables)");
      }
    }

    function validarDeclaracion(d: DeclaracionVariable, donde: string) {
      if ((d.tipo === "registro" || d.tipo === "listaRegistros") && !d.tabla) err(donde, "Elige la tabla de los registros");
      else if (d.tabla && esquema && !esquema.tablas.some((t) => t.id === d.tabla)) err(donde, `La tabla ${d.tabla} no existe en el esquema`);
    }
    function validarLista(lista: readonly Instruccion[], donde: string, e: Estado) {
      let anterior: string | null = null;
      lista.forEach((i, n) => {
        const d = `${donde} › ${n + 1}:${i.cmd}`;
        const decl = buscarComando(i.cmd);
        const previa = anterior;
        anterior = i.desactivada ? anterior : i.cmd;
        if (!decl) return err(d, `Comando desconocido "${i.cmd}"`);
        if (i.desactivada) return;
        if (decl.sigueA && (!previa || !decl.sigueA.includes(previa))) err(d, `«${decl.nombre}» tiene que ir justo después de ${decl.sigueA.map((x) => `«${buscarComando(x)?.nombre ?? x}»`).join(" o ")}`);
        if (decl.enBucle && !e.enBucle) err(d, `«${decl.nombre}» solo tiene sentido dentro de un bucle (Para, Para cada, Mientras)`);
        if (decl.soloCancelable && !e.cancelable) err(d, `«${decl.nombre}» solo funciona en señales «Antes de…» (p. ej. antes de guardar)`);
        const params = decl.parametros.safeParse(i);
        // Los vacíos de fórmulas, procesos y páginas los explica abajo cada control con su mensaje («Elige el proceso»…).
        const propios = new Set(propiedadesDe(decl.parametros).filter(([, , m]) => ["formula", "proceso", "pagina"].includes(m.editor.control)).map(([k]) => k));
        if (!params.success) {
          const metas = new Map(propiedadesDe(decl.parametros).map(([k, , m]) => [k, m]));
          const faltan = new Set<string>();
          for (const is of params.error.issues) {
            const k = String(is.path[0] ?? "");
            const vacio = i[k] === undefined || i[k] === "";
            if (vacio && metas.has(k) && !propVisible(metas.get(k)!, i)) continue; // no aplica con lo elegido (soloSi)
            if (vacio && propios.has(k)) continue; // lo explica su control
            if (vacio && metas.has(k)) {
              // Parámetro obligatorio sin rellenar: un mensaje claro, no el de Zod.
              if (!faltan.has(k)) err(`${d} › ${k}`, `Falta «${metas.get(k)!.etiqueta}»`);
              faltan.add(k);
              continue;
            }
            err([d, ...is.path.map(String)].join(" › "), is.message);
          }
        }
        const esObjeto = i.cmd === "abrirObjeto" || i.cmd === "crearManejadorObjeto";
        for (const [k, , meta] of propiedadesDe(decl.parametros)) {
          const v = i[k];
          const dk = `${d} › ${k}`;
          // Abrir objeto: solo cuenta la propiedad del tipo elegido (página, proceso o búsqueda).
          if (esObjeto && !propAplica(i, k)) continue;
          // Propiedades que no aplican con lo elegido (`soloSi`, p. ej. la tabla de un «Cargar lista» desde búsqueda).
          if (!propVisible(meta, i)) continue;
          switch (meta.editor.control) {
            case "busqueda":
              if (!v) err(dk, "Elige la búsqueda");
              else if (esquema && !esquema.busquedas.some((b) => b.id === v)) err(dk, `La búsqueda ${String(v)} no existe o no tiene acceso web`);
              break;
            case "entradasObjeto":
            case "salidasObjeto": {
              const o = objetoDe(i);
              const ifz = o.id ? interfazObjeto(o.tipo, o.id, c.paginas, esquema) : null;
              const dados = (v as Record<string, unknown>) ?? {};
              if (meta.editor.control === "entradasObjeto") {
                for (const [a, x] of Object.entries(dados)) {
                  if (ifz && !ifz.entradas.some((y) => y.nombre === a)) {
                    err(`${dk} › ${a}`, o.tipo === "pagina" ? `«${a}» no es una entrada de la página ${o.id}: márcala como entrada en sus variables o usa un parámetro de su ruta` : `${o.id} no tiene la variable ${a}`);
                  }
                  validarValor(x, `${dk} › ${a}`, e.tabla, e.resultados, e.locales);
                }
                if (ifz && i.cmd === "abrirObjeto") for (const y of ifz.entradas) if (y.obligatoria && !(y.nombre in dados)) err(dk, `${o.id} necesita la entrada «${y.nombre}»`);
              } else if (ifz) {
                const validas = new Set([...ifz.salidas.map((y) => y.nombre), ...(o.tipo === "pagina" ? [] : SALIDAS_ESPECIALES[o.tipo])]);
                for (const a of Object.keys(dados)) if (!validas.has(a)) err(`${dk} › ${a}`, o.tipo === "pagina" ? `«${a}» no es una salida de la página ${o.id}: márcala como salida en sus variables` : `${o.id} no devuelve ${a}`);
              }
              break;
            }
            case "formula":
              if (v === "" && meta.requerida) err(dk, `Falta «${meta.etiqueta}»: escribe la fórmula`);
              else if (v !== undefined) validarValor(v, dk, e.tabla, e.resultados, e.locales);
              break;
            case "control":
              if (typeof v === "string" && v && !infoNodo.has(v)) err(dk, `El control "${v}" no existe en la página`);
              break;
            case "variable":
              if (meta.editor.ambito === "sesion") {
                if (typeof v === "string" && v && !c.app.sesion?.variables[v]) err(dk, `$${v}: variable de sesión no declarada en app.json › sesion › variables`);
              } else if (typeof v === "string" && v && !e.decls[v]) {
                err(dk, `${v} no está declarada: declárala con su tipo en el manejador (Variables) o en la página`);
              }
              break;
            case "manejador":
              if (typeof v === "string" && v) {
                if (!p.manejadores[v]) err(dk, `El manejador ${v} no existe en la página`);
                else if (v === e.id) aviso(dk, "El manejador se llama a sí mismo: cuidado con no repetirse sin fin");
              }
              break;
            case "fuentesPagina":
              for (const f of Array.isArray(v) ? (v as string[]) : []) if (!p.fuentes[f]) err(dk, `La fuente "${f}" no existe en la página`);
              break;
            case "proceso":
              if (!v) err(dk, "Elige el proceso");
              else if (typeof v === "string") {
                usos.procesos.add(v);
                if (esquema && !procesos.has(v)) err(dk, `El proceso ${v} no existe, es privado o no tiene acceso web`);
              }
              break;
            case "argumentos": {
              const pr = procesos.get(String(i[meta.editor.propProceso] ?? ""));
              for (const [a, x] of Object.entries((v as Record<string, unknown>) ?? {})) {
                if (a === VARIABLE_USUARIO) err(`${dk} › ${a}`, `${VARIABLE_USUARIO} lo rellena Velella con el usuario de la sesión: quítalo`);
                else if (pr && !pr.variables.some((y) => y.id === a)) err(`${dk} › ${a}`, `${pr.id} no tiene la variable ${a}`);
                validarValor(x, `${dk} › ${a}`, e.tabla, e.resultados, e.locales);
              }
              break;
            }
            case "pagina":
              if (!v) err(dk, "Elige la página");
              else if (!idsPagina.has(String(v))) err(dk, `La página "${String(v)}" no existe`);
              break;
            case "parametrosRuta": {
              const idDestino = i[meta.editor.propPagina];
              const destino = c.paginas.find((x) => x.id === idDestino);
              const dados = (v as Record<string, unknown>) ?? {};
              if (destino) {
                for (const seg of segmentosRuta(destino.ruta)) {
                  if (seg.parametro && !seg.opcional && !(seg.parametro in dados)) err(dk, `La página "${destino.id}" (${destino.ruta}) necesita el parámetro "${seg.parametro}"`);
                }
              }
              for (const [a, x] of Object.entries(dados)) validarValor(x, `${dk} › ${a}`, e.tabla, e.resultados, e.locales);
              break;
            }
          }
        }
        comprobarTipos(i, d, e);
        comprobarObjeto(i, d, e);
        comprobarDatos(i, d, e);
        comprobarRejilla(i, d, e);
        comprobarModificarCampo(i, d, e);
        comprobarTanda2(i, d, e);
        comprobarMaestros(i, d, e);
        comprobarLectores(i, d, e);
        comprobarDisco(i, d, e);
        // Subramas
        const despues = new Set(e.resultados);
        if ((i.cmd === "ejecutarProceso" || i.cmd === "enviarCorreo") && typeof i.resultado === "string" && i.resultado) {
          if (!/^[a-z][a-zA-Z0-9_]*$/.test(i.resultado)) err(`${d} › resultado`, "El nombre del resultado va en minúsculas (p. ej. alta)");
          despues.add(i.resultado);
        }
        for (const sr of subramasDe(i)) {
          const enError = sr.clave === "siError" || i.cmd === "siFalla";
          // «Por cada ficha» de un Procesar: #CAMPO es la ficha de la rejilla y vale «Modificar campo».
          const porCada = i.cmd === "procesarRejilla" && sr.clave === "cuerpo";
          const tp = porCada ? tablaProcesar(i) : null;
          // «Si guarda» de «Abrir ficha de la rejilla»: #CAMPO es el registro guardado (de la tabla de la rejilla).
          const guardada = i.cmd === "abrirFichaRejilla" && sr.clave === "siAcepta" ? tablaProcesar(i) : null;
          validarLista(sr.lista, `${d} › ${sr.clave}`, {
            ...e,
            ...(porCada ? { tabla: tp?.t ?? null, procesar: tp ?? { tabla: "", t: null } } : {}),
            ...(guardada ? { tabla: guardada.t } : {}),
            // Solo la subrama del bucle es bucle («Al terminar» y «Si falla» de un Procesar, no).
            enBucle: e.enBucle || (decl.bucle === true && sr.clave === "cuerpo"),
            resultados: sr.clave === "siError" ? new Set(e.resultados) : new Set(despues),
            errorDisponible: e.errorDisponible || enError,
          });
        }
        if ((i.cmd === "ejecutarProceso" || i.cmd === "enviarCorreo") && typeof i.resultado === "string" && i.resultado) e.resultados.add(i.resultado);
        // Tras «Si falla» el manejador sigue (como en Velneo): si lo de abajo usa lo que deja el comando, avisar.
        const siError = Array.isArray(i.siError) ? (i.siError as Instruccion[]).filter((x) => !x.desactivada) : [];
        const terminales = ["finalizar", "cancelar", "lanzarError", "cerrarSesion", "recargarPagina"];
        const deja = [...(decl.creaVariables ?? []).map((k) => i[k]), i.cmd === "ejecutarProceso" || i.cmd === "enviarCorreo" ? i.resultado : undefined].filter((x): x is string => typeof x === "string" && !!x);
        if (siError.length && deja.length && !terminales.includes(siError.at(-1)!.cmd)) {
          const siguientes = JSON.stringify(lista.slice(n + 1).filter((x) => !x.desactivada));
          const usadas = deja.filter((v) => new RegExp(`\\b${v}\\b`).test(siguientes));
          if (usadas.length)
            aviso(`${d} › siError`, `Tras «Si falla» el manejador sigue con la línea siguiente, que usa ${usadas.join(", ")}: si el comando falla, estará vacía. Pon «Finalizar» al final de «Si falla» si lo de abajo la necesita.`);
        }
      });
    }

    const tablaFormulario = esFormulario(p) && p.tabla ? (esquema?.tablas.find((t) => t.id === p.tabla) ?? null) : null;
    visitar(p.raiz, base, { formulario: esFormulario(p) && p.tabla ? { id: p.id, tabla: tablaFormulario } : null, roles: p.roles });
    // Lo que trae un formulario usado: sus nodos existen (para conexiones), pero se validan en el formulario.
    const registrarIncluidos = (n: Nodo) => {
      if (incluidos.has(n.id) && !infoNodo.has(n.id)) {
        const d = declaracion(n.tipo);
        infoNodo.set(n.id, { tipo: n.tipo, senales: d?.senales ?? [], tabla: null, subcontroles: new Set<string>(), donde: `${base} › ${n.id}` } as NonNullable<ReturnType<typeof infoNodo.get>>);
      }
      for (const h of n.hijos ?? []) registrarIncluidos(h);
    };
    registrarIncluidos(expandida.pagina.raiz);
    // Fichas del mismo registro repartidas en pestañas distintas: funciona (es el mismo registro y lo escrito se
    // conserva al cambiar de pestaña), pero cada ficha guarda lo suyo. Con un solo «Guardar» se pone la ficha fuera.
    {
      const fichas = new Map<string, { pestanas: string; pestana: string; id: string }[]>();
      const ver = (n: Nodo, enPestana: { pestanas: string; pestana: string } | null, padre: Nodo | null) => {
        const aqui = n.tipo === "pestana" && padre?.tipo === "pestanas" ? { pestanas: padre.id, pestana: n.id } : enPestana;
        const fuente = n.tipo === "formulario" ? (n.props as { fuente?: unknown } | undefined)?.fuente : undefined;
        if (typeof fuente === "string" && aqui) (fichas.get(fuente) ?? fichas.set(fuente, []).get(fuente)!).push({ ...aqui, id: n.id });
        if (n.tipo === "formulario") return; // lo de dentro de una ficha ya es esa ficha
        for (const h of n.hijos ?? []) ver(h, aqui, n);
      };
      ver(p.raiz, null, null);
      for (const [fuente, l] of fichas) {
        const porPestanas = new Map<string, Set<string>>();
        for (const x of l) (porPestanas.get(x.pestanas) ?? porPestanas.set(x.pestanas, new Set()).get(x.pestanas)!).add(x.pestana);
        for (const [pst, ts] of porPestanas) {
          if (ts.size < 2) continue;
          aviso(`${base} › ${pst}`, `Las fichas de «${fuente}» en las pestañas ${[...ts].join(", ")} son el mismo registro pero cada una guarda lo suyo. Para un solo «Guardar», pon las pestañas dentro de una ficha.`);
        }
      }
    }
    // Maquetación (LIENZO.md): tamaño y posición solo tienen efecto dentro de un layout (posición, en uno libre).
    const maquetacion = (n: Nodo, padre: Nodo | null, donde: string, ficha: Nodo | null = null) => {
      const tipoPadre = padre?.tipo === "layout" ? (((padre.props ?? {}) as { tipo?: string }).tipo ?? "vertical") : null;
      const pr = (n.props ?? {}) as Record<string, unknown>;
      // Tanda A (COMPONENTES-LOTE-V1.md): dónde tienen sentido el espaciador y la imagen de un campo.
      if (n.tipo === "espaciador") {
        if (tipoPadre === "rejilla" || tipoPadre === "libre") aviso(donde, `${n.id}: un espaciador no tiene efecto en un layout ${tipoPadre} (como en Velneo, solo en horizontales y verticales)`);
        else if (!tipoPadre && pr.tipo !== "fijo" && padre?.tipo !== "barraAcciones") aviso(donde, `${n.id}: un espaciador expandible solo empuja dentro de un layout horizontal o vertical`);
      }
      if (n.tipo === "imagen") {
        if ((pr.origen ?? "campo") === "campo") {
          if (!ficha) err(donde, `${n.id}: una imagen de un campo tiene que estar dentro de una ficha (o usa «Fichero de la app»)`);
          else if (!pr.campo) err(`${donde} › campo`, `${n.id}: falta el campo de la imagen`);
          else if (esquema) {
            const fuente = p.fuentes[String(((ficha.props ?? {}) as { fuente?: string }).fuente ?? "")] as { tabla?: string } | undefined;
            const def = esquema.tablas.find((t) => t.id === fuente?.tabla)?.campos.find((c) => c.id === pr.campo);
            if (def && def.tipo !== "imagen" && def.tipo !== "objeto") err(`${donde} › campo`, `${n.id}: ${def.id} es de tipo ${def.tipo}, no una imagen`);
          }
        } else if (typeof pr.recurso !== "string" || !pr.recurso) err(`${donde} › recurso`, `${n.id}: falta el fichero de la imagen`);
        else if (!/^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i.test(pr.recurso)) err(`${donde} › recurso`, `${n.id}: «${pr.recurso}» no es una ruta válida dentro de recursos/ (letras, números, - y _, y una extensión de imagen)`);
      }
      if (n.tipo === "aviso" && pr.textoAccion && !p.conexiones.some((x) => x.control === n.id && x.senal === "alPulsarAccion")) aviso(donde, "El botón del aviso no hace nada: conéctale un manejador a «Al pulsar la acción»");
      if (n.tamano && !tipoPadre) aviso(`${donde} › tamano`, `${n.id} no está dentro de un layout: su tamaño no tiene efecto`);
      if (n.posicion && tipoPadre !== "libre") aviso(`${donde} › posicion`, `${n.id} no está en un layout libre: su posición no tiene efecto`);
      if (n.tamano?.columnas && tipoPadre && tipoPadre !== "rejilla") aviso(`${donde} › tamano`, `${n.id}: «columnas que ocupa» solo vale en un layout de rejilla`);
      (n.hijos ?? []).forEach((h, i) => maquetacion(h, n, `${donde} › hijos[${i}]`, n.tipo === "formulario" ? n : ficha));
    };
    // Un formulario reutilizable con tabla es el contenido de una ficha de esa tabla.
    maquetacion(p.raiz, null, base, esFormulario(p) && p.tabla ? p.raiz : null);
    validarManejadores();
  }

  paginaActual = null;
  // Permisos por rol: lo que usan las páginas que VE ese rol (más lo que se usa fuera de páginas).
  if (esquema) {
    for (const rol of c.app.roles) {
      const perm = esquema.roles[rol.id];
      const donde = `app.json › roles › ${rol.id}`;
      if (!perm) {
        aviso(donde, `Sin permisos importados para este rol (velneo-esquema --rol ${rol.id}=${rol.apiKeyEnv})`);
        continue;
      }
      const ve = new Set(c.paginas.filter((p) => !esFormulario(p) && (!p.roles || p.roles.includes(rol.id))).map((p) => p.id));
      const suyo = usosDeRol(ve, porPagina, sinPagina);
      for (const t of suyo.tablas) if (!perm.tablas[t]?.includes("GET")) err(donde, `No puede leer la tabla ${t} (perfil de seguridad de la ruta)`);
      for (const pr of suyo.procesos) if (!perm.procesos.includes(pr)) err(donde, `No puede ejecutar el proceso ${pr}`);
      for (const b of suyo.busquedas) if (!perm.busquedas.includes(b)) err(donde, `No puede ejecutar la búsqueda ${b}`);
      for (const e of escrituras) {
        if (e.roles && !e.roles.includes(rol.id)) continue;
        if (e.pagina && !ve.has(e.pagina)) continue;
        const verbos = perm.tablas[e.tabla] ?? [];
        const nombres = { POST: "dar altas", PATCH: "modificar", DELETE: "eliminar" } as const;
        const pedidos: readonly ("POST" | "PATCH" | "DELETE")[] = e.verbos ?? ["POST", "PATCH", ...(e.eliminar ? (["DELETE"] as const) : [])];
        const faltan = pedidos.filter((v) => !verbos.includes(v as never));
        if (faltan.length) {
          err(
            donde,
            e.verbos
              ? `No puede ${faltan.map((x) => nombres[x]).join(", ")} en ${e.tabla} (${e.donde}). Revisa el perfil de seguridad o limita la página con roles`
              : `No puede ${faltan.map((x) => nombres[x]).join(", ")} en ${e.tabla} (formulario ${e.donde.split(" › ").at(-1)}). Revisa el perfil de seguridad o limita el formulario con roles`,
          );
        }
      }
    }
  }
  return { problemas: out, porPagina, sinPagina, escrituras };
}

/** Lo que usa un rol: lo de las páginas que ve más lo de fuera de páginas. */
export function usosDeRol(ve: ReadonlySet<string>, porPagina: ReadonlyMap<string, UsosVelneo>, sinPagina: UsosVelneo): UsosVelneo {
  const r: UsosVelneo = { tablas: new Set(sinPagina.tablas), procesos: new Set(sinPagina.procesos), busquedas: new Set(sinPagina.busquedas) };
  for (const id of ve) {
    const u = porPagina.get(id);
    if (!u) continue;
    u.tablas.forEach((x) => r.tablas.add(x));
    u.procesos.forEach((x) => r.procesos.add(x));
    u.busquedas.forEach((x) => r.busquedas.add(x));
  }
  return r;
}
