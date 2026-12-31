"use server";
/**
 * Acciones de servidor de las fichas: guardar y eliminar. Solo graban (con permisos, campos y valores fijos
 * decididos aquí con la definición); lo que pasa antes y después lo hacen los manejadores conectados a las
 * señales de la ficha (antesDeGuardar, alGuardar…), que se ejecutan en el navegador.
 */
import { codigoError, mensajeError } from "@/lib/errores";
import { VelneoError, type ClienteVelneo, type Registro } from "@velneo-builder/conector";
import { caminoA, encajarRuta, estadoNodo, evaluarValor, RAIZ, type ContextoValores, type EstadoPadre, type Fuente, type Nodo, type Pagina, type ValorExpresion, contextosDePagina } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { camposDeFormulario, grabacionConcurrente, mismoValor, prepararGrabacion, valoresFijos } from "@/lib/fichas";
import { sesionActual, type SesionActual } from "@/lib/sesion";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";
import { camposUsados } from "@/lib/datos";
import { maestrosUsados } from "@velneo-builder/modelo";
import { resolverMaestros } from "@/lib/maestros";
import { convertir } from "@/lib/fichas";
import { buscarOpciones, propsBuscador, propsDeNodo, valorPermitido, type Opcion } from "@/lib/opciones";
import { columnasVista, propsLineas, valorEnlaceDe } from "@/lib/lineas";
import { grabarCambios } from "@/lib/comandos-datos";
import { limites, textoEspera } from "@/lib/limites";

/** Al navegador solo vuelve lo que la página usa del registro (más su clave), con los campos de maestros (#FAM.NAME). */
async function recortarConMaestros(c: Contexto, velneo: ClienteVelneo, fuente: string, tabla: string, r: Registro | null): Promise<Registro | null> {
  if (!r) return r;
  const rutas = maestrosUsados(c.pagina).get(fuente);
  if (!rutas?.size) return recortar(c, fuente, tabla, r);
  const copia = { ...r } as Record<string, unknown>;
  await resolverMaestros(velneo, c.app, tabla, [copia], rutas);
  const base = recortar(c, fuente, tabla, r) as Record<string, unknown>;
  for (const ruta of rutas) base[ruta] = copia[ruta] ?? null;
  return base as Registro;
}

function recortar(c: Contexto, fuente: string, tabla: string, r: Registro | null): Registro | null {
  if (!r) return r;
  const usados = camposUsados(c.pagina).get(fuente) ?? new Set<string>();
  const clave = campoClave(tablaEsquema(c.app, tabla));
  return Object.fromEntries(Object.entries(r).filter(([k]) => k === "_dir" || k === clave || usados.has(k))) as Registro;
}

export interface Aviso {
  tipo: "exito" | "info" | "aviso" | "error";
  texto: string;
  /** Si el aviso es de un campo: su nodo y el mensaje corto, para enseñarlo junto al campo. */
  nodo?: string;
  mensaje?: string;
}

/** Resultado de guardar o eliminar: el registro (tras grabar, o el borrado) o los avisos de por qué no. */
export type RespuestaFicha =
  | { ok: true; registro: Registro | null; sinCambios?: boolean }
  | { ok: false; avisos: Aviso[]; conflictos?: ConflictoFicha[] };

/** Conflicto de concurrencia, listo para enseñar (valores ya en texto). */
export interface ConflictoFicha {
  campo: string;
  etiqueta: string;
  antes: string;
  suyo: string;
  tuyo: string;
}

const fallo = (texto: string): RespuestaFicha => ({ ok: false, avisos: [{ tipo: "error", texto }] });

const mensajeVelneo = mensajeError;

interface Contexto {
  app: AppEnEjecucion;
  pagina: Pagina;
  camino: Nodo[];
  nodo: Nodo;
  sesion: SesionActual;
  rol: string;
  /** Contexto de fórmulas de la página (parámetros de la URL del navegador, re-encajados en el servidor). */
  valores: ContextoValores & { usuario: { rol: string; id: string; nombre: string } };
}

