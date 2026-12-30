/**
 * Migración 0.4 → 0.5: el «For» como el de Velneo (COMANDOS-NOMBRES-Y-BLOQUES.md).
 *
 * Antes: variable, desde, hasta, paso (hasta incluido). Ahora, como vDevelop: variable, valor inicial, CONDICIÓN e
 * incremento. Cada For guardado pasa de «hasta H» a la condición «VARIABLE <= (H)»; si el paso es un número
 * negativo escrito tal cual, «VARIABLE >= (H)». Con un paso calculado (una fórmula) no se sabe el signo: se pone
 * «<=» y se avisa para que el desarrollador lo revise.
 */
import type { AppCruda, Migracion } from "./migraciones.js";

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

function convertir(v: unknown, dudosos: string[]): number {
  let n = 0;
  if (Array.isArray(v)) for (const x of v) n += convertir(x, dudosos);
  else if (esObj(v)) {
    for (const x of Object.values(v)) n += convertir(x, dudosos);
    if (v.cmd === "para" && "hasta" in v && !("condicion" in v)) {
      const variable = String(v.variable ?? "");
      const hasta = v.hasta === undefined || v.hasta === null ? "" : String(v.hasta);
      const paso = v.paso === undefined || v.paso === null ? "" : String(v.paso).trim();
      const numero = paso === "" ? 1 : Number(paso);
      if (paso !== "" && Number.isNaN(numero)) dudosos.push(variable);
      v.condicion = `${variable} ${numero < 0 ? ">=" : "<="} (${hasta})`;
      delete v.hasta;
      n++;
    }
  }
  return n;
}

export const MIGRACION_0_5: Migracion = {
  desde: "0.4",
  hasta: "0.5",
  descripcion: "«For» como en Velneo: valor inicial, condición e incremento (el «hasta» pasa a condición)",
  migrar(app: AppCruda) {
    const copia = structuredClone(app);
    const dudosos: string[] = [];
    let n = convertir(copia.app, dudosos);
    for (const p of copia.paginas) n += convertir(p.datos, dudosos);
    const avisos = n ? [`«For» ahora lleva condición, como en Velneo: ${n} bucle${n === 1 ? "" : "s"} pasan de «hasta» a «VARIABLE <= (hasta)»`] : [];
    if (dudosos.length) avisos.push(`Revisa la condición de ${dudosos.length === 1 ? "este For" : "estos For"} (${dudosos.join(", ")}): el incremento es una fórmula y no se sabe si baja`);
    return { app: copia, avisos };
  },
};
