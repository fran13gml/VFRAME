/**
 * La app de ESTA petición. Con ficheros o en producción es la de siempre (cargarApp). En la vista previa de la nube
 * (VFRAME_VISTA_REMOTA) cada navegador tiene la suya, por la cookie `vf_vista` (vista-remota.ts).
 */
import "server-only";
import { cookies } from "next/headers";
import { cargarApp, type ResultadoCarga } from "./app";
import { COOKIE_VISTA, FalloVista, vistaDeCookie, vistaRemota } from "./vista-remota";

const sinVista = (mensaje: string): ResultadoCarga => ({ ok: false, dir: null, problemas: [{ nivel: "error", donde: "app", mensaje }] });

export async function appDeLaPeticion(): Promise<ResultadoCarga> {
  if (!vistaRemota()) return cargarApp();
  try {
    const v = await vistaDeCookie((await cookies()).get(COOKIE_VISTA)?.value);
    return v ? v.carga : sinVista("Abre la app en el editor para verla aquí");
  } catch (e) {
    return sinVista(e instanceof FalloVista ? e.message : "No se puede preparar la vista previa");
  }
}

/** Carpeta de la definición y conexión de la petición (recursos, borradores). */
export async function baseDeLaPeticion(): Promise<{ ok: true; dir: string } | { ok: false }> {
  const c = await appDeLaPeticion();
  return c.ok ? { ok: true, dir: c.app.carpeta } : { ok: false };
}
