/**
 * Variables del tema de la app (ESTILOS.md §3) en la página. En el lienzo del editor el aspecto se fuerza (el
 * desarrollador mira claro u oscuro a propósito); fuera, lo decide el atributo data-aspecto de <html>.
 */
import { cssTema, variablesPaleta, type TemaResuelto } from "@velneo-builder/modelo";

export function EstiloTema({ tema, fijo }: { tema: TemaResuelto; fijo?: "claro" | "oscuro" }) {
  let css = cssTema(tema);
  if (fijo) {
    const v = variablesPaleta(fijo === "oscuro" ? tema.oscuro : tema.claro, fijo === "oscuro", tema);
    css += `\n:root,:root[data-aspecto]{${Object.entries(v).map(([k, x]) => `${k}:${x}`).join(";")};color-scheme:${fijo === "oscuro" ? "dark" : "light"}}`;
  }
  return <style data-vf-tema>{css}</style>;
}
