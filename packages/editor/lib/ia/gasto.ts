/** Lo gastado hoy en IA (USD), leído del almacén (sea cual sea). */
import "server-only";
import { almacenes } from "../almacenes";

const hoy = () => new Date().toISOString().slice(0, 10);

/** En una app, de todas las personas. */
export async function gastoDeHoyApp(appId: string): Promise<number> {
  const d = hoy();
  return (await almacenes().app(appId).ia.leer(1)).filter((e) => e.cuando.slice(0, 10) === d).reduce((s, e) => s + (e.costeUSD ?? 0), 0);
}

/** De una persona, en todas las apps del espacio (presupuesto por persona, EQUIPO-Y-NEGOCIO E2). */
export const gastoDeHoyDe = (autor: string) => almacenes().gastoDeHoyPersona(autor);