/** Localiza página y nodo, comprueba la sesión y reconstruye los parámetros de la página desde su URL. */
async function contexto(datos: FormData, tipo: string | readonly string[]): Promise<Contexto | string> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return "La app tiene errores de definición";
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === datos.get("pagina"));
  const camino = pagina ? caminoA(pagina.raiz, String(datos.get("nodo"))) : null;
  const nodo = camino?.at(-1);
  if (!pagina || !camino || !nodo || !(typeof tipo === "string" ? nodo.tipo === tipo : tipo.includes(nodo.tipo))) return "Acción no encontrada";
  const sesion = await sesionActual(app);
  if (!sesion) return "Tu sesión ha caducado. Vuelve a entrar";
  const param = encajarRuta(pagina.ruta, String(datos.get("camino") ?? "")) ?? {};
  const rol = sesion.usuario.rol;
  return {
    app,
    pagina,
    camino,
    nodo,
    sesion,
    rol,
    valores: { param, usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria, contextosDatos: contextosDePagina(app.app, pagina) },
  };
}

/** Estado heredado por el nodo final del camino; null si el rol no puede verlo (seguridad). */
function estadoDelCamino(c: Contexto): EstadoPadre | null {
  let padre: EstadoPadre = { ...RAIZ, roles: c.pagina.roles };
  for (const n of c.camino) {
    const e = estadoNodo(n, padre, c.valores);
    if (!e.permitido || !e.visible) return null;
    padre = { roles: e.roles, activo: e.activo, soloLectura: e.soloLectura };
  }
  return padre;
}

// ---------------------------------------------------------------- fichas

interface Ficha {
  fuente: Extract<Fuente, { tipo: "registro" }>;
  /** Clave del registro (vacía = alta). */
  clave: { partes: Record<string, string | number> } | { dir: number } | null;
}

function fichaDe(c: Contexto): Ficha | string {
  const fuente = c.pagina.fuentes[String(c.nodo.props?.fuente)];
  if (!fuente || fuente.tipo !== "registro") return "La ficha no tiene una fuente de registro";
  const valor = evaluarValor(fuente.clave, c.valores);
  if (valor === null || valor === "") return { fuente, clave: null };
  const campo = fuente.campoClave ?? campoClave(tablaEsquema(c.app, fuente.tabla));
  return { fuente, clave: campo ? { partes: { [campo]: valor as string | number } } : { dir: Number(valor) } };
}

