/**
 * Datos de muestra para la vista previa de una plantilla de correo (editor): un registro inventado con los campos
 * que usa, del tipo que dice el esquema, y cada datos.X como «X». Nunca datos reales.
 */
import type { EsquemaLock } from "@velneo-builder/conector";
import type { PlantillaCorreo } from "./esquema.js";
import { usosDePlantilla } from "./plantilla.js";

export function muestraCorreo(p: PlantillaCorreo, esquema: EsquemaLock | null): { registro: Record<string, unknown>; datos: Record<string, unknown> } {
  const { campos, datos } = usosDePlantilla(p);
  const tabla = p.tabla ? esquema?.tablas.find((t) => t.id === p.tabla) : undefined;
  const registro: Record<string, unknown> = {};
  for (const ruta of campos) {
    const [a, b] = ruta.split(".");
    let c = tabla?.campos.find((x) => x.id === a);
    if (b && c?.enlace) c = esquema?.tablas.find((x) => x.id === c!.enlace!.tabla)?.campos.find((x) => x.id === b);
    const tipo = c?.tipo ?? "texto";
    registro[ruta] =
      ruta === "ID" ? 1234 : tipo === "numero" ? 1250.5 : tipo === "fecha" ? "2026-12-15" : tipo === "fechaHora" ? "2026-12-15T09:30:00" : tipo === "booleano" ? true : `${c?.nombre ?? ruta} de ejemplo`;
  }
  return { registro, datos: Object.fromEntries(datos.map((k) => [k, `«${k}»`])) };
}
