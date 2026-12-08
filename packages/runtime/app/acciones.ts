"use server";
/**
 * Acciones de servidor del runtime: acciones de fila, botones, guardar y eliminar en fichas.
 * El navegador solo envía identificadores (página, nodo, acción, clave, camino) y, en las fichas, valores.
 * Todo lo demás (qué se ejecuta, con qué permisos, qué campos se graban) se decide aquí con la definición.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { VelneoError, type Registro } from "@velneo-builder/conector";
import {
  caminoA,
  camposDeAcciones,
  encajarRuta,
  estadoNodo,
  evaluarValor,
  RAIZ,
  rolesDelCamino,
  rolesEfectivos,
  rolPermitido,
  VARIABLE_USUARIO,
  type Accion,
  type AccionFila,
  type ContextoValores,
  type EstadoPadre,
  type Fuente,
  type Nodo,
  type Pagina,
  type ValorExpresion,
} from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { cargarApp } from "@/lib/app";
import { camposDeFormulario, prepararGrabacion, valoresFijos } from "@/lib/fichas";
import { ejecutarAcciones, type Aviso, type ResultadoAcciones } from "@/lib/motor";
import { urlNavegar } from "@/lib/navegar";
import { sesionActual, type SesionActual } from "@/lib/sesion";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";

export type EstadoAccion = { avisos: Aviso[] } | null;

const fallo = (texto: string): EstadoAccion => ({ avisos: [{ tipo: "error", texto }] });

const mensajeVelneo = (e: unknown, defecto: string) =>
  e instanceof VelneoError ? (e.status === 503 ? `Velneo no está disponible: ${e.mensaje}` : e.mensaje) : e instanceof Error ? e.message : defecto;

/** Procesos del esquema que tienen esa variable (para rellenar FWK_USUARIO solo donde existe). */
function procesosConVariable(app: AppEnEjecucion, variable: string): Set<string> {
  return new Set((app.esquema?.procesos ?? []).filter((p) => p.variables.some((v) => v.id === variable)).map((p) => p.id));
}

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
async function contexto(datos: FormData, tipo: string): Promise<Contexto | string> {
  const carga = cargarApp();
  if (!carga.ok) return "La app tiene errores de definición";
  const app = carga.app;
  const pagina = app.paginas.find((p) => p.id === datos.get("pagina"));
  const camino = pagina ? caminoA(pagina.raiz, String(datos.get("nodo"))) : null;
  const nodo = camino?.at(-1);
  if (!pagina || !camino || !nodo || nodo.tipo !== tipo) return "Acción no encontrada";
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

async function correrAcciones(c: Contexto, acciones: readonly Accion[], extra: Partial<ContextoValores>): Promise<ResultadoAcciones> {
  return ejecutarAcciones(acciones, { ...c.valores, ...extra }, clienteVelneo(c.app, c.rol).procesos, {
    usuario: c.sesion.conLogin ? c.sesion.usuario.id : null,
    procesosConUsuario: procesosConVariable(c.app, VARIABLE_USUARIO),
  });
}

/** Tras las acciones: navegar (con los avisos) o refrescar y devolver los avisos. */
function terminar(c: Contexto, r: ResultadoAcciones, avisosPrevios: Aviso[] = []): EstadoAccion {
  const avisos = [...avisosPrevios, ...r.avisos];
  if (r.navegar && r.ok) redirect(urlNavegar(c.app, r.navegar, avisos));
  if (r.refrescar) revalidatePath("/", "layout");
  return { avisos };
}

// ---------------------------------------------------------------- acción de fila de una rejilla

export async function ejecutarAccionFila(_previo: EstadoAccion, datos: FormData): Promise<EstadoAccion> {
  const c = await contexto(datos, "rejilla");
  if (typeof c === "string") return fallo(c);
  const accionFila = (c.nodo.props?.accionesFila as AccionFila[] | undefined)?.find((a) => a.id === datos.get("accion"));
  const fuente = c.pagina.fuentes[String(c.nodo.props?.fuente)];
  if (!accionFila || !fuente || fuente.tipo === "busqueda") return fallo("Acción no encontrada");
  // Seguridad: se vuelve a comprobar el rol en el servidor (página, antepasados, rejilla y acción).
  if (!rolPermitido(rolesEfectivos(accionFila.roles, rolesDelCamino(c.pagina, c.camino)), c.rol)) return fallo("No tienes permiso para esta acción");

  // La fila se relee de Velneo: los valores que llegan del navegador no se usan.
  const clave = String(datos.get("clave") ?? "");
  let fila: Registro;
  try {
    const velneo = clienteVelneo(c.app, c.rol);
    const campos = camposDeAcciones(accionFila.alPulsar);
    const campoId = campoClave(tablaEsquema(c.app, fuente.tabla));
    if (clave.startsWith("dir:")) fila = await velneo.tablas.leer(fuente.tabla, { dir: Number(clave.slice(4)) }, { campos });
    else if (campoId) fila = await velneo.tablas.leer(fuente.tabla, { partes: { [campoId]: clave } }, { campos });
    else return fallo("No se puede identificar el registro");
  } catch (e) {
    return fallo(mensajeVelneo(e, "No se pudo leer el registro"));
  }
  return terminar(c, await correrAcciones(c, accionFila.alPulsar, { fila }));
}

// ---------------------------------------------------------------- botón

export async function ejecutarBoton(_previo: EstadoAccion, datos: FormData): Promise<EstadoAccion> {
  const c = await contexto(datos, "boton");
  if (typeof c === "string") return fallo(c);
  const estado = estadoDelCamino(c);
  if (!estado) return fallo("No tienes permiso para esta acción");
  if (!estado.activo) return fallo("Esta acción no está disponible ahora");
  return terminar(c, await correrAcciones(c, c.nodo.eventos?.alPulsar ?? [], {}));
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

export async function guardarFormulario(_previo: EstadoAccion, datos: FormData): Promise<EstadoAccion> {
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
    if (g.errores.length) return { avisos: g.errores.map((texto) => ({ tipo: "error" as const, texto })) };

    if (ficha.clave && Object.keys(g.cambios).length === 0) return { avisos: [{ tipo: "info", texto: "No hay cambios que guardar" }] };
    // Valores que pone el servidor (quién da el alta o modifica, empresa…): ganan a lo escrito por el usuario.
    const mapa = (c.nodo.props?.[ficha.clave ? "valoresModificacion" : "valoresAlta"] as Record<string, ValorExpresion> | undefined) ?? {};
    const fijos = valoresFijos(mapa, tabla, { ...c.valores, fila: actual ?? {} });
    if (fijos.errores.length) return { avisos: fijos.errores.map((texto) => ({ tipo: "error" as const, texto })) };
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
    const acciones = (c.nodo.props?.alGuardar as Accion[] | undefined) ?? [];
    const r = await correrAcciones(c, acciones, { fila: registro });
    if (acciones.length === 0) r.avisos.unshift({ tipo: "exito", texto: "Guardado" });
    return terminar(c, { ...r, refrescar: true });
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect de Next
    return fallo(mensajeVelneo(e, "No se pudo guardar"));
  }
}

export async function eliminarFormulario(_previo: EstadoAccion, datos: FormData): Promise<EstadoAccion> {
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
    const acciones = (c.nodo.props?.alEliminar as Accion[] | undefined) ?? [];
    const r = await correrAcciones(c, acciones, { fila: registro });
    if (acciones.length === 0) r.avisos.unshift({ tipo: "exito", texto: "Eliminado" });
    return terminar(c, { ...r, refrescar: true });
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    return fallo(mensajeVelneo(e, "No se pudo eliminar"));
  }
}