/** Lo que el usuario vio al abrir la ficha (lo manda el navegador; solo sirve para detectar conflictos). */
function leerOriginal(datos: FormData): Record<string, unknown> | null {
  const t = datos.get("__original");
  if (typeof t !== "string" || !t || t.length > 200_000) return null;
  try {
    const v = JSON.parse(t) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const textoValor = (v: unknown): string => (v === null || v === undefined || v === "" ? "—" : v === true ? "Sí" : v === false ? "No" : String(v));

export async function guardarFormulario(datos: FormData): Promise<RespuestaFicha> {
  const c = await contexto(datos, "formulario");
  if (typeof c === "string") return fallo(c);
  const padre = estadoDelCamino(c);
  if (!padre) return fallo("No tienes permiso para esta ficha");
  if (padre.soloLectura || !padre.activo) return fallo("Esta ficha es de solo lectura");
  const ficha = fichaDe(c);
  if (typeof ficha === "string") return fallo(ficha);
  const tabla = tablaEsquema(c.app, ficha.fuente.tabla);
  const velneo = clienteVelneo(c.app, c.rol, c.valores);

  try {
    // Registro actual (para comparar, para las condiciones y para saber que existe).
    let actual: Registro | null = null;
    if (ficha.clave) {
      try {
        actual = await velneo.tablas.leer(ficha.fuente.tabla, ficha.clave);
      } catch (e) {
        if (e instanceof VelneoError && e.status === 404) return fallo("Este registro ya no existe: otra persona lo ha eliminado mientras lo editabas");
        throw e;
      }
    }
    const campos = camposDeFormulario(c.nodo, padre, tabla, { ...c.valores, fila: actual ?? {} });
    const leer = (campo: string) => {
      const v = datos.get(`c:${campo}`);
      return typeof v === "string" ? v : null;
    };
    const presente = (campo: string) => datos.get(`p:${campo}`) === "1";
    const g = actual
      ? grabacionConcurrente(campos, leer, presente, actual, leerOriginal(datos), new Set(String(datos.get("__forzar") ?? "").split(",").filter(Boolean)))
      : { ...prepararGrabacion(campos, leer, presente, null), conflictos: [] };
    if (g.errores.length) return { ok: false, avisos: g.errores.map((texto, i) => ({ tipo: "error" as const, texto, ...("porCampo" in g && g.porCampo?.[i] ? g.porCampo[i] : {}) })) };
    if (g.conflictos.length)
      return {
        ok: false,
        avisos: [{ tipo: "aviso" as const, texto: "Otra persona ha cambiado este registro mientras lo editabas. No se ha guardado nada." }],
        conflictos: g.conflictos.map((x) => ({ campo: x.campo, etiqueta: x.etiqueta, antes: textoValor(x.antes), suyo: textoValor(x.suyo), tuyo: textoValor(x.tuyo) })),
      };
    // Combos y opciones: lo elegido tiene que ser una de las opciones que se ofrecen (con lo que queda en la ficha).
    const fila = { ...(actual ?? {}), ...g.cambios };
    for (const cf of campos) {
      const prOp = propsDeNodo(c.app, cf.nodo);
      if (!prOp || !(cf.campo in g.cambios)) continue;
      const v = g.cambios[cf.campo];
      // En un número, 0 es «sin elegir» (puntero vacío).
      const elegido = v === null || v === undefined || (cf.def?.tipo === "numero" && v === 0) ? "" : String(v);
      const ok = await valorPermitido(c.app, prOp, c.rol, { ...c.valores, fila }, elegido);
      if (!ok) return { ok: false, avisos: [{ tipo: "error", texto: `${cf.etiqueta}: lo elegido no es una de las opciones`, nodo: cf.nodo.id, mensaje: "lo elegido no es una de las opciones" }] };
    }

    if (ficha.clave && Object.keys(g.cambios).length === 0) return { ok: true, registro: await recortarConMaestros(c, velneo, String(c.nodo.props?.fuente), ficha.fuente.tabla, actual), sinCambios: true };
    // Valores que pone el servidor (quién da el alta o modifica, empresa…): ganan a lo escrito por el usuario.
    const mapa = (c.nodo.props?.[ficha.clave ? "valoresModificacion" : "valoresAlta"] as Record<string, ValorExpresion> | undefined) ?? {};
    const fijos = valoresFijos(mapa, tabla, { ...c.valores, fila: actual ?? {} });
    if (fijos.errores.length) return { ok: false, avisos: fijos.errores.map((texto) => ({ tipo: "error" as const, texto })) };
    const cambios = { ...g.cambios, ...fijos.cambios };

    let registro: Registro;
    if (!ficha.clave) {
      const r = await velneo.tablas.crear(ficha.fuente.tabla, cambios);
      registro = r.registro;
    } else {
      await velneo.tablas.modificar(ficha.fuente.tabla, ficha.clave, cambios);
      // PATCH no devuelve la ficha: se relee para ver lo que calcularon los triggers.
      registro = await velneo.tablas.leer(ficha.fuente.tabla, ficha.clave);
    }
    return { ok: true, registro: await recortarConMaestros(c, velneo, String(c.nodo.props?.fuente), ficha.fuente.tabla, registro) };
  } catch (e) {
    return fallo(mensajeVelneo(e, "No se pudo guardar"));
  }
}

export async function eliminarFormulario(datos: FormData): Promise<RespuestaFicha> {
  const c = await contexto(datos, "formulario");
  if (typeof c === "string") return fallo(c);
  if (c.nodo.props?.permitirEliminar !== true) return fallo("Esta ficha no permite eliminar");
  const padre = estadoDelCamino(c);
  if (!padre) return fallo("No tienes permiso para esta ficha");
  // Eliminar exige poder editar la ficha (rolesEdicion / soloLecturaSi del formulario).
  const ef = estadoNodo(c.nodo, padre, c.valores);
  if (ef.soloLectura || !ef.activo) return fallo("No puedes eliminar desde esta ficha");
  const ficha = fichaDe(c);
  if (typeof ficha === "string") return fallo(ficha);
  if (!ficha.clave) return fallo("No hay ningún registro que eliminar");
  const velneo = clienteVelneo(c.app, c.rol, c.valores);
  try {
    const registro = await velneo.tablas.leer(ficha.fuente.tabla, ficha.clave);
    await velneo.tablas.eliminar(ficha.fuente.tabla, ficha.clave);
    return { ok: true, registro: recortar(c, String(c.nodo.props?.fuente), ficha.fuente.tabla, registro) };
  } catch (e) {
    return fallo(mensajeVelneo(e, "No se pudo eliminar"));
  }
}

// ---------------------------------------------------------------- combos y opciones

export type RespuestaOpciones = { ok: true; opciones: Opcion[]; hayMas: boolean } | { ok: false; mensaje: string };

/**
 * Opciones de un combo (al escribir, o cuando cambia un campo de la ficha del que dependen). Del navegador solo
 * llegan lo escrito y los valores de la ficha (de los campos de su tabla, convertidos a su tipo); el origen, los
 * filtros y la tabla salen de la definición.
 */
export async function opcionesControl(e: { pagina: string; nodo: string; camino: string; texto?: string; valor?: string; ficha?: Record<string, unknown>; columna?: number }): Promise<RespuestaOpciones> {
  const datos = new FormData();
  datos.set("pagina", String(e.pagina));
  datos.set("nodo", String(e.nodo));
  datos.set("camino", String(e.camino ?? ""));
  const c = await contexto(datos, ["combo", "opciones", "buscadorMaestro", "subrejilla", "filtros"]);
  if (typeof c === "string") return { ok: false, mensaje: c };
  if (!estadoDelCamino(c)) return { ok: false, mensaje: "No tienes permiso" };
  // La ficha que lo contiene: su tabla dice qué valores del navegador se aceptan.
  const form = [...c.camino].reverse().find((n) => n.tipo === "formulario");
  const fuente = form ? c.pagina.fuentes[String(form.props?.fuente)] : undefined;
  const tabla = fuente && fuente.tipo === "registro" ? tablaEsquema(c.app, fuente.tabla) : undefined;
  const fila: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e.ficha ?? {})) {
    const def = tabla?.campos.find((x) => x.id === k);
    if (!def) continue;
    const r = convertir(def, v === null || v === undefined ? null : String(v));
    if (r.ok) fila[k] = r.valor;
  }
  const texto = typeof e.texto === "string" ? e.texto.slice(0, 100) : "";
  try {
    const pr = propsDeNodo(c.app, c.nodo, typeof e.columna === "number" ? e.columna : undefined);
    if (!pr) return { ok: false, mensaje: "Ese control no ofrece opciones" };
    const r = await buscarOpciones(c.app, pr, c.rol, { ...c.valores, fila }, e.valor !== undefined ? { valor: String(e.valor) } : { texto });
    return { ok: true, ...r };
  } catch (x) {
    return { ok: false, mensaje: mensajeVelneo(x, "No se pudieron cargar las opciones") };
  }
}

