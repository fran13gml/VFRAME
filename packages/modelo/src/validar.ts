/**
 * Validador de una app contra su esquema.lock.json.
 * Devuelve problemas para mostrar en el editor (o en el runtime en desarrollo); no lanza.
 */
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import type { z } from "zod";
import { declaracion } from "./componentes.js";
import { App, Pagina, type Accion, type Fuente, type Nodo } from "./esquemas.js";
import { migrarApp, type AppCruda, type ResultadoMigracion } from "./migraciones.js";
import { segmentosRuta } from "./rutas.js";
import { formula, RAICES_CONTEXTO } from "./valores.js";

/** Primeros tramos de ruta que usa el propio runtime. */
export const RUTAS_RESERVADAS = ["entrar", "salir", "api", "_next"];

/** Variable que VFRAME rellena en los procesos con el usuario de la sesión. */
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
    const r = Pagina.safeParse(p.datos);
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
export function validarApp(c: AppCargada, esquema: EsquemaLock | null): Problema[] {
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
  if (!idsPagina.has(c.app.inicio)) err("app.json › inicio", `La página de inicio "${c.app.inicio}" no existe`);
  for (const m of c.app.navegacion?.menu ?? []) {
    if (!idsPagina.has(m.pagina)) err(`app.json › menú › ${m.id}`, `La página "${m.pagina}" no existe`);
  }
  for (const p of c.paginas) {
    const primera = p.ruta.split("/")[1];
    if (primera && RUTAS_RESERVADAS.includes(primera)) err(`paginas/${p.id}.json › ruta`, `La ruta /${primera} la usa VFRAME (${RUTAS_RESERVADAS.map((r) => "/" + r).join(", ")})`);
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
  for (const p of c.paginas) {
    const otra = rutas.get(p.ruta);
    if (otra) err(`paginas/${p.id}.json › ruta`, `Ruta ${p.ruta} repetida (también en ${otra})`);
    rutas.set(p.ruta, p.id);
  }

  // Permisos: lo que usa la app debe poder usarlo cada rol
  const usos = { tablas: new Set<string>(), procesos: new Set<string>(), busquedas: new Set<string>() };

  const campoExiste = (t: TablaEsquema, campo: string) => t.campos.some((x) => x.id === campo);
  /** Formularios que graban: tabla, si borran y qué roles los ven. */
  const escrituras: { tabla: string; eliminar: boolean; roles: string[] | undefined; donde: string }[] = [];

  for (const p of c.paginas) {
    const base = `paginas/${p.id}.json`;
    comprobarRoles(p.roles, `${base} › roles`);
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
        for (const v of Object.keys(f.variables)) {
          if (b && !b.variables.some((x) => x.id === v)) err(`${donde} › variables › ${v}`, `La búsqueda ${f.busqueda} no tiene la variable ${v}`);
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
    /** Contexto del recorrido: formulario abierto (su tabla) y roles heredados (para los permisos de escritura). */
    interface Contexto {
      formulario: { id: string; tabla: TablaEsquema | null } | null;
      roles: string[] | undefined;
    }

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
      const tablaCtx = ctx.formulario?.tabla ?? null;
      validarComunes(n, donde, decl.editable === true, tablaCtx);
      let hijo: Contexto = { ...ctx, roles };
      const props = decl.propiedades.safeParse(n.props ?? {});
      if (!props.success) {
        for (const i of props.error.issues) err([donde, "props", ...i.path.map(String)].join(" › "), i.message);
      } else if (n.tipo === "rejilla") {
        validarRejilla(props.data as RejillaProps, donde);
      } else if (n.tipo === "formulario") {
        hijo = { ...hijo, formulario: validarFormulario(props.data as FormularioProps, donde, ctx, roles, n.id) };
      } else if (n.tipo === "campo") {
        validarCampo(props.data as { campo: string }, donde, ctx);
      } else if (n.tipo === "boton" && !n.eventos?.alPulsar?.length) {
        aviso(donde, "El botón no hace nada: añade acciones en eventos › alPulsar");
      }
      if (n.hijos?.length && !decl.hijos) err(donde, `"${n.tipo}" no admite hijos`);
      for (const [ev, acciones] of Object.entries(n.eventos ?? {})) validarAcciones(acciones, `${donde} › eventos › ${ev}`, tablaCtx, new Set());
      for (const h of n.hijos ?? []) visitar(h, donde, hijo);
    };

    interface FormularioProps {
      fuente: string;
      valoresAlta: Record<string, unknown>;
      valoresModificacion: Record<string, unknown>;
      permitirEliminar: boolean;
      alGuardar: Accion[];
      alEliminar: Accion[];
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
      validarAcciones(pr.alGuardar, `${donde} › alGuardar`, t, new Set());
      validarAcciones(pr.alEliminar, `${donde} › alEliminar`, t, new Set());
      if (pr.alEliminar.length > 0 && !pr.permitirEliminar) aviso(`${donde} › alEliminar`, "No se usa: permitirEliminar está desactivado");
      for (const prop of ["valoresAlta", "valoresModificacion"] as const) {
        for (const [campo, v] of Object.entries(pr[prop])) {
          const d = `${donde} › ${prop} › ${campo}`;
          if (t) {
            const c = t.campos.find((x) => x.id === campo);
            if (!c) err(d, `${t.id}.${campo} no existe`);
            else if (c.calculado) err(d, `${t.id}.${campo} es calculado: no se puede grabar`);
          }
          validarValor(v, d, t, new Set());
        }
      }
      return { id, tabla: t };
    }

    function validarCampo(pr: { campo: string }, donde: string, ctx: Contexto) {
      if (!ctx.formulario) {
        err(donde, "Un campo tiene que ir dentro de un formulario");
        return;
      }
      const t = ctx.formulario.tabla;
      if (!t) return;
      const c = t.campos.find((x) => x.id === pr.campo);
      if (!c) err(`${donde} › props › campo`, `${t.id}.${pr.campo} no existe`);
      else if (c.calculado) aviso(`${donde} › props › campo`, `${t.id}.${pr.campo} es calculado: se muestra pero no se graba`);
      else if (TIPOS_SOLO_LECTURA.has(c.tipo)) aviso(`${donde} › props › campo`, `${t.id}.${pr.campo} es de tipo ${c.tipo}: de momento se muestra sin editar`);
    }

    interface RejillaProps {
      fuente: string;
      columnas: (string | { campo: string })[];
      accionesFila: { id: string; alPulsar: Accion[]; roles?: string[]; visibleSi?: string; activoSi?: string }[];
    }
    function validarRejilla(pr: RejillaProps, donde: string) {
      const f = p.fuentes[pr.fuente];
      if (!f) {
        err(`${donde} › props › fuente`, `La fuente "${pr.fuente}" no existe en la página`);
        return;
      }
      if (f.tipo === "registro") err(`${donde} › props › fuente`, `Una rejilla necesita una fuente de lista o búsqueda, no "${f.tipo}"`);
      const t = tablaDeFuente.get(pr.fuente);
      for (const col of pr.columnas) {
        const campo = typeof col === "string" ? col : col.campo;
        if (t && !campoExiste(t, campo)) err(`${donde} › columnas`, `${t.id}.${campo} no existe`);
      }
      for (const a of pr.accionesFila) {
        const da = `${donde} › accionesFila › ${a.id}`;
        comprobarRoles(a.roles, `${da} › roles`);
        if (a.visibleSi) validarCondicion(a.visibleSi, `${da} › visibleSi`, t ?? null);
        if (a.activoSi) validarCondicion(a.activoSi, `${da} › activoSi`, t ?? null);
        validarAcciones(a.alPulsar, da, t ?? null, new Set());
      }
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

    function validarValor(v: unknown, donde: string, tablaFila: TablaEsquema | null, resultados: Set<string>) {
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
          if (esquema) err(donde, `#${c}: los campos solo existen dentro de una rejilla con fuente de tabla`);
        } else if (!campoExiste(tablaFila, campo!)) err(donde, `#${c}: ${tablaFila.id}.${campo} no existe`);
        else if (resto.length) aviso(donde, `#${c}: leer campos de un maestro aún no está disponible (la API no navega punteros)`);
      }
      for (const n of f.dependencias.variables) {
        if (!c.app.sesion?.variables[n]) err(donde, `$${n}: variable de sesión no declarada en app.json › sesion › variables`);
      }
      for (const c of f.dependencias.contexto) {
        const [raiz, primero, segundo] = c.split(".");
        if (raiz === "usuario") {
          if (!["usuario.rol", "usuario.id", "usuario.nombre"].includes(c)) err(donde, `${c}: el usuario tiene rol, id y nombre`);
        } else if (!(RAICES_CONTEXTO as readonly string[]).includes(raiz!) || raiz === "estado") {
          const pista = tablaFila && !c.includes(".") && campoExiste(tablaFila, c) ? ` ¿Querías decir #${c}?` : "";
          err(donde, `"${c}" no es nada conocido: usa #CAMPO, $VARIABLE, param.x, resultado.x o error.x.${pista}`);
        } else if (raiz === "resultado") {
          if (!primero || !resultados.has(primero)) err(donde, `No hay ningún proceso anterior con resultado "${primero ?? ""}"`);
          else if (segundo !== "variables" && segundo !== "valor") err(donde, `Usa resultado.${primero}.variables.X o resultado.${primero}.valor`);
        } else if (raiz === "param") {
          const nombres = [...p.ruta.matchAll(/:([a-z0-9_]+)/gi)].map((m) => m[1]);
          if (!primero || !nombres.includes(primero)) err(donde, `La ruta ${p.ruta} no tiene el parámetro :${primero ?? ""}`);
        }
      }
    }

    function validarAcciones(acciones: Accion[], donde: string, tablaFila: TablaEsquema | null, resultados: Set<string>) {
      acciones.forEach((a, i) => {
        const d = `${donde} › ${i + 1}:${a.accion}`;
        switch (a.accion) {
          case "ejecutarProceso": {
            if (!a.proceso) {
              err(d, "Elige el proceso que lanza esta acción");
              break;
            }
            usos.procesos.add(a.proceso);
            const pr = procesos.get(a.proceso);
            if (esquema && !pr) err(d, `El proceso ${a.proceso} no existe, es privado o no tiene acceso web`);
            if (a.argumentos && VARIABLE_USUARIO in a.argumentos) err(`${d} › argumentos › ${VARIABLE_USUARIO}`, `${VARIABLE_USUARIO} lo rellena VFRAME con el usuario de la sesión: quítalo de los argumentos`);
            for (const [k, v] of Object.entries(a.argumentos ?? {})) {
              if (pr && !pr.variables.some((x) => x.id === k)) err(`${d} › argumentos › ${k}`, `${a.proceso} no tiene la variable ${k}`);
              validarValor(v, `${d} › argumentos › ${k}`, tablaFila, resultados);
            }
            const despues = new Set(resultados);
            if (a.resultado) despues.add(a.resultado);
            if (a.siOk) validarAcciones(a.siOk, `${d} › siOk`, tablaFila, despues);
            if (a.siError) validarAcciones(a.siError, `${d} › siError`, tablaFila, resultados);
            if (a.resultado) resultados.add(a.resultado);
            break;
          }
          case "aviso":
            validarValor(a.texto, `${d} › texto`, tablaFila, resultados);
            break;
          case "refrescar":
            for (const f of a.fuentes ?? []) if (!p.fuentes[f]) err(d, `La fuente "${f}" no existe en la página`);
            break;
          case "navegar":
            if (!a.pagina) err(d, "Elige a qué página lleva esta acción");
            else if (!idsPagina.has(a.pagina)) err(d, `La página "${a.pagina}" no existe`);
            else {
              const destino = c.paginas.find((x) => x.id === a.pagina)!;
              for (const seg of segmentosRuta(destino.ruta)) {
                if (seg.parametro && !seg.opcional && !(a.parametros && seg.parametro in a.parametros)) {
                  err(d, `La página "${a.pagina}" (${destino.ruta}) necesita el parámetro "${seg.parametro}"`);
                }
              }
            }
            for (const [k, v] of Object.entries(a.parametros ?? {})) validarValor(v, `${d} › parametros › ${k}`, tablaFila, resultados);
            break;
        }
      });
    }

    visitar(p.raiz, base, { formulario: null, roles: p.roles });
  }

  // Permisos por rol
  if (esquema) {
    for (const rol of c.app.roles) {
      const perm = esquema.roles[rol.id];
      const donde = `app.json › roles › ${rol.id}`;
      if (!perm) {
        aviso(donde, `Sin permisos importados para este rol (velneo-esquema --rol ${rol.id}=${rol.apiKeyEnv})`);
        continue;
      }
      for (const t of usos.tablas) if (!perm.tablas[t]?.includes("GET")) err(donde, `No puede leer la tabla ${t} (perfil de seguridad de la ruta)`);
      for (const pr of usos.procesos) if (!perm.procesos.includes(pr)) err(donde, `No puede ejecutar el proceso ${pr}`);
      for (const b of usos.busquedas) if (!perm.busquedas.includes(b)) err(donde, `No puede ejecutar la búsqueda ${b}`);
      for (const e of escrituras) {
        if (e.roles && !e.roles.includes(rol.id)) continue;
        const verbos = perm.tablas[e.tabla] ?? [];
        const faltan = [["POST", "dar altas"], ["PATCH", "modificar"], ...(e.eliminar ? [["DELETE", "eliminar"]] : [])].filter(([v]) => !verbos.includes(v as never));
        if (faltan.length) err(donde, `No puede ${faltan.map((x) => x[1]).join(", ")} en ${e.tabla} (formulario ${e.donde.split(" › ").at(-1)}). Revisa el perfil de seguridad o limita el formulario con roles`);
      }
    }
  }
  return out;
}
