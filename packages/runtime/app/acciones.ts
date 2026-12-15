"use server";
/**
 * Acciones de servidor de las fichas: guardar y eliminar. Solo graban (con permisos, campos y valores fijos
 * decididos aquí con la definición); lo que pasa antes y después lo hacen los manejadores conectados a las
 * señales de la ficha (antesDeGuardar, alGuardar…), que se ejecutan en el navegador.
 */
import { VelneoError, type Registro } from "@velneo-builder/conector";
import { caminoA, encajarRuta, estadoNodo, evaluarValor, RAIZ, type ContextoValores, type EstadoPadre, type Fuente, type Nodo, type Pagina, type ValorExpresion } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { cargarApp } from "@/lib/app";
import { camposDeFormulario, prepararGrabacion, valoresFijos } from "@/lib/fichas";
import { sesionActual, type SesionActual } from "@/lib/sesion";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";
import { camposUsados } from "@/lib/datos";
import { convertir } from "@/lib/fichas";
import { buscarOpciones, propsBuscador, propsDeNodo, valorPermitido, type Opcion } from "@/lib/opciones";
import { columnasVista, propsLineas, valorEnlaceDe } from "@/lib/lineas";

/** Al navegador solo vuelve lo que la página usa del registro (más su clave). */
function recortar(c: Contexto, fuente: string, tabla: string, r: Registro | null): Registro | null {
  if (!r) return r;
  const usados = camposUsados(c.pagina).get(fuente) ?? new Set<string>();
  const clave = campoClave(tablaEsquema(c.app, tabla));
  return Object.fromEntries(Object.entries(r).filter(([k]) => k === "_dir" || k === clave || usados.has(k))) as Registro;
}

export interface Aviso {
  tipo: "exito" | "info" | "aviso" | "error";
  texto: string;
}

/** Resultado de guardar o eliminar: el registro (tras grabar, o el borrado) o los avisos de por qué no. */
export type RespuestaFicha = { ok: true; registro: Registro | null; sinCambios?: boolean } | { ok: false; avisos: Aviso[] };

const fallo = (texto: string): RespuestaFicha => ({ ok: false, avisos: [{ tipo: "error", texto }] });

const mensajeVelneo = (e: unknown, defecto: string) =>
  e instanceof VelneoError ? (e.status === 503 ? `Velneo no está disponible: ${e.mensaje}` : e.mensaje) : e instanceof Error ? e.message : defecto;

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
  const carga = cargarApp();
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
    valores: { param, usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria },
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

export async function guardarFormulario(datos: FormData): Promise<RespuestaFicha> {
  const c = await contexto(datos, "formulario");
  if (typeof c === "string") return fallo(c);
  const padre = estadoDelCamino(c);
  if (!padre) return fallo("No tienes permiso para esta ficha");
  if (padre.soloLectura || !padre.activo) return fallo("Esta ficha es de solo lectura");
  const ficha = fichaDe(c);
  if (typeof ficha === "string") return fallo(ficha);
  const tabla = tablaEsquema(c.app, ficha.fuente.tabla);
  const velneo = clienteVelneo(c.app, c.rol);

  try {
    // Registro actual (para comparar, para las condiciones y para saber que existe).
    const actual = ficha.clave ? await velneo.tablas.leer(ficha.fuente.tabla, ficha.clave) : null;
    const campos = camposDeFormulario(c.nodo, padre, tabla, { ...c.valores, fila: actual ?? {} });
    const leer = (campo: string) => {
      const v = datos.get(`c:${campo}`);
      return typeof v === "string" ? v : null;
    };
    const g = prepararGrabacion(campos, leer, (campo) => datos.get(`p:${campo}`) === "1", actual);
    if (g.errores.length) return { ok: false, avisos: g.errores.map((texto) => ({ tipo: "error" as const, texto })) };
    // Combos y opciones: lo elegido tiene que ser una de las opciones que se ofrecen (con lo que queda en la ficha).
    const fila = { ...(actual ?? {}), ...g.cambios };
    for (const cf of campos) {
      const prOp = propsDeNodo(c.app, cf.nodo);
      if (!prOp || !(cf.campo in g.cambios)) continue;
      const v = g.cambios[cf.campo];
      // En un número, 0 es «sin elegir» (puntero vacío).
      const elegido = v === null || v === undefined || (cf.def?.tipo === "numero" && v === 0) ? "" : String(v);
      const ok = await valorPermitido(c.app, prOp, c.rol, { ...c.valores, fila }, elegido);
      if (!ok) return fallo(`${cf.etiqueta}: lo elegido no es una de las opciones`);
    }

    if (ficha.clave && Object.keys(g.cambios).length === 0) return { ok: true, registro: recortar(c, String(c.nodo.props?.fuente), ficha.fuente.tabla, actual), sinCambios: true };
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
    return { ok: true, registro: recortar(c, String(c.nodo.props?.fuente), ficha.fuente.tabla, registro) };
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
  const velneo = clienteVelneo(c.app, c.rol);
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

export type RespuestaLinea = { ok: true } | { ok: false; mensaje: string };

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
  const velneo = clienteVelneo(c.app, c.rol);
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
export async function guardarLinea(e: { pagina: string; nodo: string; camino: string; clave?: string | null; valores: Record<string, string> }): Promise<RespuestaLinea> {
  try {
    const x = await contextoLineas(e);
    if (typeof x === "string") return { ok: false, mensaje: x };
    const alta = !e.clave;
    if (alta && !x.pr.permitirAlta) return { ok: false, mensaje: "Estas líneas no permiten añadir" };
    if (!alta && !x.pr.permitirEditar) return { ok: false, mensaje: "Estas líneas no se pueden editar" };
    const cambios: Record<string, string | number | boolean | null> = {};
    const errores: string[] = [];
    let actual: Registro | null = null;
    let partes: { partes: Record<string, string | number> } | null = null;
    if (!alta) {
      const p = await lineaPropia(x, String(e.clave));
      if (!p) return { ok: false, mensaje: "Esa línea no es de esta ficha" };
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
      if (alta ? r.valor !== null && r.valor !== "" : String(r.valor ?? "") !== String(actual?.[col.campo] ?? "")) cambios[col.campo] = r.valor;
    }
    if (errores.length) return { ok: false, mensaje: errores.join(" · ") };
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
    if (!p) return { ok: false, mensaje: "Esa línea no es de esta ficha" };
    await x.velneo.tablas.eliminar(x.pr.tabla, p.partes);
    return { ok: true };
  } catch (err) {
    return { ok: false, mensaje: mensajeVelneo(err, "No se pudo eliminar la línea") };
  }
}