// ---------------------------------------------------------------- líneas (subrejilla)

export type RespuestaLinea = { ok: true } | { ok: false; mensaje: string; conflicto?: boolean };

/** Contexto de unas líneas: el nodo, su estado (permisos) y la cabecera leída en el servidor. */
async function contextoLineas(e: { pagina: string; nodo: string; camino: string }) {
  const datos = new FormData();
  datos.set("pagina", String(e.pagina));
  datos.set("nodo", String(e.nodo));
  datos.set("camino", String(e.camino ?? ""));
  const c = await contexto(datos, "subrejilla");
  if (typeof c === "string") return c;
  const estado = estadoDelCamino(c);
  if (!estado) return "No tienes permiso para estas líneas";
  if (estado.soloLectura || !estado.activo) return "Estas líneas son de solo lectura";
  const form = [...c.camino].reverse().find((n) => n.tipo === "formulario");
  if (!form) return "Las líneas no están dentro de una ficha";
  const ficha = fichaDe({ ...c, nodo: form });
  if (typeof ficha === "string") return ficha;
  if (!ficha.clave) return "Guarda la ficha antes de añadir líneas";
  const velneo = clienteVelneo(c.app, c.rol, c.valores);
  const cabecera = await velneo.tablas.leer(ficha.fuente.tabla, ficha.clave);
  const pr = propsLineas(c.nodo);
  const ctx = { ...c.valores, fila: cabecera };
  const enlace = valorEnlaceDe(pr, ctx);
  if (enlace === null) return "Guarda la ficha antes de añadir líneas";
  const tabla = tablaEsquema(c.app, pr.tabla);
  const clave = campoClave(tabla) ?? "ID";
  return { c, pr, ctx, enlace, tabla, clave, velneo };
}

/** Lee una línea y comprueba que es de ESTA cabecera (seguridad: no se tocan líneas ajenas). */
async function lineaPropia(x: Exclude<Awaited<ReturnType<typeof contextoLineas>>, string>, claveLinea: string) {
  const def = x.tabla?.campos.find((f) => f.id === x.clave);
  const valor = def?.tipo === "numero" ? Number(claveLinea) : claveLinea;
  const partes = { partes: { [x.clave]: valor as string | number } };
  const l = await x.velneo.tablas.leer(x.pr.tabla, partes);
  if (String(l[x.pr.campoEnlace] ?? "") !== String(x.enlace)) return null;
  return { l, partes };
}

