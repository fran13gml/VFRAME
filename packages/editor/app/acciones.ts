"use server";
/**
 * Acciones de servidor del editor. Solo escuchan en 127.0.0.1 (este ordenador).
 * Las claves llegan aquí para escribirse en el .env de la app y nunca se devuelven al navegador.
 */
import { validarEstructura } from "@velneo-builder/modelo";
import { almacen } from "@/lib/almacen";
import { copiarApp, crearApp, probarConexion, type DatosConexion, type DatosNuevaApp, type ResultadoConexion } from "@/lib/apps";

export type ResultadoGuardar = { ok: true; momento: string } | { ok: false; mensaje: string };

export async function guardarDefinicion(id: string, app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<ResultadoGuardar> {
  // Se guarda aunque haya errores de esquema (es un borrador), pero nunca algo con la estructura rota.
  const r = validarEstructura(app, paginas.map((p) => ({ fichero: `paginas/${String(p.id)}.json`, datos: p })));
  if (!r.cargada) return { ok: false, mensaje: `No se guarda: ${r.problemas.map((p) => `${p.donde}: ${p.mensaje}`).join(" · ")}` };
  try {
    await almacen(id).guardar(app, paginas);
    return { ok: true, momento: new Date().toISOString() };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
}

export async function accionProbarConexion(d: DatosConexion): Promise<ResultadoConexion> {
  return probarConexion(d);
}

export async function accionCrearApp(d: DatosNuevaApp) {
  return crearApp(d);
}

export async function accionCopiarApp(origen: string) {
  return copiarApp(origen);
}
