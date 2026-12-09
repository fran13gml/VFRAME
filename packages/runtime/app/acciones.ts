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