/**
 * Guarda una línea (alta si no trae clave). Del navegador solo cuentan los valores de las columnas editables;
 * el enlace con la cabecera y los «valores al añadir» los pone el servidor.
 */
export async function guardarLinea(e: {
  pagina: string;
  nodo: string;
  camino: string;
  clave?: string | null;
  valores: Record<string, string>;
  /** Valores (texto) al empezar a editar: solo se graba lo que el usuario cambió y se avisa si otra persona lo cambió. */
  originales?: Record<string, string>;
  /** El usuario ya vio el conflicto y se queda con lo suyo. */
  forzar?: boolean;
}): Promise<RespuestaLinea> {
  try {
    const x = await contextoLineas(e);
    if (typeof x === "string") return { ok: false, mensaje: x };
    const alta = !e.clave;
    if (alta && !x.pr.permitirAlta) return { ok: false, mensaje: "Estas líneas no permiten añadir" };
    if (!alta && !x.pr.permitirEditar) return { ok: false, mensaje: "Estas líneas no se pueden editar" };
    const cambios: Record<string, string | number | boolean | null> = {};
    const errores: string[] = [];
    const conflictos: string[] = [];
    let actual: Registro | null = null;
    let partes: { partes: Record<string, string | number> } | null = null;
    if (!alta) {
      const p = await lineaPropia(x, String(e.clave));
      if (!p) return { ok: false, mensaje: "Esa línea ya no existe (¿la ha eliminado otra persona?)", conflicto: true };
      actual = p.l;
      partes = p.partes;
    }
    for (const col of columnasVista(x.tabla, x.pr)) {
      if (!col.editable || !(col.campo in (e.valores ?? {}))) continue;
      const def = x.tabla?.campos.find((f) => f.id === col.campo);
      if (!def) continue;
      const r = convertir(def, String(e.valores[col.campo] ?? ""));
      if (!r.ok) {
        errores.push(`${col.titulo}: ${r.mensaje}`);
        continue;
      }
      // Puntero a un maestro: tiene que existir (y el 0 de un número es «vacío»).
      const cfg = x.pr.columnas.find((c) => c.campo === col.campo);
      if (cfg?.buscarEn && r.valor !== null && r.valor !== "" && r.valor !== 0) {
        const ok = await valorPermitido(x.c.app, propsBuscador(x.c.app, { props: cfg.buscarEn }), x.c.rol, x.ctx, String(r.valor));
        if (!ok) {
          errores.push(`${col.titulo}: no existe`);
          continue;
        }
      }
      if (alta) {
        if (r.valor !== null && r.valor !== "") cambios[col.campo] = r.valor;
        continue;
      }
      const ahora = actual?.[col.campo] ?? null;
      const orig = e.originales && col.campo in e.originales ? convertir(def, String(e.originales[col.campo] ?? "")) : null;
      // Con lo que el usuario vio: si no lo tocó, no se envía (aunque otra persona lo haya cambiado).
      const antes = orig?.ok ? orig.valor : ahora;
      if (mismoValor(def, r.valor, antes) || mismoValor(def, r.valor, ahora)) continue;
      if (!mismoValor(def, antes, ahora) && !e.forzar) conflictos.push(`${col.titulo} (ahora: ${ahora === null || ahora === "" ? "—" : String(ahora)})`);
      cambios[col.campo] = r.valor;
    }
    if (errores.length) return { ok: false, mensaje: errores.join(" · ") };
    if (conflictos.length)
      return { ok: false, conflicto: true, mensaje: `Otra persona ha cambiado esta línea mientras la editabas: ${conflictos.join(", ")}. Pulsa Guardar otra vez para quedarte con lo tuyo, o Esc para dejarla como está.` };
    if (alta) {
      const fijos = valoresFijos(x.pr.valoresAlta, x.tabla, x.ctx);
      if (fijos.errores.length) return { ok: false, mensaje: fijos.errores.join(" · ") };
      await x.velneo.tablas.crear(x.pr.tabla, { ...cambios, ...fijos.cambios, [x.pr.campoEnlace]: x.enlace });
    } else if (Object.keys(cambios).length) await x.velneo.tablas.modificar(x.pr.tabla, partes!, cambios);
    return { ok: true };
  } catch (err) {
    return { ok: false, mensaje: mensajeVelneo(err, "No se pudo guardar la línea") };
  }
}

