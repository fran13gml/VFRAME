"use server";
/** Acciones de servidor del runtime. */
import { revalidatePath } from "next/cache";
import { VelneoError, type Registro } from "@velneo-builder/conector";
import { caminoA, camposDeAcciones, rolesDelCamino, rolesEfectivos, rolPermitido, VARIABLE_USUARIO, type AccionFila } from "@velneo-builder/modelo";
import type { AppEnEjecucion } from "@/lib/app";
import { cargarApp } from "@/lib/app";
import { ejecutarAcciones, type Aviso } from "@/lib/motor";
import { sesionActual } from "@/lib/sesion";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";

export type EstadoAccion = { avisos: Aviso[] } | null;

/** Procesos del esquema que tienen esa variable (para rellenar FWK_USUARIO solo donde existe). */
function procesosConVariable(app: AppEnEjecucion, variable: string): Set<string> {
  return new Set((app.esquema?.procesos ?? []).filter((p) => p.variables.some((v) => v.id === variable)).map((p) => p.id));
}

const fallo = (texto: string): EstadoAccion => ({ avisos: [{ tipo: "error", texto }] });

export async function ejecutarAccionFila(_previo: EstadoAccion, datos: FormData): Promise<EstadoAccion> {
  const carga = cargarApp();
  if (!carga.ok) return fallo("La app tiene errores de definición");
  const app = carga.app;

  const pagina = app.paginas.find((p) => p.id === datos.get("pagina"));
  const camino = pagina ? caminoA(pagina.raiz, String(datos.get("nodo"))) : null;
  const nodo = camino?.at(-1);
  if (!pagina || !camino || !nodo || nodo.tipo !== "rejilla") return fallo("Acción no encontrada");
  const accionFila = (nodo.props?.accionesFila as AccionFila[] | undefined)?.find((a) => a.id === datos.get("accion"));
  const fuente = pagina.fuentes[String(nodo.props?.fuente)];
  if (!accionFila || !fuente || fuente.tipo === "busqueda") return fallo("Acción no encontrada");

  const sesion = await sesionActual(app);
  if (!sesion) return fallo("Tu sesión ha caducado. Vuelve a entrar");
  // Seguridad: se vuelve a comprobar el rol en el servidor (página, antepasados, rejilla y acción).
  const rol = sesion.usuario.rol;
  if (!rolPermitido(rolesEfectivos(accionFila.roles, rolesDelCamino(pagina, camino)), rol)) return fallo("No tienes permiso para esta acción");

  const velneo = clienteVelneo(app, rol);
  // La fila se relee de Velneo: los valores que llegan del navegador no se usan.
  const clave = String(datos.get("clave") ?? "");
  let fila: Registro;
  try {
    const campos = camposDeAcciones(accionFila.alPulsar);
    const campoId = campoClave(tablaEsquema(app, fuente.tabla));
    if (clave.startsWith("dir:")) fila = await velneo.tablas.leer(fuente.tabla, { dir: Number(clave.slice(4)) }, { campos });
    else if (campoId) fila = await velneo.tablas.leer(fuente.tabla, { partes: { [campoId]: clave } }, { campos });
    else return fallo("No se puede identificar el registro");
  } catch (e) {
    return fallo(e instanceof VelneoError ? e.mensaje : "No se pudo leer el registro");
  }

  const r = await ejecutarAcciones(accionFila.alPulsar, { fila, usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria },
    velneo.procesos,
    { usuario: sesion.conLogin ? sesion.usuario.id : null, procesosConUsuario: procesosConVariable(app, VARIABLE_USUARIO) },
  );
  if (r.refrescar) revalidatePath(pagina.ruta);
  return { avisos: r.avisos };
}
