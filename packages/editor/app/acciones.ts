"use server";
/** Acciones de servidor del editor: cargar y guardar la definición a través del almacén. */
import { validarEstructura } from "@velneo-builder/modelo";
import { almacen } from "@/lib/almacen";

export type ResultadoGuardar = { ok: true; momento: string } | { ok: false; mensaje: string };

export async function guardarDefinicion(app: Record<string, unknown>, paginas: Record<string, unknown>[]): Promise<ResultadoGuardar> {
  // Se guarda aunque haya errores de esquema (es un borrador), pero nunca algo con la estructura rota.
  const r = validarEstructura(app, paginas.map((p) => ({ fichero: `paginas/${String(p.id)}.json`, datos: p })));
  if (!r.cargada) return { ok: false, mensaje: `No se guarda: ${r.problemas.map((p) => `${p.donde}: ${p.mensaje}`).join(" · ")}` };
  try {
    await almacen().guardar(app, paginas);
    return { ok: true, momento: new Date().toISOString() };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
}