export async function eliminarLinea(e: { pagina: string; nodo: string; camino: string; clave: string }): Promise<RespuestaLinea> {
  try {
    const x = await contextoLineas(e);
    if (typeof x === "string") return { ok: false, mensaje: x };
    if (!x.pr.permitirEliminar) return { ok: false, mensaje: "Estas líneas no permiten eliminar" };
    const p = await lineaPropia(x, String(e.clave));
    if (!p) return { ok: false, mensaje: "Esa línea ya no existe (¿la ha eliminado otra persona?)" };
    await x.velneo.tablas.eliminar(x.pr.tabla, p.partes);
    return { ok: true };
  } catch (err) {
    return { ok: false, mensaje: mensajeVelneo(err, "No se pudo eliminar la línea") };
  }
}

// ---------------------------------------------------------------- rejilla: «Modificar campo…» en bloque

export type RespuestaEnBloque = { ok: true; hechas: number } | { ok: false; mensaje: string };

/**
 * «Modificar campo…» del usuario sobre las filas seleccionadas (AUDITORIA-COMANDOS.md §2.1, Modificar campo de vClient).
 * Seguridad: la rejilla tiene que ofrecer ESE campo (modificarEnBloque) al rol (rolesModificanEnBloque) y el rol
 * ver la rejilla; tabla y tipo del campo salen de la definición y del esquema; perfil de Velneo, reglas de datos y
 * auditoría como cualquier escritura. Hasta 500 filas; el bloque cuenta como una escritura para el límite.
 */
export async function modificarEnBloque(e: { pagina: string; nodo: string; camino: string; campo: string; valor: string; claves: unknown[] }): Promise<RespuestaEnBloque> {
  const d = new FormData();
  d.set("pagina", String(e.pagina));
  d.set("nodo", String(e.nodo));
  d.set("camino", String(e.camino));
  const c = await contexto(d, "rejilla");
  if (typeof c === "string") return { ok: false, mensaje: c };
  if (!estadoDelCamino(c)) return { ok: false, mensaje: "No tienes permiso para esa rejilla" };
  const pr = (c.nodo.props ?? {}) as { fuente?: string; modificarEnBloque?: string[]; rolesModificanEnBloque?: string[] };
  if (!pr.modificarEnBloque?.includes(e.campo)) return { ok: false, mensaje: "Ese campo no se puede modificar desde la rejilla" };
  if (pr.rolesModificanEnBloque?.length && !pr.rolesModificanEnBloque.includes(c.rol)) return { ok: false, mensaje: "Tu rol no puede modificar en bloque" };
  const fuente = c.pagina.fuentes[String(pr.fuente)];
  if (!fuente || fuente.tipo !== "lista") return { ok: false, mensaje: "La rejilla no es de una tabla" };
  const t = tablaEsquema(c.app, fuente.tabla);
  const def = t?.campos.find((x) => x.id === e.campo);
  if (!t || !def) return { ok: false, mensaje: `${fuente.tabla} no tiene el campo ${e.campo}` };
  if (def.calculado) return { ok: false, mensaje: `${e.campo} es un campo calculado` };
  if (def.rellenaVelneo) return { ok: false, mensaje: `${e.campo} lo escribe Velneo (${def.rellenaVelneo})` };
  const conv = convertir(def, typeof e.valor === "string" ? e.valor.slice(0, 2000) : "");
  if (!conv.ok) return { ok: false, mensaje: `${def.nombre || e.campo}: ${conv.mensaje}` };
  const vistas = new Map<string, string | number>();
  for (const k of Array.isArray(e.claves) ? e.claves : []) if ((typeof k === "string" && k) || typeof k === "number") vistas.set(String(k), k);
  const claves = [...vistas.values()];
  if (!claves.length) return { ok: false, mensaje: "No hay filas seleccionadas" };
  if (claves.length > 500) return { ok: false, mensaje: "Como mucho 500 filas de una vez" };
  const permiso = limites.escrituras.intentar(`${c.app.app.id}|${c.sesion.usuario.id || `rol:${c.rol}`}`);
  if (!permiso.ok) return { ok: false, mensaje: `Demasiadas escrituras seguidas. Espera ${textoEspera(permiso.esperaSegundos)}` };
  try {
    const r = await grabarCambios(clienteVelneo(c.app, c.rol, c.valores, { enBloque: true }), c.app.esquema?.tablas ?? [], fuente.tabla, claves.map((clave) => ({ clave, valores: { [e.campo]: conv.valor as string | number | boolean | null } })));
    return { ok: true, hechas: r.hechas };
  } catch (x) {
    return { ok: false, mensaje: mensajeError(x, "No se pudo modificar") };
  }
}
