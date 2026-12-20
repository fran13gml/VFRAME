/**
 * Migración 0.3 → 0.4: «Si falla» ya no termina el manejador (AUDITORIA-COMANDOS.md §1.3).
 *
 * Desde 0.4, tras ejecutar «Si falla» el manejador sigue con la línea siguiente, como en Velneo. Para que las
 * apps hechas con 0.3 hagan exactamente lo mismo que antes, a cada «Si falla» con contenido se le añade
 * «Finalizar» al final (salvo que ya acabe en algo que termina: Finalizar, Cancelar, Lanzar error…).
 */
import type { AppCruda, Migracion } from "./migraciones.js";

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const TERMINALES = new Set(["finalizar", "cancelar", "lanzarError", "cerrarSesion", "recargarPagina"]);

/** Recorre todo el JSON: cualquier instrucción con «siError» se completa. Devuelve cuántas cambió. */
function completar(v: unknown): number {
  let n = 0;
  if (Array.isArray(v)) for (const x of v) n += completar(x);
  else if (esObj(v)) {
    for (const x of Object.values(v)) n += completar(x);
    if (typeof v.cmd === "string" && Array.isArray(v.siError)) {
      const activas = (v.siError as unknown[]).filter((x) => esObj(x) && x.desactivada !== true) as Obj[];
      if (activas.length && !TERMINALES.has(String(activas.at(-1)!.cmd))) {
        (v.siError as unknown[]).push({ cmd: "finalizar" });
        n++;
      }
    }
  }
  return n;
}

export const MIGRACION_0_4: Migracion = {
  desde: "0.3",
  hasta: "0.4",
  descripcion: "«Si falla» sigue con la línea siguiente (como Velneo): se añade «Finalizar» donde antes terminaba",
  migrar(app: AppCruda) {
    const copia = structuredClone(app);
    let n = completar(copia.app);
    for (const p of copia.paginas) n += completar(p.datos);
    return { app: copia, avisos: n ? [`«Si falla» ahora sigue con la línea siguiente: se ha añadido «Finalizar» en ${n} sitio${n === 1 ? "" : "s"} para que todo haga lo mismo que antes`] : [] };
  },
};
